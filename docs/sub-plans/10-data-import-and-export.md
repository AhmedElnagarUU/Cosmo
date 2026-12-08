# Sub-plan 10 — Product import and export (MVP)

## Goal

A wholesaler who already keeps their products in Excel or Google Sheets can bring them into Cosmo in minutes, without typing each product by hand. They can also download their products as a spreadsheet.

**CONFIRMED (project owner, 2026-12-07): in the MVP, import and export are for product data only.** Every other kind of import or export is for the future (see the end of this page).

**Status: BUILT and tested. Waiting for the project owner to try it.**

## Why

Most wholesalers track products on paper or in spreadsheets today (decision journal, context). A new wholesaler can have 500 to 5,000 products. Typing them one by one on the product form is the biggest thing standing between signing up and using the app. If they already have a sheet, Cosmo should take it.

## What a person can do at the end

- The owner or stock manager uploads their own Excel or CSV sheet of products, with their own column names.
- Cosmo matches the columns to its product fields, and the person checks the matching.
- Before anything is saved, they see a preview: how many products will be added, how many updated, and every row with a problem, with the reason in Arabic or English.
- They fix the sheet and upload again, or skip the rows with problems, then confirm.
- A person who is starting from nothing can download an empty template.
- The owner and the stock manager can download the product list as Excel or CSV, edit it, and import it back.

## How import works

```mermaid
flowchart TD
    A[Owner or stock manager opens Products, Import] --> B[Chooses their file: .xlsx or .csv<br/>or downloads the template first]
    B --> C[The browser reads the file<br/>the file itself is never uploaded or stored]
    C --> D[Columns are matched to product fields automatically<br/>by Arabic or English name]
    D --> E[Person checks the matching and fixes any column]
    E --> F[Backend checks every row: nothing saved]
    F --> G{Problems?}
    G -- Yes --> H[Preview shows each bad row and why]
    H --> I{Fix or skip?}
    I -- Fix the sheet --> B
    I -- Skip bad rows --> J
    G -- No --> J[Person confirms]
    J --> K[Backend checks again and saves everything<br/>in one transaction]
    K --> L[Summary: added, updated, skipped<br/>one entry in the activity log]
```

### Step 1 — Reading the file (in the browser)

- Accepted files: `.xlsx` (Excel, and Google Sheets "Download as Excel") and `.csv`. **ASSUMED**
- If the file has more than one sheet, the person picks which one. The first row is the header row.
- Limits: up to 5 MB and 2,000 rows per import. **ASSUMED** A bigger catalog is imported in parts.
- The browser turns the sheet into plain rows of text and sends them to the backend as JSON. The file is never stored on the server.
- Libraries: `read-excel-file` for `.xlsx` and `papaparse` for `.csv`. Both are small and load only on the import page. (The common `xlsx` package on npm is old and has known security problems, so it is not used.)

### Step 2 — Matching columns

This is the step that makes it easy for someone with their own sheet: they don't have to rename their columns.

- Each product field has a list of header names it recognizes, in Arabic and English. For example "Name (Arabic)", "الاسم بالعربي", and "اسم الصنف" all match **Name in Arabic**. Case, spaces, and punctuation are ignored.
- The person sees each column of their sheet next to a drop-down of product fields, already filled where a match was found. They can change any choice or set a column to "Ignore".
- The matching is remembered in the browser, so the next import from the same sheet needs no changes.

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
| Cost price | Yes for new products | Up to two decimals. "1,250.50" and Arabic digits "١٢٥٠٫٥" are accepted |
| Selling price | Yes for new products | Same as cost price |
| Description | No | |
| Batch tracking | No | Yes / No, نعم / لا. Default: yes for medicines, no for cosmetics **ASSUMED** |
| Active ingredient, strength, dosage form, storage | Yes for medicines | Dosage form matched to its list. Storage: `room` / `fridge`, or `عادي` / `ثلاجة` |
| Public price, registration number, needs prescription | No (medicines) | |
| Shade name, shade number, suitable for, period after opening | No (cosmetics) | |
| Each extra field the owner added (C-71) | As set on the field | Matched by the field's name and checked against its type |

Every row is checked with **the same rules as the product form** (`createProductSchema` in `packages/shared`). An imported product can never be something the form would refuse.

Stock is **not** part of the import. Imported products start with zero stock, the same as products made on the form. Stock comes in through receiving or a stock count, as it does today.

### Step 4 — Brands, categories, and dosage forms that do not exist yet

A sheet will often name a brand or category that Cosmo doesn't have yet. The preview lists them, for example "12 new brands, 3 new categories". The person can:

