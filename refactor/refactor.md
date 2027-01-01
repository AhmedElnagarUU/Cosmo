# Refactor plan: a simpler Cosmo, built from boxes

**State:** a plan, waiting for the project owner. No code has changed. The rules here are proposals: they become decisions (C-…) only after you answer [the questions](#questions-for-you).

[README.md](README.md) already describes four agreed changes in detail: remove extra fields, lock the owner, remove the AI settings, and add the number on "Orders". This plan says when each one is done and does not repeat it.

## 1. What we want

Cosmo should fit a small or medium wholesaler: about 1 to 15 employees, where one person often does three jobs.

| Problem today | Checked in the code | Goal |
|---|---|---|
| Too many settings | 9 settings, plus a screen for extra fields | 3 settings |
| Adding a product is long | A medicine needs 11 answers, and nothing marks which fields are required | 3 required fields: Arabic name, English name, and price, marked with * |
| Too many menu links | The owner sees 24 | 11 |
| Home is a wall of numbers | The owner gets 22 numbers in three groups. The zeros are shown too | One short list: "Do this now" |
| Home opens the wrong list | "Orders to prepare", "waiting for customer", and "waiting too long" all open the **new orders** tab. This breaks a rule in the SRS | Every line opens exactly its own list |
| Employee roles are fixed | 5 job roles. "Stock manager" gives orders, preparation, products, suppliers, and returns together. You cannot give only one | The owner chooses boxes for each person |
| Too many taps | Picking 10 products needs at least 20 taps. Cash from a trip is checked twice | One tap when everything is normal |

**The rule for every choice in this plan:** the normal case is one tap. Extra steps appear only when something is wrong.

## 2. The boxes

A **box** is one part of the work, with its own screens, its own stories, and its own needs. The owner gives boxes to employees. Boxes replace the five job roles.

### Rules for boxes

1. A box is on or off for a person. There are no levels inside it, such as "view" or "edit".
2. A person can have any number of boxes. They can do everything their boxes allow.
3. The owner has every box, always. There is one owner, who cannot be changed ([README, item 2](README.md#2-lock-the-owner-role)).
4. A box brings what it needs. The owner never has to think "to use this box I must also give that one".
5. A box that nobody has is simply the owner's work. So the business does not need a second switch to turn features off.
6. The menu, the home page, the notifications, and the backend checks all come from the boxes. One list in the code decides all four.

### The list

| # | Box | What the person can do | What it brings to look at | Comes from today's role |
|---|---|---|---|---|
| 1 | **Selling** (البيع) | Add customers, order for a customer, use a shortage list, start a return, reset a customer's password | Products, prices, available quantity, the customer's orders, invoices, and balance | Sales |
| 2 | **Orders** (الطلبات) | Accept, reduce, reject, and cancel orders | The customer, available quantity | Stock manager |
| 3 | **Preparation** (التحضير) | Pick and pack accepted orders. Reduce when something is missing | Batches of the ordered products | Stock manager |
| 4 | **Delivery planning** (تنظيم التوصيل) | Make trips, choose the delivery person, follow trips | Ready orders, customer address and phone | Delivery manager |
| 5 | **My deliveries** (توصيلاتي) | Start own trips, deliver, report a failure, record the payment | Own stops only | Delivery |
| 6 | **Products and stock** (المنتجات والمخزون) | Add and change products, photos, categories, and imports. Correct stock, record damage, see near expiry | Cost price, stock value | Stock manager |
| 7 | **Suppliers** (الموردون) | Add suppliers, receive goods, read a supplier invoice, return goods to a supplier | Products, cost price, what we owe | Stock manager |
| 8 | **Returns** (المرتجعات) | Start a return, check returned goods, take back goods from a failed delivery | The order and its batches | Stock manager |
| 9 | **Money** (الحسابات) | Confirm payments, receive trip cash, record payments, refunds, and supplier payments | Invoices, balances, customers, orders, trips, cost price, supplier receipts | Accountant |
| 10 | **Reports** (التقارير) | Read the five reports (C-85) | | New. Only the owner has it at first |
| 11 | **Activity log** (سجل النشاط) | Read who did what and when, with every person's name | Everything that is in the log | New, added in phase 3. Only the owner has it at first |

**Only the owner, never in a box:** employees and their boxes, settings, selling prices, offers, credit for a customer, and turning a customer off.

### How the owner gives boxes

The employee page has a name, a phone number, and eleven cards. Each card has a picture, the box name, and one sentence, for example "Accepts and rejects orders". Tap to switch on.

- **Quick start buttons** (Sales, Warehouse, Delivery, Accountant) were built, then removed at the project owner's request: the person ticks the cards.
- **At the bottom:** "Ahmed will see: Orders, Preparation, Returns", in the same words as Ahmed's menu.
- **A warning, not a block:** if one person has both "My deliveries" and "Money", they can confirm cash that they collected. In a small business this is normal, so it is allowed.

### Three examples

| Business | Boxes |
|---|---|
| 1 person | The owner does everything. No employee is needed |
| 4 people | Owner. Warehouse: Orders, Preparation, Products and stock, Suppliers, Returns. Driver: My deliveries. Office: Selling, Money |
| 12 people | Three people with only Preparation. Two with only Orders. One with only Suppliers. This is impossible today |

## 3. The stories inside each box

Every existing story goes into one box, so nothing is forgotten. The story text stays in [docs/user-stories](../docs/user-stories/README.md). In phase 6 those files are ordered by box, not by role.

| Box | Keep | Change | Delete |
|---|---|---|---|
| Selling | SAL-01 to SAL-06, OWN-03 | | |
| Orders | STK-03 to STK-05, STK-17, STK-18, OWN-08 | | |
| Preparation | STK-06, STK-07, STK-09, STK-10 | STK-08, STK-11: one tap to accept every suggested batch | |
| Delivery planning | DM-01, DM-03 to DM-05 | DM-02: fewer choices | DM-06 signed papers |
| My deliveries | DEL-01 to DEL-03, DEL-06 to DEL-08 | DEL-04, DEL-05: delivered and paid in one tap | |
| Products and stock | STK-14 to STK-16 | OWN-06: only the two names and the price are required | OWN-15 extra fields |
| Suppliers | STK-01, STK-02, STK-19, STK-20 | | OWN-14 approve a supplier return |
| Returns | STK-12, STK-13 | Both in one screen | |
| Money | ACC-01, ACC-04 to ACC-13 | ACC-02, ACC-03: check trip cash once, not twice | |
| Reports | OWN-12 | | |
| Owner only | OWN-04, OWN-05, OWN-07, OWN-10, OWN-11, OWN-13 | OWN-01 boxes, OWN-02 three settings, OWN-09 new home | OWN-16 AI settings |
| Customer (not a box) | CUS-01 to CUS-17 | The home page | |

### New text for OWN-06

As an owner, I want to add a product with only its names and price, so that I can fill my catalog quickly.

- [ ] I can save with only the Arabic name, the English name, and a selling price. All three are marked with *
- [ ] All other fields are optional and closed under "More details"
- [ ] If I forget a required field, I see the message next to it and lose nothing I typed
- [ ] A product with only its names and a price can be received, ordered, prepared, delivered, and invoiced
- [ ] "Save and add another" opens an empty form with the same type

### New stories

**BOX-01 Give boxes to an employee.** As an owner, I want to choose the parts of the work for each employee, so that each person sees only their work.

- [x] I can switch each of the boxes on or off for a person
- [x] I tick the boxes one by one (the quick start buttons were removed later)
- [x] I see what the person will see before I save
- [x] An employee with no box cannot be saved
- [x] The change works on the person's next tap, without a new login
- [x] The activity screen shows who changed the boxes, with the old and new list

**BOX-02 See only my work.** As an employee, I want to see only my boxes, so that I am not lost.

- [x] My menu, home page, and notifications show only my boxes
- [x] The backend refuses everything outside my boxes, even with a direct link
- [x] With one box, the app opens directly on its screen

**HOME-01 Know what to do now.** As an employee, I want one short list of waiting work, so that I can start without searching.

- [x] Each line is an action, for example "Accept 3 new orders"
- [x] The most urgent line is first
- [x] A line opens a list with exactly that number of items
- [x] Nothing with zero is shown. With no work, I see "All done"

## 4. What we delete

| # | Delete | Decision that changes | What happens instead |
|---|---|---|---|
| D1 | Extra product fields | C-71, C-40 | Nothing. The fixed fields stay (C-66). [README, item 1](README.md#1-remove-extra-fields) |
| D2 | AI settings and AI cost | C-95 | Always on, with a fixed limit. [README, item 3](README.md#3-remove-ai-help-from-the-wholesalers-settings) |
| D3 | Setting: invoice timing | C-58 | The invoice is always made on delivery, as the default today |
| D4 | Setting: approval of supplier returns | C-65 | The person confirms alone and the owner gets an alert, as the default today |
| D5 | Setting: near-expiry months | C-45 | Always 6 months, as the default today |
| D6 | Setting: default credit days | C-26 | A new credit customer starts at 30 days. The owner still changes it for each customer |
| D7 | Tracking of signed papers | C-44, C-30 | The driver still gets a signature. The app does not follow the paper. A trip closes when its money is checked |
| D8 | The five job roles | C-22, C-31, C-64 | Boxes |

**Settings that stay (3):** working hours, closed days, and minimum order value. The 5-hour warning (C-35) needs the first two.

**We looked at these and keep them:**

- **"Must have" products (C-39).** They cost the staff no extra tap, and they protect the pharmacy.
- **Accepting orders by hand (C-24).** This is a real decision.
- **All stock, money, and separation rules in [SRS](../docs/SRS.md#rules-that-must-always-be-true).** Simple screens must not make the numbers less safe.

## 5. Simpler daily work

| Step | Today | After |
|---|---|---|
| Accept | Accept, then find the button to start preparing | If the person also has Preparation: one button, **Accept and prepare** |
| Pick | For each product: "use recommended", then "save". Saving one product also clears unsaved numbers on the others | The suggested batches are already filled in. One button: **The order is ready**. Open a product only if something is different |
| Plan a trip | Choose orders, choose a person, create | The same, but the person is already chosen if there is only one |
| Deliver | Delivered, confirm, record payment, save: 4 taps | One button: **Delivered and paid in cash**. Other buttons for "other payment", "some items refused", and "not delivered" |
| Check the money | Enter the cash for the trip, then also confirm each payment | Enter the cash once. If it matches, all cash payments of the trip are confirmed. If not, check them one by one. InstaPay and Vodafone Cash are still confirmed one by one |
| Give a reason (done in phase 3) | A plain browser pop-up | A proper small window with common reasons to tap |

What does not change: every step is still recorded with who and when, picking still blocks expired batches (C-55), and a payment still counts only after someone with Money confirms it (C-27).

## 6. Simpler screens

### Menu

The owner sees 11 links, not 24. An employee sees only the links of their boxes.

| New link | Replaces |
|---|---|
| Home | Home |
| New order | Cart, Shortage list |
| Orders | Orders, with preparation inside |
| Delivery | Delivery, My trips |
| Returns | Returns, Goods back |
| Products | Products, Stock, Lists (as tabs) |
| Suppliers | Suppliers, Receipts, Supplier returns (as tabs) |
| Customers | Customers, Password resets |
| Money | Payments, Invoices, Balances (as tabs) |
| Reports | Reports, Activity log (as tabs) |
| My business | Employees, Settings |

Notifications stay as the bell at the top. Extra fields is deleted.

### Add a product

Asked for by the project owner. This changes C-66 and [Product fields](../docs/workflows/10-product-fields.md).

```text
Add a product
  [ Medicine ]  [ Cosmetic ]        already chosen: the same as last time

  Name in Arabic *     ____________
  Name in English *    ____________
  Selling price *      ____________

  > More details (optional)

  [ Save ]     [ Save and add another ]
```

- **Only three fields are required**, and each has a *. Everything else is under "More details", closed at first: photo, barcode, brand, category, unit, pack size, cost price, fridge, batch tracking, the medicine or cosmetic fields, and the description.
- The name is required in both Arabic and English, as today. Decided by the project owner.
- An empty detail is not shown to pharmacies. It never shows as an empty line or a "-".
- The same three fields are the only required ones when editing a product and when importing a sheet.

Three empty fields need care, because they are used in other places:

| Empty field | What the app does |
|---|---|
| Cost price | Shows "not known", never 0. The first receipt fills it (C-75). The stock value report says how many products have no cost |
| Storage | Saved as "not known", never as "room temperature". A wrong guess could spoil a medicine |
| Batch tracking | On, as today. So expiry is still followed |

**The * rule for the whole app:** every form marks its required fields with *, and optional fields have no mark. A missing field shows a message next to it, and the page moves to it.

### Settings

One page with three lines. Each line shows its value now, and a tap opens it.

```text
Settings
  Working hours         Sat to Thu, 9:00 to 17:00     >
  Closed days           None                          >
  Minimum order         Off                           >
```

- **Working hours:** tap the open days, then choose one opening and one closing time for all of them. "Different hours for one day" is a small link.
- **Closed days:** a "Closed today" button, or choose a date.
- **Minimum order:** off, or an amount.

### Home page for employees

```text
Good morning, Ahmed              Open now

DO THIS NOW
  !  1 order is waiting too long          >
     Accept 3 new orders                  >
     Prepare 5 orders                     >
     Check cash from 1 trip               >

TODAY   (owner only)
  Sales 12,400     Customers owe us 38,000
```

- No list of latest orders and no row of zeros.
- **The order of the lines:** first problems (late orders, failed deliveries, overdue invoices), then work in the order of the day: accept, prepare, deliver, money, returns.
- At most 6 lines, then "Show all".

### Home page for pharmacies

A pharmacy opens the app to order again or to ask "where is my order?". So the page has, from top to bottom:

1. Search
2. My order now, with its status. Shown only if there is one
3. Two big buttons: **Order from my shortage list** and **See all products**
4. What I owe. Shown only if it is not zero

This removes the welcome picture, the four small tiles, and the six products that are not chosen for this pharmacy.

## 7. Phases

Each phase works alone, ends with passing tests (`pnpm check`), and is tried by you before the next one starts. Every phase updates its decisions, stories, texts (`ar.json` and `en.json`), and tests in the same change.

| Phase | Work | Finished when |
|---|---|---|
| **0. Agree** | You answer the questions below. The answers go into [Decisions](../docs/02-decisions.md) | No question is open |
| **1. Delete and shorten** (done, waiting for you to try it) | D1 to D7, the short product form, the new settings page, and * on every form. Less code first, so the later phases are smaller | A product is added with two names and a price, the settings page has 3 lines, and that product can go from cart to paid |
| **2. Boxes** (done, waiting for you to try it) | D8, the locked owner, BOX-01, BOX-02 | Every request is tested with and without its box, and existing employees can do their work |
| **3. Menu and screens** (done, waiting for you to try it) | The 11 links, joined screens, and the number on Orders ([README, item 4](README.md#4-small-number-on-orders-for-orders-that-wait-for-approval)) | Old links still open the right place |
| **4. Home pages** (done, waiting for you to try it) | HOME-01 and the pharmacy home | Every line opens a list with the same number |
| **5. Daily work** (done, waiting for you to try it) | Section 5 | A normal order with 10 products is picked in 2 taps |
| **6. Clean and try** | Story files by box, remove unused code and texts, and a trial with a real wholesaler's staff | A new employee completes one order without help |

## 8. Technical notes

**One list of boxes** in `packages/shared/src/boxes.ts` replaces `roles.ts`: the box names, and which boxes open each action. The API, the menu, the home page, and the notifications all read it.

**Backend.** `requireRoles(...)` becomes `allow(...)`. There are 73 route checks to change. Some checks are hidden inside the code and are easy to miss:

- `billing.routes.ts`, `products.service.ts` (who sees cost and stock numbers), `reports.routes.ts`, `orders.routes.ts`
- `preparation.service.ts` and `delivery.service.ts` (the owner can continue someone else's work)
- `usersWithRoles` in `core/notifications.ts`, which decides who gets each alert
- `platform.service.ts`, which creates the first owner

**Database.** New numbered migrations only. Applied ones are never changed.

- New table `employee_boxes` with `wholesaler_id` and row level security (C-52)
- New column `employees.is_owner`, with a database rule for one owner per wholesaler
- Existing employees get boxes from the table in section 2. A test compares old and new access, so nobody loses something they use today by accident
- Product columns that are required today become optional: brand, category, unit, pack size, cost price, and the medicine details. All places that read them must accept an empty value, above all invoices, search, import, matching, and the stock value report
- The old roles table is removed only in phase 6, so phase 2 can be undone
- Before D4: a supplier return that waits for approval must be decided first. Before D7: trips that wait only for a paper are closed

**Safety.** "Delivered and paid" and "The order is ready" each do several things as one action: all or nothing, and a double tap counts once. Stock still moves only through `modules/stock` (C-09).

**Tests that change most:** `permissions`, `isolation`, `foundation`, `delivery`, `preparation`, `billing`, `reports`, and the browser tests `order-day` and `pages`.

**Not in this plan:** the platform admin panel, new features, and a new visual style. The colors and components stay.

## Questions for you

Answer with the number, for example "1 yes, 3 no". "Yes" means you accept the recommendation.

| # | Question | Recommendation |
|---|---|---|
| 1 | Are these the right ten boxes? | Yes. Fewer boxes would join different jobs. More would bring back the confusion |
| 2 | Do prices and offers stay with the owner only? | Yes, as today. A wrong price costs money at once |
| 3 | Delete the tracking of signed papers (D7)? | Yes. It adds one task for each delivery. But if you use the paper to win arguments with customers, keep it |
| 4 | Fix the four settings D3 to D6 at their default values? | Yes |
| 5 | Delete the saved data of extra fields? This cannot be undone | Yes, because the pilot has not started. Tell me if any real data exists |
| 6 | If a wholesaler has two owners now, who stays? | The oldest active one. The others get all ten boxes |
| 7 | Can the platform team move the owner to another person, if the business is sold? | Yes, but later, and only the platform team |
| 8 | When the trip cash matches, confirm all its cash payments together? | Yes |
| 9 | Which other pages are difficult for you, after the home page? | Name them, and they are added to phase 3 or 5 |
