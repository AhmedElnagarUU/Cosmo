# API design

The **API** is the list of requests the frontend (Next.js) sends to the backend (Express) (C-23). Every button that saves or loads something in the app calls one of these requests.

This document is the second part of the technical design. It builds on the [Database design](01-database-design.md). Labels such as (C-25) point to [Decisions](../02-decisions.md), and labels such as (CUS-07) point to the [User stories](../user-stories/).

## How to read this document

A request has a **method** and a **path**:

| Method | Meaning | Example |
|---|---|---|
| GET | Read something. Changes nothing | `GET /api/v1/orders` lists orders |
| POST | Create something, or do an action | `POST /api/v1/orders/{id}/accept` accepts an order |
| PATCH | Change some fields of something | `PATCH /api/v1/products/{id}` edits a product |
| PUT | Replace a whole list | `PUT /api/v1/settings/working-hours` saves the full week |
| DELETE | Remove something. Used only for things that are not history, such as a planned trip | `DELETE /api/v1/trips/{id}` |

`{id}` in a path is the uuid of one row. Every path starts with `/api/v1`. The `v1` lets us release a changed version later without breaking older apps. In the tables below, `/api/v1` is left out to keep them short.

"Who" names the boxes that can send the request, or Customer (C-22, C-64). One of the boxes is enough. The owner can send every employee request, so "Owner" is written only where nobody else can.

## The path of one request

Every request goes through the same steps inside the backend. Each step can stop the request with a clear error.

```mermaid
flowchart TD
    A[Request arrives] --> B{Logged in?}
    B -- No --> E1[401 Not logged in]
    B -- Yes --> C[Load the user, their boxes,<br/>and their wholesaler_id]
    C --> D{Does a box allow<br/>this request?}
    D -- No --> E2[403 Not allowed]
    D -- Yes --> F{Is the input valid?}
    F -- No --> E3[400 With the wrong fields named]
    F -- Yes --> G{Same idempotency key<br/>seen before?}
    G -- Yes --> R2[Return the first answer again]
    G -- No --> H[Run the business rule<br/>inside one database transaction]
    H --> I{Rule broken?<br/>For example not enough stock}
    I -- Yes --> E4[409 With the reason]
    I -- No --> J[Write the activity log<br/>and notifications in the same transaction]
    J --> K[200 or 201 with the result]
```

The `wholesaler_id` always comes from the logged-in user, **never** from the request. So a user cannot ask for another wholesaler's data even by changing the request by hand (C-52).

## Rules for every request

### Data format

| Thing | Format | Example |
|---|---|---|
| Body | JSON | `{"reason": "Out of stock"}` |
| Money | Text with two decimals, so no precision is lost | `"125.50"` |
| Quantity | Whole number | `12` |
| Date | Year-month-day | `"2026-11-19"` |
| Date and time | ISO format with time zone | `"2026-11-19T09:30:00+02:00"` |
| Language | The app sends `Accept-Language: ar` or `en`. Error messages come back in that language | (C-51) |

### Lists

Every list request accepts `page` and `limit` (at most 100), plus the filters named in the tables below. The answer always has the same shape:

```json
{ "items": [ ... ], "page": 1, "limit": 20, "total": 134 }
```

### Pressing twice (idempotency)

Every POST that creates or changes something important carries an `Idempotency-Key` header. It is a random code made by the app when the button is pressed. If the same request arrives twice, because of a double tap or a weak connection, the backend does the work once and returns the same answer both times (CUS-07, DEL-04). This matters most for the delivery person's phone.

```mermaid
sequenceDiagram
    participant P as Phone
    participant B as Backend

    P->>B: Mark delivered, key 7f3a
    B->>B: Save the result
    B--xP: Answer lost on a weak connection
    P->>B: Mark delivered again, same key 7f3a
    B->>B: Key already used, nothing new is saved
    B-->>P: Same answer as the first time
```

### Errors

Every error has the same shape, so the app can show it the same way everywhere:

```json
{
  "error": {
    "code": "NOT_ENOUGH_STOCK",
    "message": "Only 30 units of Panadol 500 mg are available",
    "details": { "product_id": "…", "available": 30 }
  }
}
```

