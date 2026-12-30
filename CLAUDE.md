# Cosmo

B2B wholesale platform for pharmaceutical and cosmetics wholesalers in Egypt. Pharmacies order; the wholesaler runs stock, preparation, delivery, invoices, payments, and returns. Arabic and English, phone first.

## Find what to read

Start at [docs/SRS.md](docs/SRS.md). It has one row per flow. Read only the files in the row for your task, never the whole `docs/` folder.

| Question | File |
|---|---|
| What are we building, for whom, what is out of scope, what state is it in? | `docs/PRD.md` |
| What exactly must the system do? | `docs/SRS.md`, then the row for the flow |
| What does an ID such as C-24 mean? | Search for it in `docs/02-decisions.md`. Do not read the whole file |
| How is it tested, and what do I update when I add something? | `docs/TEST-PLAN.md` |
| Is it ready to go live? | `docs/RELEASE-CHECKLIST.md` |
| Why was it decided this way? | Search in `docs/03-decision-journal.md`, only when the reason matters |

Do not read `docs/archive/` or `storytalent.md` unless asked.

## What is strict and what is your choice

- **Business rules are strict.** Follow the decisions (C-…) and workflows exactly. If a rule is missing, unclear, or two documents disagree, ask. Do not guess.
- **Items marked ASSUMED (A-…) or OPEN (O-…) are not final.** Say so when your work depends on one.
- **Code structure and screen design are your choice**, within the patterns already in the code.
- **The code is the truth for details** such as columns and request fields. If a document disagrees with the code, report it.

Technical rules that are never your choice:

- Every table of a wholesaler has `wholesaler_id` and row level security (C-52).
- Stock changes only through recorded movements, in `apps/api/src/modules/stock` (C-09).
- Money is never a float. Use the helpers in `packages/shared`.
- The backend calculates every price and total. It never trusts the client.
- Pressing a button twice never counts twice.
- Migrations already applied are never changed. Add a new numbered file.
- Every text exists in both `ar.json` and `en.json`.

## Code

| Folder | Inside |
|---|---|
| `apps/api` | Express backend. `src/core`, `src/modules` (one per business area), `src/jobs`, `migrations` |
| `apps/web` | Next.js. `app/[locale]`, `components`, `lib`, `messages` |
| `apps/e2e` | Playwright tests |
| `packages/shared` | Input rules, statuses, error codes, money helpers |

## Commands

```bash
docker compose up -d     # PostgreSQL, needed by the tests
pnpm dev                 # API on 4000, website on 3000
pnpm typecheck
pnpm test                # not at the same time as pnpm e2e: they share a database
pnpm check               # everything, including the browser tests
```

## Writing documents

- Write each rule in full in one place: the decision or the workflow. Everywhere else, give only its ID.
- When a rule changes, change the decision, the workflow, and the test together.
- A new feature gets a decision, its stories, one workflow file, and a row in `docs/SRS.md`. Do not make a separate plan file that repeats them.
- Use simple English and short sentences.
