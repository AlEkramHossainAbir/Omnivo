# Step 34: Checking Cash on Delivery orders

Status: 34a built on 2026-12-13. 34b and 34c are agreed, not built (§ 8 and § 9).

## 1. The problem

A fake Cash on Delivery order costs the shop a courier's trip. Until now there was one check: the shopper types a code
sent by SMS. Omnivo has no SMS provider yet, so on production that code only reaches Mailpit, the shopper never gets it,
and the order is deleted after an hour. Also, not every shop wants to pay for SMS, and many shops in Bangladesh call the
shopper anyway.

So the shop's owner picks the check. The step has three parts:

| Part | What | Needs |
|---|---|---|
| 34a | Three checks: your team calls, SMS code, no check | Nothing |
| 34b | A shop uses its own SMS provider | The names of the providers to support |
| 34c | SMS credits in Omnivo's plans | Omnivo's own wholesale SMS provider |

## 2. Decisions (all agreed 2026-12-13)

| # | Decision | Why |
|---|---|---|
| S1 | With "Your team calls", the order makes no customer and no sales order until a member presses "Confirmed by phone". Its stock is held from the start. | A fake order must not leave a customer and a sales order in the books. The stock must be held, or the last piece is sold twice while someone dials. |
| S2 | An order that waits for the call can't be packed. | If it could, the check would be only a reminder. |
| S3 | It is never cancelled by itself. After 24 hours it shows in `warn`. | A real shopper may answer on the second day. Only a person knows. |
| S4 | The order page shows this phone's other orders, in this shop only. | "3 delivered" and "2 returned" change how the call goes. Another shop's orders are not this shop's to know. |
| S5 | The deploy changes nothing for the live shops; their owners pick a check by hand. Until the SMS are live, "SMS code" can't be newly picked. A new shop starts with "Your team calls". | A migration must not change how a live shop takes orders. A new shop must start with a check that works. |
| S6 | 34b: a fixed list of providers, never a box for any address. | A free address would let a tenant make our server call anything, also inside our own network. |
| S7 | 34b: an own provider is free on every plan with the online shop. | The shop pays its provider itself; Omnivo has no cost. |
| S8 | 34c: the plan limit is `limit.sms_per_month`. One credit is one SMS part (70 characters in Bangla). Nothing carries over to the next month. | The provider bills by the part, so a count of messages would lose money on Bangla. |
| S9 | 34c: when the credits end, the shop falls back to "Your team calls". The owners get the bell and an email at 80% and 100%. Extra credits are an add-on. | Orders must never stop because credits ended. |
| S10 | 34c: a trial gets 20 SMS. | Enough to try it, too few to abuse. |
| S11 | 34c: tracking, picked up and cancel SMS use credits too, and the owner ticks which ones go. | They cost the same as a code. |

## 3. Data (migration `0116_storefront-cod-check.sql`)

- `storefront_settings.cod_check`: `sms_code | call | none`, default `sms_code`. The default is for the rows that
  exist and for the old code, which keeps running during the migration. The API writes `call` for a new shop.
- `storefront_orders.cod_check`: the check the order was placed with. It is copied, so a change of the setting never
  moves an old order. `NULL` for an order paid online (the payment is the proof) and for orders from before 34a.
- `storefront_orders.called_at` and `called_by`: who pressed "Confirmed by phone", and when.
- The check `storefront_orders_call_first_check` refuses a sales order, an error or Packed on an order that waits for
  its call, so a bug in the code can't go around S1 and S2.
- An index on the phone, for S4's count.

## 4. How an order goes

| | SMS code | Your team calls | No check |
|---|---|---|---|
| Place order | Waits for the code | Confirmed at once, gets its number | Confirmed at once, gets its number |
| Stock | Held for an hour, then for good after the code | Held for good | Held for good |
| SMS with the tracking link | After the code | After "Confirmed by phone" | At once |
| Customer and sales order | After the code | After "Confirmed by phone" | At once |
| Staff's bell | After the code | At once | At once |
| The shopper sees | "Order Confirmed" | "Order Received", "We'll call … to confirm it" | "Order Confirmed", no SMS promised |

"Pay on delivery instead", after an online payment that did not go through, follows the same check.

**Confirmed by phone** is `POST /storefront/orders/:id/called` (`storefront.order.manage`). It runs in two transactions
on purpose. The first writes the call and stays, whatever happens next. The second makes the sales order. If a rule
refuses it (a product with no VAT rate), the order keeps the reason and shows "Needs attention", like every other shop
order, and the member does not have to call again.

The first transaction also makes a new tracking token. Only a hash of the old one is kept, so it can't be put in an SMS
now, and nobody ever got it.

**To the shopper the order is not confirmed before the call.** In the database its status is `confirmed`, because it has
its number. The order page and the tracking page show it as placed, with "We'll call you to confirm this order before we
pack it." After the call, the Confirmed step has the time of the call.

## 5. Screens

- **Shop settings → Payment:** while Cash on Delivery is ticked, "Check Cash on Delivery orders" with three cards.
  While the SMS are not live, the SMS code card shows only to a shop that already has it, with a warning.
- **Shop orders:** a "Call to confirm" pill beside New. `brand` at first, `warn` after a day.
- **Shop order page:** the pill, a notice with a link that dials the shopper, this phone's other orders under the
  number, and "Confirmed by phone" as the main button. "Cancel order" stays for a fake one.

## 6. `SHOP_SMS_LIVE`

An API setting. `true` means the SMS reach someone who can read the code. Left out, it is `true` outside production
(Mailpit) and `false` in production. While it is `false`, `sms_code` can't be newly picked (422
`storefront_sms_code_not_ready`). A shop that has it keeps it, so saving its other settings still works. Set it to `true`
on production when a real provider sends the SMS.

## 7. Before and after the deploy

1. Run `pnpm db:migrate` on the dev database. The servers run the migration at the deploy.
2. After the production deploy, each live shop's owner opens Shop settings and picks a check. Until then the shop stays
   on the SMS code, which no shopper can receive.

## 8. 34b: a shop's own SMS provider (not built)

A card in Shop settings like Online payment: the provider (from our list), its keys (sealed with `CREDENTIALS_KEY`,
never shown again), the sender name, and "Test SMS". With a tested provider the shop can pick "SMS code" whatever
`SHOP_SMS_LIVE` says. First we need the list of providers.

## 9. 34c: SMS credits in the plans (not built)

S8 to S11. It starts when Omnivo has its own provider. `limit.sms_per_month` joins `PLAN_LIMIT_KEYS`; a limit a plan does
not name is 0.

## 10. Checks

Ran on the owner's Mac, all passed:

- The type check of every package; the unit tests of contracts, the API, the app and the shop; lint of the changed files;
  `pnpm format`; OpenAPI; boundaries; bundle size.
- The API's storefront specs (orders, shipping, payouts, domains, settings and the tenant leak specs), with the new
  `orders/cod-check.int.spec.ts`.
- The shop's whole e2e suite with the new `e2e/cod-check/`, and the Classic guard.
- The app's `storefront-cod-check` e2e and the other shop order and settings e2e files.

Left to CI: the full integration and tenant leak suites, the app's whole e2e suite, and the PWA, admin and website e2e.
Not run: the migration on the dev database, and a real SMS (there is no provider).
