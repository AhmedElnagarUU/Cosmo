# Decisions

This is the single list of business decisions. Every other document refers to these IDs.

- **CONFIRMED (C)** — decided by the project owner.
- **ASSUMED (A)** — a default chosen so planning can continue, waiting for confirmation.
- **OPEN (O)** — not decided, and no default is safe.

## Confirmed

### Product and scope

| ID | Decision |
|---|---|
| C-01 | The platform is for wholesalers selling pharmaceuticals and cosmetics in Egypt |
| C-02 | Customers (pharmacies and stores) have real accounts and place their own orders |
| C-03 | Suppliers are records only. They have no login |
| C-04 | There is no purchase order workflow. Employees record what was actually received |
| C-05 | One warehouse per wholesaler |
| C-06 | One selling price per product for all customers |
| C-07 | No customer credit limits |
| C-18 | Invoices are internal documents. No tax or e-invoicing integration |
| C-23 | The frontend is Next.js and the backend is Express |
| C-66 | Product fields are in three groups: fields for every product, medicine fields, and cosmetic fields. Only the name in Arabic, the name in English, and the selling price are required. An empty field means "not known": it is never counted as 0, never guessed, and never shown to customers. The full list is in [Product fields](workflows/10-product-fields.md) |
| C-67 | Each shade or size is its own product, with its own barcode, price, and stock. There is no "variants" feature |
| C-68 | A product stored in the fridge shows a "keep cold" mark to the stock manager and the delivery person |
| C-71 | Removed on 2026-12-30: owners no longer add product fields of their own. The saved values were deleted |
| C-84 | The public price of a medicine is an optional field |
| C-113 | The price of a medicine is written in one of two ways: a selling price, or the public price and the pharmacist discount in percent. With a discount, the backend calculates the selling price, rounded to the piaster, and customers see the discount. It is the same for every customer (C-06). When the public price changes, the selling price follows, so only the owner changes it (C-64). A selling price written by hand ends the discount. An offer (C-41) comes on top of it |
| C-70 | Controlled medicines that need special records are not in the first version |
| C-40 | The app works one clear way, with three owner settings only: working hours, closed days, and minimum order value |
| C-46 | Notifications are inside the app only. No SMS, WhatsApp, or email. They are designed so that other channels can be added later without rebuilding |
| C-48 | The wholesaler creates each customer account. The customer sets a password on first login |
| C-72 | Customers and employees log in with a phone number and a password |
| C-73 | The app shows the customer's first-login details for the employee to copy. The employee sends them by WhatsApp from their own phone. The app does not send messages (C-46) |
| C-74 | The owner and the stock manager manage the lists of categories, brands, and dosage forms |
| C-49 | No throwaway prototype. We build the real app one flow at a time |
| C-50 | Each product is sold in one unit (for example "box"). No unit conversion |
| C-51 | Arabic and English, with right-to-left layout. Web app that works well on phones |
| C-52 | Many wholesalers use the same platform, each with fully separate data. A customer account belongs to one wholesaler |
| C-53 | TypeScript on both sides and PostgreSQL as the database |

### Stock

