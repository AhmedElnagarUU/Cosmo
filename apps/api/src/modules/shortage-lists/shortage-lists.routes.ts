import express, { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { shortageConfirmSchema, shortageMatchSchema } from '@cosmo/shared';
import { aiFileBody, aiFileSchema, aiRateLimit, audioFileSchema, checkAiFile, checkAudioFile } from '../../core/ai-file';
import { config } from '../../core/config';
import { actorOf, auth } from '../../core/context';
import { withTenant } from '../../core/db';
import { AppError } from '../../core/errors';
import { customerOr } from '../../core/permissions';
import { validate } from '../../core/validation';
import { rememberNames } from '../matching/matching.service';
import { customerFor } from '../orders/orders.service';
import { matchList, matchPhoto, matchVoice } from './shortage-lists.service';

// 200 rows with long Arabic names are about 150 kB, more than the normal limit.
// Read here, after the box check, so only allowed people can send them.
export const SHORTAGE_PATHS = /^\/api\/v1\/shortage-lists\/(match|confirm)\/?$/i;
const parse = express.json({ limit: '200kb' });
function rowsBody(req: Request, res: Response, next: NextFunction) {
  parse(req, res, (err?: unknown) => {
    if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.too.large') {
      return next(new AppError(400, 'VALIDATION_FAILED', { en: 'The list is too long. The limit is 200 rows', ar: 'القائمة طويلة جداً. الحد الأقصى ٢٠٠ صف' }));
    }
    next(err);
  });
}

const imageSchema = z.object({ customerId: z.string().uuid().optional(), file: aiFileSchema });
const voiceSchema = z.object({ customerId: z.string().uuid().optional(), file: audioFileSchema });

// CUS-17, SAL-06
export function shortageListRoutes(): Router {
  const r = Router();

  // The same people who place orders (C-32)
  const requirePlacer = customerOr('orders.place');

  // Each request reads the whole catalog and may ask the LLM. Counted for each person, so one pharmacy never blocks another.
  const matchLimit = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: config.isTest ? 1000 : 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.auth?.userId ?? 'anonymous',
    handler: () => {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', { en: 'Too many requests. Please try again in a few minutes', ar: 'طلبات كثيرة. حاول مرة أخرى بعد دقائق' });
    },
  });

  // A customer always uses their own account. An employee names an active customer of their wholesaler.
  const customerOf = (req: Request, res: Response, customerId?: string) =>
    withTenant(res.locals.db, auth(req).wholesalerId, async (trx) => (await customerFor(trx, auth(req), customerId)).id);

  r.post('/shortage-lists/match', requirePlacer, matchLimit, rowsBody, async (req, res) => {
    const input = validate(shortageMatchSchema, req.body);
    const customerId = await customerOf(req, res, input.customerId);
    res.json(await matchList(res.locals.db, res.locals.ai, actorOf(auth(req)), customerId, input.rows));
  });

  // The photo is read once and never stored or logged (C-96)
  r.post('/shortage-lists/match-image', requirePlacer, aiRateLimit(), aiFileBody, async (req, res) => {
    const input = validate(imageSchema, req.body);
    const file = checkAiFile(input.file, false);
    const customerId = await customerOf(req, res, input.customerId);
    res.json(await matchPhoto(res.locals.db, res.locals.ai, actorOf(auth(req)), customerId, file));
  });

  // C-121: the recording is read once and never stored or logged
  r.post('/shortage-lists/match-voice', requirePlacer, aiRateLimit(), aiFileBody, async (req, res) => {
    const input = validate(voiceSchema, req.body);
    const file = checkAudioFile(input.file);
    const customerId = await customerOf(req, res, input.customerId);
    res.json(await matchVoice(res.locals.db, res.locals.ai, res.locals.speech, actorOf(auth(req)), customerId, file));
  });

  // C-97: only the names the person confirmed on the review screen
  r.post('/shortage-lists/confirm', requirePlacer, rowsBody, async (req, res) => {
    const ctx = auth(req);
    const input = validate(shortageConfirmSchema, req.body);
    await withTenant(res.locals.db, ctx.wholesalerId, async (trx) => {
      const customer = await customerFor(trx, ctx, input.customerId);
      await rememberNames(trx, actorOf(ctx), { type: 'customer', id: customer.id }, input.names);
    });
    res.json({ ok: true });
  });

  return r;
}
