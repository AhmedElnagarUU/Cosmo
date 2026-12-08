# AI assistance

Two features use an LLM (a language model such as Claude) to save typing (C-93, C-94):

1. **Order from a shortage list** — a pharmacy's list of products that ran out (النواقص) becomes a cart.
2. **Read the supplier invoice** — a photo or PDF of the supplier's invoice becomes a receipt draft.

Both follow the same rule (C-95):

```mermaid
flowchart LR
    A[LLM suggests] --> B[Code checks] --> C[A person confirms] --> D[Normal rules apply]
```

The LLM never sets a price, moves stock, accepts an order, or confirms a payment. After the person confirms, everything works exactly as before: the cart rules of [Order lifecycle](01-order-lifecycle.md), and the receipt rules of [Receiving goods from a supplier](02-receiving-from-supplier.md).

---

## 1. Order from a shortage list

### What the pharmacy can send

| Input | Example | Needs the LLM? |
|---|---|---|
| Excel or CSV sheet with clear columns | Barcode, name, quantity | No, for rows that match by barcode or a remembered name |
| Sheet with any layout | Column names such as "الصنف" and "الكمية", notes, empty rows | Yes, to find the columns and read messy names |
| Photo of a handwritten list | A paper list photographed on a phone | Yes |
| Text pasted from WhatsApp | "بنادول ١٠ علب، كونجستال ٥" | Yes |

### How each row is matched

Cheap and certain steps come first. The LLM only gets the rows that are left.

```mermaid
flowchart TD
    R[One row: name and quantity] --> B{Barcode in the row<br/>matches a product?}
    B -- Yes --> OK[Found]
    B -- No --> M{This customer confirmed<br/>this name before?}
    M -- Yes --> OK
    M -- No --> S[Code searches the catalog<br/>for the 10 closest products]
    S --> L{AI switched on<br/>and under the monthly limit?}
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

    C->>A: Choose a sheet, a photo, or paste text
    A->>B: Send the rows as text, or the photo
    B->>B: Match by barcode and remembered names
    opt Rows still unmatched, or a photo or free text
        B->>B: Find up to 10 catalog candidates per row
        B->>L: Rows and candidates only, no prices or customer data
        L-->>B: For each row: one candidate id, or none, and confidence
        B->>B: Check every answer is one of the candidates
    end
    B-->>A: Each row: found, choose one, not found, or out of stock
    C->>A: Fix unclear rows, mark must-have products
    A->>A: Add to the cart
    C->>A: Place the order as usual
    A->>B: Normal order request, prices from the database
    B->>B: Remember the names the pharmacy confirmed
```

### The review screen

| Result | What the pharmacy sees | What the pharmacy does |
|---|---|---|
| ✅ Found | The product and quantity | Nothing, or change the quantity |
| ❓ Choose one | Up to 3 likely products | Picks the right one |
| ❌ Not found | The text from the sheet | Searches by hand, or skips the row |
| ⚠️ Out of stock | The product, marked out of stock | Nothing. It is not added (C-56) |

The pharmacy can mark rows as "must have" here (C-39). Then "Add to cart" puts the found rows into the normal cart.

### Rules

| Rule | Decision |
|---|---|
| Pharmacies and sales employees can use it. Sales choose the customer first | C-93, C-32 |
| At most 200 rows per upload, the same limit as the cart | C-93 |
| The sheet is read on the phone or computer. Only the text of the rows is sent to the backend. The sheet is not stored | C-96 |
| A photo is sent to the LLM to be read, then not kept | C-96 |
| A confirmed name is remembered for this customer, so the next upload matches it without the LLM | C-97 |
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
    B-->>A: A receipt DRAFT, with every unclear value marked
    K->>K: Compare with the boxes and the paper invoice
    K->>A: Fix what is wrong, then confirm
    A->>B: Normal receipt confirmation (C-43)
    B->>B: Stock goes up, cost prices update, supplier balance goes up
    B->>B: Remember the supplier's product names
```

### What is checked before the draft is shown

| Check | If it fails |
|---|---|
| Each line matches a product in the catalog | The line is marked "choose a product" |
| Quantity is a whole number above zero, cost is money | The field is marked |
| Expiry date is a real date in the future (C-55) | The field is marked |
| A batch-tracked product has a batch number and expiry (C-13) | The field is marked |
| Line totals add up to the invoice total | A warning at the top: "the total does not match, check the lines" |

### Rules

| Rule | Decision |
|---|---|
| The LLM only fills a **draft**. Nothing changes until the stock manager confirms, the same as typing it by hand | C-94, C-09 |
| A product that is not in the catalog is never created automatically. The stock manager creates it first, or skips the line | C-94 |
| The supplier's names for products are remembered per supplier, so the next invoice matches better | C-97 |
| The invoice file is not stored after it is read | C-96 |

---

## Rules for both features (C-95)

| Rule | Why |
|---|---|
| The owner switches AI on or off in the settings. It is off by default | The wholesaler chooses whether data goes to an outside service |
| A monthly cost limit per wholesaler. When it is reached, the app works without the LLM until next month | No surprise bills |
| Only what is needed is sent: row text, candidate product names, invoice pages. Never customer names, balances, or selling prices | Privacy |
| If the LLM service is down or slow, the feature still works without it, with more rows to fix by hand | The app never depends on the LLM |
| Every LLM request is logged: feature, size, cost, result. No file contents | To see cost and accuracy |
| The model is chosen by testing on real Egyptian sheets and invoices | See A-32 |

## Still to decide

- **A-32** — Which model: test Claude Haiku 5.5 (cheaper) and Claude Opus 5.5 (stronger) on real samples, and choose by measured accuracy and cost.
- **A-33** — Build the shortage list in two steps: matching without the LLM first, then the LLM for what is left.
- **O-11** — How much the monthly cost limit is.
- **O-12** — Real sample sheets, photos, and supplier invoices, with private details removed, to test with.
