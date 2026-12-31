# User stories — Accountant

The accountant is responsible for the money. The delivery person says a payment was collected. The accountant confirms whether the money really arrived (C-27). Labels such as (C-59) point to [Decisions](../02-decisions.md).

## Customer payments

### ACC-01 See invoices
As an accountant, I want to see all invoices and filter them, so that I know what is unpaid.

- I can filter by customer, status, and date.
- Each invoice shows total, confirmed paid amount, amount waiting for confirmation, and remaining amount.
- I can open the order behind an invoice.

### ACC-02 Confirm or reject a payment from delivery
As an accountant, I want to check each payment a delivery person recorded, so that only real money counts as paid.

- I see a list of payments waiting for confirmation, with the delivery person's name, the customer, the method, the amount, and the reference number (C-27).
- For InstaPay and Vodafone Cash, I check that the money reached our account, then confirm.
- For cash, I count the money of the whole trip (ACC-03).
- If the money did not arrive, I reject the payment and give a reason: I tap a common one or write my own. Without a reason it is not rejected. The invoice stays unpaid, and the owner gets an alert (C-30).
- Only a confirmed payment changes the invoice status and the customer's balance.

### ACC-03 Receive cash after a trip
As an accountant, I want to see the cash each delivery person should hand over, so that no cash is lost.

- For each finished trip, I see the total cash the delivery person recorded.
- I enter the cash I actually received.
- If it is the same, all cash payments of the trip are confirmed at once (C-27).
- A difference is highlighted and needs a note. Then I check the payments one by one.
- The trip closes when every payment in it is confirmed or rejected and the cash is handed over (C-44).

### ACC-04 Record a payment directly
As an accountant, I want to record a payment a customer made to the office, so that credit customers and bank transfers are covered.

- I choose the invoice, then enter the amount, method, date, and reference number (C-15, C-59).
- The amount cannot be more than the remaining amount of the invoice.
- A payment I record myself is confirmed immediately.
- If the connection is lost and I tap again, it is counted once.

### ACC-05 Record a partial payment
As an accountant, I want to record a payment smaller than the invoice total, so that part-payments are tracked.

- The invoice becomes Partially paid (C-17).
- I can add more payments later until it is Paid.

### ACC-06 See a customer's statement
As an accountant, I want a customer's full list of invoices, payments, and return credits, so that I can explain their balance.

- The list is in date order with a running balance.
- The final number equals the customer's balance.
- I can print it.

### ACC-07 Print or send an invoice
As an accountant, I want to print an invoice or send it as a PDF, so that I can give it to the customer.

- The printed invoice shows the wholesaler's details, the customer, the products, quantities, prices, total, and for credit invoices the due date.
- Discounts are shown on their line, and bonus units are shown at price zero (C-41).
- It works in Arabic and English (C-51).
- The invoice number looks like INV-2026-00001 (C-78).
- I tap "PDF" to save the file, or "Send on WhatsApp" to choose the chat and send it myself (C-115).
- When this device cannot share a file, the file is saved and I open the customer's chat to attach it.

### ACC-08 Follow overdue invoices
As an accountant, I want to see credit invoices that are past their due date, so that I can collect the money.

- The due date is the invoice date plus the customer's credit period (C-26, C-36).
- An unpaid invoice past its due date is marked overdue (C-33).
- I see overdue invoices grouped by customer, with the number of days late.
- The system does not block the customer. The owner decides what to do (C-33).

### ACC-14 Write an old debt
As an accountant, I want to write what a customer already owed before Cosmo, so that the balance is right from the first day.

- On the customer's page I write the amount and the last day to pay (C-112).
- I record payments on it like on any invoice.
- If I made a mistake, I cancel it with a reason and write it again.

## Suppliers

### ACC-09 Record a payment to a supplier
As an accountant, I want to record money we paid to a supplier, so that we know what we still owe.

- I enter the amount, method, and date, on one invoice or for the supplier as a whole (C-117).
- On one invoice, I cannot pay more than what is left on it.
- The supplier's balance decreases.
- Partial payments are allowed.
- Tapping twice records one payment.

### ACC-10 See supplier balances
As an accountant, I want to see what we owe each supplier, so that I can plan payments.

- I see each supplier's total purchases, total returns, total paid, and balance.
- A supplier return reduces what we owe (C-42).
- I can open the invoices, returns, and payments behind the balance.
- Each invoice shows paid, left, and its state (C-117). I can filter the invoices by state and supplier.
- A late invoice is on my home page (C-118).

### ACC-15 Write an old debt to a supplier
As an accountant, I want to write what we already owed a supplier before Cosmo, so that the balance is right from the first day.

- On the supplier's page I write the amount and, if there is one, the last day to pay (C-119).
- I record payments on it like on any invoice.
- If I made a mistake, I cancel it with a reason and write it again (C-119).

## Corrections

### ACC-11 Apply a return credit
As an accountant, I want a completed return to reduce the customer's balance, so that they are not charged for goods they sent back.

- The credit equals the invoice price of the returned goods (C-60).
- For goods bought with a bonus offer, the credit per unit is the amount paid for the line divided by all its units (C-63).
- For items refused at the door, the credit is applied at once (C-47).
- The credit appears on the customer's statement.
- The credit first reduces the unpaid part of the invoice (C-69).

### ACC-12 Cancel a wrong payment
As an accountant, I want to cancel a confirmed payment recorded by mistake, so that the balance is correct.

- I must give a reason (C-10).
- The payment stays visible as cancelled. It is not deleted.
- The invoice status and balance are recalculated.

### ACC-13 Refund a return on a paid invoice
As an accountant, I want to give money back for a return when the invoice is already paid, so that the customer is treated fairly.

- If the invoice is unpaid, there is nothing to refund. The return only reduces what the customer owes (C-69).
- If the invoice is partly paid, the return reduces the unpaid part first. Only the amount left over can be refunded.
- If the invoice is paid, I choose with the customer: money back, or a credit on the balance for the next order.
- I record a refund with its amount, method (cash, InstaPay, or Vodafone Cash), date, and reference number.
- A refund cannot be more than the amount left over from the return.
- The refund appears on the customer's statement, and the owner gets an alert (C-30).
