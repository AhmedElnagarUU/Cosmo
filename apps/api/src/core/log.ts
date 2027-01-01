import type { Request } from 'express';

// What the server writes for the developer (docs/technical/04-security.md, section 5).
// Never passwords, session codes, request bodies, or full phone numbers.

// A PostgreSQL error carries the whole row in "detail", with names, phones, and addresses. Only safe parts are written.
export function logError(what: string, err: unknown) {
  if (!(err instanceof Error)) return console.error(what, typeof err);
  const { code, table, constraint } = err as Error & { code?: unknown; table?: unknown; constraint?: unknown };
  console.error(what, { code, table, constraint }, err.stack);
}

// One line of JSON for each refused request, so attacks can be seen and counted.
// JSON also keeps a strange path from writing a false line of its own.
export function logSecurity(event: 'login_failed' | 'refused' | 'too_many_requests', req: Request) {
  console.warn(
    JSON.stringify({
      security: event,
      at: new Date().toISOString(),
      ip: req.ip,
      method: req.method,
      path: req.originalUrl.split('?')[0]!.slice(0, 200),
      userId: req.auth?.userId ?? req.platform?.adminId,
      wholesalerId: req.auth?.wholesalerId,
    }),
  );
}
