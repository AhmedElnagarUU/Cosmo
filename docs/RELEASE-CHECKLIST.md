# Release checklist

Nothing has been released yet. Do part 1 once, before the pilot. Do part 2 for every release. A box is ticked only after someone has checked it.

## Decide first

| Question | Status |
|---|---|
| Where are the website, the API, and the database hosted? | **OPEN:** which company. The Docker files for one server are ready: [deploy](../deploy/README.md) |
| Which storage for photos: Cloudflare R2 (C-104), or another S3 service? The code supports both | R2 is confirmed. Another service needs a new decision |
| Who approves a release? | **ASSUMED:** the project owner, after trying it on staging |
| What makes the pilot a success? | **ASSUMED:** see [PRD](PRD.md#goals-of-the-pilot) |

## Part 1 — Before the pilot

### Product

- [ ] The project owner has tried every flow on a phone and approved it
- [x] The nightly totals check is built (C-88)
- [ ] `ALERT_URL` is set, so somebody hears about a mistake it finds
- [ ] The server has no AI key, or AI is tested on real lists and on invoices from at least three suppliers (O-12), with the model (A-32) chosen
- [ ] The server has no speech key, or ordering by voice is tried with real recordings of pharmacists on an iPhone and an Android phone (A-42, O-12), and the price is checked on the official page

### Servers

- [ ] Staging and production are separate: database, photo bucket, and keys
- [ ] HTTPS works on the website
- [ ] The API is behind exactly one proxy. The code trusts one (`trust proxy` in `apps/api/src/app.ts`), and login limits depend on it
- [ ] Only one copy of the API runs, or the background jobs are checked to be safe with more. Each copy starts its own timers
- [ ] `GET /health` on the API is watched. It answers only when the database answers too
- [ ] Someone is told when the API stops or logs an error

### Database

- [ ] PostgreSQL 16
- [ ] Roles `cosmo_owner` and `cosmo_app` exist, with new strong passwords. Never the ones in `apps/api/db-init/01-roles.sql`
- [ ] The app connects as `cosmo_app`, which is not an administrator, so row level security applies
- [ ] A daily full backup is kept for 30 days, and any minute of the last 7 days can be restored
- [ ] Backups are kept in a different place from the database
- [ ] A restore was tested on a separate server, with `deploy/test-restore.sh`. Date: ____

### Settings

| Setting | Where | Value |
|---|---|---|
| `DATABASE_URL` | API | As `cosmo_app` |
| `MIGRATION_DATABASE_URL` | Migrations only | As `cosmo_owner` |
| `WEB_ORIGIN` | API | The website's address. Changes from any other address are refused |
| `COOKIE_SECURE` | API | `true` |
| `PORT` | API | 4000 if empty |
| `PLATFORM_KEY` | API | From `openssl rand -base64 32`. Keep a safe copy |
| `STORAGE_DRIVER` | API | `r2` or `s3`, never `local`. Its keys: [Product images](workflows/14-product-images.md) |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | API | Only when AI is used |
| `ELEVENLABS_API_KEY` | API | Only for ordering by voice (C-121). It also needs `ANTHROPIC_API_KEY` |
| `ALERT_URL` | API | Optional. A short text goes here when the nightly totals check finds a mistake (C-88) |
| `CHROMIUM_PATH` | API | Where Chromium is on the server. The Docker image has it. It makes the PDF of an invoice (C-115). Try one after the release |
| `API_URL` | Website, **when building** and when running | The API's address |

- [ ] No real key is in Git
- [ ] The photo keys can write to one bucket only

### Privacy and people

- [ ] A lawyer has checked the duties under Law 151 of 2020, including where the server may be
- [ ] A lawyer has checked the rules for expired medicine (A-39)
- [ ] The platform admin exists and can log in ([how](workflows/13-platform-admin-panel.md#setting-it-up-on-the-server))
- [ ] The pilot wholesaler has: working hours, employees, products, opening stock, and customers with their old debts (C-112)
- [ ] The wholesaler knows whom to call when something goes wrong

## Part 2 — Every release

### Before

- [ ] The checks on GitHub are green for this exact version
- [ ] New settings are on the server
- [ ] New migrations were read by a person. Do they delete or lock anything? Does the old version still work with them?
- [ ] It ran on staging, and the project owner approved
- [ ] It is a quiet hour for the warehouse, not the middle of a delivery day

### Release

With the Docker files, `deploy/release.sh` does these three steps.

1. Make a backup, and write down its time.
2. Run the migrations: `pnpm db:migrate`.
3. Put the API online, then the website.

### After

- [ ] `GET /health` answers
- [ ] Log in as an owner and as a pharmacy
- [ ] In a test wholesaler: place an order, accept it, and cancel it. Stock is the same as before
- [ ] A product photo opens
- [ ] No new errors in the log for 30 minutes

## If something goes wrong

There are no "undo" migrations. Each one runs completely or not at all.

| Problem | Do this |
|---|---|
| The new version has a mistake, the data is right | Put the previous version online. This works only if it still fits the new tables, so check that before the release |
| A migration failed | Nothing of that file was saved. Keep the old version online and correct the file |
| Data is wrong | Stop the API first. Then decide between a correcting migration and a restore. A restore loses everything after its time |
| One wholesaler has a problem | Stop only that wholesaler from the [platform panel](workflows/13-platform-admin-panel.md#what-stopping-does) |

Afterwards, write a test that fails because of the mistake, then correct it.
