# SRS — what the system must do

This page is an index. Find your flow, then open only the files in its row. The rules are written there, not here.

- **Rules:** the workflow file, and the IDs in [Decisions](02-decisions.md).
- **Stories:** what each person needs, with acceptance checks, in [User stories](user-stories/README.md).
- **API** and **Database:** the section to read in [API design](technical/02-api-design.md) and the area in [Database design](technical/01-database-design.md).

## Flows

| Flow | Rules | Stories | API | Database | Code in `apps/api/src/modules` |
|---|---|---|---|---|---|
| Login, employees, customers, settings | [Security](technical/04-security.md) sections 1 to 3, C-22 to C-87 in Decisions, "People" | OWN-01 to 05, BOX-01, BOX-02, SAL-01, CUS-01, CUS-02 | 1, 2, 3 | 1 | `auth`, `people`, `settings` |
| Products, prices, offers | [Product fields](workflows/10-product-fields.md) | OWN-06, OWN-07, OWN-13, OWN-18, CUS-03, CUS-04 | 4 | 2 | `catalog` |
| Product import and export | [Product import and export](workflows/12-product-import-and-export.md) | none | 4 | none | `catalog` |
| Product photos | [Product images](workflows/14-product-images.md) | none | 4 | 2 | `catalog` |
| Stock and batches | [Inventory movements](workflows/07-inventory-movements.md) | STK-14 to STK-16 | 5 | 3 | `stock` |
| Supplier invoices (receiving from a supplier) | [Receiving](workflows/02-receiving-from-supplier.md) | STK-01, STK-02, ACC-09, ACC-10, ACC-15 | 6 | 4 | `suppliers` |
| Supplier returns | [Supplier returns](workflows/09-supplier-returns.md) | STK-19 | 6 | 4 | `suppliers` |
| Ordering and acceptance | [Order lifecycle](workflows/01-order-lifecycle.md) | CUS-05 to CUS-10, CUS-14 to CUS-16, SAL-02 to SAL-04, STK-03 to STK-05, STK-17, STK-18, OWN-08 | 7 | 5 | `orders` |
| Preparation | [Order preparation](workflows/03-order-preparation.md) | STK-06 to STK-11, STK-21, STK-22 | 8 | 5 | `preparation`, `quick-steps` |
| Delivery | [Delivery](workflows/04-delivery.md) | DM-01 to DM-05, DEL-01 to DEL-08, STK-12 | 9 | 6 | `delivery`, `quick-steps` |
| Invoices and payments | [Invoices and payments](workflows/05-invoices-and-payments.md) | ACC-01 to ACC-08, ACC-12, ACC-14, CUS-11, CUS-12 | 10 | 7 | `billing`, `quick-steps` |
| Customer returns and refunds | [Returns](workflows/06-returns.md) | SAL-05, STK-13, STK-23, ACC-11, ACC-13, CUS-13 | 11 | 8 | `returns` |
| Home pages, activity, alerts, reports | C-30, C-85, C-109 in Decisions | HOME-01, OWN-09 to OWN-12, OWN-19, CUS-18 | 12 | 9 | `reports`, `notifications` |
| Order from a shortage list | [AI assistance](workflows/11-ai-assistance.md) part 1 | CUS-17, CUS-19, SAL-06, SAL-07 | 14 | "AI assistance" | `shortage-lists`, `matching`, `ai` |
| Receipt from a supplier invoice | [AI assistance](workflows/11-ai-assistance.md) part 2 | STK-20 | 6 | "AI assistance" | `suppliers`, `matching`, `ai` |
| Platform admin panel | [Platform admin panel](workflows/13-platform-admin-panel.md) | none | 13 | 10 | `platform` |
| Product suggestions | [Product suggestions](workflows/15-product-suggestions.md) | none | 4, 13 | 10 | `platform`, `catalog` |

"None" means there is nothing written for it. For how the main records connect, see the [Data map](workflows/08-data-map.md).

## Rules that must always be true

A change that breaks one of these is wrong, whatever else it does.

| Area | Rule |
|---|---|
| Wholesalers | No one can see or change data of another wholesaler |
| Stock | On hand is never negative, and reserved is never more than on hand |
| Stock | Two orders at the same moment can never reserve more than is available |
| Stock | Every change shows who did it, when, and why |
| Receiving | A confirmed receipt changes stock and the supplier balance together, or neither |
| Products | A field that is not filled is "not known". It is never counted as 0 or shown as a guess |
| Orders | Placing the same order twice by accident creates one order |
| Orders | Rejecting or cancelling gives the reserved quantity back |
| Orders | An employee can reduce a quantity, never increase it |
| Orders | A rejected, changed, or employee-cancelled order has a reason the customer can read |
| Orders | A total is calculated the same way in the cart, the order, and the invoice |
| Preparation | An expired batch can never be picked. Every order shows its batches, so a recall can be traced |
| Delivery | A delivery person sees only their own trips. Reporting a stop twice has no extra effect |
| Money | Only a confirmed payment reduces a balance |
| Money | An invoice keeps the price from the time of the order |
| Money | A supplier's balance is its receipts minus its returns and payments |
| Money | Paid and left on supplier invoices add up to the supplier's balance (C-117) |
| Returns | A return never exceeds the invoiced quantity. Damaged goods never become available |
| Owner | Each important event creates exactly one alert. Activity entries cannot be changed or deleted |
| Owner | Every number on the home page matches the list it opens |
| AI | AI never orders, prices, moves stock, or confirms. Without AI, every feature still works |

## Quality

| Need | Where |
|---|---|
| Security, privacy, backups | [Security](technical/04-security.md) |
| Languages and phones | Arabic right to left, and English. Every page fits a small phone (C-51) |
| Weak connections | Retrying a tap never counts twice. See "Pressing twice" in the [API design](technical/02-api-design.md) |
| Code organization and tools | [Project structure](technical/03-project-structure.md) |
