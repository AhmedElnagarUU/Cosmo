# Supplier invoices: receiving goods from a supplier

The screen is called "Supplier invoices". There is no purchase order (C-04). The wholesaler orders from suppliers outside the app, by phone or WhatsApp. The app records only what actually arrived. The supplier's invoice comes with the goods, so both are recorded in one step (C-43).

## The flow

```mermaid
flowchart TD
    A[Supplier's goods arrive at the warehouse] --> B[Employee opens a new supplier invoice<br/>and chooses or adds the supplier]
    B --> C[For each product, employee enters<br/>quantity, cost price, batch number, expiry date]
    C --> D{Is the product new?}
    D -- Yes --> E[Employee creates the product first]
    E --> C
    D -- No --> F[Employee enters the invoice number, date, last day to pay,<br/>and what was paid now]
    F --> G[Employee saves the invoice]
    G --> H[System increases on-hand stock per batch]
    G --> I[System records a stock movement for each line]
    G --> J[System increases the amount owed to the supplier]
    G --> K[System saves the money paid now as a payment for this invoice]
```

## Step by step

```mermaid
sequenceDiagram
    actor W as Stock manager
    participant S as System
    actor A as Accountant

    W->>S: Start a supplier invoice and choose or add the supplier
    loop For each product delivered
        W->>S: Enter quantity, cost, batch number, expiry date
    end
    W->>S: Enter the invoice number and what was paid now, then save
    S->>S: Increase stock, record movements, increase supplier balance, save the payment
    S-->>W: Total, paid, left, and state
    Note over A,S: Later
    A->>S: Record a payment on the invoice, or to the supplier
    S->>S: Decrease supplier balance
```

## Rules

| Rule | Decision |
|---|---|
| A confirmed receipt cannot be edited. A mistake is fixed with a stock adjustment that has a reason | C-09, C-10 |
| Batch number and expiry date are required for products that have batch tracking switched on | C-13 |
| An expiry date in the past is rejected | C-55 |
| The same batch number received again for the same product is added to the existing batch | |
| The supplier's invoice number and total are entered on the same receipt as the goods | C-43 |
| A new cost price on a receipt updates the product's cost price. Old prices stay in the history | C-75 |
| Supplier payments can be partial | |
| Paid, left, and the state of each invoice. Which invoice a payment or a return counts on | C-117 |
| Products are required. The invoice number, the last day to pay, and late invoices | C-118 |
| The old debt to a supplier | C-119 |
| The public price and the supplier's discount of a medicine. Two discounts on one line | C-120, A-41 (assumed) |
| Who records which payment | A-40 (assumed) |
| Every step is in the activity log with the person's name | C-30 |
| Goods sent back to a supplier are recorded as a [supplier return](09-supplier-returns.md) | C-42 |


