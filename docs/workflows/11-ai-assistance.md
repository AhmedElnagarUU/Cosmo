# AI assistance

Two features use an LLM (a language model such as Claude) to save typing (C-93, C-94):

1. **Order from a shortage list** — a pharmacy's list of products that ran out (النواقص) becomes a cart.
2. **Read the supplier invoice** — a photo or PDF of the supplier's invoice becomes a receipt draft.

Both follow the same rule (C-95):

```mermaid
flowchart LR
    A[LLM suggests] --> B[Code checks] --> C[A person confirms] --> D[Normal rules apply]
```

The LLM never sets a price, moves stock, accepts an order, or confirms a payment. After the person confirms, everything works exactly as before: the cart rules of [Order lifecycle](01-order-lifecycle.md), and the receipt rules of [Supplier invoices](02-receiving-from-supplier.md).

---

## 1. Order from a shortage list

**Built.** Not yet tried on real lists or recordings, see [what is still open](#still-to-decide).

### What the pharmacy can send

| Input | Example | Needs the LLM? |
|---|---|---|
| Excel or CSV sheet, any layout | Column names such as "الصنف" and "الكمية", titles, notes, or no column names at all | No. Code finds the name, barcode, and quantity columns, and the person can correct them |
| Text pasted from WhatsApp | "بنادول ١٠ علب، كونجستال ٥" | No. Code reads it |
| Photo of a list, handwritten or printed | A paper list photographed on a phone | Yes. Without AI, this input shows a short note instead |
| Voice (C-121) | "بنادول إكسترا عشر علب، وكونجستال خمسة" | Yes, and a speech-to-text service too. Without both, a short note instead |

For a sheet or text, the LLM only helps with unclear product names. Without it, the person chooses more rows by hand.

**How the quantity is read from text.** Arabic and Western digits, before or after the name, with or without a unit word. A strength ("500mg", "1%") or a pack count ("24 قرص") is never the quantity. When it is not clear, the quantity stays empty and the person writes it. This is so for "بنادول 500", for cartons and strips (they are not our selling unit), and for "Concor 5" when the product found has a strength of 5 mg. The time and the sender of a WhatsApp message are removed on the device.

### A spoken list

The rules are in C-121. The review screen shows the words that were heard, and asks to check the quantities.

```mermaid
sequenceDiagram
    actor C as Pharmacy
    participant A as App
    participant B as Backend
    participant S as Speech to text
    participant L as LLM

    C->>A: Press record, say the list, press "I finished"
    A->>B: Send the recording
    B->>S: The recording, and names of products as hints
    S-->>B: The words
    B->>L: The words only
    L-->>B: Names and quantities, checked by code
    B->>B: Match as for every list
    B-->>A: The review rows, and the words that were heard
    opt More products
        C->>A: "Say more products"
        A->>A: The new rows join the review
    end
```

| Step | How it works |
|---|---|
| Recording | On the phone or computer, with the browser's microphone. It needs HTTPS. "Cancel" sends nothing. The backend takes WebM, MP4, or Ogg sound up to 3 MB |
| Hints for the speech service | Up to 1,000 product names of the catalog: Arabic first, then English, what is in stock first. Strengths, numbers, and pack words are left out. Never prices |
| Quantities | Numbers said in words are read ("عشر علب" is 10, "علبتين" is 2). Dozens, cartons, and strips are not our selling unit, so the quantity stays empty. A strength is not a quantity. When the person corrects themselves, the last one counts |
| Time | The website waits 120 seconds. Speech gets 30, the split 45, and everything together at most 110 |
| Nothing heard, or no product | The page says so, and the person records again |
| The words are heard but cannot be split (the LLM fails or is over the limit) | On the first screen, the words go into the text box, to correct and read as pasted text. On the review screen, they are shown, to say again or to add by hand |
| Adding more | New rows go after the ones on the screen, which stay as the person left them. Rows over 200 are left out, and the page says so |

### How each row is matched

Cheap and certain steps come first. The LLM only gets the rows that are left.

```mermaid
flowchart TD
    R[One row: name and quantity] --> B{Barcode in the row<br/>matches a product?}
    B -- Yes --> OK[Found]
    B -- No --> M{This customer confirmed<br/>this name before?}
    M -- Yes --> OK
    M -- No --> S[Code searches the catalog<br/>for the 10 closest products]
    S --> L{AI available<br/>and under the monthly limit?}
    L -- No --> Q[Shown with the search results<br/>the person chooses]
    L -- Yes --> AI[LLM picks one of the 10, or none,<br/>with a confidence level]
    AI --> V{Code: is the answer<br/>one of the 10 offered?}
    V -- No --> Q
    V -- Yes, sure --> OK
    V -- Yes, not sure --> Q
    OK --> STOCK{In stock?}
    STOCK -- Yes --> READY[Ready for the cart]
    STOCK -- No --> OUT[Shown as out of stock<br/>not added]
```

The LLM can only choose from products our code gave it. It cannot invent a product, and the code refuses any answer outside the list.

### The whole flow

```mermaid
sequenceDiagram
    actor C as Pharmacy
    participant A as App
    participant B as Backend
    participant L as LLM

    C->>A: Choose a sheet, a photo, or paste text (voice is above)
    A->>A: Read the sheet or text on the device
    A->>B: Send the rows as text, or the photo
    B->>B: Match by barcode, remembered names, and exact names
    opt A photo
        B->>L: The photo
        L-->>B: Names and quantities, checked by code
    end
    opt Rows still unmatched, and AI is available
        B->>B: Find up to 10 catalog candidates per row
        B->>L: Rows and candidates only, no prices or customer data
        L-->>B: For each row: one candidate id, or none, and confidence
        B->>B: Check every answer is one of the candidates
    end
    B-->>A: Each row: found, choose one, not found, or out of stock
    C->>A: Fix unclear rows, mark must-have products
    A->>B: The names the person confirmed
    B->>B: Remember them for this customer
    A->>A: Add to the cart
    C->>A: Place the order as usual
    A->>B: Normal order request, prices from the database
```

### The review screen

| Result | What the pharmacy sees | What the pharmacy does |
|---|---|---|
| ✅ Found | The product and quantity | Nothing, or change the quantity |
| ❓ Choose one | Up to 3 likely products | Picks the right one |
| ❌ Not found | The text from the sheet | Searches by hand, or skips the row |
| ⚠️ Out of stock | The product, marked out of stock | Nothing. It is not added (C-56) |

Unclear rows come first. A row without a clear quantity asks for it. A match made by the LLM has a small "please check" label.

The pharmacy can mark rows as "must have" here (C-39). Then "Add to cart" puts the ready rows into the normal cart. The same product on two rows, or already in the cart, becomes one line with the sum. Rows that are not solved stay on the review screen. The review survives a page refresh, and ends when the browser tab is closed.

### Rules

| Rule | Decision |
|---|---|
| Pharmacies and sales employees can use it. Sales choose the customer first | C-93, C-32 |
| One cart is for one customer. When the cart has another customer's products, sales must empty it first or keep it | C-32 |
| At most 200 rows per upload, the same limit as the cart | C-93 |
| Saying the list: who, how long, what is sent, what is kept | C-121 |
| The sheet is read on the phone or computer. Only the text of the rows is sent to the backend. The sheet is not stored | C-96 |
| A photo is made smaller on the device, sent to the LLM to be read, then not kept. Its hidden details, such as the place, are removed | C-96 |
| A confirmed name is remembered for this customer, so the next upload matches it without the LLM. Confirmed means the person chose the product, or pressed "Yes, correct" on an AI match. An AI match that is only added to the cart is not remembered, so it is marked "please check" again next time | C-97 |
| The order itself follows every normal rule: prices, offers, stock reservation, minimum order, acceptance | C-93 |

---

## 2. Read the supplier invoice

### The flow

```mermaid
sequenceDiagram
    actor K as Stock manager
    participant A as App
    participant B as Backend
    participant L as LLM

    K->>A: New receipt, choose the supplier
    K->>A: Take a photo of the invoice, or choose a PDF
    A->>B: Send the file
    B->>L: The invoice and the instructions
    L-->>B: Invoice number, date, total, and lines: name, quantity, unit cost, batch, expiry
    B->>B: Match each line to a product (same steps as the shortage list)
    B->>B: Check: numbers are numbers, dates are dates, line totals add up
    B-->>A: The values to fill the form, with every unclear value marked. Nothing is saved
    K->>K: Compare with the boxes and the paper invoice
    opt The invoice has more pages
        K->>A: Read another page, its lines are added
    end
    K->>A: Fix what is wrong, then confirm
    A->>B: Normal receipt confirmation (C-43)
    B->>B: Stock goes up, cost prices update, supplier balance goes up
    B->>B: Remember the supplier's product names
```

### What is checked before the draft is shown

| Check | If it fails |
|---|---|
| Each line matches a product in the catalog | The line is marked "choose a product", with up to 3 likely products and a search. The receipt cannot be confirmed until it has a product or is skipped |
| The LLM chose the product, not the barcode or a remembered name | The product is marked "please check" |
| Quantity is a whole number above zero, cost is money | The field is marked |
| Expiry date is a real date in the future (C-55) | The field is marked |
| A batch-tracked product has a batch number and expiry (C-13) | The field is marked |
| The batch is already in stock with another expiry date | The field is marked with the date in stock |
| Quantity × unit cost is the printed line total | The cost is marked with both numbers |
| Free (bonus) units | They are added to the quantity, the cost is spread over all units, and both are marked (C-102) |
| A discount on the line | The cost is marked. A price before the discount is never taken as the cost |
| The unit cost is not clear, but the line total is | The cost is the line total divided by the quantity, and it is marked |
| Line totals add up to the invoice total | A warning at the top with both numbers. It is counted again after every change. Less than one pound that comes only from rounding is shown as a note |

Two notes on reading: an expiry printed as month and year means the last day of that month. Tax and a discount on the whole invoice are shown next to the totals, but never spread over the lines.

The marks are in two levels, always in words: **Fix** (missing or wrong, the receipt cannot be confirmed) and **Please check** (filled in, but look at it). A mark goes away when the person edits the field, or presses "I checked this line".

### Rules

| Rule | Decision |
|---|---|
| The LLM only fills a **draft**. Nothing changes until the stock manager confirms, the same as typing it by hand | C-94, C-09 |
| A product that is not in the catalog is never created automatically. The stock manager creates it first, or skips the line | C-94 |
| The supplier's names for products are remembered per supplier, so the next invoice matches better | C-97 |
| The invoice file is not stored after it is read | C-96 |
| One photo or PDF for each read, up to 6 MB. Photos are made smaller on the device first. Another page adds its lines | C-103 |
| The filled form stays in the browser tab, so a refresh does not lose it. It is removed after confirming | C-103 |
| One name used for two products on the same invoice is not remembered | C-97 |
| When AI is not available, over the limit, or fails, the page says why, and typing the receipt works as before | C-95 |

---

## Rules for both features (C-95)

| Rule | Why |
|---|---|
| AI is on when the server has a key. The wholesaler has no switch, limit, or cost screen | It is a small helper, and the platform owner pays for it |
| The page says that a photo, an invoice, or an unclear product name is sent to an outside AI service | People know before they send it |
| A fixed limit of 5 US dollars a month per wholesaler. When it is reached, the app works without the LLM until next month | No surprise bills |
| Only what is needed is sent: row text, candidate product names, invoice pages. Never customer names, balances, or selling prices | Privacy |
| If the LLM service is down or slow, the feature still works without it, with more rows to fix by hand | The app never depends on the LLM |
| Every request to an AI service is logged: feature, size, cost, result. No file contents | To see cost and accuracy |
| The model is chosen by testing on real Egyptian sheets and invoices | See A-32 |

## Still to decide

- **A-32** — Which model: test Claude Haiku 5.5 (cheaper) and Claude Opus 5.5 (stronger) on real samples, and choose by measured accuracy and cost.
- **A-33** — Both steps of the shortage list were built together. Still to do: measure on real sheets how many rows need the LLM.
- **O-12** — Real sample sheets, photos, recordings, and supplier invoices, with private details removed, to test with.
- **A-42** — The speech-to-text service and its price, see [Decisions](../02-decisions.md).
