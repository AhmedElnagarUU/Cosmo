# User stories

A user story describes one thing a person needs to do, in their own words:

> As a **role**, I want to **do something**, so that **I get a benefit**.

Under each story are **acceptance checks**. A story is finished only when every check passes.

## Files

The files are still ordered by job. In phase 6 of the [refactor plan](../../refactor/refactor.md) they are ordered by box. The last column says which boxes a job name means, here and in every other document.

| File | Job | Prefix | Boxes |
|---|---|---|---|
| [customer.md](customer.md) | Pharmacy or store | CUS | |
| [owner.md](owner.md) | Owner of the wholesale business | OWN | All, always |
| [sales.md](sales.md) | Sales employee | SAL | Selling |
| [stock-manager.md](stock-manager.md) | Stock manager | STK | Orders, Preparation, Products and stock, Suppliers, Returns |
| [delivery-manager.md](delivery-manager.md) | Delivery manager | DM | Delivery planning |
| [delivery.md](delivery.md) | Delivery person | DEL | My deliveries |
| [accountant.md](accountant.md) | Accountant | ACC | Money |

## Who can do what (C-64)

The owner can do everything. Everyone else can do what their boxes allow, and several boxes add up (C-22, C-31). The one list in the code is `packages/shared/src/boxes.ts`.

| Box | Can do | Can also look at |
|---|---|---|
| Selling | Add and change customers, set a customer's new password, order for a customer, use a shortage list, start or cancel a return | Products with prices and available quantity, orders, invoices, customers' balances, returns |
| Orders | Accept, reduce, reject, and cancel orders | Available quantity |
| Preparation | Pick and pack accepted orders, reduce when something is missing | Orders, and the batches to pick from |
| Delivery planning | Make trips, choose the delivery person, follow trips | Orders, customers' addresses and phones, goods that must come back |
| My deliveries | Start own trips, deliver, report a failure, record the payment and refused items | Own trips only |
| Products and stock | Add, change, and import products, photos, and lists. Correct stock, record damage | Cost prices, batches, near expiry, stock value |
| Suppliers | Add suppliers, receive goods, fill a receipt from a supplier invoice, return goods to a supplier | Products with cost prices and batches, what we owe |
| Returns | Start, check, and cancel returns. Take back goods from a failed delivery | Orders |
| Money | Confirm and record payments, receive trip cash, pay refunds and suppliers | Invoices, customers and balances, orders, trips, returns, products with cost prices, suppliers and receipts |
| Reports | Read the five reports (C-85) | Balances of customers and suppliers |
| Activity log | Read who did what and when, for everyone (C-30) | |

What only the owner can do is in C-64. A customer sees the catalog, "in stock" or not, and only their own orders, invoices, payments, and returns.

## Story map

The top row is the journey. The stories under each step are what make that step possible.

```mermaid
flowchart LR
    S1[Set up the business] --> S2[Stock the warehouse]
    S2 --> S3[Take and accept orders]
    S3 --> S4[Prepare orders]
    S4 --> S5[Deliver]
    S5 --> S6[Get paid]
    S6 --> S7[Handle returns]
    S7 --> S8[Watch the business]

    S1 --- T1[OWN-01 to OWN-05<br/>SAL-01<br/>CUS-01, CUS-02]
    S2 --- T2[OWN-06, OWN-07, OWN-13, OWN-18<br/>STK-01, STK-02<br/>STK-14 to STK-16, STK-19<br/>ACC-09, ACC-10, ACC-15]
    S3 --- T3[CUS-03 to CUS-10<br/>CUS-14 to CUS-16<br/>SAL-02 to SAL-04<br/>STK-03 to STK-05<br/>STK-17, STK-18<br/>OWN-08]
    S4 --- T4[STK-06 to STK-11<br/>STK-21, STK-22]
    S5 --- T5[DM-01 to DM-05<br/>DEL-01 to DEL-08<br/>STK-12]
    S6 --- T6[ACC-01 to ACC-08, ACC-12, ACC-14<br/>CUS-11, CUS-12]
    S7 --- T7[SAL-05, STK-13, STK-23<br/>ACC-11, ACC-13, CUS-13]
    S8 --- T8[OWN-09 to OWN-12, OWN-19]
    S9[AI assistance] --- T9[CUS-17, CUS-19, SAL-06<br/>SAL-07, STK-20]
    S8 --> S9
```
