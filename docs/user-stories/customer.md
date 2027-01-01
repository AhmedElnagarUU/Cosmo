# User stories — Customer (pharmacy or store)

The customer mostly uses a phone. Labels such as (C-48) point to [Decisions](../02-decisions.md).

## Account

### CUS-01 First login
As a customer, I want to set my own password the first time I log in, so that only I can use my account.

- The wholesaler has already created my account (C-48).
- I receive my first-login details by WhatsApp from the wholesaler (C-73).
- I log in with my phone number and password (C-72).
- I must choose a new password before I can do anything else.

### CUS-02 Reset password
As a customer, I want to reset my password if I forget it, so that I am not locked out.

- I can ask for a reset from the login screen.
- After the reset, my old password no longer works.

## Ordering

### CUS-03 Browse and search products
As a customer, I want to browse and search the catalog, so that I can find what I need quickly.

- I can search by name, barcode, or active ingredient (C-66).
- I can filter by category and brand.
- I see only active products.
- The catalog works in Arabic and English (C-51).

### CUS-04 See product details
As a customer, I want to see a product's details and price, so that I can decide whether to order it.

- I see name, brand, unit, pack size, price, image, and description.
- For a medicine, I also see the active ingredient, strength, dosage form, storage, and the public price next to my price (C-66).
- For a cosmetic, I also see the shade, what it is suitable for, and the period after opening.
- I see "in stock" or "out of stock", not the exact quantity (C-56).
- If the product expires soon, I see the nearest expiry date before I order (C-122).
- The price is the same for every customer (C-06).
- If the product has an offer, I see the discount or the bonus units, for example "buy 10, get 1 free" (C-41).

### CUS-05 Build a cart
As a customer, I want to add products to a cart and change quantities, so that I can prepare my order.

- I can add, change, and remove products. I can change or type the quantity in the catalog and in the cart.
- I see each product's photo in the cart.
- I see the total as I go, with discounts and free bonus units shown clearly (C-41).
- I can mark any product as "must have". One button, "ask me about any change", marks every product (C-39).
- My cart is still there if I close the app and come back.

### CUS-06 Choose how to pay
As a customer, I want to choose a payment method at checkout, so that the wholesaler knows how I will pay.

- Without credit, I choose how I will pay when the order arrives: cash, InstaPay, or Vodafone Cash (C-26).
- If the wholesaler has allowed credit for me, I can also choose credit and pay later (C-26).
- When I choose credit, I see how many days I have to pay.

### CUS-07 Place the order
As a customer, I want to place my order and know it was received, so that I can wait for the answer.

- If every product has enough stock, the order is saved and the stock is held for me immediately (C-25).
- If a product does not have enough stock, I am told which product and how many I can order (C-54).
- I see an order number and the message "waiting for acceptance" (C-24).
- If the wholesaler has a minimum order value, I cannot place an order below it, and I see how much more I need (C-76).
- If the warehouse is closed, I can still place the order, and I am told it will be reviewed when the warehouse opens (C-37).
- Pressing the button twice does not create two orders.

### CUS-08 See if my order was accepted or rejected
As a customer, I want to know whether the wholesaler accepted my order, so that I know if the goods are coming.

- When the order is accepted, its status changes to "accepted".
- When the order is rejected, I see the reason the wholesaler wrote (C-24).
- A rejected order cannot be changed. I can place a new one.

### CUS-09 Follow my order
As a customer, I want to see the status of my orders, so that I know when to expect the goods.

- I see a list of my orders with their status.
- If a quantity was reduced or a product removed, I see the old quantity, the new quantity, and the reason (C-38).
- I see only my own orders.

### CUS-18 Start from the home page
As a customer, I want to order again or see where my order is, as soon as I open the app.

- I can search the products.
- I see my order that is on its way, with its status and how far it is. If it waits for my answer, it comes first. With more than one order, a link opens all of them.
- Two big buttons: order from my shortage list, and see all products.
- I see what I owe, or my credit. At zero, nothing is shown.

### CUS-10 Cancel an order
As a customer, I want to cancel an order I placed by mistake, so that I do not receive goods I do not want.

- I can cancel while the order is waiting for acceptance or accepted, before preparation starts (C-57).
- I can also cancel while the order is waiting for my answer about a change (C-39).
- After that, the cancel button is gone and I am told to contact the wholesaler.

### CUS-14 See if the warehouse is open
As a customer, I want to know whether the wholesaler is working now, so that I know when my order will be reviewed.

- I see "Open now" or "Closed now", with the next opening time (C-37).
- I can browse and order at any time, also when it is closed.

### CUS-15 Answer a change to my order
As a customer, I want to decide what happens when a product I must have is reduced or removed, so that I do not receive an order that has no value for me.

- If a product I marked "must have" is reduced or removed, the order shows "waiting for your answer", and I get a notification (C-39).
- I see the product, the old quantity, the new quantity, and the reason.
- I choose "accept the change" or "cancel the order".
- If a product I did not mark is changed, the order continues, and I am only informed (C-39).
- My order is never cancelled automatically because I answered late (C-39).

### CUS-16 Get notifications
As a customer, I want a notification inside the app when something happens to my order, so that I do not have to keep checking.

- I get a notification when my order is accepted, rejected, changed, cancelled, or on the way (C-46).
- A rejection, a change, or a cancellation always shows the reason the wholesaler wrote (C-24, C-35).
- Notifications are inside the app only. There is no SMS or WhatsApp message (C-46).

### CUS-17 Order from my shortage list
As a customer, I want to upload my list of products that ran out, so that I do not have to search for each one.

- I can upload an Excel or CSV sheet, or paste text (C-93). When AI is available, I can also take a photo of a written list.
- I can download a ready template with the columns barcode, name, and quantity.
- At most 200 rows at a time.
- I see each row as found, choose one, not found, or out of stock.
- I fix unclear rows, mark must-have products, and add the found rows to my cart.
- Nothing is ordered until I place the order myself.
- A match suggested by AI is marked, so I check it.
- If I refresh the page, my review is still there.
- Next time, names I confirmed are matched automatically (C-97).

### CUS-19 Say my shortage list
As a customer, I want to say what ran out, so that I do not have to type while I stand at the shelves.

- I press record, say the products and how many, and press "I finished" (C-121).
- I see the same review screen as for a written list, with the words that were heard.
- I check the quantities, because numbers can be heard wrong.
- I can say more products, and my earlier changes stay.
- Before I record, I can read where the recording goes.
- When voice is not available, the page says why.

## Money

### CUS-11 See my invoices and balance
As a customer, I want to see my invoices and how much I owe, so that I can plan my payments.

- I see each invoice with its total, paid amount, and status.
- For credit invoices, I see the due date, and whether it is overdue (C-26, C-33).
- I see my total balance.
- I can open an invoice, print it, save it as a PDF, or share it (C-115).

### CUS-12 See my payments
As a customer, I want to see the payments recorded for me, so that I can check they are correct.

- I see date, amount, method, and the invoice each payment belongs to.
- A payment I gave to the delivery person shows "waiting for confirmation" until the accountant confirms it (C-27).

## Returns

### CUS-13 See my returns
As a customer, I want to see my returns and the credit I received, so that I know my balance is correct.

- I see each return with its products, quantities, status, and credit amount.
- Items I refused at the door appear here as a return, with the reason (C-47).
- I cannot create a return in the app. I contact the wholesaler (C-62).