| ID | Decision |
|---|---|
| C-08 | Stock is tracked as on hand, reserved, and available. Available = On hand − Reserved |
| C-09 | Stock changes only through recorded movements, never by editing a number |
| C-10 | Every manual stock adjustment needs a reason and is recorded |
| C-116 | Removed on 2026-12-31, the day it was added: there is no sheet for opening stock. The import is for product data only. Stock comes in by receiving, or by a correction on the product's page (C-10) |
| C-11 | Reservation is automatic. Employees never reserve by hand |
| C-12 | Cancelling or rejecting an order releases its reservation |
| C-13 | Products can have batch and expiry tracking |
| C-14 | The system recommends a batch by expiry. The employee chooses and can override |
| C-42 | Goods can be returned to a supplier. The return records the product, batch, quantity, and a reason. Stock decreases, and the amount owed to the supplier decreases. If the supplier sends new goods in exchange, they are recorded as a normal receipt |
| C-65 | The stock manager confirms a supplier return alone, and the owner gets an alert. No approval step. A product with no cost price needs one before it can go back to a supplier, because the return has a value |
| C-43 | The supplier's invoice arrives with the goods. The goods and the invoice are recorded together in one step |
| C-117 | Every supplier invoice shows its total, what is paid, and what is left, and is unpaid, partly paid, or paid. A payment for an invoice counts on that invoice. A payment without an invoice, and the value of supplier returns, count on the oldest invoices first. This is calculated each time and never typed. What the supplier is owed in total stays the same whichever invoice is paid |
| C-118 | A supplier invoice always has products: goods and money are never recorded apart (C-43). The same invoice number of the same supplier is refused the second time. The invoice can have a last day to pay. After it, an unpaid invoice is late, and is on the home page of people with "Money" and the owner |
| C-119 | What the wholesaler owed a supplier before Cosmo is written once, as an amount, by a person with "Money". It is paid like an invoice, has no products, and never changes the stock. A mistake is cancelled with a reason and written again (C-10), and only when no payment was made for it |
| C-120 | A medicine on a supplier invoice is bought in one of two ways: the public price and the supplier's discount in percent, or the unit cost. With a discount, the backend calculates the unit cost, rounded to the piaster. The discount can be 0, for a medicine that is hard to find. A cosmetic has no public price set by the state, so it always has a unit cost. The public price on the invoice never changes the product: only the owner changes prices (C-64). The person is told when the two are different |
| C-45 | "Near expiry" means six months before the expiry date. It is fixed |
| C-75 | A new cost price on a receipt updates the product's cost price automatically, and fills it when it is empty. Old cost prices stay in the history |
| C-25 | Stock is reserved the moment the customer places the order, before acceptance. On hand decreases only when the goods leave the warehouse |
| C-54 | A customer cannot order more than the available quantity |
| C-55 | Expired batches cannot be picked. Batches close to expiry show a warning |
| C-56 | Customers see "in stock" or "out of stock", not exact quantities |
| C-122 | When a product has stock that expires soon (C-45), customers and sales employees see the nearest expiry date in the catalog and in the cart, before they order. Units already in the box of another order do not count. The quantity is not shown (C-56). It only informs: the product can still be ordered |

### Orders

| ID | Decision |
|---|---|
| C-24 | Orders are accepted by hand. The stock manager accepts or rejects each order, and the owner can too. A rejection needs a reason, and the customer sees it |
| C-32 | Sales employees can place an order for a customer |
| C-76 | The owner can set a minimum order value. It is off by default. When it is on, a customer cannot place an order below it |
| C-77 | One order is prepared by one stock manager at a time. Another person cannot open it while it is being prepared, and sees who has it. The owner can take it over |
| C-35 | An order that waits more than 5 working hours for acceptance is reported to the owner on the home page and as an alert. It is never cancelled automatically. The owner can cancel it with a reason, and the customer is notified |
| C-37 | The owner sets working hours: open days, opening time, and closing time, with a "closed today" switch. Customers see whether the warehouse is open or closed. Customers can place orders while it is closed, and they are told the order will be reviewed when it opens |
| C-38 | The stock manager can reduce a quantity or remove a product, when accepting an order or when preparing it. A reason is required. A quantity can never be increased. This replaces the old assumption A-08 |
| C-39 | The customer can mark products in the cart as "must have". If a normal product is reduced or removed, the order continues and the customer is informed. If a must-have product is reduced or removed, the order becomes "Waiting for customer", and the customer accepts the change or cancels the order. If the customer does not answer within 5 working hours, it is reported to the owner and not cancelled automatically |
| C-41 | The owner can put an offer on a product: a percent discount, or bonus units such as "buy 10, get 1 free". An offer is the same for every customer and can have a start and end date. Bonus units are reserved and delivered like normal units and appear on the invoice at price zero |
| C-57 | A customer can cancel until preparation starts. The owner or stock manager can cancel until the trip starts |

### Payment

