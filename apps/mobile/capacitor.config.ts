import type { CapacitorConfig } from '@capacitor/cli';

// The mobile app is a native shell around the live website. All screens and data come from the
// website, so a new release of the website reaches every phone without a new APK.
// The address is fixed when the app is built: COSMO_APP_URL=https://cosmo.example pnpm run apk
function appUrl(): URL {
  const value = process.env.COSMO_APP_URL;
  if (!value) throw new Error('Set COSMO_APP_URL to the address of the website, for example https://cosmo.example');
  const url = new URL(value);
  const isLocalNetwork = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
  // Passwords must not travel without encryption, except while testing on a local network
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalNetwork)) {
    throw new Error('COSMO_APP_URL must start with https:// (http:// is allowed only for a local network address)');
  }
  return url;
}

const url = appUrl();

const config: CapacitorConfig = {
  appId: 'app.cosmo.wholesale',
  appName: 'Cosmo',
  webDir: 'www',
  server: {
    url: url.origin,
    cleartext: url.protocol === 'http:',
    errorPath: 'error.html',
  },
};

export default config;
