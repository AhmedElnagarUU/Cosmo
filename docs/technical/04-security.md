# Security

This document explains how the app protects its data: who can log in, what each person can see and do, and how one wholesaler is kept apart from another. What was found when the code was checked against the OWASP Top 10 is in the [OWASP review](05-owasp-review.md).

Labels such as (C-52) point to [Decisions](../02-decisions.md).

## What we protect, and from what

| What could go wrong | How the plan stops it |
|---|---|
| A wholesaler sees another wholesaler's data | Every query filters by the user's wholesaler, and PostgreSQL row level security blocks it a second time |
| A customer sees another customer's orders or invoices | Customer requests always filter by the logged-in customer |
| An employee does something their role does not allow | Every route checks the role table (C-64) |
| Someone changes a price or total on their phone | The backend calculates every number itself ([API design](02-api-design.md)) |
| Someone guesses a password | Slow password hashing, and login attempts are limited |
| A stolen phone stays logged in | Sessions can be ended at once, for example when the owner deactivates the employee |
| Someone hides what they did | The activity log cannot be changed or deleted, even by the app |
| Data is lost | Daily backups, with a restore that is tested |
| A bug shows wrong stock or money | Database checks refuse negative stock and over-payment. A nightly totals check warns the developer (C-88) |

## 1. Logging in

### Passwords

- A password must be strong (C-108). The page shows the rules and marks each one while the person types. The backend checks them again, because only it knows the phone number. The rules and the list of common words are in `packages/shared/src/password.ts`.
- It is stored only as a **hash** made with **argon2id**. A hash is a one-way scramble: the app can check a password against it, but nobody can turn it back into the password. argon2id is deliberately slow, so guessing many passwords takes too long.
- First passwords and reset passwords are random and temporary. The person must change them at the next login (C-29, C-48, C-87), and they end by themselves (C-109).
- Changing a password ends all other sessions of that person.

### Too many wrong passwords

```mermaid
flowchart TD
    A[Login attempt] --> B{Password correct?}
    B -- Yes --> C[Logged in<br/>failed count resets]
    B -- No --> D[Failed count plus one]
    D --> E{5 failures in<br/>15 minutes?}
    E -- No --> F[Show: phone or password is wrong]
    E -- Yes --> G[Block this phone for 15 minutes<br/>and alert the owner.<br/>Show the same message]
```

- The message never says whether the phone number or the password was wrong, or that the account is locked. It always adds that login stops for 15 minutes after 5 wrong tries. This stops people from finding out which phone numbers have accounts.
- There is also a limit per internet address, so one computer cannot try many phone numbers.

### Sessions

After login, the backend creates a **session**: a long random code stored in the `sessions` table, and sent to the browser in a cookie.

| Cookie setting | What it does |
|---|---|
| HttpOnly | JavaScript in the page cannot read the cookie, so a script injected by an attacker cannot steal it |
| Secure | The cookie is sent only over HTTPS |
| SameSite=Lax | The cookie is not sent when another website tries to submit a form to our app |

**Why sessions in the database, and not tokens such as JWT?** A session in the database can be ended at once. When the owner deactivates an employee or a customer, their sessions are deleted, and the next request fails (OWN-01, OWN-05). A token keeps working until it expires. This is assumption C-90.

How long a session lasts without use:

| Who | Ends after | Why |
|---|---|---|
| Customer | 30 days | A pharmacy uses its own phone, and logging in often is annoying |
| Employee | 12 hours, and never more than 7 days after login (C-110) | Covers one working day. Shared warehouse devices are common. A stolen session ends by itself |
| Platform administrator | 1 hour, and never more than 12 hours after login. A second factor is needed | This account can create and stop wholesalers. See section 9 |

This is assumption C-91. Each use extends the session in the database and the cookie in the browser.

### Forgotten passwords

- **Customer:** taps "forgot password". The owner or a sales employee sets a temporary password and sends it by WhatsApp to the phone number on file (C-87).
- **Employee:** the owner sets a temporary password (OWN-01).
- **Owner:** the platform team sets a temporary password after calling the owner to check who they are (C-87).

