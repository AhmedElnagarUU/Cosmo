# Sub-plan 12 — Fill a receipt from the supplier's invoice

## Status

**Built**, with automatic tests and a check in a phone-sized browser. The LLM was replaced by a stand-in there, so **how well it reads a real invoice is not known yet**.

Still open:

- Real invoices from at least three suppliers to test with (O-12)
- Which model to use, chosen by testing on those invoices (A-32)
- The project owner's approval

## Goal

The stock manager photographs the supplier's invoice and gets a filled receipt draft, instead of typing every line, batch, and expiry date.

## What a person can do at the end

- On a new receipt, the stock manager takes a photo or chooses a PDF of the supplier's invoice.
- The draft is filled: invoice number, date, total, and each line with product, quantity, unit cost, batch, and expiry.
- An invoice with several pages is read page by page. Each page adds its lines (C-103).
- Unclear values are marked. A warning shows when the lines do not add up to the invoice total.
- The stock manager checks against the boxes, fixes, and confirms the receipt as usual.

## In scope

- Photo or PDF upload on the receipt page
- Reading the invoice with the LLM (C-94)
- Matching lines to products: remembered supplier names, catalog search, then the LLM among candidates (C-97)
- Checks: whole numbers, money, future expiry dates, batch details for batch-tracked products, totals (C-13, C-55), free units and discounts (C-102)
- Remembering the supplier's names for products
- Uses the AI switch, monthly limit, and usage log from sub-plan 11 (C-95)

## Not in scope

- Creating products automatically
- Confirming a receipt without the stock manager
- Keeping the invoice file (C-96)
- Reading invoices from email automatically

## Stories

STK-20, OWN-16

## Workflow

[AI assistance](../../workflows/11-ai-assistance.md), part 2

```mermaid
flowchart LR
    A[Photo or PDF] --> B[LLM reads the invoice]
    B --> C[Code matches products<br/>and checks every value]
    C --> D[Receipt DRAFT<br/>unclear values marked]
    D --> E[Stock manager checks and fixes]
    E --> F[Confirm: normal receipt rules]
```

## Depends on

Phase 3 (receipts) and the AI settings from sub-plan 11, step 2.

## Decisions still to confirm

| ID | Question |
|---|---|
| A-32 | Which model, chosen by testing on real invoices |
| O-11 | Monthly cost limit |
| O-12 | Real supplier invoices to test with |

## Done when

- Every story's acceptance checks pass.
- Nothing changes in stock or the supplier balance until the stock manager confirms.
- A wrong total, a past expiry date, or a missing batch number is always marked.
- Tested on real invoices from at least three suppliers.
- The project owner has tried it and approved.