| HTTP code | Error code | When |
|---|---|---|
| 400 | VALIDATION_FAILED | A field is missing or wrong. `details` names each field |
| 401 | NOT_LOGGED_IN | No session, or the session ended |
| 401 | PASSWORD_CHANGE_REQUIRED | First login. Only the change-password request works (C-29) |
| 403 | NOT_ALLOWED | The user's boxes do not allow this request (C-64) |
| 404 | NOT_FOUND | The row does not exist, **or it belongs to another wholesaler**. We never say which, so nobody can guess other wholesalers' ids |
| 409 | NOT_ENOUGH_STOCK | Ordering more than available, bonus units included (C-54) |
| 409 | STATUS_CHANGED | The action no longer fits, for example accepting an order that the customer just cancelled. The app reloads and shows the new status |
| 409 | BELOW_MINIMUM_ORDER | The order is below the minimum order value (C-76) |
| 409 | RULE_BROKEN | Any other business rule. `message` explains it, for example "A quantity can only be reduced" (C-38) |
| 500 | SERVER_ERROR | A bug. The user sees a general message, and the details go to the developer's log |

A reason is required for every reject, cancel, reduce, adjust, and correct action (C-10). A missing reason is a 400 error.

---

## 1. Login and account

Built in phase 1.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| POST | /auth/login | Everyone | Logs in with `login_code`, phone, and password (C-72, C-86) | CUS-01 |
| POST | /auth/logout | Everyone | Ends the session | |
| POST | /auth/change-password | Everyone | Sets a new password. Required at first login (C-29, C-48) | CUS-01 |
| POST | /auth/forgot-password | Everyone | Creates a reset request for the owner or sales (C-87) | CUS-02 |
| GET | /me | Everyone | Who I am, `isOwner`, my `boxes`, my wholesaler, and its open or closed status | |

Planned for later, not in the first version: `POST /auth/reset-code` and `POST /auth/reset-with-code` for reset by SMS code (C-92).

## 2. Settings and working hours

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /settings | Owner | Reads the minimum order value | OWN-02 |
| PATCH | /settings | Owner | Changes the minimum order value (C-40) | OWN-02 |
| GET | /settings/working-hours | Everyone | The week's open days and times | CUS-14 |
| PUT | /settings/working-hours | Owner | Saves the whole week (C-37) | OWN-02 |
| GET | /settings/closed-days | Owner | The closed days, newest first | OWN-02 |
| POST | /settings/closed-days | Owner | Marks a day as closed, including "closed today" | OWN-02 |
| DELETE | /settings/closed-days/{id} | Owner | Removes a closed day that was set by mistake | OWN-02 |
| GET | /open-status | Everyone | "Open now" or "Closed now, opens at 9:00" (C-37) | CUS-14 |

## 3. Employees and customers

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /employees | Owner | Lists employees with their boxes | OWN-01 |
| POST | /employees | Owner | Creates an employee with a first and last name (C-123), phone, temporary password, and `boxes`, at least one (C-29, C-31) | OWN-01 |
| PATCH | /employees/{id} | Owner | Changes name or boxes. The owner's boxes cannot change (C-108) | OWN-01 |
| GET | /employees/{id} | Owner | One employee with boxes | OWN-01 |
| POST | /employees/{id}/deactivate | Owner | Stops the employee from logging in, and logs them out at once | OWN-01 |
| POST | /employees/{id}/activate | Owner | Lets a deactivated employee log in again | OWN-01 |
| POST | /employees/{id}/reset-password | Owner | Sets a new temporary password | OWN-01 |
| GET | /customers | Selling, Money, Delivery planning | Lists customers. Delivery planning sees only name, address, and phone | SAL-03 |
| POST | /customers | Selling | Creates a customer. The answer has the first-login details to send by WhatsApp (C-73) | OWN-03, SAL-01 |
| GET | /customers/{id} | Selling, Money | One customer, with balance and overdue amount | SAL-03 |
| PATCH | /customers/{id} | Selling | Changes name, contact, phone, or address | OWN-03 |
| PATCH | /customers/{id}/credit | Owner | Changes "credit allowed" and the credit period (C-26) | OWN-04 |
| POST | /customers/{id}/deactivate | Owner | Stops the customer from logging in and ordering | OWN-05 |
| POST | /customers/{id}/activate | Owner | Lets a deactivated customer log in again | OWN-05 |
| POST | /customers/{id}/reset-password | Selling | Sets a temporary password, to send by WhatsApp (C-87) | CUS-02 |
| GET | /password-reset-requests | Selling | Customers waiting for a new password (C-87) | CUS-02 |
| GET | /customers/{id}/statement | Selling, Money | Invoices, payments, returns, and refunds with a running balance | ACC-06 |
| GET | /customers/{id}/old-debt | Selling, Money | What the customer owed before Cosmo, or null (C-112) | ACC-14 |
| POST | /customers/{id}/old-debt | Money | Writes it once: `amount` and `dueDate` | ACC-14 |
| POST | /customers/{id}/old-debt/cancel | Money | Cancels it with a reason, when nothing is paid on it | ACC-14 |
| GET | /my/profile | Customer | The customer's own details and balance | CUS-11 |