| ID | Decision |
|---|---|
| C-15 | Payments are recorded by hand. No payment gateway |
| C-16 | Payment methods include cash on delivery, credit, InstaPay, Vodafone Cash, and others |
| C-17 | Invoice payment status is Unpaid, Partially paid, or Paid |
| C-26 | Each customer has a "credit allowed" switch. Without it, the customer pays when the order arrives: cash, InstaPay, or Vodafone Cash. With it, the customer pays later. The credit period is set per customer, and starts at 30 days |
| C-27 | The delivery person records the payment they collected. The accountant then confirms or rejects it. An invoice counts as paid only after the accountant confirms. For cash, the accountant enters the money of the whole trip once: when it is exactly the expected amount, all cash payments of the trip that wait are confirmed. When it differs, nothing is confirmed by itself, and each payment is checked alone. InstaPay and Vodafone Cash are always checked one by one |
| C-33 | A credit invoice past its due date is shown as overdue to the owner and accountant. The system does not block the customer automatically |
| C-36 | The credit period starts on the invoice date |
| C-78 | Invoice numbers are a running number per wholesaler and year, for example INV-2026-00001 |
| C-79 | The printed invoice shows the wholesaler's details, the customer, products, quantities, prices, offers, total, and for credit invoices the due date |
| C-115 | Everyone who may open an invoice can print it, or get it as a PDF in the language of the screen. The PDF shows what C-79 lists, and what is paid and remaining on that day. The server makes it each time from the saved invoice and does not keep it. To send it, the person shares the file from their own phone, for example on WhatsApp: the app sends nothing (C-46). It is not the electronic invoice of the tax authority |
| C-80 | A customer cannot pay before delivery in the first version |
| C-69 | A return first reduces the unpaid part of its invoice. If the invoice is already paid, the wholesaler and the customer choose: money back, or a credit on the customer's balance. The accountant records the refund by cash, InstaPay, or Vodafone Cash, and the owner gets an alert |
| C-58 | The invoice is always created on delivery |
| C-59 | Each payment is recorded against one invoice |
| C-112 | What a customer owed before Cosmo is written once, as an amount and a last day to pay, by a person with "Money". It is an invoice without an order or products, numbered OLD-2026-00001: it is paid, becomes overdue, and shows on the statement like the others. It is never counted as a sale. A mistake is cancelled with a reason and written again (C-10), and only when nothing is paid on it |

### Delivery and returns

| ID | Decision |
|---|---|
| C-19 | Returns are their own module, linked to the original order or invoice |
| C-20 | Delivery uses trips with several orders, manual stop order, and a delivery view on the phone |
| C-21 | Delivery results are Delivered or Failed. A failure needs a reason |
| C-28 | A person with "Delivery planning" assigns ready orders to delivery people and follows them. A trip can go to anyone with "My deliveries", or to the owner |
| C-81 | The delivery person can change the order of stops during the trip. The change is recorded |
| C-82 | Customer returns have no fixed time limit. The employee decides when creating the return |
| C-114 | A return with the reason "expired" shows the last day to collect it from the customer: 15 days after it was created (A-39). When 5 days or less are left, or it is late, it is on the home page of people with "Returns" and the owner. The customer does not see the date. Nothing is blocked |
| C-83 | A high-value return needs no approval step. The owner gets an alert for every completed return |
| C-44 | The customer signs a paper on delivery, and the wholesaler keeps it in their own way. The app does not follow the paper. A trip closes when its cash is handed over and its payments are checked |
| C-47 | Items the customer refuses at the door are handled as a return, with a reason. There is no "Partially delivered" status |
| C-60 | The stock manager chooses whether returned goods go back to sellable stock or to damaged stock. The customer gets a credit on their balance |
| C-61 | Goods come back to the warehouse. The stock manager confirms they are back, and the order is ready for a new trip or is cancelled |
| C-62 | An employee creates the return. Customers can see their returns but cannot create them |
| C-63 | For returned goods bought with a bonus offer, the credit for each unit is the amount paid for the line divided by all its units, including the free ones |

### People

