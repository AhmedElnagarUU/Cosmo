# Decision journal

This journal tells the story of the product: **what** we decided, **why**, **what else we considered**, and **what it costs us**. Read it to understand why the product works the way it does.

It does not replace [Decisions](02-decisions.md). That file is the short list of rules with their IDs, such as C-24. This journal explains the thinking behind the most important ones, in the order they happened.

## How to read an entry

Each entry has the same parts:

- **Context:** the situation or question.
- **Decision:** what we chose.
- **Why:** the reason.
- **Alternatives:** what else we considered.
- **Trade-off:** what we gave up, or what it costs.

## Timeline

```mermaid
timeline
    title How the product took shape
    2026-11-15 : Product and parties defined
               : Manual acceptance and roles
               : Reserve at order, credit period
    2026-11-16 : Must-have products, working hours
               : Offers, supplier returns
               : All assumptions confirmed
               : Product fields and refunds
    2026-11-17 : Extra product fields
               : Small phase questions closed
               : Database design
    2026-11-19 : API, structure, security
               : Phase 1 built
    2026-11-20 : Phases 2 to 9 built
               : First full version ready to test
    2026-12-08 : AI assistance planned
    2026-12-25 : Platform admin panel built
               : Reading supplier invoices built
               : Shortage list built
```

---

## Part 1 — What the product is

### J-01 · A platform for wholesalers, not a marketplace
*2026-11-15 · C-01, C-02, C-03*

- **Context:** Pharmacies and cosmetics stores in Egypt order from wholesalers by phone and WhatsApp. Orders, stock, and money are tracked on paper or in spreadsheets.
- **Decision:** Cosmo is a tool for the **wholesaler**. The wholesaler's customers (pharmacies and stores) log in and order. Suppliers are only records with no login.
- **Why:** The wholesaler has the problem and is the one who pays. Customers get a simple way to order. Suppliers keep working the way they do today.
- **Alternatives:** A marketplace where many wholesalers compete for the same pharmacies. Rejected, because it is a different business with different risks.
- **Trade-off:** Each wholesaler must bring their own customers onto the app.

### J-02 · Three names, used everywhere
*2026-11-15*

- **Context:** Early on, the word "distributor" caused confusion about who is who.
- **Decision:** We use only three names: **Wholesaler** (the business using the app), **Customer** (pharmacy or store), and **Supplier** (where the wholesaler buys).
- **Why:** Clear names prevent wrong designs. One word for each party, in every document and screen.
- **Trade-off:** None.

### J-03 · Many wholesalers on one platform, fully separated
*2026-11-16 · C-52, C-86*

- **Decision:** One platform serves many wholesalers. Each has fully separate data and its own login link, for example `/login/nour-pharma`.
- **Why:** One system is cheaper to run and update than one copy per wholesaler.
- **Alternatives:** A separate installation for each wholesaler. This is safer by nature, but costly to run.
- **Trade-off:** Keeping wholesalers apart becomes the most important security rule. We protect it twice: in the code, and in PostgreSQL row level security. Tests try to break it on every change.

---

## Part 2 — How orders work

### J-04 · Orders are accepted by a person, not automatically
*2026-11-15 · C-24*

- **Context:** The first plan accepted every order automatically if stock was available.
- **Decision:** The stock manager (or the owner) accepts or rejects each order. A rejection needs a reason, and the customer sees it.
- **Why:** The wholesaler wants control, for example over customers with unpaid invoices or unusual orders.
- **Alternatives:** Automatic acceptance. Faster, but it removes the wholesaler's judgement.
- **Trade-off:** An order can wait. This is why we added J-07.

### J-05 · Stock is reserved the moment the order is placed
*2026-11-15 · C-25, C-54*

- **Context:** The concern was two customers getting the same last boxes.
- **Decision:** Placing an order reserves the stock at once, before acceptance. On-hand stock goes down only when the goods leave on a trip.
- **Why:** Available stock drops immediately, so nobody is ever promised the same units.
- **Alternatives:** Reserve at acceptance. Rejected, because two orders could be placed for the same units while both wait.
- **Trade-off:** Stock is held while orders wait for acceptance or for the customer's answer.

### J-06 · Reduce instead of reject, with "must have" products
*2026-11-16 · C-38, C-39*

