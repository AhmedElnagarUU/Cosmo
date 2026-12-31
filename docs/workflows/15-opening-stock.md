# Opening stock

What is on the shelves on the day a wholesaler starts with Cosmo (C-116).

```mermaid
flowchart TD
    A[Products are in Cosmo] --> B[Stock, Opening stock:<br/>download the sheet]
    B --> C[The sheet has every product without stock.<br/>The person writes quantity, batch, and expiry]
    C --> D[Choose the filled sheet]
    D --> E[Cosmo shows what will be added,<br/>and each row with a problem. Nothing is saved]
    E --> F{Problems?}
    F -- Fix the sheet --> D
    F -- Skip those rows, or none --> G[Add to stock]
    G --> H[One movement for each batch,<br/>one entry in the activity log, one alert]
```

## The sheet

| Column | Needed | How it is read |
|---|---|---|
| Barcode, name in Arabic, name in English | One of them | The barcode first, then a name. The product must be in Cosmo and switched on |
| Pack size | No | When it is written, it must agree with the product: 24 tablets are not 48 |
| Quantity | Yes | A whole number of selling units. Empty or 0: nothing is added |
| Batch number, expiry date | For products that track batches | `31/05/2028`, day first, or `05/2028`: the last day of that month |

- A second batch of the same product is a second row.
- A sheet from another program works too. When Cosmo does not know the columns, the person chooses them.
- Up to 5 MB, and 2,000 rows with a quantity. The file stays on the person's device.
- The batch and expiry columns of the downloaded sheet are text, because Excel changes `05/27` into a day of this year.
- In another sheet Excel can save `05/2028` as the first day of May. Cosmo does not guess: it asks the person to look.

## Rules

| Rule | Decision |
|---|---|
| Only for a product whose stock never moved. Others are listed and not changed | C-116 |
| A product with one wrong row gets nothing until all its rows are right | C-116 |
| An expired batch is refused | C-55 |
| Who can do it: people with "Products and stock", and the owner | C-64 |

## In the code

| Part | Where |
|---|---|
| Columns and readers | `packages/shared/src/opening-stock.ts` |
| Reading the rows, saving | `apps/api/src/modules/stock/opening.service.ts` |
| Screen | `apps/web/app/[locale]/app/stock/opening/page.tsx` |