| ID | Decision |
|---|---|
| C-22 | The work is divided into eleven boxes: Selling, Orders, Preparation, Delivery planning, My deliveries, Products and stock, Suppliers, Returns, Money, Reports, and Activity log. A box is on or off for a person, without levels, and it brings everything its work needs. The owner has every box, always. Work that nobody has a box for is the owner's, alerts included |
| C-29 | The owner creates each employee account with a name and a password. The employee must change the password at first login |
| C-123 | An employee has a first and a last name, and two employees of one wholesaler never have the same name, so the activity log is always clear. Another spelling (أحمد, احمد) is the same name. Employees who left count too. The owner adds a third name when needed. A name written before this rule stays until someone changes it |
| C-85 | The first version has five reports: sales, stock value, customer balances, supplier balances, and stock close to expiry. More are added only when real users ask |
| C-30 | The activity log shows who did what and when, every line with the person's name. The owner reads it, and anyone with the "Activity log" box. That person sees everything in it, prices and amounts included. The owner gets an alert only for important events: a rejected order, a cancelled order, a stock correction, a payment the accountant rejected, a refund, an order or a customer answer waiting more than 5 working hours, and a supplier return |
| C-31 | The owner chooses the boxes of each employee: one or more, and they add up. No job name is saved. A change works on the person's next request, without a new login. One person may have both "My deliveries" and "Money", so they can confirm cash they collected: the app warns the owner, and allows it |
| C-34 | Accepting orders and preparing them are two boxes, "Orders" and "Preparation". One person can have both |
| C-64 | Each box can do what the table in [User stories](user-stories/README.md) shows. Only the owner, never a box: employees and their boxes, settings, selling prices, offers, credit for a customer, and turning a customer off |
| C-108 | A wholesaler has exactly one owner, made by the platform team with the wholesaler. Nobody can make a second one, give the owner boxes, or turn the owner off. The owner's name can be changed |
| C-109 | The home page of an employee is one list of the work that waits for them: problems first, then the work in the order of the day. A line shows a number and opens a list with exactly that number of items. Nothing with zero is shown. Orders that wait for a customer's answer, trips on the way, and supplier invoices that are not late are not work for now, so they are only in their own pages. An order that waits too long is a problem, and is shown (C-35, C-39) |
| C-110 | The usual case of each daily step is one button: "Accept and prepare" (for someone with both "Orders" and "Preparation"), "The order is ready" for all products at once, and "Delivered and paid in cash". Such a button does all of its steps or none, a second tap counts once, and each step is recorded with its person and time, as if it was done alone. The suggested batches are filled in before anything is picked, and a product is opened only when something is different |
| C-111 | The person who prepares an order can report a problem to the manager, with a reason. The managers are the people with "Orders", because they can change or cancel the order. If there is no other one, the alert goes to the owner. The order shows "Problem" to employees, never to the customer, until a manager or the owner marks it solved. Both steps are in the activity log with their person. The order does not stop: it can still be prepared and delivered. Fewer pieces than ordered are not a problem to report, but a changed quantity (C-38) |
| C-86 | Each wholesaler has its own login link, for example `cosmo.app/ahmed-pharma`. A phone number is unique only inside one wholesaler |
| C-87 | A customer who forgets the password taps "forgot password". The owner or a person with "Selling" sets a temporary password and sends it by WhatsApp to the phone number on file. A forgotten owner password is reset by the platform team after checking the owner's identity by phone |
| C-88 | A nightly job compares stored totals with the documents behind them and warns the developer if they differ |
| C-89 | pnpm monorepo, Next.js with Tailwind and next-intl, Express, Kysely, SQL migrations, Zod, Vitest, Playwright, Docker Compose, GitHub Actions. See [Project structure](technical/03-project-structure.md) |
| C-90 | Sessions are stored in the database and sent in an HttpOnly cookie. No JWT tokens |
| C-91 | Customers 30 days, employees 12 hours, platform administrators 1 hour with a second factor |
| C-92 | Password reset by SMS code is planned for a future version, not the first one. The design keeps room for it: a new notification channel (C-46), a `login_codes` table, and two requests. Until then, C-87 applies |

