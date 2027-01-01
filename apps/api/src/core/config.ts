function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

// Encrypts the authenticator secrets of platform admins. Without it the platform panel is off.
export function parsePlatformKey(value: string | undefined): Buffer | null {
  if (!value) return null;
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64').replace(/=+$/, '') !== value.trim().replace(/=+$/, '')) {
    throw new Error('PLATFORM_KEY must be 32 random bytes in base64. Make one with: openssl rand -base64 32');
  }
  return key;
}

// How many proxies stand before the API. The address of the visitor is read from the one this far back,
// so a wrong number lets people choose their own address and pass the login limit.
export function parseProxyCount(value: string | undefined): number {
  if (!value) return 1;
  if (!/^[0-5]$/.test(value)) throw new Error('TRUST_PROXY must be the number of proxies before the API, from 0 to 5');
  return Number(value);
}

const webOrigin = required('WEB_ORIGIN');

export const config = {
  databaseUrl: required('DATABASE_URL'),
  webOrigin,
  trustProxy: parseProxyCount(process.env.TRUST_PROXY),
  port: Number(process.env.PORT ?? 4000),
  // An HTTPS website always gets Secure cookies, also when someone forgets the setting
  cookieSecure: process.env.COOKIE_SECURE === 'true' || webOrigin.startsWith('https://'),
  // AI assistance (C-95). Without a key every feature still works, only without the LLM.
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || null,
  aiModel: process.env.AI_MODEL || 'claude-opus-5-5',
  platformKey: parsePlatformKey(process.env.PLATFORM_KEY),
  isTest: process.env.NODE_ENV === 'test',
};

// Session lengths without use (C-91)
export const SESSION_IDLE_MS = {
  customer: 30 * 24 * 60 * 60 * 1000,
  employee: 12 * 60 * 60 * 1000,
  platform: 60 * 60 * 1000,
} as const;
// An employee logs in again this long after login, even when the app is used every day (C-110)
export const EMPLOYEE_SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;
// A platform session also ends this long after login, even when it is used all the time
export const PLATFORM_SESSION_MAX_MS = 12 * 60 * 60 * 1000;

// A temporary password that nobody used stops working (C-109)
export const TEMPORARY_PASSWORD_MS = 7 * 24 * 60 * 60 * 1000;

// Login limits (docs/technical/04-security.md)
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

export const SESSION_COOKIE = 'cosmo_session';
export const PLATFORM_COOKIE = 'cosmo_platform';
