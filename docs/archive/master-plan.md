# Master plan

## How we work

1. **Plan before code.** Each phase has a sub-plan, user stories, and workflow diagrams. The project owner approves them before any code for that phase is written.
2. **One complete flow at a time.** Each phase delivers its part of the database, the backend, and the screens together. We do not build one whole layer first.
3. **Every phase ends with something a person can use.** At the end of a phase, a real user can do a real job in the app.
4. **Decisions are tracked.** Nothing marked ASSUMED or OPEN in [Decisions](../02-decisions.md) is treated as final.

## Stages of the project

```mermaid
flowchart LR
    P0[Stage 0<br/>Planning documents] --> P1[Stage 1<br/>Review and confirm decisions]
    P1 --> P2[Stage 2<br/>Technical design]
    P2 --> P3[Stage 3<br/>Build, phase by phase]
    P3 --> P4[Stage 4<br/>Pilot with one wholesaler]

    style P0 fill:#d4edda,stroke:#28a745
    style P1 fill:#d4edda,stroke:#28a745
    style P2 fill:#d4edda,stroke:#28a745
    style P3 fill:#fff3cd,stroke:#ffc107
```

| Stage | What happens | Output |
|---|---|---|
| 0. Planning documents | Write overview, decisions, stories, journeys, workflows, sub-plans | This repository. Done |
| 1. Review | The project owner reads the documents and confirms or changes each assumption | Decisions list with no unreviewed assumptions. Done |
| 2. Technical design | Database tables, API actions, project structure, security | A technical design document. Done: all four parts are written: [database](../technical/01-database-design.md), [API](../technical/02-api-design.md), [project structure](../technical/03-project-structure.md), and [security](../technical/04-security.md). The project owner approved them. All nine phases are built (see below) |
| 3. Build | Build phases 1 to 9 below, one at a time | Working app |
| 4. Pilot | One real wholesaler uses the app | Feedback and fixes |

## Build phases

| Phase | Status |
|---|---|
| 1. Foundation and accounts | **Built.** Waiting for the project owner to try it and approve |
| 2. Catalog and inventory | **Built.** Waiting for the project owner to try it and approve |
| 3. Suppliers and receiving | **Built.** Waiting for the project owner to try it and approve |
| 4. Customer ordering and acceptance | **Built.** Waiting for the project owner to try it and approve |
| 5. Order preparation | **Built.** Waiting for the project owner to try it and approve |
| 6. Delivery | **Built.** Waiting for the project owner to try it and approve |
| 7. Invoices and payments | **Built.** Waiting for the project owner to try it and approve |
| 8. Returns | **Built.** Waiting for the project owner to try it and approve |
| 9. Dashboard and reports | **Built.** Waiting for the project owner to try it and approve |
| 10. Product import and export | **Built.** Waiting for the project owner to try it and approve |
| 11. Order from a shortage list | **Built.** Still to test with the real LLM and real lists (O-12), then the project owner approves |
| 12. Fill a receipt from the supplier's invoice | **Built.** Not tested on real invoices yet (O-12). Waiting for the project owner to try it and approve |
| 13. Platform admin panel | **Built.** Waiting for the project owner to try it and approve |
| 14. Product images | **Built.** Waiting for the project owner to try it and approve |
| 15. Product suggestions | **Built.** Waiting for the project owner to try it and approve |

