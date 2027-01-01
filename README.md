# Cosmo — B2B Wholesale Platform

A platform for small and medium wholesalers in Egypt who sell pharmaceutical and cosmetics products to pharmacies and retail stores.

**Current stage:** every flow is built and tested, waiting for the project owner to try it. Next is the pilot with one wholesaler. Documents are in `docs/`. Code is in `apps/` and `packages/`.

## Where to start reading

| Document | What it answers |
|---|---|
| [PRD](docs/PRD.md) | What are we building, for whom, and why? |
| [SRS](docs/SRS.md) | What must the system do? An index to the rules, stories, and technical design of each flow |
| [Test plan](docs/TEST-PLAN.md) | How do we know that it works? |
| [Release checklist](docs/RELEASE-CHECKLIST.md) | Is it ready for real users? |
| [Deploy](deploy/README.md) | How do we put it on a server? |
| [Decisions](docs/02-decisions.md) | What is confirmed, what is assumed, what is still open? |
| [Decision journal](docs/03-decision-journal.md) | Why does the product work this way? |

Rules for AI agents are in [CLAUDE.md](CLAUDE.md). Old plans are in [the archive](docs/archive/README.md).

## Diagrams

All diagrams are written in Mermaid. GitHub shows them as pictures automatically when you open a file. You can also paste any diagram into [mermaid.live](https://mermaid.live) to edit it.

## The three labels

Every rule in these documents carries one of three labels:

- **CONFIRMED** — decided by the project owner.
- **ASSUMED** — a default chosen so planning can continue. It is not final until the project owner confirms it.
- **OPEN** — not decided, and no default is safe to pick.

The full list is in [Decisions](docs/02-decisions.md).

## Running the app on your computer

You need Node.js 22, pnpm, and Docker.

```bash
pnpm install
docker compose up -d                      # starts PostgreSQL
cp apps/api/.env.example apps/api/.env
pnpm db:migrate                           # creates the tables

# Create a wholesaler and its owner. The temporary password is printed once.
pnpm --filter @cosmo/api platform:create-wholesaler \
  --name "Demo Pharma" --login-code demo-pharma --owner-name "Ahmed" --owner-phone 01012345678

pnpm dev                                  # backend on port 4000, website on port 3000
```

AI help is optional and set in `apps/api/.env`: `ANTHROPIC_API_KEY` for photos and unclear names (C-95). Ordering by voice needs `ELEVENLABS_API_KEY` as well (C-121). Without the keys everything else works.

Then open `http://localhost:3000/ar/login/demo-pharma` and log in with the owner phone and the temporary password.

Other commands:

| Command | What it does |
|---|---|
| `pnpm check` | Runs every check: types, tests, build, and the app in a real browser. Use it after a change. See [Testing](docs/TEST-PLAN.md) |
| `pnpm test` | Runs the quick tests. The backend tests need the database from `docker compose` |
| `pnpm e2e` | Builds the app and clicks through it in a real browser |
| `pnpm typecheck` | Checks types in every part |
| `pnpm build` | Builds the backend and the website |
| `pnpm --filter @cosmo/api demo:seed` | Creates the demo wholesaler "Al Nour Pharma" with products, photos, customers, and orders. Every password is `Demo12345`. Add `--barcodes` to only give the products of an older demo a barcode |
| `pnpm --filter @cosmo/api platform:reset-owner-password --login-code demo-pharma --owner-phone 01012345678` | Sets a new temporary owner password (C-87) |

## The platform admin panel

A private page for the person who runs the whole platform: add, stop, and help wholesalers. It is off until you set it up:

```bash
openssl rand -base64 32                   # put the result in apps/api/.env as PLATFORM_KEY, then restart the API
pnpm --filter @cosmo/api platform:create-admin --email you@example.com --name "Your name"
```

Scan the QR code with an authenticator app, then open `http://localhost:3000/ar/platform/login`.
Lost phone or password: `pnpm --filter @cosmo/api platform:reset-admin --email you@example.com`.
More in [Platform admin panel](docs/workflows/13-platform-admin-panel.md).

## Installing Cosmo on a phone

Cosmo is a PWA (Progressive Web App): a phone can install it from the browser, without an app store.
The website must be online with HTTPS first. On the server, set `WEB_ORIGIN` to its address and `COOKIE_SECURE=true`.

| Phone | Steps |
|---|---|
| iPhone | Open the website in Safari, tap Share, then **Add to Home Screen** |
| Android | Open the website in Chrome, tap the menu (⋮), then **Install app** or **Add to Home screen** |

The name, colors, and icons are in `apps/web/app/manifest.ts`, `apps/web/public`, and `apps/web/app/apple-icon.png`.

Product photos are saved in `apps/api/uploads` on your computer. In staging and production they go to Cloudflare R2: see [Product images](docs/workflows/14-product-images.md) for the settings.

## Code layout

| Folder | What is inside |
|---|---|
| `apps/api` | Express backend: `src/core` (login, permissions, errors, activity), `src/modules` (one folder per business area), `migrations` (SQL) |
| `apps/web` | Next.js website: `app/[locale]` (pages in Arabic and English), `components`, `lib/api.ts`, `messages` |
| `packages/shared` | Input rules, boxes, error codes, phone and working-hours helpers used by both sides |

See [Project structure](docs/technical/03-project-structure.md) for the reasons behind this layout.
