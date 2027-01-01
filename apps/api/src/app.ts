import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import type { AiClient } from './core/ai';
import type { Db } from './core/db';
import { AI_FILE_PATH } from './core/ai-file';
import { config } from './core/config';
import { loadSession } from './core/auth';
import { AppError } from './core/errors';
import { errorHandler, language, notFoundHandler, sameOrigin } from './core/http';
import { authRoutes } from './modules/auth/auth.routes';
import { settingsRoutes } from './modules/settings/settings.routes';
import { employeeRoutes } from './modules/people/employees.routes';
import { customerRoutes } from './modules/people/customers.routes';
import { notificationRoutes } from './modules/notifications/notifications.routes';
import { catalogRoutes } from './modules/catalog/catalog.routes';
import { IMPORT_BODY_LIMIT, IMPORT_PATHS, productSheetRoutes } from './modules/catalog/import.routes';
import { stockRoutes } from './modules/stock/stock.routes';
import { supplierRoutes } from './modules/suppliers/suppliers.routes';
import { orderRoutes } from './modules/orders/orders.routes';
import { preparationRoutes } from './modules/preparation/preparation.routes';
import { deliveryRoutes } from './modules/delivery/delivery.routes';
import { billingRoutes } from './modules/billing/billing.routes';
import { returnRoutes } from './modules/returns/returns.routes';
import { reportRoutes } from './modules/reports/reports.routes';
import { platformRoutes } from './modules/platform/platform.routes';
import { aiRoutes } from './modules/ai/ai.routes';
import { SHORTAGE_PATHS, shortageListRoutes } from './modules/shortage-lists/shortage-lists.routes';
import { localMediaRoutes, productImageRoutes } from './modules/catalog/images.routes';

// The path of one request (docs/technical/02-api-design.md):
// language -> same origin -> session -> route (role check, validation, transaction) -> error shape
// ai is null when the server has no key: everything then works without the LLM (C-95)
export function createApp(db: Db, ai: AiClient | null = null, platformKey: Buffer | null = config.platformKey) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  // Small bodies everywhere, except a product import, which carries up to 2,000 rows
  const smallJson = express.json({ limit: '100kb' });
  const importJson = express.json({ limit: IMPORT_BODY_LIMIT });
  app.use((req, res, next) => {
    // Photos and invoices are read by their own route, after the login check (core/ai-file.ts)
    if (AI_FILE_PATH.test(req.path)) return next();
    // 200 rows of a shortage list, also read by their own route
    if (SHORTAGE_PATHS.test(req.path)) return next();
    return (IMPORT_PATHS.includes(req.path) ? importJson : smallJson)(req, res, next);
  });
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.locals.db = db;
    res.locals.ai = ai;
    next();
  });
  app.use(language);

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  const api = express.Router();
  // Photos saved on this computer, in development and tests. Public, like the R2 address (A-37).
  // Does nothing when photos are in R2.
  api.use('/media', localMediaRoutes());
  api.use(sameOrigin);
  // Answers hold private data: only the person's own browser may keep them, and it asks again each time
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-cache');
    next();
  });
  // Before loadSession: a wholesaler's session means nothing here. Without a key the panel does not exist.
  api.use('/platform', platformKey ? platformRoutes(platformKey) : notFoundHandler);
  api.use(loadSession(db));
  // Far above what a person can tap. Counted for each person, because a whole warehouse can share one address.
  api.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 600,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: (req) => config.isTest || !req.auth,
      keyGenerator: (req) => req.auth!.userId,
      handler: () => {
        throw new AppError(429, 'TOO_MANY_ATTEMPTS', { en: 'Too many requests. Please try again in a minute', ar: 'طلبات كثيرة. حاول مرة أخرى بعد دقيقة' });
      },
    }),
  );
  api.use(authRoutes());
  api.use(settingsRoutes());
  api.use(employeeRoutes());
  api.use(customerRoutes());
  api.use(notificationRoutes());
  api.use(productSheetRoutes());
  api.use(productImageRoutes());
  api.use(catalogRoutes());
  api.use(stockRoutes());
  api.use(supplierRoutes());
  api.use(orderRoutes());
  api.use(preparationRoutes());
  api.use(deliveryRoutes());
  api.use(billingRoutes());
  api.use(returnRoutes());
  api.use(reportRoutes());
  api.use(aiRoutes());
  api.use(shortageListRoutes());
  api.use(notFoundHandler);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