## 4. Catalog

Built in phase 2.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /categories, /brands, /dosage-forms | Everyone | The lists used on the product form and in filters | CUS-03 |
| POST | /categories, /brands, /dosage-forms | Products and stock | Adds an item to a list (C-74) | |
| PATCH | /categories/{id}, /brands/{id}, /dosage-forms/{id} | Products and stock | Renames or switches off an item | |
| GET | /products | Everyone | Search and filter by name, barcode, active ingredient, category, brand, type. `barcode` finds exactly one product, for a scanner. Customers see only active products, "in stock" or "out of stock", and no cost price (C-56). `nearestExpiry` is a date only when it is near (C-122) | CUS-03 |
| GET | /products/{id} | Everyone | One product with its type fields and active offer. What is shown depends on the boxes | CUS-04 |
| POST | /products | Products and stock | Creates a product. Only the two names and the selling price are required (C-66) | OWN-06 |
| POST | /products/import/preview | Products and stock | Checks every row of an import file and lists the problems. Saves nothing | |
| POST | /products/import | Products and stock | Saves the import in one transaction. If problems remain and `skipBadRows` is false, saves nothing | |
| GET | /products/export | Products and stock | Every product's columns in the import template's layout, for the export file (up to 20,000) | |
| PATCH | /products/{id} | Products and stock | Edits a product. Prices cannot be changed here | OWN-06 |
| PATCH | /products/{id}/price | Owner | Changes `sellingPrice`, or `publicPrice` with `discountPercent` (C-113). Saved in the price history (C-64) | OWN-07, OWN-18 |
| POST | /products/{id}/deactivate | Products and stock | Hides the product from customers | OWN-06 |
| POST | /products/{id}/activate | Products and stock | Shows the product to customers again | OWN-06 |
| PUT | /products/{id}/image | Products and stock | Adds or replaces the product photo. A form upload with one file, `image`: JPEG, PNG, or WebP, at most 10 MB. Re-saved as WebP (A-36). Returns the product | |
| DELETE | /products/{id}/image | Products and stock | Removes the product photo | |
| GET | /product-suggestions?q= | Products and stock | Names and photos the platform offers. `POST /products` accepts the chosen one as `suggestionId` (C-106) | |
| GET | /media/{path} | Everyone | Local development only: serves saved photos. In staging and production photos come from R2 (C-104) | |
| GET | /products/{id}/price-history | Products and stock, Suppliers, Money | Every change of selling and cost price | OWN-07 |
| GET | /offers | Everyone | Active offers. Employees also see planned and ended ones | CUS-04 |
| POST | /offers | Owner | Creates a discount or bonus offer. Refused if the product already has an active offer (C-41) | OWN-13 |
| POST | /offers/{id}/stop | Owner | Ends an offer now | OWN-13 |

