# Sub-plan 13 — Platform admin panel

## Goal

The person who owns Cosmo can add, stop, and help wholesalers from a private page on the website. Before this, it needed commands on the server.

This panel is **not** for the owner of a wholesale business. It belongs to the person who runs the whole platform.

**CONFIRMED by the project owner. Status: BUILT and tested. Waiting for the project owner to try it.**

## What a person can do at the end

- Log in at `/ar/platform/login` with an email, a password, and a 6-digit code from an authenticator app.
- See all wholesalers, search by name or login code, and filter all, active, or stopped. 20 per page.
- Add a wholesaler, then copy the login link and the owner's first password, or send them by WhatsApp. The password is shown once.
- Stop a wholesaler, or turn it on again. The screen first says what will happen.
- Set a new temporary password for an owner who forgot theirs (C-87).
- See simple numbers for each wholesaler: customers, employees, orders this month, last activity.
- See the pharmacies and the products of one or all wholesalers, to look at only, and offer product suggestions ([Product suggestions](15-product-suggestions.md)).
- See a log of what platform admins did.

## What the panel never shows (C-99)

Prices, money, stock, orders, and invoices. At first it showed counts only. The project owner then asked to see which pharmacies and products each wholesaler has (C-105), so it now shows their names too, to look at only. Selling prices stay hidden as well.

## How login works

```mermaid
flowchart TD
    A[Email, password, and code] --> B{Everything right,<br/>code not used before,<br/>account not locked?}
    B -- No --> C[One message for every case.<br/>5 failures: locked for 15 minutes]
    B -- Yes --> D{Temporary password?}
    D -- Yes --> E[Choose a new password]
    D -- No --> F[List of wholesalers]
    E --> F
```

| Rule | Value |
|---|---|
| Session ends without use | After 1 hour (C-91) |
| Session ends in any case | 12 hours after login |
| Changing the password | Ends the other sessions |
| Lost phone or forgotten password | A command on the server, see below |

A wholesaler's login never opens the panel, and the panel's login never opens a wholesaler. They use different tables, cookies, and code. See [Security](../technical/04-security.md), section 9.

## What stopping does

- Everyone of that wholesaler is logged out at once: owner, employees, and customers.
- Nobody can log in. They see "This warehouse is not available now", so they know that their password is not the problem (C-107).
- The nightly jobs skip it.
- All data is kept. Turning it on again lets people log in with the same passwords.

## What the numbers mean

| Number | How it is counted |
|---|---|
| Customers | Active customer accounts |
| Employees | Active employee accounts, the owner included |
| Orders this month | Orders placed since the 1st of this month in the wholesaler's time zone, in any status |
| Last activity | The last login or the last logged action of someone at the wholesaler. What the platform did does not count |

## Setting it up on the server

1. Make a key, and put it in the API's environment as `PLATFORM_KEY`. Keep a safe copy.
   ```bash
   openssl rand -base64 32
   ```
   Without this key the panel is off, and every request to it answers 404. A key in the wrong form stops the API at start with a clear message.
2. Run the migrations and restart the API.
3. Create the admin. The command prints a temporary password and a QR code, once. Scan the QR code with an authenticator app.
   ```bash
   pnpm --filter @cosmo/api platform:create-admin --email you@example.com --name "Your name"
   ```
4. Open `/ar/platform/login`, log in, and choose a new password.

Lost phone, forgotten password, or a changed `PLATFORM_KEY`: this makes a new password and a new QR code, and ends all sessions.

```bash
pnpm --filter @cosmo/api platform:reset-admin --email you@example.com
```

After a build, the same commands are `node dist/scripts/create-platform-admin.js` and `node dist/scripts/reset-platform-admin.js`.

## Login codes that cannot be used

Words that are, or may become, addresses of the website are reserved: `app`, `platform`, `api`, `login`, `admin`, `www`, and others. The list is in `packages/shared/src/platform.ts`. **ASSUMED**

## Backend changes

| Change | Where |
|---|---|
| Tables `platform_admins`, `platform_sessions`, `platform_activity`, and row level security on `wholesalers` | `apps/api/migrations/0009_platform_admin.sql` |
| `withPlatform`: the only way to use those tables and to write to `wholesalers` (C-98) | `apps/api/src/core/db.ts` |
| Codes and encryption of the authenticator key | `apps/api/src/modules/platform/totp.ts` |
| Login, sessions, admins | `apps/api/src/modules/platform/platform.auth.ts` |
| Wholesalers, totals, owner password, log. Adding a wholesaler is now all or nothing | `apps/api/src/modules/platform/platform.service.ts` |
| 11 requests under `/api/v1/platform` | `apps/api/src/modules/platform/platform.routes.ts` |
| Input rules and reserved login codes | `packages/shared/src/platform.ts` |
| Tests | `apps/api/tests/platform.test.ts` |

## Website changes

| Change | Where |
|---|---|
| Login, list, add, wholesaler, log, and account screens, Arabic and English | `apps/web/app/[locale]/platform` |
| Confirmation window, totals, page buttons | `apps/web/components/platform` |
| Texts | `platform` in `apps/web/messages/ar.json`, `en.json` |

Nothing in the normal app links to the panel, and search engines are told not to list it.

## Not included (future)

- Subscriptions and payments of wholesalers
- Managing platform admins on a screen. It stays a command on the server, so a stolen session cannot make a new admin
- Opening a wholesaler's workspace as support
- An alert when an admin account is locked

## Done when

- The project owner has logged in with their own phone, added a wholesaler, stopped it, and turned it on again, and approved.
