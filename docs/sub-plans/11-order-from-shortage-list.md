# Sub-plan 11 — Order from a shortage list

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
