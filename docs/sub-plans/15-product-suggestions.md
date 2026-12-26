# Sub-plan 15 — Product suggestions and the platform's lists

## Goal

The person who runs the platform sees what is on it: how many wholesalers, which pharmacies are registered with each one, and which products they sell. They also save wholesalers work by offering ready product names and photos.

**CONFIRMED by the project owner. Status: BUILT and tested. Waiting for the project owner to try it.**

## Why products are not shared

Many wholesalers sell the same product. One shared product would mix things that belong to each business: barcode, prices, stock, and batches. So every wholesaler keeps its own products, and the platform shares only a **suggestion**: a name and a photo.

```mermaid
flowchart LR
    P[Platform: suggestion<br/>name and photo] -->|copy| A[Wholesaler A's product<br/>own barcode, price, photo]
    P -->|copy| B[Wholesaler B's product<br/>own barcode, price, photo]
```

## The rules (C-106)

| Case | What happens |
|---|---|
| A wholesaler picks a suggestion | The names fill the form and can be changed. The photo is copied to the new product |
| The suggestion has no photo | The product has no photo. The wholesaler can add one |
| The wholesaler adds its own photo | Its own photo is used. The suggestion does not change |
| The platform changes or hides a suggestion | Products made from it before stay as they are |
| Barcode | Never suggested. Each wholesaler writes its own |
| The product is not in the list | The wholesaler writes the names, as always |
| The platform adds the same English name twice | Refused |

A suggestion is hidden, never deleted, because products remember where they came from. That is how the panel shows "used by 3 wholesalers".

## What the platform sees (C-105)

| Screen | What it shows |
|---|---|
| Wholesalers | Totals of the platform, then the list with counts |
| Pharmacies | Name, contact person, phone, address, and wholesaler. A pharmacy that buys from two wholesalers is listed twice, because each has its own record |
| Products | Name, photo, barcode, pack, and wholesaler. Never prices or stock |
| Suggestions | Add, rename, change the photo, hide, and show |

## Where it is

| Part | Where |
|---|---|
| Tables and access rules | `apps/api/migrations/0012_product_suggestions.sql` |
| Managing suggestions | `apps/api/src/modules/platform/suggestions.service.ts` |
| Searching them as a wholesaler | `apps/api/src/modules/catalog/suggestions.service.ts` |
| Lists and totals | `apps/api/src/modules/platform/platform.service.ts` |
| Screens | `apps/web/app/[locale]/platform/(panel)`, and "add product" in the app |
| Tests | `apps/api/tests/platform-lists.test.ts` |

## Not included (future)

- Suggesting products from what wholesalers already added
- Adding many suggestions from a sheet

## Done when

- The project owner has added a suggestion with a photo and one without, and a wholesaler has made products from both.