### Planned for later: reset by SMS code (C-92)

Not built in the first version. The design keeps room for it, so adding it later changes nothing that already exists:

| Part | What is added later |
|---|---|
| Notifications | A new channel `sms` in `notification_deliveries` (C-46) |
| Database | A `login_codes` table: user, hash of the code, expiry, tries |
| API | `POST /auth/reset-code` sends a code. `POST /auth/reset-with-code` checks it and sets the new password |
| Rules | 6 digits, expires after 10 minutes, at most 5 tries per code, at most 3 codes per hour per phone, the same answer whether the phone exists or not |

The employee reset stays as a backup for customers who changed their phone number.

## 2. Keeping wholesalers apart (C-52)

There are two locks. If one fails because of a bug, the other still holds.

```mermaid
flowchart TD
    R[Request] --> S[Session gives the wholesaler_id]
    S --> L1[Lock 1: the code adds<br/>WHERE wholesaler_id = theirs<br/>to every query]
    S --> T[Begin transaction and tell PostgreSQL<br/>the current wholesaler_id]
    T --> L2[Lock 2: row level security in PostgreSQL<br/>hides every row of other wholesalers]
    L1 --> Q[Query]
    L2 --> Q
    Q --> A[Only this wholesaler's rows]
```

- The `wholesaler_id` comes only from the session, never from the request.
- The database user that the app uses is **not** an administrator, so it cannot switch row level security off.
- A row of another wholesaler always answers **404 Not found**, never 403. So nobody can learn that the row exists.
- Automatic tests try to read and change data of a second wholesaler on every request, and must always fail.

## 3. Roles and permissions (C-64)

Two checks run on every request:

| Check | Question | Example |
|---|---|---|
| Role check | Does one of the user's roles allow this request? | A delivery person cannot call "change price" |
| Data check | Is this particular row theirs to see? | A delivery person sees only their own trips. A customer sees only their own orders |

- The role table lives in one file in `core/permissions`, copied from the table in the [User stories](../user-stories/README.md). Every route names the permission it needs.
- The frontend hides buttons a person cannot use, but this is only for comfort. The backend check is the real one.
- A person with several roles (C-31) has the permissions of all of them together.
- Owner-only actions, such as price changes, credit changes, and settings, check for the owner role by name.

## 4. Requests and input

| Risk | Protection |
|---|---|
| Wrong or harmful input | Every request body is checked against its Zod rule. Unknown fields are removed |
| SQL injection: input that is run as part of a database command | All queries use parameters through Kysely. Input is never glued into SQL text |
| Script injection (XSS): input shown on a page runs as code | React escapes all text by default. Raw HTML is never inserted. A Content Security Policy header (`apps/web/next.config.ts`) blocks scripts from other sites, and no other website can show our pages inside its own |
| Forged requests from another website (CSRF) | SameSite cookies, and every request that changes something must come from our own website address |
| Too many requests | 600 a minute for each person. Login: 30 in 15 minutes for each internet address. Changing a password: 10 in 15 minutes for each person. Very long lists are refused before they are checked |
| Large uploads | Only product images are uploaded. Maximum 10 MB, only JPEG, PNG, or WebP. The image is re-saved by the backend, which removes anything hidden in the file. Files are stored in Cloudflare R2 under random names; the R2 key can write to one bucket only and lives in the server settings, never in Git ([Product images](../workflows/14-product-images.md)) |

## 5. Protecting stored data

| What | How |
|---|---|
| Traffic | HTTPS only, with HSTS so browsers never fall back to plain HTTP |
| Passwords | argon2id hashes only |
| Secrets, such as the database password and `PLATFORM_KEY` | Environment variables on the server. Never in the repository |
| Authenticator keys of platform admins | AES-256-GCM, with `PLATFORM_KEY`. A copy of the database alone cannot make codes |
| Activity log | The app's database user can add and read rows, but cannot change or delete them (C-30) |
| Money and stock | Database checks refuse negative stock, over-payment, and quantity increases (C-38) |
| Logs for the developer | Never contain passwords, session codes, or full phone numbers. Phone numbers are shown as `010****5678`. Wrong logins, refused requests, and reached limits are one line of JSON each, with `"security"` |

