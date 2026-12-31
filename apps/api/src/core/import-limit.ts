import type { Request } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from './config';
import { AppError } from './errors';

// A sheet is heavy work, so a wholesaler sends only some of them in ten minutes
export const importLimit = () =>
  rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: config.isTest ? 1000 : 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.auth?.wholesalerId ?? 'anonymous',
    handler: () => {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', {
        en: 'Too many imports. Please try again in a few minutes',
        ar: 'محاولات استيراد كثيرة. حاول مرة أخرى بعد دقائق',
      });
    },
  });
