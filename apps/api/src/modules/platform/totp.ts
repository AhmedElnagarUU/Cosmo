import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Six-digit codes of authenticator apps (RFC 6238: SHA-1, 30 seconds), and the encryption of their secret.

const STEP_SECONDS = 30;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const stepAt = (at: Date) => Math.floor(at.getTime() / 1000 / STEP_SECONDS);

export function codeForStep(secret: Buffer, step: number, digits = 6): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const number = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** digits).padStart(digits, '0');
}

// Returns the step the code belongs to, or null. One step before and after is accepted, for a phone clock
// that is a little off. Steps up to lastStep were used already and are refused.
export function matchCode(secret: Buffer, code: string, at: Date, lastStep: number): number | null {
  const now = stepAt(at);
  let match: number | null = null;
  for (const step of [now - 1, now, now + 1]) {
    const same = code.length === 6 && timingSafeEqual(Buffer.from(codeForStep(secret, step)), Buffer.from(code));
    if (same && step > lastStep) match = step;
  }
  return match;
}

export const newTotpSecret = () => randomBytes(20);

export function base32(bytes: Buffer): string {
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? []).map((chunk) => BASE32[parseInt(chunk.padEnd(5, '0'), 2)]).join('');
}

export function otpauthUri(email: string, secret: Buffer): string {
  return `otpauth://totp/Cosmo:${encodeURIComponent(email)}?secret=${base32(secret)}&issuer=Cosmo&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}

// AES-256-GCM. The admin id is part of the check, so an encrypted secret cannot be moved to another admin's row.
export function encryptSecret(key: Buffer, adminId: string, secret: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(adminId));
  const data = Buffer.concat([cipher.update(secret), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decryptSecret(key: Buffer, adminId: string, stored: string): Buffer {
  const [version, iv, tag, data] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unknown format of the stored authenticator secret');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(adminId)).setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
}
