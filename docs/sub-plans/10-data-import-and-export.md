# Sub-plan 10 — Importing and exporting product data

## Goal

A wholesaler who already keeps their products in Excel, Google Sheets, or another program can bring them into Cosmo in minutes, without typing each product by hand. They can also download their catalog as a spreadsheet, change it, and import it back.

**Status: PLAN ONLY. Nothing is built yet. Waiting for the project owner to answer the OPEN questions at the end.**

## Why

Most wholesalers track products on paper or in spreadsheets today (decision journal, context). A new wholesaler can have 500 to 5,000 products. Typing them one by one on the product form is the biggest thing standing between signing up and using the app. Import removes it.

## What a person can do at the end

- The owner or stock manager downloads a ready template (Excel), fills it, and uploads it.
- They can also upload their own sheet with their own column names, and match each column to a Cosmo field.
- Before anything is saved, they see a preview: how many products will be added, how many updated, and every row with a problem, with the reason in Arabic or English.
- They fix the sheet and upload again, or skip the rows with problems, then confirm.
- Optionally, opening stock (quantity, batch, expiry) comes in with the products.
- Anyone who can see the product list can download it as Excel or CSV. The file uses the same columns as the template, so it can be edited and imported back.

## How it works

```mermaid
flowchart TD
    A[Owner or stock manager opens Products, Import] --> B[Downloads the template<br/>or uses their own sheet]
    B --> C[Chooses the file: .xlsx or .csv]
    C --> D[The browser reads the file<br/>the file itself is never uploaded or stored]
    D --> E[Columns are matched to Cosmo fields automatically<br/>by Arabic or English name]
    E --> F[Person checks the matching and fixes any column]
    F --> G[Backend checks every row: dry run, nothing saved]
    G --> H{Problems?}
    H -- Yes --> I[Preview shows each bad row and why]
    I --> J{Fix or skip?}
    J -- Fix the sheet --> C
    J -- Skip bad rows --> K
    H -- No --> K[Person confirms]
    K --> L[Backend checks again and saves everything<br/>in one transaction]
    L --> M[Summary: added, updated, skipped<br/>one entry in the activity log]
```

### Step 1 — Reading the file (in the browser)

- Accepted files: `.xlsx` (Excel and Google Sheets "Download as Excel") and `.csv`. **ASSUMED**
- The first sheet is read. If the file has more than one sheet, the person picks which one.
- The first row is the header row.
- Limits: up to 5 MB and up to 2,000 rows per import. **ASSUMED** Bigger catalogs are imported in parts.
- The browser turns the sheet into plain rows of text and sends them to the backend as JSON. The file is never stored on the server, so there is no file storage to secure.
- Libraries: `read-excel-file` for `.xlsx` and `papaparse` for `.csv`. Both are small and loaded only on the import page. (The common `xlsx` package on npm is old and has known security problems, so it is not used.)

### Step 2 — Matching columns

Each Cosmo field has a list of header names it recognizes, in Arabic and English. For example "Name (Arabic)", "الاسم بالعربي", "اسم الصنف" all match **Name in Arabic**. Headers are compared without case, spaces, or punctuation.

The person sees every column of their sheet next to a drop-down of Cosmo fields, already filled where a match was found. They can change any choice or set a column to "Ignore".

The matching is remembered per wholesaler in the browser, so the next import from the same kind of sheet needs no changes.

### Step 3 — Columns and their rules

| Column | Required | How it is read |
|---|---|---|
| Product type | Yes | `medicine` / `cosmetic`, or `دواء` / `تجميل` |
| Name in Arabic | Yes | |
| Name in English | Yes | |
| Barcode | No | Digits, letters, and `-`. Used to find existing products |
| Brand | Yes | Name in Arabic or English, matched to the brand list |
| Category | Yes | Name in Arabic or English, matched to the category list |
| Selling unit | Yes | For example "box" |
| Pack size | Yes | For example "20 tablets" |
| Cost price | Yes for new products | Number with up to two decimals. "1,250.50" and Arabic digits "١٢٥٠٫٥" are accepted |
| Selling price | Yes for new products | Same as cost price |
| Description | No | |
| Batch tracking | No | Yes / No, نعم / لا. Default: yes for medicines, no for cosmetics **ASSUMED** |
| Active ingredient, strength, dosage form, storage | Yes for medicines | Dosage form matched to its list. Storage: `room` / `fridge`, or `عادي` / `ثلاجة` |
| Public price, registration number, needs prescription | No (medicines) | |
| Shade name, shade number, suitable for, period after opening | No (cosmetics) | |
| Each extra field the owner added (C-71) | As set on the field | Matched by the field's name. Checked against its type |
| Opening quantity, batch number, expiry date | No | See "Opening stock" below |

Every row is checked with **the same rules as the product form** (`createProductSchema` in `packages/shared`), so an imported product can never be something the form would refuse.

### Step 4 — Brands, categories, and dosage forms that do not exist yet

A sheet will often name a brand or category that is not in Cosmo yet. The preview lists them: "12 new brands, 3 new categories". The person can:

- tick "Create the missing ones" (they are created with the same name in Arabic and English, and can be renamed later), or
- leave it unticked, and those rows show as problems.

