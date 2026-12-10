# Cosmo — Case Study & Video Script

> A B2B wholesale platform for pharmaceutical and cosmetics wholesalers in Egypt.
> Pharmacies order online. The wholesaler runs stock, warehouse, delivery, invoices, payments, and returns in one app.

Everything below is based on this repository: the docs in `docs/`, the SQL migrations, the backend code, the tests, the CI config, and the git history. Where something is missing, it is marked **[ASK: …]**. All of these are listed at the end.

---

# Part 1 — Case Study

## At a glance

| | |
|---|---|
| **Role** | Solo full-stack developer (planning, database, backend, frontend, tests) **[ASK: confirm "solo", and see the AI question at the end]** |
| **Stack** | Next.js 15 + Tailwind + next-intl · Express 5 · TypeScript · PostgreSQL 16 · Kysely · Zod · Vitest · pnpm monorepo · GitHub Actions |
| **Timeline (from git)** | Planning 15–19 Nov 2026 → build 19–20 Nov → product import 7 Dec → AI features planned 8 Dec |
| **Size** | 39 commits · 10 build phases done · 8 SQL migrations · 110 automated tests (89 API tests on a real database + 21 shared unit tests) |
| **Languages** | Arabic (right-to-left) and English, built for phone screens |
| **Status** | Phases 1–10 built and tested. Waiting for the project owner to try them, then a pilot with one wholesaler. **Not deployed yet.** |

---

## 1. The problem

In Egypt, pharmacies and cosmetics stores buy from wholesalers **by phone and WhatsApp**. On the wholesaler's side, orders, stock, and money are tracked **on paper or in spreadsheets** (`docs/03-decision-journal.md`, J-01).

That causes real pain:

- **Overselling.** Two pharmacies call about the same last boxes. Both get a "yes". One of them gets let down.
- **Expiry.** Medicines have batches and expiry dates. If nobody tracks which batch ships first, old stock expires on the shelf.
- **Money nobody can trace.** A driver collects cash at the door. Was it handed over? Is the invoice paid? Who checked?
- **Returns.** Goods come back, sometimes at the door. Should stock go up? Should the customer get money back or credit?

**[ASK: Where did this problem come from? A real wholesaler you know, a client, or your own research? Any real numbers, for example how many orders a day, or how much stock expires?]**

---

## 2. Requirements gathering

I started with documents, not code. Over five days I wrote an overview, user stories per role, day-in-the-life journeys, workflow diagrams, and a decisions list. Every rule got a label: **CONFIRMED**, **ASSUMED**, or **OPEN**. By the time I wrote the first line of code, **92 decisions were confirmed** (`docs/02-decisions.md`, J-22).

> *Why?* Changing a document is cheaper than changing code. The labels made it clear what was still a guess.