- **Context:** If one product is short, rejecting the whole order is bad for everyone. But a pharmacy often orders *because of* one product.
- **Decision:** The stock manager can reduce a quantity or remove a product, with a reason, but never increase it. The customer marks important products as **must have**. A must-have change waits for the customer to accept or cancel. Other changes continue, and the customer is informed.
- **Why:** One simple mark covers both cases: "go ahead without asking" and "ask me first".
- **Alternatives:** A separate "wait or don't wait" choice per order. Rejected as more confusing.
- **Trade-off:** One extra order status, "Waiting for customer".

### J-07 · Waiting orders are reported after 5 working hours, never cancelled
*2026-11-15 to 2026-11-16 · C-35, C-37*

- **Decision:** An order waiting more than 5 **working** hours is reported to the owner once. The app never cancels it automatically. The owner can cancel it with a reason, and the customer is told.
- **Why:** Cancelling a pharmacy's order automatically damages the relationship. Counting only working hours stops alerts in the middle of the night.
- **Trade-off:** Working hours must be set, so the owner has one more setting.

### J-08 · Customers can order while the warehouse is closed
*2026-11-16 · C-37*

- **Decision:** The owner sets working hours. Customers see "Open now" or "Closed now, opens at 9:00", and they can still order. They are told the order will be reviewed when the warehouse opens.
- **Why:** Pharmacies often order at night after counting their shelves.

---

## Part 3 — Money

### J-09 · Credit per customer, starting from the invoice date
*2026-11-15 · C-26, C-33, C-36*

- **Decision:** Each customer has a "credit allowed" switch and a credit period (default one month). Overdue invoices are shown, but the customer is **not** blocked automatically.
- **Why:** The owner knows their customers and decides case by case.
- **Alternatives:** Credit limits and automatic blocking. Rejected for the first version (C-07).

### J-10 · Payments count only after the accountant confirms them
*2026-11-15 · C-27*

- **Decision:** The delivery person records what they collected. It waits until the accountant confirms that the money really arrived, or rejects it with a reason.
- **Why:** It separates the person holding the cash from the person who checks it.
- **Trade-off:** There is one more step every day for the accountant.

### J-11 · Invoice timing is a setting
*2026-11-16 · C-58*

- **Decision:** The owner chooses when invoices are created: on acceptance, on preparation, or on delivery. The default is on delivery.
- **Why:** Wholesalers really differ here. On delivery, the invoice always matches what the customer received.
- **Trade-off:** Earlier timings need invoice corrections when quantities change. The code updates the invoice automatically.

### J-12 · Returns reduce the unpaid part first
*2026-11-16 · C-63, C-69*

- **Decision:** A return first reduces what is still unpaid on its invoice. Anything left over is paid back or kept as credit, which the wholesaler and the customer choose together. For goods bought with a bonus offer, the credit per unit is the amount paid divided by all units, free ones included.
- **Why:** The customer never gets back more than they paid, and no cash moves when it does not need to.

### J-13 · Items refused at the door are a return
*2026-11-16 · C-47*

- **Decision:** There is no "partially delivered" status. Refused items become a return with a reason, and the credit is taken off the invoice at once.
- **Why:** There is one way to handle goods coming back, whether at the door or later.

---

## Part 4 — Keeping it simple

### J-14 · Few settings, open for more later
*2026-11-16 · C-40*

- **Decision:** The app works one clear way, with few owner settings: working hours, default credit period, invoice timing, near-expiry period, supplier return approval, minimum order value, and extra product fields. A new setting can be added later without redesign.
- **Why:** Every setting adds cases to build, test, and explain. A setting used wrongly causes confusion.
- **Rule we follow:** Add a setting only where real wholesalers work differently.

### J-15 · Owner approval for supplier returns is optional
*2026-11-16 · C-65*

- **Decision:** One switch, off by default. When it is on, supplier returns wait for the owner, and the goods are held so they cannot be sold.
- **Why:** Small owners trust their stock manager, and larger owners want control. The switch affects only one screen, so the risk is low.

### J-16 · Owners add their own product fields, up to 20
*2026-11-17 · C-66, C-71*

- **Decision:** There are fixed fields for medicines and cosmetics, plus up to 20 extra fields the owner adds. Extra fields only store and show information. They never change stock, prices, or rules.
- **Why:** This gives flexibility without a developer, while keeping the product form short.

### J-17 · Notifications inside the app only; SMS later
*2026-11-16 to 2026-11-19 · C-46, C-87, C-92*

