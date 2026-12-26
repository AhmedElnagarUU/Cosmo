import qrcode from 'qrcode-terminal';
import { config } from '../core/config';

export function requirePlatformKey(): Buffer {
  if (config.platformKey) return config.platformKey;
  console.error('Set PLATFORM_KEY first, the same one the API uses. Make one with: openssl rand -base64 32');
  process.exit(1);
}

// Shown once. Nothing here is stored in readable form.
export function printPlatformLogin(r: { email: string; temporaryPassword: string; secret: string; uri: string }) {
  console.log(`Login page:   ${config.webOrigin}/ar/platform/login`);
  console.log(`Email:        ${r.email}`);
  console.log(`Temporary password (shown once, must be changed at first login): ${r.temporaryPassword}`);
  console.log('');
  console.log('Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password...):');
  qrcode.generate(r.uri, { small: true }, (code) => console.log(code));
  console.log(`Or type this key in the app: ${r.secret.match(/.{1,4}/g)!.join(' ')}`);
  console.log('Clear this screen when you are done.');
}