## 5. Stock

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /products/{id}/batches | Products and stock, Suppliers | The batches of a product, with expiry and the four quantities | |
| GET | /products/{id}/movements | Products and stock | The stock history of a product (C-09) | |
| POST | /stock/adjustments | Products and stock | Corrects stock after a count, with a reason. Alerts the owner (C-10, C-30) | STK-14 |
| POST | /stock/damaged | Products and stock | Moves stock to damaged or lost, with a reason | STK-15 |
| GET | /stock/near-expiry | Products and stock, Reports | Batches that expire within the near-expiry period, and expired batches (C-45) | STK-16 |

## 6. Suppliers

Built in phase 3.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET, POST | /suppliers | O, K, A (A reads only) | Lists or creates suppliers | |
| GET, PATCH | /suppliers/{id} | O, K | Reads or edits a supplier, with their balance, invoices (paid, left, state), and old debt | ACC-10 |
| POST | /suppliers/{id}/old-debt | Money | Body: `{amount, dueDate?}`. Writes the old debt (C-119). The same request again changes nothing | ACC-15 |
| POST | /suppliers/{id}/old-debt/cancel | Money | Body: `{reason}`. Cancels it when no payment was made for it | ACC-15 |
| POST | /receipts | Suppliers | Starts a receipt as a draft | STK-01 |
| PATCH | /receipts/{id} | Suppliers | Edits a draft: lines, batches, expiry dates, supplier invoice number and date, `dueDate` (C-43, C-118). A line has `costPrice`, or `publicPrice` with `discountPercent` (C-120). The total is calculated | STK-01, STK-02 |
| POST | /receipts/{id}/read-invoice | Suppliers | Body: `{mediaType, data}`, a JPEG, PNG, WebP, or PDF as base64, up to 6 MB. Only for a draft. Reads it with the LLM, checks every value, and matches the products. Returns the header, the lines with their match and problems, and the totals check. **Saves nothing** except the AI usage row (C-94, C-96). When AI cannot be used: 409 `RULE_BROKEN` with `details.reason`: `off`, `not_configured`, `over_limit`, `failed`, `unreadable`, or `too_many_lines` | STK-20 |
| POST | /receipts/{id}/confirm | Suppliers | Confirms it. Adds stock, updates cost prices, and increases the supplier balance in one transaction (C-75). Optional body: `names: [{text, productId}]`, the supplier's own names for products of this receipt, remembered in the same transaction (C-97), and `paid: {amount, method, reference?}`, saved as a payment for this invoice (A-40). A repeated invoice number is refused (C-118) | STK-01, STK-20 |
| GET | /receipts | Suppliers, Money | Lists supplier invoices with paid, left, and state. Filters: `supplierId`, `status`, `pay` (`unpaid`, `partly_paid`, `paid`, `late`, `open`) (C-117) | ACC-10 |
| GET | /receipts/{id} | Suppliers, Money | One invoice with its lines and payments | ACC-10 |
| POST | /supplier-returns | Suppliers | Records a supplier return with its lines and reason. It is confirmed at once and the owner gets an alert (C-65) | STK-19 |
| GET | /supplier-returns | Suppliers, Money | Lists supplier returns | |
| POST | /supplier-payments | Money | Records a payment to a supplier. Optional `receiptId`: for one invoice, at most what is left on it. Takes `Idempotency-Key` (C-117) | ACC-09 |
| POST | /supplier-payments/{id}/cancel | Money | Cancels a wrong payment, with a reason | |

## 7. Ordering and acceptance

Built in phase 4.

**The cart is kept on the customer's phone,** in the browser's storage, so it is still there when the app is closed (CUS-05). The backend sees the cart only when the customer asks for a preview or places the order. This is why the database has no cart table.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| POST | /orders/preview | Selling, Customer | Calculates prices, discounts, bonus units, total, and stock for a cart, without saving anything. Each line has its photo and `nearestExpiry` (C-122) | CUS-05 |
| POST | /orders | Selling, Customer | Places the order: checks stock, reserves it, and saves the order in one transaction (C-25). Works while the warehouse is closed (C-37) | CUS-07, SAL-02 |
| GET | /orders | Selling, Orders, Preparation, Delivery planning, Returns, Money, Customer | Lists orders, filtered by status, customer, and date. A customer sees only their own | CUS-09, OWN-08 |
| GET | /orders/{id} | Selling, Orders, Preparation, Delivery planning, Returns, Money, Customer | One order, with its lines, quantity changes, and status history | CUS-09 |
| POST | /orders/{id}/accept | Orders | Accepts the order. Can include reductions per line, each with a reason (C-38). A reduced must-have line makes it "waiting for customer" (C-39). With `prepare`, it also starts preparing, for someone who has "Preparation" too (C-110) | STK-04, STK-18 |
| POST | /orders/{id}/reject | Orders | Rejects with a reason the customer sees (C-24) | STK-05 |
| POST | /orders/{id}/answer | Customer | The customer answers a change: `accept_change` or `cancel` (C-39) | CUS-15 |
| POST | /orders/{id}/cancel | Orders, Customer | Cancels with a reason. The customer only before preparation (C-57) | CUS-10, STK-17, OWN-08 |

