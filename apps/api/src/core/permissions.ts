import type { NextFunction, Request, Response } from 'express';
import { can, type Action } from '@cosmo/shared';
import { errors } from './errors';

// Requests that still work before a forced password change (C-29)
const ALLOWED_BEFORE_PASSWORD_CHANGE = new Set(['/api/v1/auth/change-password', '/api/v1/auth/logout', '/api/v1/me']);

export function requireLogin(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) throw errors.notLoggedIn();
  if (req.auth.mustChangePassword && !ALLOWED_BEFORE_PASSWORD_CHANGE.has(req.originalUrl.split('?')[0]!)) {
    throw errors.passwordChangeRequired();
  }
  next();
}

// Box check (C-64). The list of what each box opens is in packages/shared/src/boxes.ts.
// The owner can do everything, and a person with several boxes has all of them (C-22, C-31).
export function allow(action: Action) {
  return (req: Request, res: Response, next: NextFunction) => {
    requireEmployee(req, res, () => {
      if (!can(req.auth!, action)) throw errors.notAllowed();
      next();
    });
  };
}

export function requireOwner(req: Request, res: Response, next: NextFunction) {
  requireLogin(req, res, () => {
    if (!req.auth!.isOwner) throw errors.notAllowed();
    next();
  });
}

// For requests that customers send too: they see their own data, and employees need a box
export function customerOr(action: Action) {
  const employee = allow(action);
  return (req: Request, res: Response, next: NextFunction) => (req.auth?.userType === 'customer' ? requireLogin : employee)(req, res, next);
}

export function requireEmployee(req: Request, res: Response, next: NextFunction) {
  requireLogin(req, res, () => {
    if (req.auth!.userType !== 'employee') throw errors.notAllowed();
    next();
  });
}

export function requireCustomer(req: Request, res: Response, next: NextFunction) {
  requireLogin(req, res, () => {
    if (req.auth!.userType !== 'customer') throw errors.notAllowed();
    next();
  });
}