- **Decision:** No SMS, WhatsApp, or email in the first version. A forgotten customer password is reset by the owner or a sales employee, who sends a temporary password by WhatsApp from their own phone. A forgotten owner password is reset by the platform team. Reset by SMS code is planned, and the design keeps room for it.
- **Why:** No outside service and no monthly cost at the start.
- **Trade-off:** A customer who forgets the password must wait for a person.
- **Later:** J-26 adds an LLM as an outside service for two AI features only, switched off by default.

---

## Part 5 — Technology

### J-18 · Next.js, Express, TypeScript, PostgreSQL
*2026-11-15 to 2026-11-19 · C-23, C-53, C-89*

- **Decision:** A Next.js website, an Express backend, TypeScript on both sides, PostgreSQL as the database, and all three in one repository.
- **Why:** Stock and money need strict transactions and row locks, which PostgreSQL does well. TypeScript catches mistakes before the code runs. One repository keeps the frontend and backend in step.

### J-19 · Stock is a ledger
*2026-11-17 · C-09*

- **Decision:** Every stock change is a new row in `stock_movements`, and rows are never edited. The current numbers are kept next to the ledger and updated in the same transaction.
- **Why:** Any stock number can be explained line by line, and a wrong number can be rebuilt.

### J-20 · The backend never trusts the client
*2026-11-19*

- **Decision:** The app sends only choices: products, quantities, and marks. The backend calculates every price, discount, and total from the database.
- **Why:** Anyone can change what a phone sends.

### J-21 · Sessions in the database, not tokens
*2026-11-19 · C-90, C-91*

- **Decision:** Logins are stored as sessions in the database and sent in a secure cookie.
- **Why:** When the owner deactivates someone, that person is logged out at once.

---

## Part 6 — How we work

### J-22 · Plan everything before code
*2026-11-15 to 2026-11-19*

- **Decision:** We wrote the overview, decisions, user stories, journeys, workflows, sub-plans, and the technical design first. We discussed each change before updating the plan.
- **Why:** It is cheaper to change a document than code.
- **Result:** 92 confirmed decisions before the first line of code.

### J-23 · Build phase by phase, one complete flow at a time
*2026-11-19 to 2026-11-20 · C-49*

- **Decision:** Nine phases, each with its database changes, backend, screens, and tests. There is no throwaway prototype.
- **Result:** All nine phases are built, with 79 automatic tests, and each main flow was tried in a phone-sized browser.

### J-24 · Next: the owner tests, then the pilot
*2026-11-20 · open*

- **Decision:** The project owner tries every phase and reports what is wrong or missing. After the fixes, the app goes to a test server and then to a pilot with one real wholesaler.
- **Still to decide:** where to host the app, and how the owner tests: on a computer, or on a test server.

### J-25 · Git branches: a `main` branch for the official version
*2026-11-20 · proposed, not decided*

- **Context:** All code is on one branch, `ccr-ee54ff6e-jcr3p3`. There is no `main` branch.
- **Proposal:** Create `main` from the current code and make it GitHub's default. Each new task gets its own branch and is merged into `main` through a pull request. Deploy only from `main`.
- **Why:** There is one known, working version, and new work cannot break it before review. Hosting services can deploy automatically when `main` changes.
- **Note:** Git treats all branches the same. "main" is a team agreement, not a technical rule.

---

### J-26 · AI assistance: two features, and the AI only suggests
*2026-12-08 · C-93 to C-97, A-32, A-33, O-11, O-12*

- **Context:** Pharmacies keep a shortage list (النواقص), often as a sheet, a photo of paper, or a WhatsApp message. Stock managers type every line of supplier invoices by hand. We discussed ten possible uses of an LLM.
- **Decision:** Add two to the plan: **order from a shortage list** (phase 11) and **fill a receipt from the supplier's invoice** (phase 12). In both, the LLM suggests, the code checks, and a person confirms. The LLM only chooses among catalog products our code gives it, and never sets prices, moves stock, accepts orders, or confirms payments.
- **Why:** These two save the most typing and fit how customers and stock managers already work.
- **Alternatives:** An assistant that places orders by itself. Rejected: orders and stock must stay under a person's control. We also noted ideas where simple code is better than an LLM, such as medicine alternatives by active ingredient and strength, and reorder reminders from history.
- **Trade-off:** A new outside service with a monthly cost, and data leaving our server. This changes J-17's "no outside services" for these features only. To limit it: AI is off until the owner switches it on, there is a monthly cost limit, only the needed text is sent, and every feature works without the LLM.
- **Still to decide:** the model, chosen by testing on real samples (A-32); building the shortage list without the LLM first (A-33); the cost limit (O-11); and real samples to test with (O-12).