- tick "Create the missing ones" (they are created with the same name in Arabic and English, and can be renamed later), or
- untick it, and those rows show as problems.

Default: ticked. **ASSUMED**

### Step 5 — New products and products already in Cosmo

A row is matched to an existing product by **barcode**, or by **English name + pack size** when it has no barcode. If nothing matches, it is a new product.

The person picks one mode for the whole import:

| Mode | New rows | Rows that match an existing product |
|---|---|---|
| Add new only (default) | Added | Skipped and listed in the preview |
| Add new and update existing | Added | Updated with the sheet's values. Empty cells keep the current value |

Rules when updating:

- The product type never changes (same as the form).
- Only the **owner** can change prices (C-64). Each price change goes through the price screen's code, so it is saved in price history. When the stock manager imports, price columns are ignored for existing products, and the preview says so.

### Step 6 — Preview and saving

- **Preview:** the backend runs every check and returns the counts and a list of problems: row number, column, and the reason in both languages. Nothing is saved.
- **Confirm:** the backend runs every check again (the data may have changed in between) and saves everything **in one transaction**. If something unexpected fails, nothing is saved. There is never a half-imported sheet.
- With "Skip rows with problems" ticked, only the good rows are saved. Without it, confirm is refused while problems remain.
- One activity log entry, for example: "Imported products from products.xlsx: 312 added, 28 updated, 5 skipped".

## Template

- A "Download template" link on the import page.
- An `.xlsx` file with every column, headers in Arabic and English, and two example rows (one medicine, one cosmetic).
- It includes a column for each extra field the owner has added.
- It is built in the browser, so the backend doesn't change.

## Export

- A "Download" button on the Products page, for the owner and the stock manager. **ASSUMED**
- It uses the search and filters currently applied. Formats: `.xlsx` and `.csv`.
- The columns are the same as the import template, so a person can export, edit in Excel, and import back in "update existing" mode.
- Text that starts with `=`, `+`, `-`, or `@` gets a `'` in front, so a product name can never run as a formula in Excel.
- The backend sends every product's columns from `GET /api/v1/products/export` (up to 20,000 products), and the browser builds the file.

## Backend changes

| Change | Where |
|---|---|
| Import row rules, header name lists, number and yes/no readers | `packages/shared/src/product-import.ts`, used by both sides |
| `POST /api/v1/products/import/preview`: check only | `apps/api/src/modules/catalog/import.routes.ts` |
| `POST /api/v1/products/import`: check and save | same file |
| `GET /api/v1/products/export`: all columns of the filtered products | same file as the import routes |
| Import logic: match lists, find existing products, then call the existing `createProduct`, `updateProduct`, and `changePrices` | `apps/api/src/modules/catalog/import.service.ts` |
| A 4 MB JSON limit on these two routes only. The rest of the API keeps 100 KB | `apps/api/src/app.ts` |
| Rate limit: 10 imports per 10 minutes per wholesaler | same routes |
| Permissions: owner and stock manager, as for creating a product | same routes |
| Tests: a good file, bad rows, new brands and categories, update mode, prices by role, another wholesaler's products never touched | `apps/api/tests/import.test.ts` |

**No database change.** Everything goes into the existing tables through the existing code.

## Website changes

| Change | Where |
|---|---|
| Import page with three steps: choose file, match columns, preview and confirm | `apps/web/app/[locale]/app/products/import/page.tsx` |
| "Import" and "Download" buttons | `apps/web/app/[locale]/app/products/page.tsx` |
| Template and export file builders | `apps/web/lib/product-sheet.ts` |
| Texts in Arabic and English | `apps/web/messages/ar.json`, `en.json` |

## Build order

1. Shared rules: header names, number and yes/no readers, row checks, with unit tests
2. Backend preview and save, with tests
3. Import page: choose file, match columns, preview, confirm
4. Template download
5. Export

Each step can be tried on its own.

## Not in the MVP (future)

- Opening stock (quantity, batch, expiry) in the same sheet
- Importing or exporting customers, suppliers, balances, orders, or any other data
- Product images from a link column
- Importing straight from a Google Sheets link (downloading it as Excel works today)
- Undoing a whole import with one click

## Done when

- A 1,000-row file imports in under 10 seconds.
- A file with problems saves nothing until the person fixes or skips the bad rows.
- An imported product is the same as one made on the form: it shows in search, orders, and reports.
- After an export and a re-import in update mode, the catalog is unchanged.
- The project owner has tried it and approved.
