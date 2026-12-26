# Testing

How to know, after any change, that the app still works.

## The short version

Start the database, then run one command from the main folder:

```bash
docker compose up -d
pnpm check
```

It takes a few minutes. If it ends without an error, the change did not break anything the tests know about. GitHub runs the same checks after every push, except when only documents changed: open the **Actions** tab. A green mark means everything passed.

Before the first run of the browser tests on a new computer: `pnpm --filter @cosmo/e2e exec playwright install chromium`.

## The commands

| Command | What it checks |
|---|---|
| `pnpm typecheck` | Mistakes in types, in every part |
| `pnpm test` | Rules, server, and website code |
| `pnpm e2e` | The whole app in a real browser on a phone screen. Ports 3000 and 4000 must be free, so stop `pnpm dev` first |
| `pnpm check` | All of the above |

The tests use only the database `cosmo_test` and empty it at every start. They refuse a database without "test" in its name, so real data is never touched. `pnpm test` and `pnpm e2e` share that database: do not run them at the same moment.

## The tests that protect the whole app

These do not check one feature. They look at everything, and they find new requests, pages, tables, and texts by themselves.

| File | It fails when |
|---|---|
| `apps/api/tests/permissions.test.ts` | A role can send a request it should not, or a new request is not in the table of permissions (C-64) |
| `apps/api/tests/isolation.test.ts` | One wholesaler can open or change another one's data (C-52), or strange input breaks the server |
| `apps/api/tests/database-rules.test.ts` | A new table forgets the protection between wholesalers, or history can be changed (C-09) |
| `apps/api/tests/books.test.ts` | Stock, orders, invoices, and payments stop adding up after a long day of random work |
| `apps/web/tests/messages.test.ts` | A text is missing in Arabic or English |
| `apps/e2e/tests/pages.spec.ts` | A page does not open, shows an error, or is too wide for a small phone |
| `apps/e2e/tests/order-day.spec.ts` | An order cannot go from the cart to a paid invoice |

The other files test one feature each, for example `returns.test.ts`.

## When a test fails

1. Read the name of the test. It says the rule that is broken, often with its decision ID.
2. If the change was not meant to touch that rule, the change has a mistake. Correct the code, not the test.
3. If the rule itself changed, change the test and the [decision](../02-decisions.md) together.

A failed browser test keeps a picture: open it with `pnpm --filter @cosmo/e2e exec playwright show-report`. On GitHub, download **browser-test-report** from the failed run.

A failure in `books.test.ts` gives a step and a seed. The same seed repeats the same day:

```bash
BOOKS_SEED=99 pnpm --filter @cosmo/api test books
BOOKS_SEED=7 BOOKS_STEPS=1200 pnpm --filter @cosmo/api test books   # a longer search, with another day
```

## When you add something

| You add | Also do this |
|---|---|
| A request to the server | Add its line to the table in `permissions.test.ts`. If it needs a body, add one to `BODY` in `isolation.test.ts` |
| A table | Give it `wholesaler_id` and row level security in the migration. The test says if you forget |
| A page for one document, such as `/things/[id]` | Add where to find an id to `ID_FROM` in `pages.spec.ts` |
| A text | Write it in both `ar.json` and `en.json` |
| A correction of a mistake | First write a test that fails because of the mistake, then correct it |

`newWorld()` in `apps/api/tests/world.ts` gives a new test a wholesaler with a person for every role. `steps()` moves an order through its day.
