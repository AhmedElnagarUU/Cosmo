# Product fields

This is the list of fields a product has. Three are required, and the rest can wait (C-66). The person chooses the product type first, and the form shows only the fields for that type.

```mermaid
flowchart TD
    A[Owner or stock manager opens Add product] --> B[Type is already chosen: the same as last time]
    B --> C[Writes the two names and the selling price]
    C --> D{Knows more now?}
    D -- No --> F[Product is saved with zero stock]
    D -- Yes --> E[Opens More details and fills what is known]
    E --> F
    F --> G[Edits it later, at any time]
```

- Required fields have a `*`. The others are closed under "More details".
- "Save and add another" opens an empty form with the same type.

## Fields for every product

| Field | Required | Shown to customers | Note |
|---|---|---|---|
| Name in Arabic | Yes | Yes | |
| Name in English | Yes | Yes | |
| Selling price | Yes, or a discount | Yes | Only the owner can change it later (C-64) |
| Product type | Already chosen | Yes | Medicine or cosmetic. It cannot change later |
| Image | No | Yes | |
| Barcode | No | No | Some local products have none |
| Cost price | No | No | Only the owner, the accountant, and the stock manager see it. The first receipt fills it (C-75) |
| Brand or manufacturer | No | Yes | |
| Category | No | Yes | For example "pain relief" or "hair care" |
| Selling unit | No | Yes | For example "box" (C-50) |
| Pack size | No | Yes | As written on the pack, for example "20 tablets" or "200 ml" |
| Description | No | Yes | |
| Batch and expiry tracking | Starts on | No | On or off (C-13) |
| Active | Starts on | No | Inactive products are hidden from customers |

## Medicine fields

All are optional.

| Field | Shown to customers | Note |
|---|---|---|
| Storage | Yes | Room temperature, or fridge (2 to 8 °C). Empty shows "not known" to employees, never "room" |
| Active ingredient | Yes | The scientific name. Customers can search by it |
| Strength | Yes | For example "500 mg" |
| Dosage form | Yes | Tablet, capsule, syrup, injection, cream, drops, and so on |
| Public price | Yes | The price printed on the pack, shown next to the selling price |
| Pharmacist discount | Yes | Percent from the public price, in place of a selling price (C-113) |
| Registration number | No | The Egyptian Drug Authority number |
| Needs a prescription | Yes | Yes or no |

## Cosmetic fields

All are optional.

| Field | Shown to customers | Note |
|---|---|---|
| Shade or colour | Yes | Name and number, for makeup and hair dye |
| Suitable for | Yes | Skin type or hair type |
| Period after opening | Yes | For example "12 months" |

## Rules

| Rule | Decision |
|---|---|
| Each shade or size is its own product, with its own barcode, price, and stock | C-67 |
| A product with storage "fridge" shows a "keep cold" mark on preparation and delivery screens | C-68 |
| Controlled medicines that need special records are not in the first version | C-70 |
| Categories, brands, and dosage forms are chosen from lists, so the catalog stays clean and searchable. The owner and stock manager manage the lists | C-74 |
| The public price is optional, but a discount needs it | C-84, C-113 |
| The stock value report says how many products have no cost price, and does not count them at cost | C-66 |

