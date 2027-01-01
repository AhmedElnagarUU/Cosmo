import { hash, verify } from '@node-rs/argon2';
import { randomBytes, createHash } from 'node:crypto';
import { TEMPORARY_PASSWORD_MS } from './config';

// argon2id hashes (docs/technical/04-security.md)
export function hashPassword(password: string): Promise<string> {
  return hash(password, { algorithm: 2 });
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Used when a phone is not found, so a wrong phone takes as long as a wrong password
let dummyHash: Promise<string> | undefined;
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword('dummy-password-for-timing');
  await verifyPassword(await dummyHash, password);
}

// Temporary passwords: easy to read and type, no 0/O or 1/l
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function temporaryPassword(length = 10): string {
  const bytes = randomBytes(length);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

// The columns of a login that got a temporary password: it must be changed, and it ends by itself (C-109)
export async function temporaryLogin(password: string) {
  return {
    password_hash: await hashPassword(password),
    must_change_password: true,
    temporary_password_expires_at: new Date(Date.now() + TEMPORARY_PASSWORD_MS),
  };
}

export const temporaryPasswordEnded = (u: { must_change_password: boolean; temporary_password_expires_at: Date | string | null }) =>
  u.must_change_password && u.temporary_password_expires_at !== null && new Date(u.temporary_password_expires_at) <= new Date();

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