### The backend never trusts the cart

The cart comes from the customer's phone, so anyone could change it before it is sent. The backend therefore accepts only **choices** from the cart and works out every **number** itself, from the database.

| Sent by the app | What the backend does with it |
|---|---|
| Product ids | Checks each product exists, belongs to this wholesaler, and is active |
| Quantities | Checks each is a whole number above zero |
| Must-have marks | Accepted as the customer's choice (C-39) |
| Payment choice | Checks "credit" only if this customer has credit allowed (C-26) |
| Prices, discounts, bonus units, totals | **Not accepted.** If the app sends them, they are ignored |

The backend then calculates, from the database:

- the price of each product at this moment (C-06);
- the active offer, and the discount or bonus units it gives (C-41);
- the line totals and the order total;
- whether the order reaches the minimum order value (C-76);
- whether enough stock is available, bonus units included (C-54).

It also checks the customer account is active (OWN-05) and, for a sales employee, that the customer belongs to the same wholesaler (C-32).

The same rule is used for every request in this document, not only the cart. For example, a payment's invoice total, a return's credit, and a stock quantity are always read from the database, never taken from the request.

The body of **accept** with a reduction looks like this:

```json
{
  "changes": [
    { "order_line_id": "…", "new_quantity": 6, "reason": "not_found", "note": "" }
  ]
}
```

### Placing an order, step by step

```mermaid
sequenceDiagram
    actor C as Customer
    participant F as Next.js app
    participant B as Express backend
    participant D as PostgreSQL

    C->>F: Taps "Place order"
    F->>B: POST /orders with cart, must-have marks,<br/>payment choice, Idempotency-Key
    B->>B: Check login, boxes, and input
    B->>D: Begin transaction
    B->>D: Lock product_stock rows of the products
    B->>D: Check available, offers, minimum order value
    alt A rule is broken
        B->>D: Roll back
        B-->>F: 409 with the product and the available quantity
        F-->>C: Shows which product is short
    else Everything is fine
        B->>D: Save order, lines, reservations, movements,<br/>status history, activity log, notification
        B->>D: Commit
        B-->>F: 201 with the order number and status
        F-->>C: "Order received, waiting for acceptance"
    end
```

## 8. Preparation

Built in phase 5.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| POST | /orders/{id}/start-preparing | Preparation | Opens the order for preparation. Refused if another stock manager is already preparing it (C-77) | STK-07 |
| GET | /orders/{id}/preparation | Preparation | Each line with its picks and the batches to pick from, soonest expiry first, with the recommended quantities (C-14). Expired batches and units promised to other ready orders are left out | STK-07 |
| PUT | /orders/{id}/lines/{lineId}/picks | Preparation | Saves which batches were picked for a line. Expired batches are refused (C-55) | STK-08, STK-09 |
| POST | /orders/{id}/lines/{lineId}/reduce | Preparation | Reduces a line during preparation, with a reason (C-38, C-39) | STK-10 |
| POST | /orders/{id}/confirm-preparation | Preparation | Makes the order Ready. Can include the batches of every line, saved together or not at all (C-110). Refused while it waits for the customer | STK-11 |
| POST | /orders/{id}/release-preparing | Preparation | Lets another stock manager take over the order | |
| POST | /orders/{id}/problems | Preparation | Reports a problem to the manager, with a reason. The same open problem counts once (C-111) | STK-21 |
| POST | /orders/{id}/problems/solve | Orders | Marks one problem as solved | STK-22 |