### Platform admin panel

See [Platform admin panel](workflows/13-platform-admin-panel.md).

| ID | Decision |
|---|---|
| C-98 | The person who runs the platform has a private panel with its own login: email, password, and a code from an authenticator app. It shares no table, cookie, or session with wholesalers. Admins are created and reset only by a command on the server |
| C-99 | *Changed by C-105.* The panel shows counts only: customers, employees, orders this month, last activity. It never shows prices, money, customers, products, orders, or invoices. It shows the owner's name and phone number, for a password reset |
| C-105 | The panel also shows the pharmacies and products of every wholesaler, by name, to look at only. Prices, money, stock, orders, and invoices stay hidden, selling prices included |
| C-107 | People of a stopped wholesaler who try to log in see that the warehouse is not available now, not "wrong password" |

### Product images and suggestions

See [Product images](workflows/14-product-images.md) and [Product suggestions](workflows/15-product-suggestions.md).

| ID | Decision |
|---|---|
| C-104 | Product images are stored in Cloudflare R2. An uploaded photo may be up to 10 MB |
| C-106 | Every wholesaler has its own products, photos, and barcodes. The platform shares only suggestions: a name and, if there is one, a photo. A product made from a suggestion is a separate copy |

### AI assistance

See [AI assistance](workflows/11-ai-assistance.md).

| ID | Decision |
|---|---|
| C-93 | Pharmacies and sales employees can turn a shortage list (sheet, photo, text, or voice, C-121) into a cart. Rows are matched by barcode, then by names confirmed before, then by catalog search, then by an LLM. A person reviews every row before it goes into the cart. The order then follows every normal rule |
| C-94 | The stock manager can turn a photo or PDF of a supplier invoice into a receipt draft. Nothing changes until the stock manager checks and confirms it. Products missing from the catalog are never created automatically |
| C-95 | AI suggests, code checks, a person confirms. AI never sets prices, moves stock, accepts orders, or confirms payments. AI is on for every wholesaler when the server has a key, with no setting. A fixed limit of 5 US dollars a month per wholesaler, only the needed data is sent, the page says so where a photo or invoice is added, and every feature still works when the LLM is not available |
| C-96 | Shortage sheets are read on the device and only row text is sent. Photos and invoice files are read and not stored |
| C-97 | Names a customer or a supplier used for a product are remembered once a person confirms the match, so later uploads match without the LLM |
| C-102 | Free (bonus) units on a supplier's invoice count in the received quantity. The unit cost is the amount paid for the line divided by all its units, free ones included, the same idea as C-63. Such lines, and lines with a discount, are always marked for the stock manager to check |
| C-103 | An invoice is read one photo or one PDF at a time. Reading another page adds its lines. The filled form stays in the browser tab until the stock manager confirms the receipt or discards the reading |
| C-121 | A pharmacy, or a sales employee after choosing the customer (the same people as the photo), can say the shortage list aloud. The result is the same review screen as a sheet, text, or photo: the voice never adds to the cart or orders by itself. One recording is at most 2 minutes; at the limit it stops by itself and is read. The person can record again from the review screen to add more rows, up to 200 rows in total. A speech-to-text service (ElevenLabs) writes the words, the LLM splits them into rows, and the rows are matched as usual. It needs the keys of both services; without one, the page says it is not ready and everything else works. The recording is sent to that outside company, with names of products, and the page says so. Cosmo does not keep the recording (as in C-96). The company may keep it: zero retention there is only for enterprise customers. The cost counts in the 5 dollars a month of C-95, and each request is logged. The recording, the words, and product names are never written to a log |

## Assumed — please confirm