Default: ticked. **ASSUMED**

### Step 5 — New products or existing products

A row is matched to an existing product by **barcode**. A row with no barcode is matched by **English name + pack size**. If nothing matches, it is a new product.

The person chooses one mode for the whole import:

| Mode | New rows | Rows that match an existing product |
|---|---|---|
| Add new only (default) | Added | Skipped and listed in the preview |
| Add new and update existing | Added | Updated with the values in the sheet. Empty cells keep the current value |

Rules when updating:

- Product type never changes (same as the form).
- Prices change only if the person importing is the **owner** (C-64). A price change goes through the same code as the price screen, so it is written to price history. For the stock manager, price columns on existing products are ignored, and the preview says so.

### Step 6 — Opening stock (optional)

If the sheet has an opening quantity column, each new product gets its stock through a normal stock adjustment with the reason "Opening stock from import" (C-09, C-10). This uses the existing `adjustToCount` code, so stock still only changes through recorded movements, and the owner gets the usual alert.

- Batch number and expiry date are required when the product tracks batches.
- One row = one batch. The same product on several rows with different batches gets several batches.
- Opening stock is only allowed for products that have **no stock yet**. An import never overwrites a real count. To correct stock later, use the stock count screen.

### Step 7 — Preview and saving

- **Preview** (`dry run`): the backend runs every check and returns counts plus a list of problems: row number, column, and reason in both languages. Nothing is saved.
- **Confirm**: the backend runs every check again (the data could have changed in between) and saves everything **in one transaction**. If anything unexpected fails, nothing is saved. There is never a half-imported sheet.
- "Skip rows with problems" saves only the good rows. Without it, confirm is refused while problems remain.
- One activity log entry: "Imported 340 products (312 added, 28 updated, 5 skipped) from products.xlsx".

## Export

- A "Download" button on the Products page, with the current search and filters applied.
- Formats: `.xlsx` and `.csv`.
- Columns are the same as the import template, so export, edit, re-import works.
- Cost price is only in the file for roles that can see it today (owner, accountant, stock manager). Customers cannot export.
- Every text cell that starts with `=`, `+`, `-`, or `@` gets a `'` in front, so a product name can never run as a formula when opened in Excel.
- Built in the browser from the existing product list API, page by page. No new export endpoint is needed.

## Backend changes

| Change | Where |
|---|---|
| Import row schema and column name lists | `packages/shared/src/catalog-import.ts`, used by both sides |
| `POST /api/v1/products/import/preview` — check only | `apps/api/src/modules/catalog/import.routes.ts` |
| `POST /api/v1/products/import` — check and save | same file |
| Import logic: match lists, match existing products, call `createProduct`, `updateProduct`, `changePrices`, `adjustToCount` | `apps/api/src/modules/catalog/import.service.ts` |
| A larger JSON limit (2 MB) on these two routes only. The rest of the API keeps 100 KB | `apps/api/src/app.ts` |
| Rate limit: 10 imports per 10 minutes per wholesaler | same routes |
| Permissions: owner and stock manager, like creating a product | same routes |
| Tests: good file, bad rows, new lists, update mode, prices by role, opening stock, other wholesaler's data never touched | `apps/api/tests/import.test.ts` |

No database change is needed. Everything goes into the tables that already exist, through the code that already exists.

## Website changes

| Change | Where |
|---|---|
| Import page with three steps: choose file, match columns, preview and confirm | `apps/web/app/[locale]/app/products/import/page.tsx` |
| "Import" and "Download" buttons | `apps/web/app/[locale]/app/products/page.tsx` |
| Template download (built in the browser, with Arabic and English headers and two example rows) | `apps/web/lib/import/template.ts` |
| Texts in Arabic and English | `apps/web/messages/ar.json`, `en.json` |

## In scope

- Products: import and export
- Opening stock with batch and expiry
- Creating missing brands, categories, and dosage forms

## Not in scope (could be later phases)

- Importing customers with their opening balances
- Importing suppliers
- Importing product images (a sheet can't hold them; a link column could come later)
- Importing directly from a Google Sheets link (download as Excel works today)
- Undoing a whole import with one click

## Build order

1. Shared import schema, header names, and number/yes-no readers, with unit tests
2. Backend preview and save, with tests
3. Import page: file, matching, preview, confirm
4. Template download
5. Export
6. Opening stock

Each step can be tried on its own.

## OPEN questions for the project owner

| # | Question | Default if not answered |
|---|---|---|
| I-1 | Should the stock manager import, or only the owner? | Both, like the product form |
| I-2 | Should import update existing products, or only add new ones? | Both modes, "add new only" selected first |
| I-3 | Should opening stock be part of the first version? | Yes, step 6 of the build order |
| I-4 | Is 2,000 rows per import enough for a first import? | Yes; bigger catalogs in parts |
| I-5 | Are customers the next thing to import? | Yes, as a later phase |

## Done when

- A 1,000-row template file imports in under 10 seconds.
- A file with errors saves nothing until the person fixes or skips the bad rows.
- An imported product is the same as one created on the form: it shows in search, orders, and reports.
- Exported, then re-imported in update mode, a catalog has no changes.
- The project owner has tried it and approved.