## 9. Delivery

Built in phase 6.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /ready-orders | Delivery planning | Ready orders that are not in a trip yet | DM-01 |
| GET | /delivery-people | Delivery planning | Active employees with "My deliveries", and the owner | DM-02 |
| GET | /trip-stops/goods-to-return | Returns, Delivery planning | Failed stops whose goods are not confirmed back yet | STK-12 |
| GET | /trips | Delivery planning, Money | Lists trips with their status and stops | DM-04 |
| GET | /my/trips | My deliveries | The delivery person's own trips (C-64) | DEL-01 |
| POST | /trips | Delivery planning | Creates a trip from Ready orders and assigns a delivery person (C-28) | DM-02 |
| PATCH | /trips/{id} | Delivery planning | Changes orders, stop order, or delivery person before the trip starts | DM-03 |
| DELETE | /trips/{id} | Delivery planning | Deletes a trip that has not started | DM-03 |
| POST | /trips/{id}/start | My deliveries | Starts the trip. Stock leaves the warehouse (C-25) | DEL-02 |
| PATCH | /trips/{id}/stop-order | My deliveries | Changes the order of stops during the trip (C-81) | DEL-03 |
| POST | /trip-stops/{id}/deliver | My deliveries | Marks delivered. Can include refused items with a reason, which creates a door return (C-47), and the payment collected (C-110) | DEL-04, DEL-07 |
| POST | /trip-stops/{id}/payments | My deliveries | Records the payment collected, waiting for the accountant (C-27) | DEL-05 |
| POST | /trip-stops/{id}/fail | My deliveries | Reports a failed delivery with a reason (C-21) | DEL-06 |
| POST | /trip-stops/{id}/goods-back | Returns | Confirms the goods from a failed stop or refused items are back (C-61) | STK-12 |
| POST | /trips/{id}/cash-handover | Money | Records the cash received from the delivery person. The same amount confirms the cash payments of the trip. A difference needs a note (C-27) | ACC-03 |

## 10. Invoices and payments

Built in phase 7. Invoices are not created by a request. The backend creates them inside the deliver request (C-58).

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /invoices | Selling, Money, Customer | Lists invoices, filtered by customer, status, overdue, and date. A customer sees only their own | ACC-01, CUS-11 |
| GET | /invoices/{id} | Selling, Money, Customer | One invoice with its lines and payments | ACC-01 |
| GET | /invoices/{id}/pdf | Selling, Money, Customer | The invoice as a PDF file, in the language of `Accept-Language` (C-115) | ACC-07, CUS-11 |
| GET | /invoices?overdue=1 | Selling, Money, Customer | Overdue credit invoices, with the days late (C-33) | ACC-08 |
| GET | /customer-balances | Selling, Money, Reports | Balances per customer, with overdue amounts (C-33) | OWN-12 |
| GET | /my/statement | Customer | The customer's own statement | CUS-11 |
| POST | /payments | Money | Records a payment made to the office. Confirmed at once | ACC-04, ACC-05 |
| GET | /payments | Money, Customer | Lists payments, for example those waiting for confirmation | ACC-02, CUS-12 |
| POST | /payments/{id}/confirm | Money | Confirms that the money arrived (C-27) | ACC-02 |
| POST | /payments/{id}/reject | Money | Rejects with a reason. Alerts the owner | ACC-02 |
| POST | /payments/{id}/cancel | Money | Cancels a confirmed payment recorded by mistake, with a reason | ACC-12 |

## 11. Customer returns and refunds

Built in phase 8.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| POST | /returns | Selling, Returns | Starts a return from an order, with lines and a reason (C-62) | SAL-05 |
| GET | /returns | Selling, Returns, Money, Customer | Lists returns. A customer sees only their own | CUS-13 |
| GET | /returns/{id} | Selling, Returns, Money, Customer | One return with its lines and credit | CUS-13 |
| POST | /returns/{id}/check | Returns | Sets each line as sellable or damaged and completes the return. Stock and credit are applied (C-60) | STK-13 |
| POST | /returns/{id}/cancel | Selling, Returns | Cancels a return whose goods never arrived | |
| POST | /returns/{id}/left-over | Money | For a paid invoice, chooses money back or keep as credit (C-69) | ACC-13 |
| POST | /returns/{id}/refund | Money | Records the money paid back. Alerts the owner | ACC-13 |