| ID | Area | Assumed default | Why this default |
|---|---|---|---|
| A-32 | AI model | Test Claude Haiku 5.5 and Claude Opus 5.5 on real samples, then choose by measured accuracy and cost | Haiku is far cheaper and may be enough for matching; Opus is stronger for messy photos. Only real samples can show it |
| A-33 | Shortage list steps | Both steps, without and with the LLM, were built together at the project owner's request. The LLM still only gets the rows that are left. Measure on real sheets how many rows need it | The first plan was to add the LLM only after real sheets showed how many rows fail. That measurement is still needed to choose the model (A-32) and the limit (O-11) |
| A-34 | Photos per product | One photo per product | Enough to recognise the pack; more can be added later without changing the first one |
| A-35 | Who changes photos | The owner and the stock manager, the same people who edit products | Follows C-64; a photo is part of the product |
| A-36 | Photo format | Re-saved as WebP at 1200 px and 320 px, metadata removed, the original not kept | Small files for weak connections; removes hidden data such as location |
| A-37 | Photo addresses | Public R2 address with random file names | Customers see the photos anyway; public files load fastest and cost nothing to serve |
| A-38 | Old photos | Deleted from R2 when replaced or removed. A failed delete does not stop the change | Keeps storage clean without making uploads fragile |
| A-39 | Collecting expired medicine | 15 days from the request, reminder from 5 days before | From news about decision 715 of 2026 of the Egyptian Drug Authority. We did not read the official text. A lawyer must confirm the days, and if medicine warehouses are covered. The news also speaks of a 3% limit, fines, and returning goods to the manufacturer in 15 days: none of these is in the app |
| A-40 | Who records money paid to a supplier | A person with "Suppliers" can write what was paid at the moment they save an invoice. Later payments, cancelling a payment, and old debts need "Money" | The person who receives the goods often hands over the cash. The rest stays with the accountant |
| A-41 | Two discounts on one line of a supplier invoice | The person writes one discount: the total of them. If the invoice counts them another way, they write the unit cost | A second discount is common in Egypt, but suppliers count it in different ways |
| A-42 | Speech to text | ElevenLabs Scribe v2 (`scribe_v2`), with Arabic as the language. Cost is counted at 0.22 US dollars an hour of sound, 20% more when product names are sent as hints | Not yet tried on real Egyptian medicine names. The price comes from price comparison sites: it was not checked on the official page |

## Open — needs a decision

| ID | Area | Question | Why it matters |
|---|---|---|---|
| O-12 | AI samples | Can we get real shortage sheets, photos, and supplier invoices, and recordings of pharmacists saying their list, with private details removed? | Needed to test accuracy, choose the model (A-32), and check speech to text (A-42) |

Hosting is also open: see the [Release checklist](RELEASE-CHECKLIST.md).

## Change history

