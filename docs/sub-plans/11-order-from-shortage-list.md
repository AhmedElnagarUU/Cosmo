# Sub-plan 11 — Order from a shortage list

**Status: STEP 1 BUILT and tested (no LLM). Waiting for the project owner to try it. Step 2 waits for the measurement on real sheets.**

## Goal

A pharmacy turns its list of products that ran out (النواقص) into a cart in a minute, instead of searching for each product.

## What a person can do at the end

- A pharmacy uploads an Excel or CSV sheet, or downloads a template first.
- A sales employee does the same for a customer who sent the list by WhatsApp.
- Both see each row as found, choose one, not found, or out of stock, fix what is unclear, and add it to the cart.
- In step 2: a photo of a written list or pasted text works too, and the LLM matches the rows that normal search could not.
- The owner switches AI on or off and sets a monthly limit.

## Built in two steps (A-33)

```mermaid
flowchart LR
    subgraph S1[Step 1 — no LLM]
        A1[Sheet upload and template]
        A2[Match by barcode and<br/>remembered names]
        A3[Catalog search for the rest]
        A4[Review screen and cart]
    end
    subgraph S2[Step 2 — with the LLM]
        B1[LLM picks among<br/>catalog candidates]
        B2[Photos and pasted text]
        B3[AI switch, monthly limit,<br/>usage log]
    end
    S1 --> M[Measure on real sheets:<br/>how many rows fail?] --> S2
```

Step 2 starts only when step 1 has been tried on real sheets and we know how many rows it misses.

## In scope

- Reading `.xlsx` and `.csv` on the device, any column names, at most 200 rows (C-93, C-96)
- A template to download
- Matching: barcode, remembered names, catalog search with Arabic spellings made the same (C-97)
- Review screen and "add to cart" into the normal cart (C-39, C-56)
- Remembering confirmed names per customer
- Step 2: the LLM chooses among catalog candidates, photos and pasted text, AI settings, monthly limit, usage log (C-95)

## Not in scope

- Ordering without a person reviewing the rows
- Voice notes (a possible later idea)
- Suggesting alternatives for out-of-stock products

## Stories

CUS-17, SAL-06, OWN-16

## Workflow

[AI assistance](../workflows/11-ai-assistance.md), part 1

## Depends on

Phases 2 and 4 (catalog search and the cart). Phase 10 already reads Excel and CSV sheets on the device and matches column names; this phase reuses that reader. Step 2 also needs an Anthropic API account and key on the server.

## Step 1 technical design (built)

| Part | What | Where |
|---|---|---|
| Table | `product_aliases`: a customer's name for a product, made comparable, unique per customer and name. `owner_type` is `customer` now; `supplier` waits for phase 12. Row level security like every table | `apps/api/migrations/0009_shortage_list.sql` |
| Shared rules | Columns barcode, name, quantity found by Arabic or English header; quantity reader ("١٠ علب" → 10); name key (C-97); at most 200 rows | `packages/shared/src/shortage-list.ts` |
| `POST /shortage-lists/match` | Takes the rows' text and returns each row as found, choose one, not found, or out of stock. Stores nothing, adds nothing to a cart | `apps/api/src/modules/shortage/` |
| `POST /shortage-lists/confirm` | Remembers the names the person confirmed, for this customer. Confirming a name again for another product moves it | same |
| Permissions | The customer for themselves, or sales (and the owner) with a `customerId`, like `POST /orders` (C-32). Rate limit: 60 lists per 10 minutes per person | same |
| Screen | `/app/cart/from-list`: template, file, columns, review, "add to cart". Linked from the cart and the catalog | `apps/web/app/[locale]/app/cart/from-list/page.tsx` |

How one row is matched, cheapest and most certain first:

1. **Barcode** equal to an active product's barcode → found.
2. **Remembered name** of this customer → found.
3. **Catalog search**: the name with Arabic spellings made the same (أ إ آ → ا, ة → ه, ى → ي, no tashkeel or tatweel, Arabic digits → Latin, punctuation removed). Products holding any word are ranked by how many words they hold, then by trigram word similarity. **Found** only when one product has exactly this name, or one product holds every word. Otherwise the 3 closest are offered as **choose one**; none → **not found**.
4. A found product without free stock is **out of stock** and is not added (C-56). Customers see only "in stock", never quantities, cost, or price.

The template is made in the browser, like phase 10's, so the file never reaches the server (C-96). Names are remembered when the person presses "Add to cart" (see the decision journal, J-27).

## Decisions to confirm before this phase

| ID | Question |
|---|---|
| A-32 | Which model, chosen by testing on real samples |
| A-33 | Two steps, LLM second |
| O-11 | Monthly cost limit per wholesaler |
| O-12 | Real sample sheets and photos |

## Done when

- Every story's acceptance checks pass.
- An uploaded sheet never creates an order by itself.
- The LLM can never return a product that was not in the candidates the code gave it.
- With AI switched off, or the limit reached, the feature still works.
- No customer name, balance, or selling price is sent to the LLM.
- Tested on real sheets: at least 9 rows out of 10 are found or offered correctly.
- The project owner has tried it on a phone and approved.