```mermaid
flowchart TD
    F1[Phase 1<br/>Foundation and accounts]
    F2[Phase 2<br/>Catalog and inventory]
    F3[Phase 3<br/>Suppliers and receiving]
    F4[Phase 4<br/>Ordering and acceptance]
    F5[Phase 5<br/>Order preparation]
    F6[Phase 6<br/>Delivery]
    F7[Phase 7<br/>Invoices and payments]
    F8[Phase 8<br/>Returns]
    F9[Phase 9<br/>Dashboard and reports]

    F1 --> F2
    F2 --> F3
    F2 --> F4
    F3 --> F4
    F4 --> F5
    F5 --> F6
    F6 --> F7
    F7 --> F8
    F3 --> F7
    F8 --> F9
    F10[Phase 10<br/>Product import and export]
    F2 --> F10
    F11[Phase 11<br/>Order from a shortage list]
    F12[Phase 12<br/>Receipt from supplier invoice]
    F4 --> F11
    F3 --> F12
    F11 --> F12
    F13[Phase 13<br/>Platform admin panel]
    F1 --> F13
    F14[Phase 14<br/>Product images]
    F15[Phase 15<br/>Product suggestions]
    F2 --> F14
    F13 --> F15
    F14 --> F15
```

An arrow means "must be finished first".

| Phase | Sub-plan | A person can now… |
|---|---|---|
| 1 | [Foundation and accounts](sub-plans/01-foundation-and-accounts.md) | Log in. The owner can add employees and customers |
| 2 | [Catalog and inventory](sub-plans/02-catalog-and-inventory.md) | Create products and see stock per batch |
| 3 | [Suppliers and receiving](sub-plans/03-suppliers-and-receiving.md) | Record goods from a supplier and see stock go up |
| 4 | [Customer ordering and acceptance](sub-plans/04-customer-ordering.md) | A pharmacy can browse and order. The stock manager accepts or rejects |
| 5 | [Order preparation](sub-plans/05-order-preparation.md) | The stock manager can prepare an order and choose batches |
| 6 | [Delivery](sub-plans/06-delivery.md) | The delivery manager can assign orders, and a delivery person can deliver and record payment |
| 7 | [Invoices and payments](sub-plans/07-invoices-and-payments.md) | The accountant can confirm payments and follow balances |
| 8 | [Returns](sub-plans/08-returns.md) | An employee can record a customer return |
| 9 | [Dashboard and reports](sub-plans/09-dashboard-and-reports.md) | The owner can see the state of the business on one screen |
| 10 | [Product import and export](../workflows/12-product-import-and-export.md) | The owner or stock manager imports products from a sheet and exports them |
| 11 | [Order from a shortage list](sub-plans/11-order-from-shortage-list.md) | A pharmacy uploads its shortage list and gets a cart to review |
| 12 | [Receipt from supplier invoice](sub-plans/12-receipt-from-supplier-invoice.md) | The stock manager photographs an invoice and gets a receipt draft |
| 13 | [Platform admin panel](../workflows/13-platform-admin-panel.md) | The owner of the platform adds, stops, and helps wholesalers from a private page |
| 14 | [Product images](../workflows/14-product-images.md) | The owner or stock manager adds a photo to a product, and pharmacies see it in the catalog |
| 15 | [Product suggestions](../workflows/15-product-suggestions.md) | The platform offers product names and photos, and sees every wholesaler's pharmacies and products |

After phase 7, the full main journey works from start to finish: goods in, order, acceptance, preparation, delivery, invoice, payment.

## How one phase runs

```mermaid
flowchart LR
    S1[Review the sub-plan<br/>and its stories] --> S2[Confirm open decisions<br/>for this phase]
    S2 --> S3[Technical design<br/>for this phase]
    S3 --> S4[Build]
    S4 --> S5[Test against the<br/>acceptance checks]
    S5 --> S6[Project owner<br/>tries it and approves]
    S6 --> S7[Next phase]
```

## What must be confirmed before building starts

These affect the foundation. The project owner has confirmed all of them:

| ID | Decision |
|---|---|
| C-48 | The wholesaler creates customer accounts |
| C-49 | No throwaway prototype. We build the real app one flow at a time |
| C-51 | Arabic and English, working on phones |
| C-52 | Many wholesalers on one platform, each with separate data |
| C-53 | TypeScript and PostgreSQL |

Nothing is open in the decisions list. Small questions that belong to one phase are listed in that phase's sub-plan and answered when the phase begins.
