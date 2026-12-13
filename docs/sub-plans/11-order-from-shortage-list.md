# Sub-plan 11 — Order from a shortage list

**Status: STEPS 1 AND 2 BUILT and tested (the LLM part with the SDK replaced by a fake). Step 2 is off until the owner switches AI on and the server has a key. Waiting for the project owner to try it, and for real sheets and photos (O-12) to choose the model (A-32) and measure accuracy.**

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

## Step 2 technical design (built)

| Part | What | Where |
|---|---|---|
| Tables | `ai_settings`: the switch (off by default) and the monthly limit in US dollars, one row per wholesaler. `ai_usage`: one row per LLM request (who, feature, model, tokens, cost, result, rows), never content. Shared with phase 12 (feature `invoice_read` is already allowed) | `apps/api/migrations/0010_ai.sql` |
| Guard | `checkAi` / `assertAiAllowed(scope, feature)`: refuses when AI is off, this month's cost (in the wholesaler's time zone) has reached the limit, or the server has no key. `recordAiUsage` logs each request. A request already running may go a little over the limit; the next one is refused | `apps/api/src/modules/ai/ai.service.ts` |
| LLM client | `askLlmForJson`: the only place that calls the LLM. Guard, one request whose answer must follow a JSON schema (structured outputs), usage log. A refusal, an answer that does not fit, or an outage is returned, never thrown, so the feature carries on without AI. Model, effort, and timeout come from `AI_MODEL`, `AI_EFFORT`, `AI_TIMEOUT_MS`; the key from `ANTHROPIC_API_KEY` | `apps/api/src/modules/ai/llm.ts`, `ai.config.ts` |
| Matcher | `matchRowsWithLlm(rows, candidatesPerRow, scope)`: 25 rows per request, each with its numbered candidates (names and pack only, no ids, no prices). The LLM answers a number or 0, and sure or unsure. Code keeps an answer only if it is one of that row's candidates | `apps/api/src/modules/ai/shortage-matcher.ts` |
| Reader | `POST /shortage-lists/read`: a photo (made smaller in the browser, checked to be a real JPEG, PNG, or WebP, at most 5 MB) or pasted text becomes rows `{ row, name, barcode, quantity }`, the same shape a sheet sends to `/match`. At most 200 rows. The photo is not stored or logged (C-96) | `apps/api/src/modules/ai/shortage-reader.ts` |
| Settings | `GET/PATCH /ai/settings`, `GET /ai/usage` (owner), `GET /ai/status` (customers and sales) | `apps/api/src/modules/ai/ai.routes.ts` |
| Screens | Settings > AI assistance (owner): switch, limit, this month's cost per feature, latest requests. On `/app/cart/from-list`, "Or a photo or pasted text" next to the sheet, shown only while AI is available | `apps/web/app/[locale]/app/settings/ai/page.tsx`, `apps/web/components/shortage-list-reader.tsx` |

### Where the LLM joins step 1's matching

In `POST /shortage-lists/match` (`apps/api/src/modules/shortage/shortage.routes.ts`):

1. Step 1 runs in its transaction, as before: barcode, remembered names, catalog search (`matchShortageListWithPools`). For each row still **choose one** or **not found**, it also keeps the up to 10 products the search found.
2. After the transaction is closed, `improveWithLlm` (`shortage.ai.ts`) sends only those rows, with their products, to `matchRowsWithLlm`. Rows that are already found, out of stock, or have no candidates are never sent. When AI is off, at its limit, or not set up, nothing is sent and the step 1 result is returned as it was.
3. A **sure** answer makes the row found (or out of stock), marked "suggested by AI". An **unsure** answer keeps the row as choose one, with the LLM's pick first. Any other answer changes nothing.
4. The answer has `ai: { used, reason }`. The person still reviews every row; a confirmed AI match is remembered like any other (C-97), so the next list matches it without the LLM.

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