## 12. Dashboard, activity, reports, and notifications

Built in phase 9. Notifications are used from phase 1.

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| GET | /dashboard | Employees | The home page: `todo` is the waiting work, the most urgent first, as `{ key, count }` without zeros. Each box adds its lines (C-109). `today` has the date, sales, and unpaid amount, only for the owner. Each count uses the same rule as its list: `/orders?late=1`, `/trips?status=`, `/returns?toSettle=1`, `/returns?collectSoon=1`, and `/products?stock=out` | HOME-01, OWN-09 |
| GET | /activity | Activity log | Who did what, filtered by `userId`, `from`, `to`, `type`, and `important` (C-30). `by` is the name, `about` is the order number or name, and `people` is the list for the filter | OWN-10 |
| GET | /reports/sales | Reports | Sales by period, product, or customer | OWN-12 |
| GET | /reports/stock-value | Products and stock, Reports | Current stock value, and how many products have no cost price | OWN-12 |
| GET | /notifications | Everyone | My notifications, newest first. `unread=1` gives only the new ones | OWN-11, CUS-16 |
| POST | /notifications/{id}/read | Everyone | Marks one as read | |
| POST | /notifications/read-all | Everyone | Marks all as read | |

The other three reports read requests of other parts: `/customer-balances`, `/suppliers`, and `/stock/near-expiry`. The quantities of a product come with `/products`, and an invoice is printed from its page on the website.

## 13. Platform administration

Built in phase 13. These are used by the person who runs the platform, not by wholesalers. See the [Platform admin panel](../workflows/13-platform-admin-panel.md).

They have their own login and their own cookie. The session of a wholesaler's owner, employee, or customer is refused here with 401, and a platform session is refused everywhere else. Without `PLATFORM_KEY` on the server, every path here answers 404.

| Method | Path | What it does |
|---|---|---|
| POST | /platform/login | Email, password, and 6-digit code. One message for every failure |
| POST | /platform/logout | Ends the session |
| GET | /platform/me | Name, email, and whether the password must be changed |
| POST | /platform/change-password | Sets a new password and ends the other sessions |
| GET | /platform/wholesalers | List with counts. Filters: `q` (name or login code), `status` (`all`, `active`, `stopped`) |
| POST | /platform/wholesalers | Creates a wholesaler, its settings with defaults, and its owner account, all or nothing. Returns the temporary password once |
| GET | /platform/wholesalers/{id} | One wholesaler with its counts, and its `owner` with name and phone number |
| POST | /platform/wholesalers/{id}/deactivate | Stops a wholesaler: everyone is logged out and nobody can log in. Data is kept |
| POST | /platform/wholesalers/{id}/activate | Turns it on again |
| POST | /platform/wholesalers/{id}/reset-owner-password | Sets a temporary password for the owner in `ownerId`. Returns it once (C-87) |
| PATCH | /platform/wholesalers/{id} | Changes the name, phone, and address |
| GET | /platform/summary | Totals of the whole platform |
| GET | /platform/customers | Pharmacies of all wholesalers, or one with `wholesalerId`. Search with `q` (C-105) |
| GET | /platform/products | Products of all wholesalers, without prices. Filters: `q`, `wholesalerId`, `suggestionId` (C-105) |
| GET, POST | /platform/suggestions | Lists or adds product suggestions. Filters: `q`, `image=missing` (C-106) |
| PATCH | /platform/suggestions/{id} | Changes the names, hides, or shows a suggestion |
| PUT, DELETE | /platform/suggestions/{id}/image | Adds, replaces, or removes its photo |
| GET | /platform/activity | What platform admins did, newest first |

No answer ever holds prices, money, stock, orders, or invoices (C-99, C-105).