### J-27 · A private panel for the person who runs the platform
*2026-12-25 · C-98, C-99, builds on C-87 and C-91*

- **Context:** Adding a wholesaler or resetting an owner's password needed a command on the server. The project owner approved a private page for this.
- **Decision:** A separate panel at `/platform` with its own login: email, password, and a 6-digit code. It can add, stop, turn on, and reset, and it shows counts only.
- **Why:** This account can stop every business on the platform, so a password alone is not enough. Counts are enough to see if a wholesaler is using Cosmo. Their prices and customers are their own business, and we promised to keep them private.
- **Alternatives:** A "platform" role inside the normal login. Rejected: one bug in tenant code could then reach every wholesaler. Codes by SMS. Rejected: it needs an outside service, and SMS can be stolen. Creating admins on a screen. Rejected: a stolen session could make a new admin.
- **Trade-off:** One more secret to keep on the server (`PLATFORM_KEY`), and a lost phone needs a command on the server. A person who knows the admin's email can lock the login for 15 minutes with wrong tries.
- **Also changed:** The database now refuses changes to `wholesalers` unless platform code makes them. Before, only a missing permission stopped it. The login message is the same for a locked account, unlike the normal login, so nobody can find out which emails exist.

### J-28 · Reading a supplier's invoice: mark, never guess
*2026-12-25 · C-102, C-103, C-94 to C-97*

- **Context:** Egyptian supplier invoices often show a public price, a discount, and free units next to the cost. A small mistake there changes the cost price and the amount owed to the supplier.
- **Decision:** The LLM only copies what is printed. Our code does the calculations and marks every value that is missing, wrong, or changed by a discount or free units. Free units count in the quantity, and the amount paid is spread over all units (C-102). The answer fills the form and saves nothing. Pages are read one at a time and added together (C-103).
- **Why:** Stock then matches the boxes, and the receipt total stays equal to what is owed. The stock manager sees where to look, instead of trusting a clean-looking form.
- **Alternatives:** Keeping the printed cost and recording free units on a separate line with a cost of zero. Rejected, because the product's cost price would become zero. Saving the reading as a draft in the database. Rejected, because lines without a product cannot be saved there.
- **Trade-off:** Many invoices have a discount on every line, so many lines ask for a check. After testing on real invoices, we may mark less. Unit costs have two decimals, so a line with free units can be a few piasters away from the printed total.
- **Still to decide:** the model (A-32), after testing with real invoices from at least three suppliers (O-12).

### J-29 · The shortage list: both steps at once, and code before AI
*2026-12-25 · A-33, C-93 to C-97*

- **Context:** The plan (J-26) was to build the shortage list without the LLM first, try it on real sheets, and add the LLM later (A-33).
- **Decision:** The project owner asked to build both steps together. While building, we moved work from the LLM to plain code: code finds the columns of a sheet and reads pasted text. The LLM is needed only for photos and unclear names.
- **Why:** Code is free, quick, and gives the same answer every time. A pharmacy can paste a WhatsApp message even when AI is off.
- **When something is not clear, we ask:** A quantity that may be a strength stays empty. A match made by AI is marked "please check", and it is remembered only when the person says it is correct. A wrong medicine that is remembered would come back every time without a warning.
- **Alternatives:** Letting the LLM read sheets and text too. Rejected: it costs money, and it would not work with AI off.
- **Trade-off:** The person writes some quantities that a human reader could guess. We also do not know yet how many rows of a real list are found; that needs real samples (O-12).

### J-30 · Product images in Cloudflare R2
*2026-12-10 · C-104, A-34 to A-38*

