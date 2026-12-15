# Step 35: A shopper's account in the online shop

Status: 35a (the account) written into the repo on 2026-12-15. 35b (points) and 35c (campaigns) are parked: the
owner decided the same day that the account is enough for now (§ 11 and § 12).

## 1. What it is

Until now every order in the shop was a guest's order. It opens only in the browser that placed it, and `/track` needs
its number and phone. So a shopper could not see last month's orders on a new phone, or order the same things again.

Now a shopper may make an account in a shop. It is always optional. The checkout works without it, and it asks for
nothing more than before.

| Part | What | Status |
|---|---|---|
| 35a | The account: sign in by email, past orders, Order again, saved addresses, saved items | Built |
| 35b | Points: earned at Delivered, spent at the checkout | Parked |
| 35c | Campaigns: an email to the shoppers who said yes, also shown in the account | Parked |

## 2. Decisions (all agreed 2026-12-15)

| # | Decision | Why |
|---|---|---|
| A1 | Sign in with a 6-digit code sent to the email. No password. Sign-in by mobile number comes later. | Nothing to remember, lose or leak. Production's SMS reach only Mailpit today, so a code by SMS would never arrive. |
| A2 | The orders this browser placed join at the sign-in. Others are added by number and phone, and then show no name, phone or address. | The browser's cookie proves who placed an order. A number and a phone do not: a neighbour may know both. |
| A3 | A switch in Shop settings, off at first. | A deploy must not change a live shop. The owner decides. |
| A4 | Deleting the account removes the person. The orders stay. | The invoices and the books need the orders, and the shopper has a right to leave. |
| A5 | 35b: points are earned at Delivered, and none for old orders. | A cancelled or returned order must earn nothing. |
| A6 | 35b: a coupon and points work together, but never take off more than the items cost. | The total must never be below the delivery charge. |
| A7 | 35b: ৳100 = 1 point, 1 point = ৳1, for 12 months. These are the start values. | 1% back is easy to say and cheap for the shop. |
| A8 | The box "Email me about offers" starts unticked. | A consent nobody gave is not a consent, and it gets the sender's address blocked. Hidden until 35c is built: no email would come. |
| A9 | 35c: each plan has a limit of campaign emails. The owner gives the numbers. | Omnivo pays for each email. |
| A10 | The order is 35a, 35b, 35c. Each goes to the demo first. | Points and campaigns both need the account. |

## 3. Data (migrations `0117` and `0118`)

All five new tables belong to one workspace and have RLS. An account is never a row in `users`: those are the people who
run the ERP. The same email in two shops is two accounts, and neither shop can see the other.

- `storefront_shoppers`: the email (lower case, unique in the shop), the name, the phone, `marketing_consent_at` and the
  last sign-in. The consent is a moment, not a yes or no, because a shop may have to show when the person agreed. There
  is no "email confirmed" column: a row is made only after a right code, so every email here is proved.
- `storefront_shopper_sessions`: one row per signed-in browser, for 90 days. Only the SHA-256 hash of the token is kept.
- `storefront_shopper_codes`: a code that waits. The code is kept as an HMAC with the server's key, because six digits can
  be guessed from a plain hash in a second. It has 5 tries and 10 minutes. Ended rows are deleted when the next code is
  asked for, so no job is needed.
- `storefront_shopper_addresses`: at most 5. A partial unique index allows one default per shopper.
- `storefront_shopper_saved`: the saved items (the hearts).
- `storefront_orders.shopper_id` and `shopper_added`: whose order it is, and whether it was added by number and phone
  (A2).
- `storefront_settings.accounts_on`: the switch (A3), `false` at first.

**Deleting an account clears only `shopper_id`.** The foreign key has two columns, the workspace and the shopper. A plain
`ON DELETE SET NULL` would clear both, and an order with no workspace breaks everything. So the migration is written by
hand with `ON DELETE SET NULL (shopper_id)`.

**Grants.** `omnivo_shop` (the role of the order routes) reads and writes these tables. `omnivo_public` (the role of the
pages) gets nothing. `omnivo_app` (the ERP) loses the sessions and the codes, so a staff member or a bug in the ERP can
never open a shopper's account.

Both migrations are safe with the old code: the columns have defaults, and the old code never names the new tables.