| Change | What happened |
|---|---|
| Order acceptance | Was assumed automatic (A-03). Now confirmed manual, by the stock manager (C-24) |
| Stock deduction | Was assumed (A-04). Now confirmed (C-25) |
| Sales orders | Was assumed (A-13). Now confirmed (C-32) |
| Credit | Was assumed (A-14). Now confirmed with a credit period (C-26, C-33) |
| Cash on delivery | Was assumed (A-16). Now confirmed for every method collected at delivery (C-27) |
| Trip planning | Was assumed for the manager (A-21). Now confirmed for the new delivery manager role (C-28) |
| Roles | Manager removed. Stock manager replaces Warehouse. Delivery manager added. Driver renamed Delivery (C-22) |
| Permissions | Was open (O-07). Then a proposal (A-23), now confirmed (C-64) |
| Slow acceptance | Was open (O-11). Now confirmed: report to the owner (C-35) |
| Credit period start | Was assumed (A-24). Now confirmed (C-36) |
| Slow acceptance | The limit is now 5 working hours (C-35) |
| Working hours | New (C-37) |
| Preparing less than ordered | Was assumed (A-08). Now confirmed, and extended to acceptance, with "must have" products (C-38, C-39) |
| Settings | Confirmed: few settings, open for more later (C-40) |
| Discounts and bonus units | Was open (O-01). Now confirmed (C-41). The return rule is now confirmed too (C-63) |
| Supplier returns | Was open (O-02). Now confirmed (C-42) |
| Purchase invoice timing | Was open (O-03). Now confirmed: one step (C-43) |
| Proof of delivery | Was open (O-04). Now confirmed: signed paper, checked by the delivery manager (C-44) |
| Near-expiry period | Was open (O-06). Now confirmed: six months by default (C-45) |
| Outside notifications | Was open (O-08). Now confirmed: inside the app only (C-46) |
| Items refused at the door | Was open (O-10). Now confirmed: handled as a return. "Partially delivered" is removed (C-47, C-21) |
| Supplier return approval | New setting, off by default (C-65) |
| Product fields | Was open (O-05). Now confirmed (C-66, C-67, C-68, C-70) |
| Extra product fields | New: the owner can add up to 20 fields of their own (C-71) |
| Refunds | Was open (O-09). Now confirmed (C-69) |
| Phase questions | The small questions from the sub-plans are now confirmed (C-72 to C-85) |
| AI assistance | Order from a shortage list and reading supplier invoices added to the plan (C-93 to C-97). Model choice and steps assumed (A-32, A-33). Cost limit and samples open (O-11, O-12) |
| Reading supplier invoices | Free units, discounts, and invoices with several pages decided while building phase 12 (C-102, C-103) |
| Shortage list built | Both steps were built together (A-33). Pasted text is read by code, so it works without AI |
| Product images | Storage confirmed: Cloudflare R2 (C-104). Details assumed (A-34 to A-38) |
| Platform panel | Counts only (C-99) became names without prices (C-105), at the project owner's request. Suggestions added (C-106) |
| Technical assumptions | A-26 to A-31 confirmed as C-86 to C-91. SMS reset planned for later (C-92) |
| All assumptions | The project owner confirmed every assumed default. A-01 to A-25 became C-48 to C-64 |
| Simpler products and settings (refactor phase 1) | Only two names and a price are required (C-66). Three settings remain (C-40), so C-26, C-45, C-58, C-65, and C-95 became fixed. Own product fields removed (C-71). Signed papers no longer followed (C-44, C-30). O-11 answered: 5 US dollars (C-95) |
| Boxes (refactor phase 2) | The five job roles became ten boxes (C-22, C-31, C-34, C-64), and the owner is fixed (C-108). Older decisions and documents still use job names: the table in [User stories](user-stories/README.md) says which boxes each one means |
| Activity log (refactor phase 3) | It was only for the owner. Now it is the eleventh box, at the project owner's request (C-22, C-30, C-64) |
| Home pages (refactor phase 4) | The dashboard with 22 numbers became one list, "Do this now" (C-109), and the pharmacy home shows the order that is on its way |
| Faster daily work (refactor phase 5) | One button for the usual case of accept, prepare, and deliver (C-110). Cash that matches confirms the cash payments of the trip (C-27) |
| Checklist and problems | The preparation page became a checklist, after a comparison with other systems, and a problem can be reported to the manager (C-111). It went to the owner for a short time, and was changed at the project owner's request |
| Ready for the market | Old debts (C-112), the pharmacist discount (C-113), and the last day to collect expired goods (C-114), after a comparison with other systems |
| Invoice file | An invoice can be a PDF, shared from the person's own phone (C-115) |
| Opening stock from a sheet | Added and removed on the same day by the project owner. Import is for product data only (C-116) |
| Supplier invoices | Paid and left on each invoice, a last day to pay, and old debts to suppliers (C-117 to C-119), at the project owner's request. Late supplier invoices are now on the home page, which changes C-109 |
| Supplier discount | Medicines are bought by public price and discount (C-120), at the project owner's request, the same way they are sold (C-113) |
| Order by voice | A shortage list can be said aloud (C-121), at the project owner's request. The speech service is assumed (A-42) |
| Near expiry before ordering | The pharmacy sees the nearest expiry date before it orders (C-122), confirmed by the project owner |
| Names of employees | First and last name, never the same twice (C-123), at the project owner's request |

## How decisions change

When the project owner confirms an assumption, it moves to the Confirmed table with a new C number. When an open item gets an answer, it moves to Confirmed too. Documents that mention the old ID are updated in the same change.