- **Context:** The product fields always had an optional image (C-66), and the database kept a column for it, but where to store the files was never decided. Storing files in PostgreSQL makes backups heavy, and the app server's own disk is lost when the server is replaced.
- **Decision:** The project owner chose Cloudflare R2. Every upload passes through our backend, which checks the file, re-saves it as WebP in two sizes, and saves it to R2. The browser loads photos straight from R2's public address.
- **Why:** R2 is cheap, has no charge for downloads (which matters, because every catalog visit loads photos), and speaks the same language as Amazon S3, so moving to another storage later only changes settings.
- **Alternatives:** Saving photos in the database (rejected: slow backups), on the server's disk (rejected: lost when the server changes, and harder to scale), or letting the browser upload straight to R2 (rejected: the file would skip our check and re-saving, which the security rules require).
- **Trade-off:** Another outside service, after J-26. It holds only product photos, which are not private.
- **Development:** Local work and automatic tests save to a folder instead, so nobody needs R2 keys to run the app.

### J-31 · Suggestions instead of shared products
*2026-12-26 · C-105 to C-107, changes C-99*

- **Context:** Many wholesalers sell the same product. The project owner asked if it should be saved once for all or once per wholesaler, and wanted to see the pharmacies and products of each wholesaler.
- **Decision:** Every wholesaler keeps its own products. The platform offers suggestions with a name and a photo, and each use is a copy. The panel shows names of pharmacies and products, without prices.
- **Why:** Barcode, price, and stock belong to one business. A copy means that nobody can change another's product by accident, and the photo file is copied too, so replacing one never breaks another.
- **Alternatives:** One shared product with prices per wholesaler. Rejected: every change would touch everyone, and it would need a rebuild of stock and orders.
- **Trade-off:** The same photo is stored more than once. The files are small.
- **Privacy:** The database lets the panel read only two tables of wholesalers, customers and products, and never change them.

### J-32 · Three required fields and three settings
*2026-12-30 · changes C-26, C-30, C-40, C-44, C-45, C-58, C-65, C-66, C-71, C-95*

- **Context:** The project owner found the app hard to use for small and medium wholesalers: a long product form, and many settings.
- **Decision:** A product needs two names and a price. Settings are working hours, closed days, and the minimum order. Everything else works one fixed way, the default of before.
- **Why:** A person can add a whole catalog in one sitting and fill in the rest later. A setting nobody changes is only something more to understand.
- **Alternatives:** Hiding the settings under "advanced". Rejected: every choice still has to be built, tested, and explained.
- **Trade-off:** Some costs are not known at first, so the stock value report says how many products it leaves out. A wholesaler who wants an invoice before delivery cannot have it.

### J-33 · Ten boxes instead of job roles, and one fixed owner
*2026-12-30 · C-108, changes C-22, C-28, C-31, C-34, C-64*

- **Context:** In a small wholesaler, one person does two or three jobs, and every wholesaler divides them differently. "Stock manager" gave five kinds of work together. An owner could also give the owner role away with one tap, and be removed by the person who got it.
- **Decision:** The owner switches ten boxes on or off for each person. The owner is one person, and the database allows only one.
- **Why:** The owner describes the real work, not a job title. Each person sees only their own screens, so the app is smaller for them.
- **Alternatives:** Levels inside a box, such as "view" and "edit". Rejected: they bring back the confusion. Letting the owner name their own roles. Rejected: one more thing to make before the first employee can work.
- **Change of old data:** Everyone got the boxes of their old roles, so nobody lost work. Where there were several owners, the oldest active one stayed, and the others became employees with all ten boxes. They no longer change prices, settings, or employees.
- **Trade-off:** A box sometimes shows a little more than the old role did, for example an accountant now sees the trips whose cash they receive.

### J-34 · The activity log can be given to another person
*2026-12-30 · changes C-22, C-30, C-64*

- **Context:** Only the owner could read who did what. In some wholesalers another person watches the daily work. The project owner asked for a box for it, with everyone's name on every line.
- **Decision:** "Activity log" is the eleventh box. It only reads.
- **Trade-off:** The log is about the whole business, so this person also sees amounts, prices, and changes of boxes. Hiding parts of it would make it useless for finding a mistake.

### J-35 · One button for the usual case
*2026-12-30 · adds C-110, changes C-27*

- **Context:** An order with 10 products needed more than 20 taps to prepare, and a normal delivery needed four. The project owner found the daily work too slow.
- **Decision:** The usual case is one button. The unusual cases have their own buttons beside it. Cash is counted once for the whole trip.
- **Trade-off:** "The order is ready" trusts that the person took the suggested batch. If they took another one and did not open the product, the batch in the system is wrong. The batches stay visible on the screen for this reason.

