# User stories — Stock manager

The stock manager is the person in the middle. They know the stock and see the orders, so they accept or reject each order, receive goods, and prepare orders (C-24, C-34). The screens must need as few taps as possible. Labels such as (C-14) point to [Decisions](../02-decisions.md).

## Receiving

### STK-01 Save a supplier invoice with its goods
As a stock manager, I want to record the goods and the invoice a supplier brought, so that the stock and what we owe are correct.

- I choose the supplier, or add a new one there, and add each product with its quantity and cost price (C-04).
- For a medicine I write the public price and the supplier's discount, and I see the unit cost (C-120). For a cosmetic I write the unit cost.
- I enter the supplier's invoice number and date on the same screen, because the invoice comes with the goods (C-43). The total is calculated.
- I can write the last day to pay, and what I paid now: nothing, all, or part (C-118, A-40).
- If a product is new and I have the "Products and stock" box, I add it without leaving the invoice (C-66).
- The same invoice number of the same supplier is refused (C-118).
- I can search for the supplier by name, and scan a barcode to add a product. Each scan adds one piece, and I can type the quantity.
- When I save the invoice, on-hand stock increases and the amount owed to the supplier increases.
- A new cost price updates the product's cost price. The old price stays in the history (C-75).
- A saved invoice cannot be edited (C-09).
- I see its total, paid, left, and state (C-117).

### STK-20 Fill a receipt from the supplier's invoice
As a stock manager, I want to photograph the supplier's invoice and get a filled receipt draft, so that I do not type every line.

- I take a photo or choose a photo or PDF on the receipt page (C-94). For an invoice with several pages, I read them one after another (C-103).
- I get a draft with the invoice number, date, total, and each line: product, quantity, unit cost, batch, and expiry.
- Unclear values are marked in words, and I see a warning with both numbers if the lines do not add up to the invoice total.
- Lines with free units or a discount are always marked, because they change the real unit cost (C-102).
- I cannot confirm while a line has no product or a needed value is missing.
- A product that is not in the catalog is never created for me. I create it or skip the line.
- Nothing changes until I check and confirm the receipt, the same as STK-01.
- The supplier's names for products are remembered for the next invoice (C-97).

### STK-02 Record batch and expiry
As a stock manager, I want to enter the batch number and expiry date when receiving, so that we can track expiry.

- Both are required for products with batch tracking (C-13).
- An expiry date in the past is rejected (C-55).
- If the batch number already exists for that product, the quantity is added to it.

## Accepting orders

### STK-03 See orders waiting for acceptance
As a stock manager, I want a list of new orders, so that I can decide on each one.

- New orders appear automatically, oldest first.
- For each order I see the customer, the products, the quantities, the total, and the payment method.
- I see which products the customer marked "must have" (C-39).
- Orders that arrived while the warehouse was closed are in the same list (C-37).
- I see whether the customer has overdue invoices (C-33).
- The stock for each order is already reserved (C-25).

### STK-04 Accept an order
As a stock manager, I want to accept an order, so that it can be prepared.

- One tap accepts the order (C-24).
- The accepted order moves to my preparation list.
- If I also prepare orders, the button is "Accept and prepare", and it opens the order for me to pick (C-110).

### STK-18 Accept an order with a smaller quantity
As a stock manager, I want to reduce a quantity or remove a product before I accept, so that I do not have to reject a whole order because of one product.

- I can reduce a quantity or remove a product, and I must choose a reason (C-38).
- I can never increase a quantity or add a product.
- The removed quantity is released from reserved stock at once.
- If the changed product is not "must have", the order is accepted and the customer is informed (C-39).
- If the changed product is "must have", the order becomes "Waiting for customer" until the customer accepts or cancels (C-39).
- Bonus units are calculated again for the new quantity (C-41).

### STK-05 Reject an order
As a stock manager, I want to reject an order that has a problem, so that we do not send goods we should not send.

- I must write a reason (C-24).
- The customer sees the reason.
- The reserved stock is released immediately (C-12).
- The owner gets an alert (C-30).

## Preparing orders

### STK-06 See orders to prepare
As a stock manager, I want a list of accepted orders, so that I know what to prepare next.

- The oldest order is at the top.
- I see the customer name and the number of products for each order.

### STK-07 Open an order to prepare
As a stock manager, I want to open an order and see what to pick, so that I can prepare it.

- I see each product, its quantity, and the recommended batches, already filled in (C-14, C-110).
- A product stored in the fridge shows a "keep cold" mark (C-68).
- Opening the order marks it as Preparing automatically.
- While I prepare it, no other stock manager can open it. They see my name on the order (C-77).
- The customer can no longer cancel the order (C-57).

### STK-08 Choose the batch
As a stock manager, I want to accept the recommended batch or choose another, so that the system knows which batch I really picked.