## 4. The API

The routes are in `packages/contracts/src/storefront-account.ts`, the code in `apps/api/src/storefront/accounts/`. All
are `POST /public/v1/account/…` with `auth: 'shop'`: only the shop's server may call them. The session's token goes in
the body, never in the address, because addresses end up in logs.

| Route | What |
|---|---|
| `code` | Sends a code. 429 `shop_account_code_limit` |
| `sign-in` | Checks it, makes the account the first time, joins the browser's orders. 422 `shop_account_code_wrong` (with the tries left) or `shop_account_code_ended` |
| `sign-out` | Ends this browser's session |
| `view`, `update` | The name, the phone, the consent, the addresses |
| `addresses/save`, `addresses/delete` | 422 `shop_account_addresses_full` at 5, `shop_zone_unknown` |
| `orders`, `orders/find` | 20 a page, newest first; one order with its parcels |
| `orders/add` | An older order by number and phone. 409 `shop_account_order_taken` |
| `saved` | Changes and reads the saved items |
| `delete` | A4 |

With no session, a dead one or another shop's, every route but the first three answers 404 `shop_account_signed_out`. In
a shop with the switch off, the first two answer 404 `shop_accounts_off`.

**The same answer for every email.** "We sent a code" never says whether the email has an account. Otherwise anyone
could test who shops here.

**The code works only in the browser that asked.** The answer to `code` is a token. The shop's server keeps it in an
httpOnly cookie and sends it back with the code. So a code read over a shoulder is useless on another phone.

**A wrong code is written down before it is refused.** The method returns the refusal from the transaction and throws it
after the commit. If it threw inside, the rollback would give the try back, and a script could guess forever.

**Two limits.** 5 codes an hour for one email, so nobody can fill a stranger's inbox. 20 an hour for one network
address, so a script can't do it to many. They are in Redis with the order limits (`shop-limits.ts`).

**Why the order's `version` does not change when it joins an account.** For the ERP nothing changed. If the version
moved, a staff member with the order open would be told that someone else edited it.

**Signed in at the checkout.** The place-order request may carry the session. The order is then in the account from the
start. A session that has ended makes a guest's order, never an error: an account problem must not stop a sale.

**The account learns, but little.** The first order gives an account its name, phone and address, and only while it has
none. An order sent to a friend must not replace the shopper's own address.

**The email** goes on its own queue, `shopper-mail`, not through the outbox. The outbox is a table, and a code in a table
is a secret that stays. The job is deleted as soon as it is sent. The sender's name is the shop's, and the code is never
in the subject, because a locked phone shows subjects.

## 5. The shop

The pages are plain HTML forms that post to themselves and answer 303, like `/track`. They work with no script, and the
email never goes into an address. The logic is in `src/server/account.ts`, with no Astro in it, so unit tests can call
it.

- `/account/sign-in`: the email, then the code, on one page.
- `/account`: orders, "Add an older order", details, saved addresses, sign out, delete.
- `/account/orders/<number>`: the order as on `/order/<number>`, with its parcels and "Order again".
- `/order/<number>` gets "Order again", and for a guest the link "Save this order to an account". The link can be
  ignored: the order is the same without it.

In a shop with the switch off, all three pages are "Page not found", and no button leads to them.

**Cookies** (`src/server/cookies.ts`): `shop_account` (90 days) and `shop_account_code` (10 minutes), both httpOnly,
`Secure` and `SameSite=Lax`, each holding one token. The account's pages are never sent on from the subdomain to the
shop's own domain, because a cookie belongs to one host. In a design preview they are closed, like every order page.

**Order again** puts the old order's items in the cart, with today's prices. The server says which items the shop still
sells and has in stock. The others are named ("Not added, because the shop has none now: …"), so nobody finds out at the
door. It needs a script, because the cart lives in the browser. Without one the button is not shown.

**The checkout** starts with the default address. With two or more, a select ("Saved address") changes the boxes. Every
box can still be edited. If the shop has deleted the area an address was saved with, the area is asked again.

**Saved items (Bento only).** The device keeps its list, and the hearts never wait for the network. `saved-account.ts`
keeps the account's list the same. After the sign-in the guest's list is added to the account. After a sign-out the list
leaves the device: the next person at that browser must not see it.

