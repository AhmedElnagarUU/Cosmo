# PRD — what we are building, and why

**State on 2026-12-30:** every flow is built and has automatic tests. The project owner still has to try and approve them. Next is a pilot with one wholesaler. What is left before it: [Release checklist](RELEASE-CHECKLIST.md).

## The problem

Pharmacies and cosmetics stores in Egypt order from wholesalers by phone and WhatsApp. Orders, stock, and money are tracked on paper or in spreadsheets. The wholesaler has this problem, and is the one who pays for Cosmo.

## What we are building

A web platform that a wholesaler uses to run daily operations: products, stock, customers, suppliers, receiving goods, orders, warehouse preparation, delivery, invoices, payments, and returns.

The first industries are pharmaceuticals and cosmetics.

**Main principle: operational simplicity over enterprise complexity.** The system does everything it can work out by itself. People only confirm real-world actions (for example "I prepared this order") or make real decisions (for example "use this batch").

## The three parties

| Name | Who they are | In the app? |
|---|---|---|
| **Wholesaler** | The business that uses the platform, holds the stock, and sells to pharmacies and stores | Yes. The owner and employees log in |
| **Customer** | A pharmacy or cosmetics store that buys from the wholesaler | Yes. Each customer has a login |
| **Supplier** | A company that supplies goods to the wholesaler | No. Only a record that employees enter |

```mermaid
flowchart LR
    S[Supplier<br/>record only, no login]
    W[Wholesaler<br/>owner and employees]
    C[Customer<br/>pharmacy or store]

    S -- delivers goods --> W
    W -- pays --> S
    C -- places orders --> W
    W -- delivers goods --> C
    C -- pays --> W
```

## Roles inside the wholesaler

| Role | Main job in the app |
|---|---|
| Owner | Everything, including employee accounts, settings, prices, and credit |
| Sales (optional) | Add customers and place orders for them |
| Stock manager | Accept or reject orders, receive goods, manage stock, prepare orders |
| Delivery manager | Assign ready orders to delivery people and follow them |
| Accountant | Confirm payments, manage invoices and balances |
| Delivery | Deliver assigned orders and record the payment collected |

One employee can hold more than one role. The owner creates every employee account.

## The whole business in one picture

```mermaid
flowchart TD
    subgraph IN[Goods come in]
        A1[Supplier delivers goods] --> A2[Stock manager records what was received<br/>with batch and expiry]
        A2 --> A3[Stock increases]
        A2 --> A4[Amount owed to supplier increases]
    end

    subgraph SELL[Goods go out]
        B1[Customer places order] --> B2[System checks and reserves stock]
        B2 --> B7[Stock manager accepts or rejects]
        B7 --> B3[Stock manager prepares the order]
        B3 --> B8[Delivery manager assigns a delivery person]
        B8 --> B4[Delivery person delivers and collects payment]
        B4 --> B5[Invoice is created]
        B5 --> B6[Accountant confirms the payment]
    end

    subgraph BACK[Goods come back]
        C1[Customer returns goods] --> C2[Stock manager checks condition]
        C2 --> C3[Stock and customer balance are corrected]
    end

    A3 --> B2
    B4 --> C1
```

## Goals of the pilot

**ASSUMED**, waiting for the project owner:

- One real wholesaler runs its daily orders in Cosmo for two weeks.
- At the end, stock in Cosmo matches the shelf, and balances match the accountant's.
- If AI is on: at least 9 of 10 rows of real shortage lists are found or offered correctly.

## Still open

| Question | ID |
|---|---|
| Where the app is hosted | [Release checklist](RELEASE-CHECKLIST.md) |
| Which AI model, the monthly limit, and real samples to test with | A-32, A-33, O-11, O-12 |
| Details of product photos | A-34 to A-38 |

## What we are not building in the first version

- More than one warehouse
- Customers registering themselves (C-48)
- Exchanging one product for another. It is a return and a new order
- Editing an order after it is placed. The customer cancels and orders again
- GPS, live tracking of delivery people, automatic route planning
- Supplier login or supplier portal
- Different prices for different customers
- Customer credit limits
- Marketplace or sales to end consumers
- Pharmacy point-of-sale
- Purchase order workflow with suppliers
- Egyptian tax or e-invoicing integration
- Real payment gateway integration
- SMS, WhatsApp, or email notifications. Notifications are inside the app only
- Full accounting
- Controlled medicines that need special records
- Product variants. Each shade or size is its own product

## How we work

1. A feature starts with its decisions, stories, and one workflow file. The project owner approves them before code.
2. One complete flow at a time: database, backend, and screens together.
3. It is finished when its acceptance checks pass and the project owner has tried it.
4. Nothing marked ASSUMED or OPEN in [Decisions](02-decisions.md) is final.

## Glossary

| Term | Meaning |
|---|---|
| On hand | Units physically in the warehouse |
| Reserved | Units promised to orders that have not left the warehouse yet |
| Available | Units a customer can still order. Available = On hand − Reserved |
| Batch | One lot of a product, with its own batch number and expiry date |
| FEFO | "First expired, first out": use the batch that expires soonest |
| Stock movement | One recorded change to stock, with a reason. Stock is never edited directly |
| Receiving | Recording goods that a supplier delivered |
| Preparation | Picking and packing an order in the warehouse |
| Trip | One delivery person's outing, covering one or more orders |
| Stop | One customer delivery inside a trip |
| Credit period | The number of days a credit customer has to pay an invoice |
| Overdue | A credit invoice that is still unpaid after its due date |
| Must have | A product the customer marked as essential. If it is reduced or removed, the order waits for the customer's answer |
| Offer | A percent discount or bonus units on a product, set by the owner |
| Bonus units | Free units given with a purchase, for example "buy 10, get 1 free" |
| Working hours | The days and times the warehouse is open, set by the owner and shown to customers |
| Supplier return | Goods the wholesaler sends back to a supplier, with a reason |
| Shortage list | A pharmacy's list of products that ran out (النواقص), used to order again |
| LLM | A language model, such as Claude, that can read text and images. In Cosmo it only suggests; a person confirms |
| Signed paper | The delivery paper the customer signs as proof of delivery. It is kept outside the app |
| Balance | What a customer owes the wholesaler, or what the wholesaler owes a supplier |