- The recommended batch is the one that expires soonest (C-14).
- I open a product only if something is different. I can choose a different batch, and the change is recorded.
- Changing one product never clears the numbers I typed for another.
- I cannot choose an expired batch (C-55).
- A batch that expires within the near-expiry period shows a warning. The default is six months (C-45).
- I can fill one product from two batches.

### STK-09 Scan while picking
As a stock manager, I want to scan a product's barcode with a normal scanner, so that I pick the right product. The phone camera is not used.

- One scan counts one piece. I see the product's name and how many are done, and a complete product is ticked by itself.
- A product that is not in the order, or one piece too many, gives a clear warning with its name and another sound.
- I can still pick by tapping if a barcode cannot be scanned.

### STK-10 Prepare less than ordered
As a stock manager, I want to record a smaller quantity when I cannot find the full amount, so that the order can still go out.

- I enter the quantity I found and choose a reason (C-38).
- The extra reserved stock is released.
- The customer sees the old quantity, the new quantity, and the reason.
- If the product is "must have", the order becomes "Waiting for customer", and I cannot confirm preparation until the customer accepts (C-39).

### STK-11 Confirm preparation
As a stock manager, I want to confirm that the order is packed, so that it can be delivered.

- I can confirm only when every product has a batch and a quantity.
- I can tick each product when I put it in the box, so I do not forget one. The ticks are not required.
- One tap on "The order is ready" saves all batches and moves the order to Ready (C-110).
- If one product is not right, nothing is saved, and I see which one.
- The delivery manager now sees the order (C-28).

### STK-21 Tell the manager about a problem
As a stock manager, I want to report a problem in an order, so that the manager can help me at once.

- "There is a problem" is on the preparation page. I tap a common reason or write my own (C-111).
- The manager gets an alert with my name. I can still finish the order.
- When it is solved, I get a message.

### STK-22 Solve a problem in an order
As a manager with the "Orders" box, I want to see the problems my colleagues report, so that I can help quickly.

- "Solve a problem" is the first line of my home page, and it opens these orders (C-111). The owner has it too.
- The order shows the reason, who reported it, and when.
- I tap "Solved". The mark goes away from the lists, and the person gets a message. Both steps stay in the activity log with our names.

## After delivery

### STK-12 Take back goods from a failed delivery
As a stock manager, I want to confirm that goods from a failed delivery are back, so that the stock is correct again.

- I see the orders the delivery person marked as failed.
- When I confirm, on-hand stock increases (C-61).
- The order returns to Ready for a new trip, or it is cancelled.

### STK-13 Check returned goods
As a stock manager, I want to record the condition of goods a customer returned, so that only good stock is sold again.

- This covers normal returns and items refused at the door (C-47).
- For each product, I confirm the batch and choose sellable or damaged (C-60).
- Sellable goods go back to their batch.
- Damaged goods are recorded but never become available.

### STK-23 Collect expired goods in time
As a person with "Returns", I want to see which expired goods must be collected soon, so that we are not late.

- The return shows the last day (C-114). It is red when it is close.
- My home page says how many wait, and opens the list.

## Stock care

### STK-14 Correct stock after a count
As a stock manager, I want to correct a stock quantity after a physical count, so that the system matches the shelf.

- I must enter a reason (C-10).
- The correction is saved as a stock movement. The old number is not overwritten (C-09).
- I cannot reduce stock below the reserved quantity.
- The owner gets an alert with my name and the reason (C-30).

### STK-15 Record damaged or lost stock
As a stock manager, I want to record stock that is damaged, lost, or expired, so that it is not sold.

- I choose the product, batch, quantity, and reason (C-10).
- On-hand stock decreases.
- The owner gets an alert (C-30).

### STK-16 See stock close to expiry
As a stock manager, I want a list of batches that expire soon, so that we can act before they expire.

- The list shows product, batch, expiry date, and quantity.
- Expired batches are shown separately and cannot be sold (C-55).

### STK-19 Return goods to a supplier
As a stock manager, I want to record goods we send back to a supplier, so that the stock and the amount we owe are correct.

- I choose the supplier, then the product, batch, and quantity (C-42).
- I must choose a reason: expired, close to expiry, damaged, wrong product, or other.
- I cannot return more than the on-hand quantity of the batch that is not reserved.
- When I confirm, on-hand stock decreases and the amount owed to the supplier decreases.
- I need no approval. The owner gets an alert (C-65).
- A confirmed supplier return cannot be edited (C-09).

### STK-17 Cancel an order
As a stock manager, I want to cancel an accepted order when a customer asks or a problem appears, so that the stock is free again.

- I can cancel until the trip starts, and I must give a reason (C-57).
- The reserved stock is released (C-12).
- The customer gets a notification with the reason (C-46).
- The owner gets an alert (C-30).