The commands `platform:create-wholesaler` and `platform:reset-owner-password` still work on the server. Admins are made only there, with `platform:create-admin` and `platform:reset-admin` (C-98).

---

## 14. Shortage lists and AI

Built in phase 11. See [AI assistance](../workflows/11-ai-assistance.md).

| Method | Path | Who | What it does | Story |
|---|---|---|---|---|
| POST | /shortage-lists/match | Selling, Customer | Takes 1 to 200 rows (text, barcode, quantity) and returns each row as found, choose one (up to 3 products), or not found, with "in stock" or not. Adds nothing to any cart | CUS-17, SAL-06 |
| POST | /shortage-lists/match-image | Selling, Customer | The same for a photo. When AI is not ready, over the limit, or failed, it answers with an error that says so (C-95) | CUS-17, SAL-06 |
| POST | /shortage-lists/match-voice | Selling, Customer | The same for a recording (C-121). Body: `{customerId?, file: {mediaType, data}}`, WebM, MP4, or Ogg as base64, up to 3 MB. Also returns `heard`, the words. Errors carry a `reason`: `not_configured`, `over_limit`, `failed`, `no_speech`, or `no_rows`; when the words could not be split, also `heard` | CUS-19, SAL-07 |
| POST | /shortage-lists/confirm | Selling, Customer | Remembers the names the person confirmed (C-97) | CUS-17, SAL-06 |
| GET | /ai/status | Selling, Suppliers, Customer | Whether AI can help now, and why not; `voice` says the same for ordering by voice. No cost | CUS-17, CUS-19 |

- S must send `customerId`. For C it always comes from the session.
- No answer has a price or a stock number. None of these requests creates an order.
- Pasted text is read on the device and sent to `/shortage-lists/match` as rows.
- When `/shortage-lists/match` could not use the LLM, `unavailable` says why: `not_configured`, `over_limit`, or `failed`. The rows still come back.
- The rows may be up to 200 kB, a photo up to 6 MB, and a recording up to 3 MB. All are read only after the check of boxes.
- `heard` is null for a sheet, text, and a photo.
- Each person can match 30 lists in 10 minutes. Each wholesaler can send 30 photos, and 30 recordings, in 10 minutes.

Reading a supplier's invoice (`/receipts/{id}/read-invoice`) is with the other receipt requests: see [Suppliers](#6-suppliers).

## Background jobs

Some work is not started by a person. These jobs run inside the backend on a timer.

| Job | When | What it does | Decision |
|---|---|---|---|
| Expiry check | Every night | Moves the sellable quantity of batches that expired into "expired" | C-55 |
| Waiting orders check | Every 5 minutes | Counts working hours for orders waiting for acceptance or for the customer, and alerts the owner once after 5 hours | C-35, C-39 |
| Totals check | Every night, 01:30 UTC | Compares the stored totals (stock, invoice paid amounts) with the documents behind them, and warns the developer if they differ: a line in the log, and a text to `ALERT_URL` | C-88 |
| Notification sender | All the time | Sends notifications that are waiting. Today this is only inside the app | C-46 |

## How the app learns about new things

When a new order arrives, the stock manager should see it without pressing refresh. In the first version, the app **asks the backend every 30 seconds** for new notifications and list changes. This is simple and works on weak phone connections.

Live updates (WebSockets) can be added later without changing any request in this document.

## Totals

| Area | Requests |
|---|---|
| Login and account | 5 |
| Settings and working hours | 7 |
| Employees and customers | 15 |
| Catalog | 18 |
| Stock | 6 |
| Suppliers | 16 |
| Ordering and acceptance | 8 |
| Preparation | 6 |
| Delivery | 14 |
| Invoices and payments | 9 |
| Returns and refunds | 7 |
| Dashboard, reports, notifications | 10 |
| Shortage lists and AI | 6 |
| Platform administration | 11 |

About **135 requests**. Each one belongs to one build phase, so they are built a few at a time.

## What comes after this

1. **Project structure** — how the Next.js and Express code is organized into folders and modules.
2. **Security** — how sessions work, how passwords are stored, how boxes are checked, and how wholesalers are kept apart.

After these two, the technical design is complete, and building phase 1 can start.