### J-36 · A problem is a message, not a stop
*2026-12-30 · adds C-111*

- **Context:** The person in the warehouse sees a problem that someone else must answer, and had no way to say it in the app. Other systems (Microsoft Dynamics 365, NetSuite, SAP) save such problems with a reason in a list for managers.
- **Decision:** The people with "Orders" get an alert and a line on the home page. The owner gets the alert only when there is no other manager, and always has the line. The order can still be finished.
- **Trade-off:** An order can leave the warehouse before the manager reads the message. Stopping it would make every order wait when the manager is busy.

### J-37 · An old debt is an invoice, and a discount is saved
*2026-12-31 · adds C-112, C-113, C-114*

- **Context:** A wholesaler who starts with Cosmo already has customers who owe money, and Egyptian medicine prices are a discount from the public price. The app knew neither.
- **Decision:** An old debt is an invoice without an order, so payments, overdue, and the statement need no second way. The discount is saved, not only used once, because public prices change: then the owner changes one number.
- **Trade-off:** The old debt is one amount, without the old invoices behind it. An imported sheet has no discount column yet: a new product in a sheet needs its selling price.

### J-38 · The PDF is made by a browser on the server
*2026-12-31 · adds C-115*

- **Context:** Pharmacies want the invoice as a file, mostly on WhatsApp.
- **Decision:** The server opens a hidden browser (Chromium), gives it the invoice, and gets a PDF back.
- **Why:** A browser joins and orders Arabic letters correctly. The file looks the same from every phone.
- **Alternatives:** A PDF library, which often breaks Arabic. A picture made on the phone, which is heavy and not clear on paper.
- **Trade-off:** The server needs Chromium and more memory. Two files are made at a time, and the browser closes after one minute without work. Without Chromium, only the PDF is missing: "Print" still works.

### J-39 · Opening stock is added once for each product
*2026-12-31 · adds C-116*

- **Context:** A new wholesaler has hundreds of products on the shelves. Typing the stock of each one is a reason to stop on the first day.
- **Decision:** A sheet that already has the person's products, with the quantity, batch, and expiry left to fill. It works only for products whose stock never moved.
- **Alternatives:** Add the quantity to what is there: the same sheet twice would double the stock. Set the quantity to what the sheet says: an old sheet, sent by mistake after a week of work, would erase that week.
- **Trade-off:** A product cannot get a second batch from a later sheet. That is a receipt, or a correction on the product's page.

### J-40 · No sheet for opening stock
*2026-12-31 · changes C-116, replaces J-39*

- **Context:** The project owner looked at the opening stock page.
- **Decision:** Remove it. What a new wholesaler needs is to create the products from a sheet, and the product import does that.
- **Trade-off:** The first quantity of each product is entered by receiving, or on the product's page.

### J-41 · Paid and left of a supplier invoice are calculated
*2026-12-31 · adds C-117*

- **Context:** Each supplier invoice must show what is paid and left (C-117). Money is also paid without naming an invoice, and goods are sent back.
- **Decision:** Store only the payments, and which invoice a payment names. Calculate paid, left, and state each time, in one function.
- **Why:** A payment, a cancellation, a return, or an old debt can move money between several invoices. Stored values would have to be rewritten each time, and could stop matching the supplier's balance.
- **Trade-off:** Lists read all invoices of the suppliers and filter after the calculation. Store the values only if this becomes slow.

### J-42 · A spoken list ends on the review screen
*2026-12-31 · adds C-121*

- **Context:** A pharmacist on a phone, standing at the shelves, finds it easier to say what ran out than to type it.
- **Decision:** Record a short message, write it down with a speech service, split it into rows with the LLM, and use the same matching and review screen as the other inputs.
- **Alternatives:** A voice agent that talks with the pharmacy and places the order: a wrong medicine or number would go through without being seen. The speech of the phone's own browser: it is not on every phone, and cannot be given the names of the products.
- **Why:** Names and numbers can be heard wrong. A person who sees the rows catches that.
- **Trade-off:** A second outside company, and a second key.

## How to add an entry

When an important decision is made:

1. Add it to [Decisions](02-decisions.md) with its ID.
2. If the reason matters for the future, add an entry here with the date, the IDs, and the parts above.
3. If a decision changes, do not delete the old entry. Add a new one that says what changed and why.
