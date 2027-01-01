# OWASP Top 10 review

A check of the whole code against the **OWASP Top 10:2025**, the best-known list of security risks for websites, before the first release. Made on 2027-01-01, on version `22845a6`.

**Result:** the base is strong, and nobody could read another wholesaler's data. 14 problems were found. 13 are corrected in the code. 1 (number 2) also depends on how the servers are set up. **Before going live, do the list in [Still to do](#still-to-do).**

How it was checked: by reading the code of the API, the database rules, and the website settings; by sending attacks to the running app; and with `pnpm audit`. It is not a penetration test by an outside company, and there is no server yet to check.

## The ten risks

| OWASP risk | Before | Now |
|---|---|---|
| A01 Broken access control | One small hole (4) | Good |
| A02 Security misconfiguration | The website sent no security headers (3), and unsafe defaults (9, 14) | Good. The servers are still to be checked |
| A03 Software supply chain | Packages with known problems (7), and nobody was told (8) | Good. One package is left, with protection |
| A04 Cryptographic failures | Good: argon2id, AES-256-GCM, random session codes kept only as a hash | Good |
| A05 Injection | Good: no SQL made from input, no raw HTML, and formulas in exported sheets are made harmless | Good |
| A06 Insecure design | Credit could be given twice (1) | Good |
| A07 Authentication failures | Limits could be passed (2, 6) | Good, when the proxy is right |
| A08 Data integrity failures | Good: history cannot be changed, totals come from the backend | Good |
| A09 Logging and alerting | Attacks left no trace (10), and personal data could reach the log (11) | Good. Someone must still watch the log |
| A10 Mishandling of exceptional conditions | One person, or a database restart, could stop the server (5, 12, 13) | Good |

## What was found

"Proved" means that an attack worked on the old version. The tests are in `apps/api/tests/security.test.ts` and `apps/e2e/tests/security.spec.ts`.

| # | Level | Risk | Problem | Correction |
|---|---|---|---|---|
| 1 | **High** | A06 | A sales employee or stock manager could send the same line twice in one return. A delivery of 50 EGP gave 100 EGP of credit, and 5 boxes that do not exist entered the stock. Proved | A line can be in a return only once. The same for items refused at the door |
| 2 | **High** | A07 | When visitors reach the website without a proxy in front of it, they can send a false internet address and the login limit never stops them: 40 of 40 tries passed. Proved | `TRUST_PROXY` sets the number of proxies. With one proxy in front, try 31 is refused. **The servers must be set up as in the release checklist** |
| 3 | Medium | A02 | The website sent no Content Security Policy and could be shown inside another website (clickjacking). [Security](04-security.md) said that it was there. Proved | Headers in `apps/web/next.config.ts` |
| 4 | Low | A01 | A delivery person could read a trip of a colleague, by sending an old idempotency key with the id of that stop. The id is random and hard to guess. Proved | The owner of the trip is checked first |
| 5 | Medium | A10 | A stock manager could send a 4 MB import of bad rows. It stopped the server for about 3 seconds and used 550 MB, for all wholesalers. Measured | Very long lists are refused before they are checked |
| 6 | Medium | A07 | With a stolen session, the password could be guessed without a limit on "change password". Proved | 10 tries in 15 minutes for each person |
| 7 | Medium | A03 | 14 known problems in packages: `postcss`, `zod`, `minimatch`, and test tools | Updated. Two are left, and neither is open to users: see below |
| 8 | Medium | A03 | [Security](04-security.md) promises a weekly check of packages. There was none | `audit.yml` and `dependabot.yml` in `.github` |
| 9 | Medium | A02 | Without `COOKIE_SECURE=true`, the session cookie could travel without encryption | An `https` address always turns it on |
| 10 | Medium | A09 | Wrong logins, refused requests, and reached limits were not logged | One line of JSON for each, without a phone number or password |
| 11 | Medium | A09 | A database error could write a whole row to the log, with names, phones, and addresses | Only the code, the table, and the place in the code are written |
| 12 | Medium | A10 | A lost connection to the database could stop the API | It is logged, and a new connection is opened |
| 13 | Low | A10 | A broken address, `Referer`, or text encoding gave "server error" (500). Proved | A clear refusal (400, 403, 415) |
| 14 | Low | A02 | Smaller ones: no rule against shared caches for private answers; no general limit of requests; ended sessions were kept for ever; demo accounts with a public password could be made on a real server; the development database was open to the local network | All corrected. The general limit is 600 requests a minute for each person |

Packages that are left: **zod 3** (high) is protected by the correction of number 5, and is the only one ignored in `pnpm-workspace.yaml`. The move to zod 4 changes many input rules, so it is better after the release. **esbuild** (low) matters only for a development server on Windows.

## Still to do

### On the servers, before going live

- [ ] One proxy stands before the website, and it adds the real address of the visitor to `X-Forwarded-For`. If there are more, set `TRUST_PROXY`
- [ ] The API cannot be reached from the internet, only from the website
- [ ] Try it: send 40 wrong logins, each with another false `X-Forwarded-For`. The last ones must answer 429
- [ ] The connection to the database is encrypted when it is on another server: `?sslmode=verify-full` at the end of `DATABASE_URL`
- [ ] Someone gets a message when the log shows many lines with `"security"`
- [ ] The rest of the [release checklist](../RELEASE-CHECKLIST.md): keys, strong database passwords, and a tested restore

### Questions that were answered

The project owner asked to correct what can be corrected. All of this is done and tested.

| # | Question | Answer |
|---|---|---|
| 1 | Should easy passwords be refused? | Yes (C-108) |
| 2 | Should a temporary password end? | Yes (C-109) |
| 3 | Should an employee log in again after some time? | Yes (C-110). While doing this, one more problem was found: the browser forgot the login of an employee 12 hours after login, even in the middle of work, and not after 12 hours without use (C-91). Corrected |
| 4 | After 5 wrong passwords, a real phone number answered "too many attempts", and an unknown number did not. So a person could find out who has an account | Both now get the same message |
| 5 | Should supplier payments, office payments, and refunds be protected against being saved twice? | Yes, with the key of the [API design](02-api-design.md). If the amount was changed before the second try, the person is told what was saved |

**Accepted, and still OPEN:** someone who knows a phone number can lock its login for 15 minutes with 5 wrong tries. The owner gets an alert. Stopping this needs a second way to log in, such as SMS (C-92).

### Later

- Content Security Policy with a code for each page (nonce), instead of `'unsafe-inline'`. It is stronger, but every page must then be made on the server for each visit, which is slower on weak connections.
- zod 4.
- A penetration test by an outside company, when the pilot goes well.