**The header.** Classic's account button opened `/track` and did nothing else. Now it is there only in a shop with
accounts, and it opens `/account`. Without accounts the cart is the last button. This closes the pending item "Hide the
shop's account button". Bento gets a round account button, also only with accounts.

## 6. The ERP

Shop settings has a card "Customer accounts" with one checkbox. Every design has it, so it is not behind `designHas()`.
The field is optional in the request. An ERP tab opened before this step does not send it, and the API then keeps what is
saved.

## 7. The mock shop

`SHOP_MOCK_ACCOUNTS=on` turns accounts on in the mock. Its code is always `654321`, and the page shows it, because no
email is sent. With the API the code comes only by email: on this machine in Mailpit, on the demo in `demo-mail`.

## 8. Before and after the deploy

1. Run `pnpm db:migrate` (0117 and 0118).
2. Push to `dev`. On the demo nothing changes until a switch is ticked.
3. Production sends these emails through Resend, together with every other email. Resend's free plan allows 100 emails a
   day. Sign-in codes can use that up, and then invoices and password resets stop too. **Take a paid plan before the
   first live shop turns accounts on.**
4. No new `.env` name.

## 9. What it does not do

- Sign in by mobile number (A1): it needs real SMS. The table's email column is required today, so that step needs a
  migration.
- Link an account to the ERP's customer. The order is linked to the customer by its phone, as before.
- Change the email of an account. Delete it and make a new one, or add the older orders by number and phone.
- Delete accounts nobody uses.

## 10. Checks

Ran on the owner's Mac on 2026-12-15, all passed in the end:

- The type check of every package that changed, and of the admin console and the website. On this 8 GB Mac the API's
  `tsc` runs out of memory with Node's default limit; it passes with `NODE_OPTIONS=--max-old-space-size=6144`.
- The unit tests of contracts, i18n, the API, the app and the shop; lint of the changed `.ts` and `.tsx` files; OpenAPI;
  boundaries; bundle size.
- `pnpm format`: every project file is clean. Its one warning is a local browser log in `.playwright-mcp/`, which git
  ignores and CI never sees.
- The API's new specs (`shop-account.int.spec.ts`, 18 tests, and its tenant leak spec, 7), the shop settings spec (42),
  and everything in `storefront/orders/`. Migrations 0117 and 0118 ran there, on the tests' own Postgres.
- The shop's `e2e/accounts/` in both designs, and the older e2e files of the checkout, the payments, the order pages, the
  preview, the basket and the Cash on Delivery checks.
- The app's `storefront-accounts` and `storefront-cod-check` e2e.
- The Classic guard: all 18 pictures changed, and only where the header's account button was. They were taken again.

Browser tests failed at times while other heavy jobs ran on the same machine. Run one at a time, they passed.

Left to CI: the full integration and tenant leak suites, the rest of the shop's and the app's e2e, the PWA, admin and
website e2e, and lint of the whole repo. Not run: the migrations on the dev database, and a code sent through Resend.

## 11. 35b: points (parked, not built)

- The owner turns points on in Shop settings and sets the three numbers of A7.
- Points are written to a ledger of rows that are only added, never changed: earned at Delivered, taken back by a
  return, spent at the checkout, ended after 12 months. The balance is the sum.
- Spent points are a discount on the items, next to the coupon (A6). They go on the invoice as a discount, so the VAT is
  right.
- To decide first: whether the promise of points goes into the books as a liability, and what a partly returned order
  gives back.

## 12. 35c: campaigns (parked, not built)

- Put the box "Email me about offers" back in `components/account/AccountBody.astro` (A8). The column, the API and the
  words are ready; only the page leaves it out.
- A campaign has a subject, a text, an optional coupon and a date. It goes to the shoppers with `marketing_consent_at`,
  and it shows in the account's page for everyone signed in.
- Every email has an unsubscribe link that works with one click and no sign-in. It clears the same consent.
- The sending is slow on purpose, in batches, so one shop's campaign never holds up another shop's sign-in codes.
- To decide first: the limit per plan (A9), and a sender address of its own, so that spam complaints about a campaign
  never hurt invoices and sign-in codes.
