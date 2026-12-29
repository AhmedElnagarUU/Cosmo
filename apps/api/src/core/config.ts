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

export const config = {
  databaseUrl: required('DATABASE_URL'),
  webOrigin: required('WEB_ORIGIN'),
  port: Number(process.env.PORT ?? 4000),
  // The header in which the hosting service puts the visitor's address, for example x-real-ip on Railway.
  // Set it only where nobody can reach the backend directly, because a visitor could write it themselves.
  clientIpHeader: process.env.CLIENT_IP_HEADER?.toLowerCase() || null,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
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
// A platform session also ends this long after login, even when it is used all the time
export const PLATFORM_SESSION_MAX_MS = 12 * 60 * 60 * 1000;

// Login limits (docs/technical/04-security.md)
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

export const SESSION_COOKIE = 'cosmo_session';
export const PLATFORM_COOKIE = 'cosmo_platform';
