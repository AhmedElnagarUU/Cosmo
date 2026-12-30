# Sub-plan 11 — Order from a shortage list

**Built.** Both steps are done and tested with made-up lists and a stand-in for the LLM. It has not been tried with the real LLM or with real lists. See [still open](#still-open).

## Goal

A pharmacy turns its list of products that ran out (النواقص) into a cart in a minute, instead of searching for each product.

## What a person can do at the end

- A pharmacy uploads an Excel or CSV sheet, or downloads a template first.
- A sales employee does the same for a customer who sent the list by WhatsApp.
- Both see each row as found, choose one, not found, or out of stock, fix what is unclear, and add it to the cart.
- Pasted text works too, also without AI.
- When AI is on, a photo of a written list works, and the LLM matches the rows that normal search could not.
- The owner switches AI on or off and sets a monthly limit.

## Built in two steps (A-33)

```mermaid
flowchart LR
    subgraph S1[Step 1 — no LLM]
        A1[Sheet upload, template,<br/>and pasted text]
        A2[Match by barcode and<br/>remembered names]
        A3[Catalog search for the rest]
        A4[Review screen and cart]
    end
    subgraph S2[Step 2 — with the LLM]
        B1[LLM picks among<br/>catalog candidates]
        B2[Photos]
        B3[AI switch, monthly limit,<br/>usage log]
    end
    S1 --> M[Measure on real sheets:<br/>how many rows fail?] --> S2
```

The plan was to start step 2 only after step 1 was tried on real sheets. The project owner asked to build both together (A-33). Measuring on real sheets is still needed.

## In scope

- Reading `.xlsx` and `.csv` on the device, any column names, at most 200 rows (C-93, C-96)
- A template to download
- Matching: barcode, remembered names, catalog search with Arabic spellings made the same (C-97)
- Review screen and "add to cart" into the normal cart (C-39, C-56)
- Remembering confirmed names per customer
- Pasted text, read by plain code
- Step 2: the LLM chooses among catalog candidates, photos, AI settings, monthly limit, usage log (C-95)

## Not in scope

- Ordering without a person reviewing the rows
- Voice notes (a possible later idea)
- Suggesting alternatives for out-of-stock products

## Stories

CUS-17, SAL-06, OWN-16

## Workflow

[AI assistance](../../workflows/11-ai-assistance.md), part 1

## Depends on

Phases 2 and 4 (catalog search and the cart). Phase 10 already reads Excel and CSV sheets on the device and matches column names; this phase reuses that reader. Step 2 also needs an Anthropic API account and key on the server.

## How it is built

| Part | Where |
|---|---|
| Reads pasted text, finds the columns of a sheet | `packages/shared/src/shortage-list.ts` |
| Matches rows, reads photos, remembers names | `apps/api/src/modules/shortage-lists`, on top of `modules/matching` |
| AI status and use | `apps/api/src/modules/ai` |
| Screens | `/app/shortage-list`, opened from the catalog, the cart, and the menu. The AI card is in the owner's settings |

Old `.csv` files saved by Excel in Arabic (Windows letters) are read correctly too. `.xls` files are not; the app asks to save as `.xlsx` or `.csv`.

## Still open

- [ ] Try it with the real LLM. The server needs an Anthropic key.
- [ ] Real sample sheets and photos (O-12).
- [ ] Choose the model by accuracy and cost (A-32).
- [ ] Choose the monthly limit (O-11). 5 dollars is only a default.
- [ ] Check that at least 9 rows out of 10 are found or offered correctly.
- [ ] The project owner tries it on a phone and approves.

## Decisions to confirm for this phase

| ID | Question |
|---|---|
| A-32 | Which model, chosen by testing on real samples |
| A-33 | Both steps were built together. Measure on real sheets |
| O-11 | Monthly cost limit per wholesaler. 5 dollars for now |
| O-12 | Real sample sheets and photos |

## Done when

- Every story's acceptance checks pass.
- An uploaded sheet never creates an order by itself.
- The LLM can never return a product that was not in the candidates the code gave it.
- With AI switched off, or the limit reached, the feature still works.
- No customer name, balance, or selling price is sent to the LLM.
- Tested on real sheets: at least 9 rows out of 10 are found or offered correctly.
- The project owner has tried it on a phone and approved.
