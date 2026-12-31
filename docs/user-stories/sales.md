# User stories — Sales

The sales employee brings in customers and takes orders by phone or in person. This role is optional. A wholesaler without sales staff does not need it. Labels such as (C-32) point to [Decisions](../02-decisions.md).

### SAL-01 Add a customer
As a sales employee, I want to add a new pharmacy or store, so that they can start buying from us.

- I enter the business name, contact person, phone, and address (C-48).
- I cannot switch on "credit allowed" or change the credit period. Only the owner can (C-26).

### SAL-02 Place an order for a customer
As a sales employee, I want to place an order on behalf of a customer, so that phone and WhatsApp orders are in the system.

- I choose the customer, then add products and quantities (C-32).
- I see the exact available quantity, unlike the customer.
- The order follows the same rules as a customer order: stock is reserved immediately, and the order waits for acceptance (C-24, C-25).
- I can mark products as "must have" for the customer (C-39).
- Offers apply the same way as for a customer order (C-41).
- The order shows that I placed it.

### SAL-06 Create an order from a customer's shortage list
As a sales employee, I want to upload the shortage list a customer sent me on WhatsApp, so that I can place their order quickly.

- I choose the customer first, then upload the sheet, photo, or text (C-93).
- If my cart has another customer's products, I am warned before it is emptied.
- I review the rows the same way the customer would.
- The names I confirm are remembered for that customer (C-97).

### SAL-07 Say a customer's shortage list
As a sales employee, I want to say the list a customer tells me, so that I can write their order while we talk.

- I choose the customer first, then record (C-121).
- The rest is as in SAL-06: I check every row, and nothing is ordered until the order is placed.

### SAL-03 See a customer's orders and balance
As a sales employee, I want to see a customer's orders, invoices, and balance, so that I can answer their questions.

- I can view but not change invoices or payments.
- I see whether the customer has overdue invoices (C-33).

### SAL-04 Follow order progress
As a sales employee, I want to see where each order is, so that I can tell the customer when it will arrive.

- I see the current status and the history of status changes for each order.
- For a rejected order, I see the reason.

### SAL-05 Start a return
As a sales employee, I want to start a return for a customer, so that the stock manager expects the goods.

- I choose the original invoice, then the products, quantities, and reason (C-19).
- I cannot return more than what was invoiced, minus earlier returns.
- The return waits for the stock manager to confirm the goods arrived (C-62).
