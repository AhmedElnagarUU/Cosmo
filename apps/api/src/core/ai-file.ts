import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AiFile } from './ai';
import { config } from './config';
import { AppError, errors } from './errors';

// Photos and PDFs for the LLM travel as base64 text in the JSON body. They are read and never stored (C-96).

export const AI_FILE_PATH = /^\/api\/v1\/(shortage-lists\/match-image|receipts\/[0-9a-f-]{36}\/read-invoice)\/?$/i;
export const AI_FILE_MAX_BYTES = 6 * 1024 * 1024;

const parse = express.json({ limit: '9mb' });

// Put this after the role check, so only allowed people can send large bodies
export function aiFileBody(req: Request, res: Response, next: NextFunction) {
  parse(req, res, (err?: unknown) => {
    if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.too.large') return next(tooLarge());
    next(err);
  });
}

function tooLarge() {
  return new AppError(400, 'VALIDATION_FAILED', { en: 'The file is too large. The limit is 6 MB', ar: 'الملف كبير جداً. الحد الأقصى ٦ ميجابايت' });
}

export const aiFileSchema = z.object({
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  data: z.string().min(1).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'invalid_file'),
});

// The first bytes must match the type the browser named
export function checkAiFile(input: z.infer<typeof aiFileSchema>, allowPdf: boolean): AiFile {
  const bytes = Buffer.from(input.data, 'base64');
  if (bytes.length > AI_FILE_MAX_BYTES) throw tooLarge();
  const head = bytes.subarray(0, 12);
  const real =
    head[0] === 0xff && head[1] === 0xd8 ? 'image/jpeg'
    : head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'image/png'
    : head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp'
    : head.toString('latin1', 0, 5) === '%PDF-' ? 'application/pdf'
    : null;
  if (real !== input.mediaType || (real === 'application/pdf' && !allowPdf)) throw errors.validation({ fields: { file: 'invalid_file' } });
  return { mediaType: real, data: input.data };
}

// Each request costs money, so a wholesaler cannot send them without end
export function aiRateLimit() {
  return rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: config.isTest ? 1000 : 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.auth?.wholesalerId ?? 'anonymous',
    handler: () => {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', { en: 'Too many requests. Please try again in a few minutes', ar: 'طلبات كثيرة. حاول مرة أخرى بعد دقائق' });
    },
  });
}
