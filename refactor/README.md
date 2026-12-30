# Refactor list

Items 1 and 3 were done in phase 1, and item 2 in phase 2 (2026-12-30). Item 4 waits until the owner of the project says to start.

The full plan, with the order of work and the questions to answer, is in [refactor.md](refactor.md). It includes these four changes.

| # | Change | Status |
|---|---|---|
| 1 | Remove extra fields (C-71, OWN-15) | Done. The saved values were deleted |
| 2 | Lock the owner role: one owner, never edited or removed (C-108, OWN-01) | Done. The oldest active owner stayed, any others became employees with all ten boxes |
| 3 | Remove the "AI help" part from the wholesaler's settings (C-95, OWN-16) | Done |
| 4 | Show a small number on "Orders": how many orders wait for approval (OWN-09) | Not started |

## 1. Remove extra fields

Remove the feature where a wholesaler adds their own product fields (`/app/extra-fields`).

The fixed fields for medicines and cosmetics (C-66) are a different thing. They stay.

Places that use it now:

- **Website:** the `extra-fields` page, its menu link in `app/layout.tsx`, `components/product-form.tsx`, the product import page, `lib/product-sheet.ts`, and the texts in `ar.json` and `en.json`
- **API:** `catalog.routes.ts`, `products.service.ts`, `import.routes.ts`, `import.service.ts`, `settings.routes.ts`, `core/schema.ts`
- **Shared:** `packages/shared/src/catalog.ts`
- **Database:** tables `extra_fields` and `extra_field_values`, and the column `settings.max_extra_fields`. This needs a new migration
- **Tests:** `catalog`, `foundation`, `isolation`, `permissions`, and `world.ts`
- **Documents:** C-71, OWN-15, workflows 08, 10 and 12, and the technical documents

To decide before starting: delete the saved values from the database, or keep the tables and only remove the feature from the app?

## 2. Lock the owner role

**New rule:** every wholesaler has exactly one owner. The owner role is given once, when the platform team creates the wholesaler. After that, nobody inside the wholesaler can give it, change it, or remove it.

### How it works now

- The role list on the employee pages shows "Owner" next to the other roles, as a normal choice.
- An owner can give the owner role to any employee, so a wholesaler can have many owners.
- An owner can remove the owner role from another owner, or deactivate them.
- The only protection is "there must always be at least one active owner". The backend counts the active owners before a role change and before a deactivation.

### Why we change it

- **The owner role is not a normal job role.** It opens everything: prices, credit, settings, and employee accounts. One wrong tap on the role list gives all of this to an employee.
- **The real owner can lose the business account.** A second owner can remove the first one. The "at least one owner" check does not stop this, because one owner is still left.
- **The base must be fixed.** Notices and approvals go to the owner, and the platform team resets the owner's password by phone (C-87). With one fixed owner, it is always clear who that person is.
- **The logic becomes simpler.** If the role can never move, there is no need to count owners.

### How it should work

| Action | Result |
|---|---|
| Create an employee with the owner role | Refused. "Owner" is not in the role list |
| Give the owner role to an existing employee | Refused |
| Change or remove the owner's role | Refused. The owner's page shows the role as fixed text |
| Deactivate the owner | Refused |
| Change the owner's name | Still allowed |
| Give employees the other five roles | No change |

The backend must refuse these. Hiding the choice on the screen is not enough.

### Places that change

- **Shared:** `roles.ts` and `schemas.ts`. Employee requests accept only the other five roles
- **API:** `people/employees.routes.ts` (create, change, deactivate) and `people/people.service.ts` (`activeOwnerCount` and `lastOwnerError` are no longer needed)
- **Website:** `components/role-picker.tsx`, the employee pages, and the platform page of a wholesaler, which now shows a list of owners
- **Database:** a new migration, so that the database itself allows only one owner per wholesaler
- **Tests:** add one for each refused action
- **Documents:** C-22, C-31 and OWN-01

To decide before starting:

- If a wholesaler already has two or more owners, who stays the owner, and which role do the others get?
- If the business is sold or the owner leaves, can the platform team move the owner role to another person?

## 3. Remove "AI help" from the wholesaler's settings

**New rule:** AI is only a helper for creating an order, or uploading an order or products. It needs no settings. The wholesaler sees no switch, no limit, and no cost.

### Why we change it

- The AI key belongs to the platform owner, who also pays for it. The wholesaler has nothing to manage.
- Today the wholesaler can raise their own limit to 100 US dollars a month, on a bill that is not theirs.
- A switch, a limit, and a cost report are too much for a small helper. Keep it simple for now.

### How it should work

- Remove the "AI help" card from the settings page.
- AI is on for every wholesaler when the server has a key.
- The backend keeps the monthly limit that exists now (5 US dollars for each wholesaler), as a fixed safety limit. No screen for it.
- When AI is not available, the features still work without it, as now.
- No new controls in the platform panel for now.

### What AI does today

| Use | State |
|---|---|
| Order from a photo of a shortage list, and matching product names | Built |
| Receipt from a supplier invoice | Built |
| Order by voice | Not built. A new feature, not part of this removal |
| Upload products with AI | Not built. Products are imported from a sheet, without AI |

### Places that change

- **Website:** `components/ai-settings.tsx`, `app/settings/page.tsx`, and the texts in `ar.json` and `en.json`
- **API:** `settings.routes.ts` stops accepting the switch and the limit. Remove `GET /ai/usage`. Keep `GET /ai/status`, because the shortage list and invoice pages use it
- **Shared:** the two AI fields in `schemas.ts`
- **Database:** a new migration. AI is off by default now, so it must be switched on for everyone, or nobody can use it. Limits that wholesalers raised go back to 5
- **Tests:** the ones that switch AI on through the settings
- **Documents:** C-95, O-11, OWN-16, workflow 11, and the API design

Keep one short line where a photo or invoice is uploaded, to say that it is sent to an outside AI service. The card says this today.

## 4. Small number on "Orders" for orders that wait for approval

**New rule:** the "Orders" link always shows a small number with the orders that wait to be accepted or rejected. The number is hidden when it is zero.

### How it works now

- On a phone, the bottom bar already shows this number.
- In the side menu, on a computer and in the phone's "More" menu, there is no number.
- The number is read only when the person opens the app or changes the page. If a new order arrives while they stay on one page, the number is old.

### How it should work

- The number appears on "Orders" in the side menu too, with the same look as the number on "Notifications".
- It updates by itself every 30 seconds, like the notifications number.
- It counts only orders with status `placed`. An order that waits for the customer's answer is not counted, because the wholesaler has nothing to do on it.
- Only the owner and the stock manager see it, because only they can accept or reject an order.

### Places that change

- **Website:** `app/layout.tsx` only. The `Orders` item gets a `badge` with `toAccept`, and `toAccept` is read again every 30 seconds
- **API:** the count exists already: `ordersToAccept` in `GET /dashboard`. That request also calculates many other numbers, so a small request with only this count is better for a check every 30 seconds
- **Tests:** the number appears after a new order, and goes down after it is accepted
