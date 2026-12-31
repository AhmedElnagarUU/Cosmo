# User stories — Owner

The owner of the wholesale business can do everything in the app, including the work of every box. The stories here are the ones only the owner does, or mainly the owner does. Labels such as (C-29) point to [Decisions](../02-decisions.md).

## Setting up

### OWN-01 Create employee accounts
As an owner, I want to create an account for each employee and choose their work, so that everyone sees only what they need.

- I enter the employee's name and a password, and choose their boxes (C-29, BOX-01).
- The employee must change the password at their first login, so I do not know their real password (C-29).
- I can deactivate an employee. A deactivated employee cannot log in.
- An employee's past actions stay in the history after deactivation.
- My own account cannot be deactivated, and nobody can become a second owner (C-108).

### BOX-01 Give boxes to an employee
As an owner, I want to choose the parts of the work for each employee, so that each person sees only their work.

- I can switch each of the eleven boxes on or off for a person (C-22).
- A quick start button ticks boxes for me: Sales, Warehouse, Delivery, or Accountant. I can still change them.
- I see what the person will see before I save, in the words of the menu.
- An employee with no box cannot be saved.
- I get a warning when one person can both collect cash and confirm it (C-31).
- The change works on the person's next tap, without a new login.
- The activity screen shows who changed the boxes, with the old and new list.

### BOX-02 See only my work
As an employee, I want to see only my boxes, so that I am not lost.

- My menu, home page, and notifications show only my boxes.
- The backend refuses everything outside my boxes, even with a direct link (C-64).
- With one box, the app opens directly on its screen. Home stays in the menu.

### OWN-02 Business settings
As an owner, I want only the settings I need, so that they are easy to understand.

- I see three lines, each with its value now. A tap opens one (C-40).
- Working hours: I choose the open days and one opening and closing time. One day can have different hours (C-37).
- Closed days: "Closed today", or a date.
- Minimum order: off at the start, or an amount (C-76). A change applies to new orders only.

### OWN-03 Create customer accounts
As an owner, I want to create an account for a pharmacy or store, so that they can start ordering.

- I enter the business name, contact person, phone, and address (C-48).
- The customer logs in with their phone number (C-72).
- The app shows the first-login details, and I send them to the customer by WhatsApp from my phone (C-73).
- Sales employees can do this too (SAL-01).

### OWN-04 Allow credit for a customer
As an owner, I want to decide which customers can pay later and for how long, so that I control my risk.

- I can switch "credit allowed" on or off for each customer (C-26).
- I can set the credit period for each customer. It starts at 30 days, and I can change it, for example to 15 days.
- Only the owner can change these two settings.
- A change applies to new orders only.

### OWN-05 Deactivate a customer
As an owner, I want to deactivate a customer, so that they can no longer place orders.

- A deactivated customer cannot log in.
- Their orders, invoices, and balance stay visible to me.

## Products

### OWN-06 Manage products
As an owner, I want to add a product with only its names and price, so that I can fill my catalog quickly.

- I can save with only the Arabic name, the English name, and a selling price. All three are marked with `*` (C-66).
- The type, medicine or cosmetic, is already chosen: the same as last time.
- All other fields are optional and closed under "More details". The full list is in [Product fields](../workflows/10-product-fields.md).
- If I forget a required field, I see the message next to it and lose nothing I typed.
- "Save and add another" opens an empty form with the same type.
- A product with only its names and a price can be received, ordered, prepared, delivered, and invoiced.
- Each shade or size is its own product (C-67).
- I can make a product inactive. Inactive products are hidden from customers.
- The stock manager can create and edit products too, but cannot change prices (C-64).

### OWN-07 Change a price
As an owner, I want to change a product's selling price, so that it stays up to date.

- Only the owner can change a selling price (C-64).
- The new price applies to new orders only.
- Orders already placed keep their original price.
- The price change appears on the activity screen.

### OWN-18 Price by discount
As an owner, I want to write the public price and the pharmacist discount, so that I do not calculate the price of each medicine.

- I choose "By discount", and see what the pharmacy pays before I save (C-113).
- When the public price changes, I change that one number.
- The pharmacy sees the discount in the catalog.

### OWN-13 Manage offers
As an owner, I want to put a discount or bonus units on a product, so that I can sell more of it.

- I choose the product and the offer type: a percent discount, or bonus units such as "buy 10, get 1 free" (C-41).
- I can set a start date and an end date. Without dates, the offer runs until I stop it.
- The offer is the same for every customer (C-06).
- A product has only one active offer at a time.
- Orders already placed keep the offer they were placed with.
- Only the owner can create, change, or stop an offer.

## Orders

### OWN-08 See all orders and step in
As an owner, I want to see every order and act on it when needed, so that work does not stop when an employee is away.

- I can filter orders by status, customer, and date.
- I can accept or reject an order myself (C-24).
- I can cancel an order until its trip starts, and I must give a reason (C-57).
- The customer gets a notification that the order was cancelled, with my reason (C-35).
- Cancelling releases the reserved stock (C-12).

## Watching the business

### OWN-09 Home page
As an owner, I want one screen that shows what needs attention today, so that I can act quickly.

- I see the list "Do this now" of every box (HOME-01).
- Under it I see two amounts: sales today, and what customers still owe on unpaid invoices. Only I see them.
- The "Orders" link always shows how many orders wait to be accepted, for everyone who can accept them. It is hidden at zero and updates every 30 seconds.

### HOME-01 Know what to do now
As an employee, I want one short list of waiting work, so that I can start without searching.

- Each line is an action or a problem with a number, for example "Accept 3 new orders" (C-109).
- The most urgent line is first. After 6 lines I tap "Show all".
- A line opens a list with exactly that number of items.
- Nothing with zero is shown. With no work, I see "All done".
- The list updates by itself every 30 seconds.

### OWN-19 Know how to start
As a new owner, I want to see the first steps on the home page, so that I know what to do before the first order.

- The steps: working hours, products, opening stock, customers, employees. Each opens its own page.
- A finished step has a green mark. The list goes away with the first order.

### OWN-10 Activity log
As an owner, or a person with the "Activity log" box, I want to see who did what and when, so that I know who is working and can investigate mistakes.

- I see every important action with the person's name, what it was about, the date, and the time (C-30).
- A tap on the order, product, or person opens it, if my boxes allow it.
- This includes accepted and rejected orders, prepared orders, deliveries, payments, stock changes, and price changes.
- I can filter by person, by day, and by type of action.
- Entries cannot be edited or deleted.

### OWN-11 Alerts for important events
As an owner, I want an alert when something important happens, so that I do not have to watch the activity screen all day.

- I get an alert inside the app for: a rejected order, a cancelled order, a problem in an order when I have no manager (C-111), a stock correction, a payment the accountant rejected, an order or a customer answer waiting more than 5 working hours, and a supplier return (C-30, C-35, C-39, C-65).
- Each alert shows the employee's name and the reason they wrote.
- Ordinary actions do not create alerts. They appear only on the activity screen.
- Alerts are inside the app only. There is no SMS or WhatsApp (C-46).

- Messages are under their day, new ones first. A picture and a color show the kind of news, and new messages have a dot.
- I can see only the new messages, or mark all as read. A tap opens what the message is about.

### OWN-12 Basic reports
As an owner, I want a few simple reports, so that I understand how the business is doing.

- Sales by period, by product, and by customer.
- Current stock value.
- Customer balances, with overdue amounts shown separately (C-33).
- Supplier balances.
- Stock close to expiry.
