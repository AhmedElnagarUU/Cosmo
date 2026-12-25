# Cosmo on phones

There are two ways to install Cosmo. Both show the same live website, so a website release reaches every phone without a reinstall.

| Way | Works on | How people install it |
|---|---|---|
| Install from the browser (PWA) | iPhone and Android | iPhone: open the site in Safari, Share, **Add to Home Screen**. Android: open it in Chrome, menu, **Install app** |
| Android app (APK, built with Capacitor) | Android | Send the APK file, or publish on Google Play |

**The website must be on the internet with HTTPS first.** The app has no copy of the screens or data inside it.
On the server, set `WEB_ORIGIN` to exactly that address and `COOKIE_SECURE=true`, or login is refused.

## Build the APK on GitHub (nothing to install)

1. Merge this code into the default branch. GitHub shows the button only for workflows that are there.
2. Open **Actions → Android app → Run workflow** and enter the website address.
3. Download `cosmo-android` from the finished run, unzip it, and send the `.apk` to the phone.

### The release key

Without a key you get a test APK. A later test APK cannot update it: people must uninstall first. Before giving the app to customers, create a key once:

```bash
keytool -genkeypair -v -keystore cosmo.jks -alias cosmo -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 cosmo.jks
```

Add these repository secrets: `ANDROID_KEYSTORE_BASE64` (the output above), `ANDROID_KEYSTORE_PASSWORD`, and `ANDROID_KEY_ALIAS` (`cosmo`).
Keep a safe copy of `cosmo.jks`. If it is lost, installed apps can never be updated. Do not commit it.

## Build and test on your computer

You need Android Studio. To try the app before the website is hosted, put the phone on the same Wi-Fi and use your computer's address:

```bash
# in apps/api/.env:  WEB_ORIGIN=http://192.168.1.20:3000
pnpm dev
COSMO_APP_URL=http://192.168.1.20:3000 pnpm --filter @cosmo/mobile run apk
# result: apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

`http://` is accepted only for local network addresses.

## What the shell adds

| File | What it does |
|---|---|
| `capacitor.config.ts` | The website address, fixed when the app is built |
| `www/error.html` | The "no connection" screen |
| `MainActivity.java` | The back button, and saving the login cookie |
| `CosmoShellPlugin.java` | Printing and saving files, called from `apps/web/lib/native.ts` |