## 6. Backups

- A full backup of the database every day, kept for 30 days.
- Continuous backup of every change, so the database can be restored to any minute of the last 7 days.
- Backups are stored in a different place from the database.
- A restore is tested once a month on a separate server. A backup that was never restored is not trusted.

## 7. Personal data

The app stores personal data of customers and employees: names, phone numbers, and addresses. Egypt has a personal data protection law (Law 151 of 2020).

- Each wholesaler owns its customers' data. Other wholesalers cannot see it.
- We store only what the app needs. There are no national ID numbers or other sensitive fields.
- Before the pilot, the legal duties should be checked with a lawyer, for example where the server may be located and what the wholesaler must tell customers.

## 8. Keeping the code safe

- Every pull request runs the automatic checks, including the tests that try to read another wholesaler's data.
- Dependencies are checked for known security problems every week (`.github/workflows/audit.yml`), and GitHub suggests updates (`.github/dependabot.yml`).
- No one pushes directly to the main branch. Every change is reviewed.

## 9. The platform admin panel (C-98, C-99)

This account can stop every business on the platform, so it is kept apart from everything else.

| Part | How it is protected |
|---|---|
| Login | Email, password (argon2id), and a 6-digit code from an authenticator app (RFC 6238). A code works once, also when two requests arrive together |
| Wrong details | One message for a wrong email, password, or code, and for a locked account. An unknown email takes as long as a wrong password |
| Guessing | 5 failures lock the account for 15 minutes. There is also a limit per internet address |
| Cookie | Its own cookie, `cosmo_platform`: HttpOnly, SameSite=Strict, Secure, and sent only to `/api/v1/platform` |
| Session | Ends after 1 hour without use, and 12 hours after login in any case. Changing the password ends the others |
| No mixing | A wholesaler's session is refused on the panel, and the panel's session is refused everywhere else |
| Off by default | Without `PLATFORM_KEY`, every path answers 404 |
| New admins | Only by a command on the server. The app's database user cannot add an admin or change an authenticator key |

**In the database.** `platform_admins`, `platform_sessions`, and `platform_activity` are visible only in a transaction that sets `app.platform` to `on`. One function does that, `withPlatform`, and only the platform module uses it. The same setting is needed to add a wholesaler or change `is_active`, so a bug in the code of wholesalers cannot do it. The setting opens two tables of wholesalers, for reading only: `customers` and `products` (C-105). Everything else stays closed, and prices are left out by the code of the panel. Counts are read with the normal tenant setting, one wholesaler at a time.

**Row level security and the owner of the tables.** The three platform tables use FORCE, so even the scripts must use `withPlatform`. `wholesalers` does not use FORCE: the owner of the tables is used only for migrations and scripts, and with FORCE a later migration that updates `wholesalers` could change nothing without an error.

**Known limits.** Someone who knows the admin's email can keep locking the login. The reset command unlocks it. Nobody is alerted when that happens; it is written to the panel's log.

## Decisions from this document

| ID | Decision |
|---|---|
| C-89 | The tools in the [Project structure](03-project-structure.md) |
| C-90 | Sessions stored in the database, in an HttpOnly cookie, not JWT tokens |
| C-91 | Session lengths: customers 30 days, employees 12 hours, platform administrators 1 hour with a second factor |
| C-108 to C-110 | Strong passwords, the end of temporary passwords, and the longest session of an employee |
| C-92 | SMS reset codes are planned for later |
| C-98 | The platform panel has its own login with a second factor |
| C-99, C-105 | The platform panel shows counts, and names of pharmacies and products. Never prices, money, stock, orders, or invoices |

## Database change

Security adds one table to area 1 of the [Database design](01-database-design.md), **sessions**, and three columns to **users**: `failed_logins`, `locked_until`, and `temporary_password_expires_at`. All are already shown there.