**[ASK: Who is "the project owner" who confirms decisions in the docs? A real client, a family member's business, or you in that role?]**

### Functional requirements, by user

The app has three parties: the **wholesaler** (owner + employees), the **customer** (pharmacy or store), and the **supplier** (a record only, no login).

| User | What they can do |
|---|---|
| **Pharmacy (customer)** | Log in on a link like `/login/nour-pharma`, browse the catalog (sees "in stock", not exact quantities), mark products as **must have**, place orders (even at night, when the warehouse is closed), accept or refuse a change to the order, see invoices, statement, and returns |
| **Owner** | Everything: employees, prices, offers (discount or "buy 10 get 1"), working hours, credit per customer, settings, activity log, reports |
| **Sales** | Add customers and place orders for them |
| **Stock manager** | Accept or reject orders, reduce quantities with a reason, receive goods from suppliers (with batch and expiry), prepare orders and pick batches, stock corrections, supplier returns |
| **Delivery manager** | Group ready orders into trips and assign them to drivers; mark the signed delivery paper as received |
| **Driver (delivery)** | See the trip on the phone, reorder stops, mark each stop delivered or failed, record refused items and cash collected |
| **Accountant** | Confirm or reject payments the driver recorded, invoices, balances, supplier payments, refunds |

One employee can hold several roles. That fits small wholesalers, where one person often does three jobs.

### Non-functional requirements

| Need | How it is met |
|---|---|
| **Stock is always correct** | Database rules refuse negative stock and over-reservation. Every change is a ledger row |
| **Money is always correct** | Money is stored as `numeric(12,2)` and read as text, never as a floating-point number. The backend calculates every price and total itself |
| **Security** | Each wholesaler's data is separated in the code **and** by PostgreSQL row level security. Passwords hashed with argon2id. Sessions in the database, so deactivating someone logs them out at once |
| **Works on cheap phones, in Arabic** | Mobile-first screens, right-to-left layout, Arabic and English texts |
| **Low running cost** | No SMS, WhatsApp, or email service in version 1. Notifications are inside the app. One platform serves many wholesalers |
| **Performance** | Trigram index for product search in Arabic and English, by name, barcode, or active ingredient **[ASK: any measured numbers, for example catalog size or response times?]** |

### Out of scope — and why

I wrote down what I would **not** build (`docs/00-overview.md`):

| Not built | Why |
|---|---|
| Marketplace with many competing wholesalers | A different business with different risks. The wholesaler is the one with the problem and the one who pays |
| Supplier login / purchase orders | Suppliers keep working the way they do today. Staff record what actually arrived |
| Different prices per customer, credit limits | The owner decides case by case. Overdue invoices are shown, but nobody is blocked automatically |
| More than one warehouse, GPS tracking, route planning | Not needed for a small or medium wholesaler starting out |
| Egyptian e-invoicing, payment gateway | Invoices are internal documents. Payments are recorded by hand |
| SMS / WhatsApp / email | No outside service and no monthly cost at the start |
| Controlled medicines, product variants | Special legal records are out of scope. Each shade or size is its own product |

The rule I kept: **add a setting only where real wholesalers actually work differently.** There are only seven owner settings.

---

## 3. Architecture & system design

```mermaid
flowchart LR
    WEB[Next.js website<br/>Arabic + English] -- HTTP + session cookie --> API[Express API<br/>all business rules]
    API -- SQL in transactions --> DB[(PostgreSQL<br/>row level security)]
    SHARED[packages/shared<br/>Zod rules, roles, money] --- WEB
    SHARED --- API
```

### Decision 1 — Three stock numbers: on hand, reserved, available

- **On hand** — boxes physically on the shelf.
- **Reserved** — boxes promised to orders that have not left yet.
- **Available** — what a customer can still order. **Available = On hand − Reserved.**

**Stock is reserved the moment the order is placed**, before anyone accepts it. On hand only goes down when the goods leave on a trip.

Example from the docs: 100 boxes. Pharmacy A orders 70 → reserved 70, available 30. Pharmacy B tries 50 → refused, "only 30 available". The boxes stay "on hand" until the driver leaves.

*Alternative considered:* reserve at acceptance. Rejected, because two orders could both be placed for the same units while waiting (J-05).
*Trade-off:* stock is held while an order waits. So an order waiting more than **5 working hours** is reported to the owner — but **never cancelled automatically**, because cancelling a pharmacy's order hurts the relationship (J-07).

### Decision 2 — Preventing overselling when two pharmacies order at once

Reserving at order time only helps if two orders at the same moment cannot both "see" the same 10 boxes. Three layers protect this:

1. **One transaction.** Creating the order and reserving the stock happen together, or not at all.
2. **Row locks in a fixed order.** `reserveForOrder` locks each product's stock row (`SELECT … FOR UPDATE`) sorted by product ID. The second order waits for the first. Sorting means two orders with the same products never lock each other forever (a *deadlock*).
3. **The database itself refuses it.** `product_stock` has `CHECK (reserved <= on_hand_sellable)`. Even a bug in the code cannot oversell.

Plus an **idempotency key**: if a pharmacist taps "place order" twice on a slow connection, only one order is created.

### Decision 3 — Batches and expiry (which batch ships first)

- A product can track **batches**, each with a batch number and expiry date, entered when goods are received.
- **The reservation is for the product, not a batch.** The batch is chosen later, during preparation, by the person holding the box. This keeps ordering fast.
- During preparation the app **recommends FEFO** — *First Expired, First Out*: the batch that expires soonest. The stock manager can override.
- **Expired batches can't be picked** and stop counting as available (an hourly job marks them). Batches inside the "near expiry" window (6 months by default, owner setting) show a warning.
- A batch already promised to another prepared order is not offered twice.

### Decision 4 — Order lifecycle as a state machine

```mermaid
stateDiagram-v2
    [*] --> Placed: stock reserved
    Placed --> Accepted
    Placed --> Rejected: reason required
    Placed --> WaitingForCustomer: must-have reduced
    WaitingForCustomer --> Accepted: customer agrees
    Accepted --> Preparing
    Preparing --> WaitingForCustomer: must-have short on shelf
    Preparing --> Ready: batches picked
    Ready --> OutForDelivery: trip starts, on-hand goes down
    OutForDelivery --> Delivered
    OutForDelivery --> DeliveryFailed: reason required
    DeliveryFailed --> Ready: goods back, re-reserved
    Placed --> Cancelled
    Accepted --> Cancelled
    Preparing --> Cancelled
    Ready --> Cancelled
```

Your brief's simpler version (placed → reserved → prepared → out for delivery → delivered / returned) maps onto this. Two things I added after thinking about how pharmacies really order:

- **Reduce instead of reject.** If one product is short, the stock manager can reduce it (with a reason). They can never increase it.
- **"Must have" products.** The pharmacy marks the products the order is really about. If a must-have is reduced, the order waits for the customer to agree. Other changes just go ahead, and the customer is told (J-06).
- **Returns are separate.** There is no "partially delivered" status. Items refused at the door become a return, the same as goods returned later (J-13).

### Decision 5 — Why PostgreSQL, and why Next.js + Express

- **PostgreSQL:** stock and money need strict transactions, row locks, `CHECK` rules, and row level security. The data is highly relational: order → lines → picks → batches → invoice → payments → returns.
- **Kysely** (a type-checked SQL query builder) instead of a heavier ORM: it gives full control over locks and transactions.
- **Next.js + Express split:** the website only shows things and sends choices. **Every business rule lives in Express.** The backend never trusts the client: the app sends product IDs and quantities, and the backend calculates every price, discount, and total from the database (J-20).
- **One monorepo with a shared package:** the same Zod rule checks a form in the browser and the request on the server.

**[ASK: Was Next.js + Express your choice, or a requirement? The docs call it "agreed framework" (C-23). Did you consider Next.js API routes alone?]**

### Decision 6 — Many wholesalers, fully separated

One platform serves many wholesalers. Each has its own login link. This is cheaper than one install per client, but it makes **data separation the most important security rule**. So it is enforced twice:

1. Every query filters by the logged-in wholesaler.
2. PostgreSQL **row level security** on every table. Each transaction sets `app.wholesaler_id`. The app connects as a non-admin database user, so even a forgotten filter returns nothing from another wholesaler.

---

## 4. Data model

About 40 tables in 8 migrations. The core, in plain words:

```mermaid
erDiagram
    WHOLESALER ||--o{ CUSTOMER : has
    WHOLESALER ||--o{ PRODUCT : sells
    PRODUCT ||--|| PRODUCT_STOCK : "on hand / reserved"
    PRODUCT ||--o{ BATCH : "batch + expiry"
    PRODUCT ||--o{ STOCK_MOVEMENT : "ledger"
    SUPPLIER ||--o{ RECEIPT : delivers
    RECEIPT ||--o{ RECEIPT_LINE : "adds to batches"
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--o{ ORDER_LINE : contains
    ORDER_LINE ||--o{ PICK : "which batch"
    PICK }o--|| BATCH : from
    TRIP ||--o{ TRIP_STOP : has
    TRIP_STOP }o--|| ORDER : delivers
    ORDER ||--o| INVOICE : billed
    INVOICE ||--o{ PAYMENT : "paid by"
    ORDER ||--o{ CUSTOMER_RETURN : "returned"
```

| Entity | What it is |
|---|---|
| `products` + `medicine_details` / `cosmetic_details` | Shared fields, plus type-specific ones (active ingredient, strength, fridge storage / shade, period after opening). Owners can add up to 20 extra fields |
| `product_stock` | One row per product: on hand, reserved, held. The fast "current numbers" |
| `batches` | One row per batch: number, expiry, and quantities split into sellable, damaged, expired, held |
| `stock_movements` | **The ledger.** Every change is a new row (received, reserved, released, shipped, returned, adjusted…). The app's database user can only insert and read — never edit or delete |
| `receipts` | Goods received from a supplier, with the supplier's invoice. Confirmed once, then locked |
| `orders` / `order_lines` | The order, with prices and offers frozen at the moment it was placed |
| `picks` | Which batch each order line was picked from |
| `trips` / `trip_stops` | A driver's outing and its stops |
| `invoices` / `payments` | One invoice per order (number like `INV-2026-00001`); payments wait for the accountant |
| `customer_returns` / `refunds` | Goods coming back, and money or credit going out |
| `activity_log` | Who did what and when. Append-only |

**Key idea: stock is a ledger** (J-19). The current numbers sit next to the ledger and are updated in the same transaction. Any stock number can be explained line by line.

---

## 5. Building it

### How I built it

Ten phases, each one a complete slice: migration → backend → screens → tests. No throwaway prototype (J-23).

| Phase | What a person can now do |
|---|---|
| 1. Foundation | Log in, owner adds employees and customers, Arabic/English |
| 2. Catalog & stock | Products, batches, stock corrections, offers |
| 3. Suppliers & receiving | Record goods in with batch and expiry; stock goes up; supplier balance and returns |
| 4. Ordering | Pharmacy browses, orders; stock manager accepts, rejects, reduces |
| 5. Preparation | Pick batches with FEFO recommendation |
| 6. Delivery | Trips, driver phone view, delivered / failed, cash collected |
| 7. Invoices & payments | Accountant confirms payments, statements, overdue invoices |
| 8. Returns | Return to sellable or damaged stock, credit or refund |
| 9. Dashboard & reports | Per-role home screen, activity log, 5 reports |
| 10. Product import/export | Import products from the owner's own Excel/CSV, Arabic or English headers, preview errors per row |

### Challenge 1 — Two pharmacies, the last 10 boxes

**Problem:** two orders for 8 boxes each arrive at the same moment, with 10 in stock. A naive "check, then save" lets both through.
**Solution:** reserve inside the order transaction, lock the stock rows in sorted order, and add a database `CHECK` as the last line of defence.
**Proof:** an automated test fires both orders in parallel and asserts exactly one `201` and one `409`, with `reserved: 8, available: 2`.

### Challenge 2 — A batch can change between "prepared" and "left the warehouse"

**Problem:** the stock manager picks batch A on Monday. Before the trip leaves, someone records that batch as damaged, or it expires. Now the "ready" order points to boxes that no longer exist.
**Solution:** when the trip starts, `shipOrder` locks each batch again and checks it still has the picked units. If not, it refuses with "prepare the order again", instead of going negative. The hourly expiry job also never takes units that are already promised to orders; those conflicts show on the near-expiry list for a person to decide.

### Challenge 3 — Keeping wholesalers apart without trusting myself

**Problem:** one missing `WHERE wholesaler_id = …` would leak one business's customers to another.
**Solution:** row level security on every table, set per transaction, with the app running as a non-admin database user. **Proof:** tests check that another wholesaler can't read or change data, and that with no wholesaler set, every table looks empty.

**Bonus — money with returns and free units.** If a pharmacy bought "10 + 1 free" and returns some, what is each box worth? Rule: amount paid ÷ all units, free ones included. A return first reduces what is still unpaid on the invoice; only the rest becomes a refund or credit (J-12). A database rule also stops an invoice from being "paid" more than its total.

**[ASK: Which of these felt hardest to you personally? Was there a bug you found late, or a design you had to throw away? A real "I got this wrong first" moment makes the story stronger.]**

---

## 6. Testing

- **110 automated tests:** 89 API tests in 10 files + 21 unit tests in the shared package.
- **API tests run against a real PostgreSQL**, not a fake — because stock and money rules live in transactions, locks, and `CHECK` rules that a fake database wouldn't have.
- **GitHub Actions** runs type checks, all tests, and a full build on every push, with PostgreSQL as a service.

What the tests prove, for example:

| Area | Test |
|---|---|
| Stock | Ordering reserves at once (100 / 70 / 30); concurrent orders → only one wins; double-tap creates one order; the database refuses stock below reserved; expired batches stop counting; another wholesaler can't touch the stock |
| Batches | Recommends the batch that expires first; a batch promised to a ready order is not offered twice; picking more than a batch holds is refused |
| Orders | Reducing a normal vs a must-have product; quantities can never go up; waiting orders reported once after 5 working hours and never cancelled |
| Delivery | Stock leaves only when the trip starts |
| Invoices | Created at the chosen moment, corrected when a quantity is reduced, cancelled with the order; a rejected door payment leaves the invoice unpaid and alerts the owner |
| Returns | Credit reduces what is owed; damaged goods never become available; leftover paid back or kept as credit; door refusals |
| Security | Account locks after 5 wrong passwords; deactivation logs out at once; requests without the right origin are refused |

Each main flow was also tried by hand in a phone-sized browser (J-23).

**Honest gaps:** the web app has no automated tests yet. Playwright end-to-end tests are in the plan but not in the repo. The planned **nightly totals check** (C-88: compare stored totals with the ledger) — I did not find it in the code. **[ASK: is the nightly totals check built somewhere I missed?]**

---

## 7. Deployment

**Not deployed yet.** Hosting is still an open decision in the docs (J-24).

What *is* ready:

- `docker compose up -d` gives every developer the same PostgreSQL 16.
- Numbered plain-SQL migrations, run by a script.
- Two database users: an owner for migrations, and a limited `cosmo_app` user for the app, so row level security always applies.
- CI on every push.
- The backend builds to a single Node bundle (`tsup`); the website is a standard Next.js build.
- A CLI script to create a new wholesaler and its owner, and one to reset an owner password.

Cost-conscious choices already made: one platform for many wholesalers instead of one server each; no SMS/email/payment provider; sessions in PostgreSQL instead of an extra service like Redis.

Planned (in `docs/technical/04-security.md`): daily backups kept 30 days, point-in-time restore for 7 days, a monthly restore test.

**[ASK: Where do you plan to host it (VPS, DigitalOcean, Railway, Render…)? Expected monthly cost?]**

---

## 8. Results, lessons, and what's next

### Results

- A complete working loop: **goods in → order → accept → prepare → deliver → invoice → payment → return**, in Arabic and English, on a phone.
- 10 phases built and tested in about a week of build time, after five days of planning.
- 97 written decisions with their reasons, and a decision journal with alternatives and trade-offs.

**[ASK: Any real-world result yet? Has the owner or a wholesaler tried it? Any feedback?]**

### Lessons

- **Planning first paid off.** Most hard questions (when to reserve, what "partially delivered" means, who confirms cash) were settled in documents, where changes are cheap.
- **Put the critical rules in the database.** Code can have bugs; a `CHECK` constraint and row level security are a safety net under the code.
- **Fewer settings is a feature.** Every setting doubles the cases to test and explain.
- **Design for people, not just data.** "Must have" products, never auto-cancelling an order, and letting pharmacies order at night all came from how pharmacies actually work.

### Next steps

1. The owner tries every phase → fixes → **pilot with one real wholesaler**.
2. Choose hosting and deploy; set up backups.
3. Add Playwright end-to-end tests and the nightly totals check.
4. **Phase 11 — order from a shortage list:** a pharmacy uploads its list of missing items (a sheet, a photo, or text). Code matches rows by barcode and known names first; an LLM only helps with the rest; a person reviews every row.
5. **Phase 12 — receipt from a supplier invoice:** photograph the invoice, get a draft receipt to check.
   Rule for both: **AI suggests, code checks, a person confirms.** AI never sets prices, moves stock, or confirms payments. Off by default, with a monthly cost limit.
6. Password reset by SMS (designed for, not built).

---

# Part 2 — Video Script

**Target length:** ~6 minutes · **Tone:** conversational, first person · **Language:** English **[ASK: English or Egyptian Arabic?]**

**Visual assets to prepare:**
- Screen recordings on a phone-sized browser: pharmacy catalog and cart, stock manager order page, preparation page, driver trip page, accountant payments, invoice, return.
- Diagrams (export the Mermaid diagrams from Part 1): architecture, order lifecycle, ER diagram, stock numbers table.
- Code: `reserveForOrder` in `apps/api/src/modules/stock/stock.service.ts`, the `CHECK (reserved <= on_hand_sellable)` line in `migrations/0002_catalog_and_stock.sql`, and the concurrency test in `apps/api/tests/orders.test.ts`.
- Terminal: `pnpm test` passing; the GitHub Actions run.

| # | Time | Voiceover (what I say) | On screen (what viewers see) |
|---|---|---|---|
| 1 | 0:00–0:10 | "Ten boxes left. Two pharmacies order eight each — at the same second. Who gets them? In most small wholesalers in Egypt… both do. On paper." | Split screen: two phones, both pressing "Place order". Freeze. Red text: "10 in stock. 16 promised." |
| 2 | 0:10–0:30 | "I'm Ahmed, a full-stack developer. I built Cosmo, a platform for pharma and cosmetics wholesalers, so that never happens. In my app, one order wins and the other gets a clear message. Let me show you how — and the whole journey of an order." | Same two phones replay: one shows "Order received", the other "Only 2 available". Then title card: **Cosmo — B2B wholesale for pharmacies**. Stack logos. |
| 3 | 0:30–1:00 | "Today, pharmacies order from wholesalers by phone and WhatsApp. Stock and money live on paper or in spreadsheets. That means overselling, medicines expiring on the shelf, and cash nobody can trace." | Simple animation: phone + WhatsApp bubbles → paper notebook → question marks over boxes, an expiry date, and cash. **[ASK: real photo or story from a wholesaler, if you have one]** |
| 4 | 1:00–1:35 | "Before writing code, I spent five days on planning. User stories for six roles — owner, sales, stock manager, delivery manager, accountant, driver — plus the pharmacy. Workflows, diagrams, and a list of decisions. Ninety-two were confirmed before the first line of code. I also wrote down what I would *not* build: no marketplace, no GPS, no payment gateway. Fewer features, done properly." | Scroll through `docs/`: the roles table, the decisions list with CONFIRMED labels, the "not building" list. Highlight "92 decisions". |
| 5 | 1:35–2:05 | "Here's the architecture. A Next.js website in Arabic and English, built for phones. An Express API that holds every business rule. And PostgreSQL. The website only sends choices — product and quantity. The server calculates every price itself, because anyone can change what a phone sends." | Architecture diagram builds piece by piece. Then the Arabic screen flips to English (RTL → LTR). |
| 6 | 2:05–2:40 | "The heart of it is stock. Three numbers. On hand: what's on the shelf. Reserved: what's promised to orders. Available: on hand minus reserved. The moment a pharmacy places an order, the stock is reserved — before anyone accepts it. So nobody can be promised the same boxes twice." | Stock table animates: 100 / 0 / 100 → 100 / 70 / 30 → second order for 50 refused. |
| 7 | 2:40–3:10 | "And the 'same second' problem? The order and the reservation are one database transaction. Each product's stock row is locked, in a fixed order, so orders wait in line instead of deadlocking. And as a last safety net, the database itself refuses to reserve more than we have. Even if my code had a bug, it couldn't oversell." | Code: `reserveForOrder` with the sorted lock highlighted. Then the one-line `CHECK (reserved <= on_hand_sellable)`. Then the test: two parallel requests → `[201, 409]`. |
| 8 | 3:10–3:30 | "Now let's follow one real order, from the pharmacy to the door. A pharmacy logs in on its wholesaler's link, searches by name or barcode, and adds products. This one it really needs — so it marks it 'must have'." | Recording: login on `/ar/login/demo-pharma`, catalog search, cart, "must have" toggle, place order. |
| 9 | 3:30–3:50 | "The stock manager reviews it. One item is short on the shelf. Instead of rejecting the whole order, they reduce it, with a reason. Because it's a must-have, the order waits for the pharmacy to agree. Other changes would just go ahead." | Recording: stock manager accepts, reduces a line, picks a reason. Cut to pharmacy phone: "Accept change / Cancel". |
| 10 | 3:50–4:15 | "Preparation. Medicines have batches and expiry dates. The app recommends the batch that expires first — first expired, first out. Expired batches can't be picked, and ones close to expiry get a warning." | Recording: preparation page, recommended batch at top, near-expiry warning badge, confirm → status "Ready". |
| 11 | 4:15–4:40 | "The delivery manager puts ready orders into a trip. The driver opens it on the phone. Only when the trip starts does stock actually leave the warehouse. At the door: delivered, and cash collected." | Recording: trip creation, driver phone view, "Start trip", stop marked delivered, payment entered. Stock number for on-hand dropping. |
| 12 | 4:40–5:05 | "The invoice is created automatically. But the driver's cash doesn't count until the accountant confirms it really arrived. And if goods come back, the return first reduces what's still unpaid. Damaged boxes never go back on sale." | Recording: accountant confirms payment → invoice "Paid". Then a return: line marked "damaged", invoice credit updates. |
| 13 | 5:05–5:25 | "How do I know it's all correct? A hundred and ten automated tests, and the API tests run on a real PostgreSQL — overselling, batches, invoices, returns, and making sure one wholesaler can never see another's data. They run on every push." | Terminal: `pnpm test` all green. GitHub Actions run with a green check. Quick flash of test names. |
| 14 | 5:25–5:45 | "Where is it now? Ten phases are built and tested. It's not deployed yet — next is a pilot with one real wholesaler. After that, AI to turn a pharmacy's shortage list into a cart. But the AI only suggests. A person always confirms." | Master plan table with phases 1–10 marked "Built", 11–12 "Planned". Short mock of a shortage-list photo → cart. |
| 15 | 5:45–6:00 | "What I'm proudest of isn't one screen. It's that the system protects the business when people — and code — make mistakes. If you're hiring, I'd love to talk. Links are below." | End card: name, GitHub, portfolio, email/LinkedIn. **[ASK: links to show]** |

---

# Questions for Ahmed

1. **Role:** Confirm you were the only developer. **The git history shows commits co-authored with Claude Code (an AI coding assistant).** How do you want to present AI-assisted development? (Recruiters respond well to honesty here, e.g. "I designed the system and decisions; I used Claude Code to speed up implementation and reviewed everything.")
2. **Problem origin:** Where did the problem come from — a real wholesaler, a client, your own research? Any real numbers (orders per day, expired stock, number of pharmacies)?
3. **Project owner:** Who is "the project owner" who confirms decisions in the docs — a real client, a family business, or you?
4. **Stack choice:** Was Next.js + Express your choice or a requirement? Did you consider Next.js API routes alone?
5. **Performance:** Any measured numbers (catalog size, response times, load test)?
6. **Hardest moment:** Which challenge was hardest for you personally? Any bug found late or a design you had to throw away?
7. **Nightly totals check (C-88):** Is it built somewhere? I did not find it in the code.
8. **Hosting:** Where will you deploy (VPS, DigitalOcean, Railway, Render…), and the expected monthly cost?
9. **Results:** Has the owner or a wholesaler tried it yet? Any feedback?
10. **Video language:** English or Egyptian Arabic?
11. **Video length:** Is ~6 minutes right (your brief said 5–7)?
12. **Visuals for the problem scene:** Do you have a real photo or story from a wholesaler or pharmacy?
13. **Call to action:** Which links to show at the end (GitHub, portfolio, LinkedIn, email)? Is the repository public?
