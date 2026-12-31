import type { Request } from 'express';
import type { Box } from '@cosmo/shared';
import type { AiClient } from './ai';
import type { Db } from './db';
import { errors } from './errors';
import type { SpeechClient } from './speech';

export interface AuthContext {
  sessionId: string;
  userId: string;
  wholesalerId: string;
  userType: 'employee' | 'customer';
  isOwner: boolean;
  boxes: Box[];
  employeeId: string | null;
  customerId: string | null;
  name: string;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      lang: 'ar' | 'en';
    }
    interface Locals {
      db: Db;
      ai: AiClient | null;
      speech: SpeechClient | null;
    }
  }
}

export function auth(req: Request): AuthContext {
  if (!req.auth) throw errors.notLoggedIn();
  return req.auth;
}

export function actorOf(ctx: AuthContext) {
  return { userId: ctx.userId, wholesalerId: ctx.wholesalerId };
}
