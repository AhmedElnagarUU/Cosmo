# Supplier returns

The wholesaler can send goods back to a supplier, for example expired or damaged goods (C-42). The return corrects both the stock and the amount owed to the supplier.

## The flow

```mermaid
flowchart TD
    A[Stock manager opens a new supplier return<br/>and chooses the supplier] --> B[For each product, stock manager chooses<br/>the batch and the quantity]
    B --> C[Stock manager chooses a reason]
    C --> D[Stock manager confirms when the goods leave]
    D --> N[Owner gets an alert]
    D --> E[System decreases on-hand stock of the batch]
    D --> F[System records a stock movement for each line]
    D --> G[System decreases the amount owed to the supplier]
    G --> H[Accountant sees the return<br/>on the supplier's balance]
```

## Statuses

```mermaid
stateDiagram-v2
    [*] --> Confirmed: Stock manager confirms
    Confirmed --> [*]
```

Stock and the supplier's balance change together, when the return is confirmed. An old return can also show "Rejected", from before C-65 changed.

## Return reasons

- Expired
- Close to expiry
- Damaged
- Wrong product delivered
- Other (with a note)

## Rules

| Rule | Decision |
|---|---|
| A reason is required | C-42 |
| The quantity cannot be more than the on-hand stock of the batch that is not reserved | C-08 |
| Expired and damaged stock can be returned, even though it cannot be sold | C-55 |
| The value of the return is the cost price from the receipt of that batch, or the product's cost price when the batch has no receipt. With neither, the return is refused until the owner writes a cost price | C-65 |
| The supplier's balance decreases by that value | C-42 |
| If the supplier sends new goods in exchange, they are recorded as a normal receipt | C-42 |
| A confirmed supplier return cannot be edited | C-09 |
| No approval. The owner gets an alert | C-65 |
