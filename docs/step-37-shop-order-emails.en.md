# Step 37: an email to the team for every new shop order

Status: built on 2026-12-20 (37.1–37.5). § 15 says which checks ran here and which were left to CI, and § 14 what was
built differently from the first version of this guide. The decisions in § 1 were agreed on 2026-12-20 (M1–M4, all
as recommended). Not deployed. Migration `0120` is applied to the dev database.

## 0. Why this step

A shopper placed an order on a live shop, and nobody on the team knew until someone signed in to Omnivo and saw the
bell. The bell is the only signal today:

- The order is confirmed in `confirm-order.ts` (`apps/api/src/storefront/orders/confirm-order.ts:71`), which writes
  the outbox event `storefront.order_confirmed`.
- The worker runs `OrderConfirmedHandler` (`apps/api/src/storefront/orders/order-confirmed.handler.ts`). It makes the
  sales order, then its `ring()` puts a notification in the bell of every owner and every member with
  `storefront.order.read`.
- Nothing is emailed. A shop owner who is not looking at the ERP misses the order. A Cash on Delivery order with the
  "Your team calls" check then waits for its call for hours.

This step sends one email per new order to the same people the bell rings for. Each member can turn it off for
themselves.

## 1. Decisions (agreed 2026-12-20)

| # | Decision | Why |
|---|---|---|
| M1 | **Who gets it:** the owners and every member with `storefront.order.read`. The same people as the bell. | A packer who only reads orders is the one who acts on a new order. `.manage` alone would leave them out. One rule for the bell and the email is also easier to explain. |
| M2 | **Each member can turn it off**, per workspace: a checkbox "Email me when a new order comes in" on the Shop orders page. On by default. | A busy shop gets 50 orders a day. Without a way out, people mark the emails as spam, which hurts every email Omnivo sends (invoices, sign-in codes). |
| M3 | **One email per order**, right away. No daily summary. | A new order needs an action (call, pack). A summary an hour later is too late for that. A summary can come later as an extra choice. |
| M4 | **No name, phone or address of the shopper in the email.** The email has the number, the total, how many items, the delivery zone, the payment, and a button to the order page (which needs a sign-in). | Same reason as the bell ("a bell is seen over a shoulder"). An email is forwarded and kept on phones. The order page has the details for people who may see them. |

**Before production:** the production stack sends email through Resend. Its free plan stops at 100 emails a day, and
that counts every email (sign-in codes, invoices, receipts). A shop with 3 members and 30 orders a day sends 90 order
emails. Move Resend to a paid plan before this reaches `main`, or the sign-in codes stop on a busy day.

## 2. How it works, in one picture

```
shopper confirms the order (API, omnivo_shop)
  └─ emit storefront.order_confirmed                     (already there)
worker, jobs queue: OrderConfirmedHandler
  ├─ makes the sales order                               (already there)
  └─ ring(): one transaction
       ├─ notify() each person                          (already there; now says if it added a row)
       └─ if any bell row was new: emit storefront.order_email   ← new
worker, email queue: ShopOrderEmailHandler               ← new
  ├─ reads the order, the workspace, the people (permission + their own choice)
  └─ sends one email per person, in their language
```

Why the email is a separate event on the `email` queue, and not sent inside `ring()`:

- `ring()` runs on the `jobs` queue. A mail server that is slow or down would then hold up the sales orders of every
  shop. All other emails in the API work the same way (the billing receipt, the reminders).
- The handler of a job must be safe to run twice (`EventHandler`'s comment in `outbox.ts`). Sending the email last,
  in its own job, means a retry of `ring()` never sends twice (see § 5.2).

What sends no email, without any extra code:

- A **pending** order (waiting for its phone code, or for the online payment) has no `storefront.order_confirmed`
  event yet. An order that never gets its code is deleted after 60 minutes, and nobody was emailed.
- An order that was **cancelled or packed** before the email job ran. The handler reads the order and stops when it is
  no longer `confirmed` (§ 5.4).

## 3. The sub-steps

| Sub-step | What | Where |
|---|---|---|
| 37.1 | The contract: the two routes and their answer | `packages/contracts` |
| 37.2 | The database: one column on `memberships`, the new event type | `packages/db` |
| 37.3 | The API: `notify()`, `ring()`, the payload, the queue, the template, the handler, the routes | `apps/api` |
| 37.4 | The API's tests | `apps/api` |
| 37.5 | The app: the checkbox, the words, the mock | `apps/app`, `packages/i18n` |
| 37.6 | Checks and docs | |

## 4. Sub-step 37.1: the contract

### 4.1 The answer and the routes

Add this at the end of `packages/contracts/src/storefront-orders.ts`, after `storefrontOrderDeliveryRoutes`:

```ts
// Step 37 (M2): whether the signed-in member gets an email for each new shop order in this
// workspace. One flag, the same shape both ways: the PUT sends what the GET answers
export const shopOrderEmailsSchema = z.object({ on: z.boolean() });
export type ShopOrderEmails = z.infer<typeof shopOrderEmailsSchema>;

// Step 37: a group of their own. Every route in storefrontOrderRoutes changes an order only with
// storefront.order.manage (its spec checks it), but this PUT changes nothing of an order: it is
// the member's own choice, so storefront.order.read is enough. Anyone who gets the email may also
// stop it
export const storefrontOrderEmailRoutes = {
  getOrderEmails: defineRoute({
    method: 'GET',
    path: '/storefront/order-emails',
    summary: 'Whether the signed-in member gets an email for each new shop order',
    auth: 'bearer',
    permission: 'storefront.order.read',
    status: 200,
    response: shopOrderEmailsSchema,
  }),
  setOrderEmails: defineRoute({
    method: 'PUT',
    path: '/storefront/order-emails',
    summary: 'Turn the emails for new shop orders on or off, for the signed-in member only',
    auth: 'bearer',
    permission: 'storefront.order.read',
    status: 200,
    body: shopOrderEmailsSchema,
    response: shopOrderEmailsSchema,
  }),
};
```

Why each part is written this way:

- **`{ on: boolean }`, not a bare `boolean`.** A JSON body must be an object here (every route's body is a
  `z.object`), and an object lets us add a second choice later (a daily summary) without a new route.
- **A group of its own, not inside `storefrontOrderRoutes`.** `storefront-orders.spec.ts` has two rules for every
  route in that group: its path starts with `/storefront/orders`, and anything that is not a `GET` needs
  `storefront.order.manage`. This `PUT` breaks the second rule on purpose (M2: a packer with `.read` alone gets the
  email, so must be able to stop it). A separate group keeps that spec as strict as it is.
- **The path `/storefront/order-emails`, not `/storefront/orders/emails`.** Under `/storefront/orders/` it would
  sit beside `/storefront/orders/:id`, and Nest matches routes in the order they are declared (the comment on top of
  `storefront-orders.controller.ts`). A path of its own can never reach `getOrder` with "emails" as the id.
- **`permission: 'storefront.order.read'`, also on the `PUT`.** Someone without it never gets the email (§ 5.4), so
  the choice means nothing to them, and the guard answers 403 `permission_missing`.
- **`PUT`, not `PATCH`.** The body is the whole value. Sending it twice gives the same result.

### 4.2 The route table

In `packages/contracts/src/routes.ts`, import the group next to the other two:

```ts
import {
  storefrontOrderDeliveryRoutes,
  storefrontOrderEmailRoutes,
  storefrontOrderRoutes,
} from './storefront-orders.js';
```

Add it to the interface, after `storefrontOrderDeliveries` (about line 189):

```ts
  storefrontOrderEmails: typeof storefrontOrderEmailRoutes;
```

And to the value, after `storefrontOrderDeliveries: storefrontOrderDeliveryRoutes,` (about line 304):

```ts
  storefrontOrderEmails: storefrontOrderEmailRoutes,
```

The interface and the value are both needed: the interface is written by hand (the comment in `routes.ts` explains it
keeps the declaration file small), so a group in the value but not in the interface does not type-check. That is
what we want: you can't forget one of them.

`packages/contracts/src/index.ts` already does `export * from './storefront-orders.js'`, so `ShopOrderEmails`,
`shopOrderEmailsSchema` and the group are exported with no change.

### 4.3 What we do not change: read only

`READ_ONLY_ALLOWED_ROUTES` (`packages/contracts/src/gating.ts`) does **not** get `setOrderEmails`. A read-only
workspace's shop takes no new orders (`shop_not_taking_orders`), so there is no email to stop. Adding it would also
make `gating.ts` import `storefront-orders.ts`, and `gating.ts` is in the app's first load (step 24c). The big
order schemas would then land in the first load and `pnpm test:bundle-size` would fail. A `PUT` in read only answers
423 `workspace_read_only`, like every other change.

### 4.4 Run

```sh
pnpm --filter @omnivo/contracts typecheck
pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/contracts build
```

Build the package now: the API and the app read `@omnivo/contracts` from `dist`.

## 5. Sub-step 37.2 and 37.3: the database and the API

### 5.1 The column on `memberships` (37.2)

In `packages/db/src/schema/memberships.ts`, add `boolean` to the import and the column:

```ts
import { boolean, index, pgTable, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
```

```ts
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    // Step 37 (M2): an email for each new shop order. Only read when the person may also read the
    // orders (an owner, or storefront.order.read), so it can stay true for a member without that
    // permission. On the membership, not on users: the same person may want the emails of one
    // workspace and not of another
    shopOrderEmails: boolean('shop_order_emails').notNull().default(true),
```

Then make the migration:

```sh
pnpm db:generate
```

It writes `packages/db/migrations/0120_<random name>.sql`. Rename it to `0120_shop-order-emails.sql` and change the
`tag` in `migrations/meta/_journal.json` to match (as the earlier steps did). Its body must be only this:

```sql
ALTER TABLE "memberships" ADD COLUMN "shop_order_emails" boolean DEFAULT true NOT NULL;
```

Why this is safe on production (CLAUDE.md: "Every migration must work with the old code too"):

- On Postgres 11 and later, `ADD COLUMN … DEFAULT true NOT NULL` does not rewrite the table and takes its lock only
  for a moment. The old API keeps running while it runs.
- The old code never names the column, so its `INSERT` into `memberships` (sign-up, an invitation accepted) gets the
  default. Every existing member starts with the emails on, which is decision M2.
- No grant is needed. `omnivo_app` already updates `memberships` (removing a member), and the policy
  `tenant_isolation` covers a new column. RLS checks rows, not columns.

### 5.2 The event type (37.2)

In `packages/db/src/schema/outbox-events.ts`, add the type at the end of `OUTBOX_EVENT_TYPES`, after
`'billing.reminder_email'`:

```ts
  'billing.reminder_email',
  // Step 37: a new shop order, to email to the people whose bell rang. The worker reads the order,
  // the people and their own choice when it sends
  'storefront.order_email',
] as const;
```

`outbox_events.type` is plain `text` in the database (see the comment on the column), so this needs no migration.

Then build the package:

```sh
pnpm --filter @omnivo/db typecheck
pnpm --filter @omnivo/db build
```

After this, the API does not type-check until § 5.3 and § 5.4 are done, and that is on purpose: `outboxPayloadSchemas`,
`QUEUE_OF` and `HandlerMap` are all `Record<OutboxEventType, …>`, so the compiler lists every place the new type must
be named.

### 5.3 The payload and the queue (37.3)

In `apps/api/src/common/outbox/outbox.ts`, add the payload at the end of `outboxPayloadSchemas`:

```ts
  // Step 37: the order only. Never the shopper's name or phone (M4); the worker reads the order and
  // the people when it sends, so an order cancelled in between sends nothing
  'storefront.order_email': z.object({ orderId: z.uuid() }),
```

In `apps/api/src/worker/queues.ts`, add it to `QUEUE_OF`, after `'billing.reminder_email': 'email',`:

```ts
  // Step 37: on the email queue, so a slow mail server never holds up the sales orders, which are
  // made on the jobs queue
  'storefront.order_email': 'email',
```

### 5.4 `notify()` says whether it added a row

The email must go once per order. `ring()` can run twice (a retry after a crash), and `notify()` is already safe for
that: the unique key `(tenant_id, event_id, user_id)` and `onConflictDoNothing` add nothing the second time. `emit()`
has no such key. So we send the email only when the bell rang for the first time. For that, `notify()` must say
whether it added the row.

Change `apps/api/src/notifications/notify.ts`:

```ts
// Adds a notification in the transaction's tenant, as part of the job's other work: if the job
// rolls back, no notification; if the job runs twice, still one notification. Step 37: true when
// this call added the row, false when it was there already (a second run of the same job), so a
// caller can do something once per event and person, like an email
export async function notify(tx: Transaction, input: NotifyInput): Promise<boolean> {
  const added = await tx
    .insert(notifications)
    .values({
      tenantId: sql`NULLIF(current_setting('app.tenant_id', true), '')::uuid`,
      userId: input.userId,
      type: input.type,
      params: input.params ?? {},
      eventId: input.eventId,
    })
    .onConflictDoNothing({
      target: [notifications.tenantId, notifications.eventId, notifications.userId],
    })
    .returning({ id: notifications.id });
  return added.length > 0;
}
```

- `returning()` after `onConflictDoNothing()` gives back only the rows that were inserted. A row skipped for the
  conflict is not in the list, so `length > 0` means "new". This is how Postgres's `RETURNING` works with
  `ON CONFLICT DO NOTHING`.
- The return type changes from `Promise<void>` to `Promise<boolean>`. Every other caller writes `await notify(…)`
  and ignores the value, so none of them breaks. The lint rules ask only that a promise is awaited, which they all
  do.

### 5.5 `ring()` emits the email event

In `apps/api/src/storefront/orders/order-confirmed.handler.ts`, import `emit` with the types:

```ts
import { emit, type EventHandler, type OutboxEvent } from '../../common/outbox/outbox.js';
```

Change the loop at the end of `ring()`:

```ts
      // Step 37: the email goes once, with the bell's first ring. A second run of this job finds
      // every bell row there already, so it rings nobody and emails nobody. In the same
      // transaction as the bell rows: both are written, or neither
      let rang = false;
      for (const recipient of recipients) {
        const added = await notify(tx, {
          userId: recipient.userId,
          type: 'storefront.order_confirmed',
          // The amount as it is stored ("578.0000"): the bell writes it as money in the reader's
          // language. Never the buyer's name or phone: a bell is seen over a shoulder
          params: { id: order.id, number: order.orderNo, total: order.total },
          eventId: event.id,
        });
        rang ||= added;
      }
      if (rang) await emit(tx, 'storefront.order_email', { orderId: order.id });
```

Why it is written this way:

- **`rang ||= added`, not `rang = added`.** One new row is enough. With `=`, the last person decides, and a person who
  had a row already (see the edge case below) would stop the email for everyone.
- **Inside `ring()`'s transaction.** If the transaction rolls back (the database went away), neither the bell nor the
  event is there, and the retry does both. If it commits, both are stored, even if the worker dies a moment later.
- **No email when nobody's bell rang.** A workspace whose every member was removed has nobody to tell, and the email
  handler would find nobody anyway.
- **Edge case we accept:** a member gets `storefront.order.read` between a failed first run and its retry. The retry
  adds a bell row for that member only, so `rang` is true and everyone gets the email again. A first run fails only
  when the database is unreachable, after the bell's transaction failed, so nobody got an email from it. The case
  is very rare, and a second email is better than none.

`ring()` keeps its own query for the people (the long join). § 8 says how to replace it with `membersWhoMay()`, if
you want to.

### 5.6 The email template

Create `apps/api/src/mail/shop-order-email.ts`:

```ts
import type { LanguageCode, ShopPaymentMethod } from '@omnivo/contracts';

import { formatNumber } from '../reports/export/format.js';
import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

// Step 37: "New shop order W-000123", one email per person whose bell rang (M1), in that person's
// language (English when they never chose). The workspace's own email, so its name is the heading.
// It names no shopper (M4): the button opens the order page, which needs a sign-in, so a forwarded
// email shows nobody the name, the phone or the address.

export interface ShopOrderEmailInput {
  to: string;
  language: LanguageCode;
  // The person's own name, as they typed it
  name: string;
  workspace: string;
  orderNo: string;
  // As stored: "578.0000"
  total: string;
  // The pieces in the order, as the Shop orders list counts them
  items: number;
  zone: string;
  payment: ShopPaymentMethod;
  // A Cash on Delivery order whose shop checks it by phone (step 34a), and nobody has called yet
  waitsForCall: boolean;
  orderUrl: string;
}

interface Words {
  // "৳578" or "৳1,247.50", in the language's digits
  total: string;
  // "3 items", "1 item"
  items: string;
  // "Cash on Delivery", "Paid online"
  payment: string;
}

interface Copy {
  subject: (orderNo: string, total: string) => string;
  intro: (input: ShopOrderEmailInput, words: Words) => string;
  items: (count: string, one: boolean) => string;
  payment: Record<ShopPaymentMethod, string>;
  call: string;
  pack: string;
  button: string;
  why: (workspace: string) => string;
  stop: string;
}

const COPY = {
  en: {
    subject: (orderNo, total) => `New shop order ${orderNo} · ${total}`,
    intro: (input, words) =>
      `Hi ${input.name}, a new order came in from your online shop: ${input.orderNo}, ${words.items}, ${words.total}, to ${input.zone}. ${words.payment}.`,
    items: (count, one) => (one ? `${count} item` : `${count} items`),
    payment: { cod: 'Cash on Delivery', online: 'Paid online' },
    call: 'Call the shopper to confirm it before you pack.',
    pack: 'It is ready to pack.',
    button: 'Open the order',
    why: (workspace) =>
      `You get this email because you can see the shop orders of ${workspace} on Omnivo.`,
    stop: 'To stop these emails, untick “Email me when a new order comes in” on the Shop orders page.',
  },
  bn: {
    subject: (orderNo, total) => `নতুন শপ অর্ডার ${orderNo} · ${total}`,
    intro: (input, words) =>
      `${input.name}, আপনার অনলাইন শপে নতুন অর্ডার এসেছে: ${input.orderNo}, ${words.items}, ${words.total}, ${input.zone}-এ যাবে। ${words.payment}।`,
    items: (count) => `${count}টি পণ্য`,
    payment: { cod: 'ক্যাশ অন ডেলিভারি', online: 'অনলাইনে পেমেন্ট হয়েছে' },
    call: 'প্যাক করার আগে কাস্টমারকে ফোন করে কনফার্ম করুন।',
    pack: 'এটা প্যাক করার জন্য তৈরি।',
    button: 'অর্ডারটা খুলুন',
    why: (workspace) =>
      `আপনি Omnivo-তে ${workspace}-এর শপ অর্ডার দেখতে পারেন বলে এই ইমেইল পেয়েছেন।`,
    stop: 'এই ইমেইল বন্ধ করতে Shop orders পেজে “Email me when a new order comes in” টিক তুলে দিন।',
  },
} satisfies Record<LanguageCode, Copy>;

// "578.0000" → "৳578", "1247.5000" → "৳1,247.50": paisa only when there is some, like the shop and
// the Shop orders page (useShopMoney)
function shopMoney(value: string, language: LanguageCode): string {
  const paisa = /\.(\d+)$/.exec(value)?.[1] ?? '';
  return `৳${formatNumber(value, /[1-9]/.test(paisa) ? 2 : 0, language)}`;
}

export function shopOrderEmail(input: ShopOrderEmailInput): MailMessage {
  const copy: Copy = COPY[input.language];
  const words: Words = {
    total: shopMoney(input.total, input.language),
    items: copy.items(formatNumber(String(input.items), 0, input.language), input.items === 1),
    payment: copy.payment[input.payment],
  };
  // emailHtml() escapes every text: the names and the zone are typed by people
  const body = {
    language: input.language,
    heading: input.workspace,
    intro: `${copy.intro(input, words)}\n\n${input.waitsForCall ? copy.call : copy.pack}`,
    button: { label: copy.button, href: input.orderUrl },
    footer: [copy.why(input.workspace), copy.stop],
  };
  return {
    to: [input.to],
    subject: copy.subject(input.orderNo, words.total),
    text: emailText(body),
    html: emailHtml(body),
  };
}
```

Notes on the template:

- **The words live in the template, not in `en.ts`/`bn.ts`**, like every other email (`subscription-reminder-email.ts`).
  The API must not load `@omnivo/i18n` (it starts i18next with every word of the app).
- **`satisfies Record<LanguageCode, Copy>`** makes a missing Bangla line, or a third language added to
  `LANGUAGE_CODES` later, a type error.
- **The payment's words go through `Words`**, not `COPY.en.payment[…]` inside `intro`. Reading `COPY` from inside its
  own initializer makes TypeScript give it the type `any` (TS7022), which the rules ban.
- **`heading: input.workspace`.** The layout writes "Omnivo" when there is no heading. This email is about the
  workspace's own shop, like a document email, so its name is the heading. `emailHtml()` escapes it.
- **The `\n\n` in `intro`.** `emailHtml()` keeps line breaks (it turns `\n` into `<br>` after it escapes), so the
  "call first" or "ready to pack" line is its own paragraph.
- **Bangla `items` takes no `one`.** Bangla says "১টি পণ্য" and "৩টি পণ্য" the same way, so its function ignores the
  second argument. A function may take fewer parameters than its type says.
- **`formatNumber(value, 0, …)` rounds**, but `shopMoney` asks for 0 decimals only when the paisa are all zeros, so
  nothing is lost. `formatNumber` formats the decimal string itself, never a JavaScript `number`.
- **The footer says how to stop the emails (M2).** The checkbox's words are in English in the Bangla footer too, like
  office words such as PO and workspace: the page is in the person's language, but the email can't know which
  language the page will be in.

### 5.7 The handler

Create `apps/api/src/storefront/orders/order-email.handler.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { memberships, storefrontOrderLines, storefrontOrders, tenants, users } from '@omnivo/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { WithTenant } from '../../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { MailService } from '../../mail/mail.service.js';
import { shopOrderEmail } from '../../mail/shop-order-email.js';
import { permissionHolders } from '../../rbac/holds-permission.js';
import { waitsForCall } from './order-view.js';

type Event = OutboxEvent<'storefront.order_email'>;

// Step 37: one email per new shop order to the people whose bell rang (M1): the owners and the
// members with storefront.order.read, minus anyone who turned the emails off (M2), anyone whose
// account is turned off, and anyone removed from the workspace. Everything is read in the
// workspace's own transaction when the job runs, never copied into the event, so an order
// cancelled or packed in the meantime sends nothing, and a choice changed a second ago counts.
// Like every email job, sending is the last step: a crash after the mail server took some of them
// sends those again on the retry, which is better than never.
@Injectable()
export class ShopOrderEmailHandler implements EventHandler<'storefront.order_email'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();

    const job = await this.withTenant(async (tx) => {
      const [order] = await tx
        .select()
        .from(storefrontOrders)
        .where(
          and(
            eq(storefrontOrders.tenantId, tenantId),
            eq(storefrontOrders.id, event.payload.orderId),
          ),
        );
      // Gone, or someone already acted on it (packed, cancelled): the email would only send
      // someone to do what is done
      if (order?.orderNo == null || order.status !== 'confirmed') return null;

      // The pieces, as the Shop orders list counts them ("3 items")
      const [count] = await tx
        .select({ items: sql<number>`coalesce(sum(${storefrontOrderLines.quantity}), 0)::int` })
        .from(storefrontOrderLines)
        .where(
          and(
            eq(storefrontOrderLines.tenantId, tenantId),
            eq(storefrontOrderLines.orderId, order.id),
          ),
        );

      const [workspace] = await tx
        .select({ name: tenants.name })
        .from(tenants)
        .where(eq(tenants.id, tenantId));

      // The owners and every member whose role has the permission, by the API's own rules
      const holders = [...(await permissionHolders(tx, 'storefront.order.read'))];
      const people =
        holders.length === 0
          ? []
          : await tx
              .select({ email: users.email, fullName: users.fullName, language: users.language })
              .from(users)
              .innerJoin(
                memberships,
                and(
                  eq(memberships.userId, users.id),
                  eq(memberships.tenantId, tenantId),
                  isNull(memberships.deletedAt),
                ),
              )
              .where(
                and(
                  inArray(users.id, holders),
                  eq(memberships.shopOrderEmails, true),
                  isNull(users.deletedAt),
                  isNull(users.disabledAt),
                ),
              );

      return {
        order,
        items: count?.items ?? 0,
        workspace: workspace?.name ?? '',
        people,
      };
    });
    if (job === null || job.people.length === 0) return;

    const { order } = job;
    const orderNo = order.orderNo ?? '';
    for (const person of job.people) {
      await this.mail.send(
        shopOrderEmail({
          to: person.email,
          language: person.language ?? 'en',
          name: person.fullName,
          workspace: job.workspace,
          orderNo,
          total: order.total,
          items: job.items,
          zone: order.zoneName,
          payment: order.paymentMethod,
          waitsForCall: waitsForCall(order),
          orderUrl: `${this.config.appOrigin}/storefront/orders/${order.id}`,
        }),
      );
    }
  }
}
```

Why it is written this way:

- **`tx.select().from(storefrontOrders)`, the whole row.** `waitsForCall()` takes the table's row type (`OrderRow` in
  `order-view.ts`). A partial select would not fit its parameter, and a cast is not allowed (rule 3).
- **`order?.orderNo == null`.** `== null` catches both `undefined` (no row) and `null` (no number). It is the same
  test `ring()` uses. The `?? ''` further down is only for TypeScript: `job.order` comes out of the closure as the
  plain row type, which still says `orderNo` may be `null`.
- **`status !== 'confirmed'` stops the email.** The email queue normally sends within seconds, but after a mail
  server outage it may be hours late. An order that was packed or cancelled by then needs no email.
- **`permissionHolders()`** (`apps/api/src/rbac/holds-permission.ts`) is the API's own permission rule: owners hold
  every key, a removed member holds nothing. The billing reminder uses the same function. It returns a `Set`, so the
  spread makes the array `inArray()` needs.
- **`holders.length === 0 ? [] : …`.** `inArray()` with an empty list is a SQL error in some drizzle versions. The
  reminder handler guards it the same way.
- **The join to `memberships` with `deletedAt IS NULL`.** It reads the person's own choice (M2) in this workspace.
  `memberships` has RLS by tenant, and the `tenantId` in the join is there too, because the rules of this project ask
  every query to say its tenant, not to lean on RLS alone.
- **`users.disabledAt IS NULL`.** A person the team turned off (step 31a) can't sign in, so the button would lead
  nowhere. `users` has no RLS (it is a global table), which is fine: we read only the people in `holders`.
- **`person.language ?? 'en'`.** `users.language` is `NULL` until the person picks a language. Every email uses
  English then.
- **The link `${appOrigin}/storefront/orders/<id>`.** `appOrigin` is the worker's `APP_ORIGIN`, the same address the
  billing reminder links to. The order page needs a sign-in, so the link gives nothing to a stranger.
- **The time zone is not read.** The email says no date or time: "new order" is enough, and the mail app shows when
  it came.

### 5.8 Wire the handler

In `apps/api/src/worker/handlers.ts`, import it next to `OrderConfirmedHandler`:

```ts
import { ShopOrderEmailHandler } from '../storefront/orders/order-email.handler.js';
```

Add a constructor parameter after `reminderEmail: BillingReminderEmailHandler,`:

```ts
    shopOrderEmail: ShopOrderEmailHandler,
```

And the line in `this.byType`, after `'billing.reminder_email': reminderEmail,`:

```ts
      'storefront.order_email': shopOrderEmail,
```

Then add `ShopOrderEmailHandler` to the worker module's `providers`, next to `OrderConfirmedHandler` (in
`apps/api/src/worker/`, the file that lists `OrderConfirmedHandler` at about line 167; find it with
`grep -n OrderConfirmedHandler apps/api/src/worker/*.module.ts`). `MailService` and `CONFIG` are already provided
there, because `BillingReminderEmailHandler` needs them too.

`HandlerMap` is `{ [T in OutboxEventType]: EventHandler<T> }`, so if you skip the `byType` line, or wire the handler
to the wrong event, the worker does not type-check.

### 5.9 The two routes

In `apps/api/src/storefront/orders/storefront-orders.service.ts`, import `memberships` from `@omnivo/db` (with the
other tables) and `currentPrincipal` from `../../common/tenant/tenant-context.js` (if the file does not import it yet),
and `ShopOrderEmails` from `@omnivo/contracts`. Then add two methods to `StorefrontOrdersService`:

```ts
  // Step 37 (M2): the signed-in member's own choice in this workspace. Always the row of the token's
  // user: the body never names a person, so nobody can turn off a colleague's emails
  async orderEmails(): Promise<ShopOrderEmails> {
    const { userId } = currentPrincipal();
    return this.withTenant(async (tx) => {
      const [row] = await tx
        .select({ on: memberships.shopOrderEmails })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, getTenantId()),
            eq(memberships.userId, userId),
            isNull(memberships.deletedAt),
          ),
        );
      // The guard let the request in, so the membership is there; a removal in the same second is
      // the only way to miss it
      if (row === undefined) throw notFound('Membership');
      return row;
    });
  }

  async setOrderEmails(input: ShopOrderEmails): Promise<ShopOrderEmails> {
    const { userId } = currentPrincipal();
    return this.withTenant(async (tx) => {
      const [row] = await tx
        .update(memberships)
        .set({ shopOrderEmails: input.on, updatedBy: userId })
        .where(
          and(
            eq(memberships.tenantId, getTenantId()),
            eq(memberships.userId, userId),
            isNull(memberships.deletedAt),
          ),
        )
        .returning({ on: memberships.shopOrderEmails });
      if (row === undefined) throw notFound('Membership');
      return row;
    });
  }
```

- **No version check.** Only the person themself changes this value, and the last click is what they want. A
  version would only make a double click fail.
- **No audit row.** It is a person's own preference, like the language and the theme (`PATCH /me/preferences` has no
  audit either). It changes nothing anyone else sees.
- **`updatedBy`.** `baseColumns()` keeps who changed the row last. The `updated_at` trigger (if the table has one)
  sets the time.
- Check the names before you paste: the file may already import `notFound` (from `../../common/http/app-error.js`),
  `getTenantId`, `and`, `eq` and `isNull`. Add only the ones it does not.

In `apps/api/src/storefront/orders/storefront-orders.controller.ts`, add a type next to `DeliveryRoutes`:

```ts
// Step 37: the member's own choice of emails, a route group of its own
type EmailRoutes = typeof routes.storefrontOrderEmails;
```

And two methods in the class (anywhere: their path is not under `/storefront/orders/`):

```ts
  @Endpoint(routes.storefrontOrderEmails.getOrderEmails)
  getOrderEmails(): Promise<RouteResponse<EmailRoutes['getOrderEmails']>> {
    return this.orders.orderEmails();
  }

  @Endpoint(routes.storefrontOrderEmails.setOrderEmails)
  setOrderEmails({
    body,
  }: RouteInput<EmailRoutes['setOrderEmails']>): Promise<RouteResponse<EmailRoutes['setOrderEmails']>> {
    return this.orders.setOrderEmails(body);
  }
```

`RouteInput<…>['body']` is `{ on: boolean }`, inferred from `shopOrderEmailsSchema`, so the service's parameter
type and the route's body can't drift apart.

### 5.10 Run

```sh
pnpm --filter @omnivo/api typecheck   # NODE_OPTIONS=--max-old-space-size=8192 if it runs out of memory
pnpm --filter @omnivo/api lint
pnpm --filter @omnivo/api test        # unit only
```

## 6. Sub-step 37.4: the API's tests

### 6.1 The template (unit)

Create `apps/api/src/mail/shop-order-email.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { type ShopOrderEmailInput, shopOrderEmail } from './shop-order-email.js';

const input: ShopOrderEmailInput = {
  to: 'nusrat@nirvor.com',
  language: 'en',
  name: 'Nusrat Jahan',
  workspace: 'Nirvor',
  orderNo: 'W-000123',
  total: '578.0000',
  items: 3,
  zone: 'Inside Dhaka',
  payment: 'cod',
  waitsForCall: false,
  orderUrl: 'http://localhost:5173/storefront/orders/0d6f2c1e-6b1a-4f7e-9a51-3c1f3b9b2a10',
};

describe('shopOrderEmail', () => {
  it('names the order, the total, the items, the zone and the payment, and links to it', () => {
    const mail = shopOrderEmail(input);
    expect(mail.to).toEqual(['nusrat@nirvor.com']);
    expect(mail.subject).toBe('New shop order W-000123 · ৳578');
    expect(mail.text).toContain(
      'a new order came in from your online shop: W-000123, 3 items, ৳578, to Inside Dhaka. Cash on Delivery.',
    );
    expect(mail.text).toContain('It is ready to pack.');
    expect(mail.text).toContain(`Open the order: ${input.orderUrl}`);
    expect(mail.text).toContain('untick “Email me when a new order comes in”');
  });

  it('asks for the call first on an order that waits for one, and shows paisa only when there are some', () => {
    const mail = shopOrderEmail({ ...input, total: '1247.5000', items: 1, waitsForCall: true });
    expect(mail.subject).toBe('New shop order W-000123 · ৳1,247.50');
    expect(mail.text).toContain('1 item, ৳1,247.50');
    expect(mail.text).toContain('Call the shopper to confirm it before you pack.');
  });

  it('writes Bangla with Bangla digits', () => {
    const mail = shopOrderEmail({ ...input, language: 'bn', payment: 'online' });
    expect(mail.subject).toBe('নতুন শপ অর্ডার W-000123 · ৳৫৭৮');
    expect(mail.text).toContain('৩টি পণ্য');
    expect(mail.text).toContain('অনলাইনে পেমেন্ট হয়েছে');
  });

  it('escapes a workspace name typed with HTML in it', () => {
    const mail = shopOrderEmail({ ...input, workspace: '<a href="https://evil.example">Nirvor</a>' });
    expect(mail.html).not.toContain('<a href="https://evil.example">');
    expect(mail.html).toContain('&lt;a href=');
  });
});
```

What each test guards:

- The first pins the words and the link, so a template change that drops the zone or the button shows up.
- The second guards the paisa rule. Without it, `formatNumber(…, 2, …)` everywhere would write "৳578.00", which the
  shop and the ERP never show for a whole amount.
- The third guards `bn-BD` digits and the `satisfies` table.
- The fourth guards the escaping: a workspace name is typed by a person, and an email must never carry a link that
  person wrote.

### 6.2 The flow (integration)

Add these cases to `apps/api/src/storefront/orders/shop-orders.int.spec.ts`, after the test
`'confirms the order with the right code: a number, the tracking SMS and the bell'`. That file already has the whole
stack: Postgres, Redis, Mailpit, the API and the worker. Its owner is `nusrat@nirvor.com`. Each test uses its own phone
and shopper address (`phoneOf(n)`, `shopper(n)`), because the limits count per phone and per address across tests.
Pick numbers no other test of the file uses (run `grep -n "phoneOf(3[0-9][0-9])"` first; the examples below use
`371`–`373`).

```ts
  // Step 37: the owner gets one email per new order, with no shopper's details (M4)
  it('emails the owner about a new order once, without the shopper', async () => {
    const phone = phoneOf(371);
    const token = await placeTwo(shopper(371), phone);
    const { code } = await codeFor(mail.apiUrl, phone);
    const right = await shopPost(app, '/orders/verify', shopper(371), { token, code });
    const { orderNo } = shopOrderConfirmedSchema.parse(right.json());

    const subject = `New shop order ${orderNo} · ৳538`;
    const email = await eventually(() => lastMailTo(mail.apiUrl, 'nusrat@nirvor.com', subject));
    expect(email.text).toContain(`${orderNo}, 2 items, ৳538, to Inside Dhaka. Cash on Delivery.`);
    expect(email.text).not.toContain(phone);
    expect(email.text).toContain('/storefront/orders/');

    // The order is confirmed once, so the bell rings once and the email goes once. Counted in
    // Mailpit by its subject, after the worker had time for a second one
    await new Promise((resolve) => setTimeout(resolve, 500));
    const list = z
      .object({ messages: z.array(z.object({ Subject: z.string() })) })
      .parse(await (await fetch(`${mail.apiUrl}/api/v1/messages`)).json());
    expect(list.messages.filter((message) => message.Subject === subject)).toHaveLength(1);
  });

  // Step 37 (M2): the owner's own choice, through the API
  it('sends no email to a member who turned the emails off, and the bell still rings', async () => {
    const off = await app.inject({
      method: 'PUT',
      url: '/storefront/order-emails',
      headers: bearer(owner.accessToken),
      payload: { on: false },
    });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json()).toEqual({ on: false });
    const read = await app.inject({
      method: 'GET',
      url: '/storefront/order-emails',
      headers: bearer(owner.accessToken),
    });
    expect(read.json()).toEqual({ on: false });

    try {
      const phone = phoneOf(372);
      const token = await placeTwo(shopper(372), phone);
      const { code } = await codeFor(mail.apiUrl, phone);
      const right = await shopPost(app, '/orders/verify', shopper(372), { token, code });
      const { orderNo } = shopOrderConfirmedSchema.parse(right.json());

      // The bell rang: the worker ran
      await eventually(async () => {
        const res = await app.inject({
          method: 'GET',
          url: '/notifications',
          headers: bearer(owner.accessToken),
        });
        const items = notificationPageSchema.parse(res.json()).items;
        expect(items.some((item) => item.params.number === orderNo)).toBe(true);
      });
      // Give the email queue the time it took in the test above, then look
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      await expect(
        lastMailTo(mail.apiUrl, 'nusrat@nirvor.com', `New shop order ${orderNo} · ৳538`),
      ).rejects.toThrow('no mail');
    } finally {
      // The other tests of this file expect the owner's emails on
      await app.inject({
        method: 'PUT',
        url: '/storefront/order-emails',
        headers: bearer(owner.accessToken),
        payload: { on: true },
      });
    }
  });

  // Step 37: a pending order (no code yet) emails nobody
  it('sends no email while the order waits for its code', async () => {
    const phone = phoneOf(373);
    await placeTwo(shopper(373), phone);
    await codeFor(mail.apiUrl, phone);
    const { id } = await onlyOrderOf(phone);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const rows = await sql`
      SELECT 1 FROM outbox_events
      WHERE tenant_id = ${shop.tenantId} AND type = 'storefront.order_email'
        AND payload->>'orderId' = ${id}`;
    expect(rows).toHaveLength(0);
  });
```

Why the tests look like this:

- **The first test counts the emails with that subject.** It proves "once": a bug that emits on every `notify()`
  call (inside the loop) would still send only one email here, because the shop has one owner, but a bug that runs
  `ring()` twice and emits both times would show two. § 6.3 adds a quick manual check for the loop bug.
- **`expect(email.text).not.toContain(phone)`** guards M4. If someone later adds the shopper's phone to the
  template, this fails.
- **The second test turns the owner off through the real route**, so it covers the route, the column, the service's
  `where` (the token's own user) and the handler's join together. The `finally` puts the value back, because the
  tests of this file share one owner and run in order.
- **"The bell rang, then wait a second"** is how we prove a negative: the bell's row and the email event are written
  in the same transaction, so once the bell is there, the event is too, and the email queue had its chance.
- **The third test reads `outbox_events` as the superuser** (`sql` in this file is the superuser connection, the same
  one `ordersOf()` uses). No event for a pending order means no email, whatever the handler does.
- `z`, `notificationPageSchema`, `shopOrderConfirmedSchema`, `lastMailTo`, `eventually` and `bearer` are already
  imported by the file.

The tenant-leak suite needs no new case: the two routes read and write only the token's own membership, in
`withTenant`, and the handler reads only through `withTenant`. If you want one anyway, add it to
`shop-orders.tenant-leak.int.spec.ts`: a member of workspace B turns the emails off, and the owner of workspace A
still gets A's order email.

### 6.3 Run

```sh
cd apps/api
pnpm exec vitest run src/mail/shop-order-email.spec.ts
pnpm exec vitest run src/storefront/orders/shop-orders.int.spec.ts src/storefront/orders/storefront-orders.int.spec.ts
```

Run the integration files by name with `pnpm exec vitest run <files>`, never `pnpm test:integration <word>`: that one
runs every suite and leaves testcontainers behind.

## 7. Sub-step 37.5: the app

### 7.1 The query

In `apps/app/src/lib/storefront-orders.ts`, add this after `storefrontOrderQuery`:

```ts
// Step 37: the member's own choice of emails for new orders. Under the orders' key prefix, so the
// menu's refresh reaches it too; it is one tiny GET
export function orderEmailsQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'emails'],
    queryFn: () => call(routes.storefrontOrderEmails.getOrderEmails),
  });
}
```

### 7.2 The checkbox on the Shop orders page

In `apps/app/src/routes/storefront-orders.tsx`:

- add `Checkbox` to the `@omnivo/ui` import,
- add `useQueryClient` to the `@tanstack/react-query` import,
- add `orderEmailsQuery` to the `../lib/storefront-orders` import.

Add this component above `StorefrontOrdersPage`:

```tsx
// Step 37 (M2): an email for each new order, the member's own choice in this workspace. Online
// only, like the page. Nothing shows until the choice is read, so the box never shows a wrong tick
// for a moment
function OrderEmailsChoice() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const choice = useQuery(orderEmailsQuery(tenantId));
  const save = useMutation({
    mutationFn: (on: boolean) =>
      call(routes.storefrontOrderEmails.setOrderEmails, { body: { on } }),
    onSuccess: (answer) => {
      queryClient.setQueryData(orderEmailsQuery(tenantId).queryKey, answer);
      toast(answer.on ? t('storefront.orders.emails.on') : t('storefront.orders.emails.off'));
    },
    onError: () => {
      toast(t('storefront.orders.emails.notSaved'));
    },
  });
  if (choice.data === undefined) return null;
  // While it saves, the box shows what was clicked; after a refusal it goes back to the saved value
  const checked = save.isPending ? (save.variables ?? choice.data.on) : choice.data.on;
  return (
    <div className="grid gap-1">
      <Checkbox
        id="shop-order-emails"
        label={t('storefront.orders.emails.label')}
        checked={checked}
        disabled={save.isPending}
        onCheckedChange={(value) => {
          save.mutate(value === true);
        }}
      />
      <p className="pl-6.75 text-label text-ink-3">{t('storefront.orders.emails.hint')}</p>
    </div>
  );
}
```

And show it in the page, right after the row with the search box and the segmented control, inside `{online && (<>`:

```tsx
          </div>
          <OrderEmailsChoice />
          {isError && (
```

Why it is written this way:

- **On this page, not in the account menu.** The account menu holds what belongs to the person on every page
  (devices, language, theme), and its values come from `/me`. `/me`'s answer is kept on the device for opening
  offline (`remembered-session.ts` parses it with `meResponseSchema`), so a new required field there would make an
  older kept copy fail to parse after the update. The Shop orders page is online only and is where the person thinks
  about orders. Everyone who gets the email can open it: the page needs `storefront.order.read`, which is the same
  rule as the email (owners hold every permission).
- **`queryKey` under `['storefront', tenantId, 'orders']`.** After any order move the page invalidates that prefix,
  which asks this too. That is one small request and keeps the rule of the file (every key starts with that prefix).
- **`setQueryData` with the server's answer**, not the clicked value, so the box shows what was saved.
- **`checked`.** `save.variables` is `boolean | undefined` in TanStack Query's types. With
  `exactOptionalPropertyTypes`, `checked={undefined}` is not allowed, so the `?? choice.data.on` keeps the type
  `boolean`. After an error the mutation is no longer pending, so the box goes back to the saved value by itself.
- **`value === true`.** Radix gives `CheckedState` (`boolean | 'indeterminate'`). This box is never indeterminate,
  so `=== true` turns it into a plain `boolean` with no cast.
- **`disabled` while it saves**, so a fast second click doesn't send two requests in the wrong order.
- **`pl-6.75` (27px)** lines the hint up with the label: the box is 17px and the gap 10px (`gap-2.5` in
  `Checkbox`). `text-label` is the 13px label size and `text-ink-3` the hint color of the design system.
- **A toast after a save.** The design system's toast names what happened. The wording says the effect, not the
  click.

### 7.3 The words

In `packages/i18n/src/locales/en.ts`, inside `storefront.orders` (after `description`):

```ts
      // Step 37 (M2): the member's own choice, under the search row
      emails: {
        label: 'Email me when a new order comes in',
        hint: 'Only for you, in this workspace. Your team chooses for themselves.',
        on: 'New orders will be emailed to you',
        off: 'You will get no more emails for new orders',
        notSaved: 'Your choice was not saved. Try again.',
      },
```

In `packages/i18n/src/locales/bn.ts`, in the same place:

```ts
      emails: {
        label: 'নতুন অর্ডার এলে আমাকে ইমেইল করুন',
        hint: 'শুধু আপনার জন্য, এই workspace-এ। টিমের বাকিরা নিজেরা বেছে নেবেন।',
        on: 'নতুন অর্ডার এখন থেকে আপনাকে ইমেইল করা হবে',
        off: 'নতুন অর্ডারের ইমেইল আর পাবেন না',
        notSaved: 'আপনার পছন্দ সেভ হয়নি। আবার চেষ্টা করুন।',
      },
```

The type check fails if `bn.ts` misses a key. Note that the email's footer (§ 5.6) names the English label. If you
change the English label, change the email's footer too, in both languages.

Then build: `pnpm --filter @omnivo/i18n build`.

### 7.4 The mock (MSW)

In `apps/app/src/mocks/handlers.ts`, next to `let preferences: Preferences = …` (about line 531):

```ts
// Step 37: the signed-in member's own choice of emails for new shop orders, for this session
let shopOrderEmails = true;
```

And in the Step 27b block of shop orders (after the `countOrders` mock), two handlers:

```ts
  // Step 37: the member's own choice; .read like the API
  mock(
    routes.storefrontOrderEmails.getOrderEmails,
    guarded(() => {
      shopOrderData(routes.storefrontOrderEmails.getOrderEmails.permission);
      return reply(routes.storefrontOrderEmails.getOrderEmails, { on: shopOrderEmails });
    }),
  ),

  mock(
    routes.storefrontOrderEmails.setOrderEmails,
    guarded(async ({ request }) => {
      shopOrderData(routes.storefrontOrderEmails.setOrderEmails.permission);
      const body = await readBody(routes.storefrontOrderEmails.setOrderEmails.body, request);
      await delay();
      shopOrderEmails = body.on;
      return reply(routes.storefrontOrderEmails.setOrderEmails, { on: shopOrderEmails });
    }),
  ),
```

`shopOrderData(permission)` throws the API's 403 when the mock person lacks the permission, as the other order mocks
do. The value is kept for the session only: a reload of the mock starts with the emails on, like a new member.

### 7.5 One Playwright test

Add `apps/app/e2e/storefront-order-emails.e2e.ts`:

```ts
import { expect, openFromNav, test, toastShown } from './helpers.js';

// Step 37 (M2): a member turns the emails for new orders off and on, on the Shop orders page
test.use({ shopOrders: true });

test('a member turns the emails for new shop orders off and on', async ({ page }) => {
  await page.goto('/');
  await openFromNav(page, 'Shop orders');
  const box = page.getByRole('checkbox', { name: 'Email me when a new order comes in' });
  await expect(box).toBeChecked();

  await box.click();
  await toastShown(page, 'You will get no more emails for new orders');
  await expect(box).not.toBeChecked();

  await box.click();
  await toastShown(page, 'New orders will be emailed to you');
  await expect(box).toBeChecked();
});
```

Look at the top of `storefront-cod-check.e2e.ts` for the helpers: `openFromNav`, `toastShown` and the `shopOrders`
fixture are the ones it uses. If `toastShown` takes other arguments there, follow that file.

### 7.6 Run

```sh
pnpm --filter @omnivo/app typecheck
pnpm --filter @omnivo/app lint
pnpm --filter @omnivo/app exec playwright test e2e/storefront-order-emails.e2e.ts
pnpm test:bundle-size
```

The checkbox adds a few hundred bytes to the Shop orders chunk. `Checkbox` is already in the ui package's shared
chunk, so it should stay inside the budget. If it does not, move `OrderEmailsChoice` into its own lazy file.

## 8. Optional cleanup: one query for "who may"

`ring()` in `order-confirmed.handler.ts` writes out the long join of memberships, roles and permissions by hand. Its
twin, `membersWhoMay(tx, permission)` in `apps/api/src/notifications/recipients.ts`, was written in step 28a for the
same job, and its comment says "new handlers use this one". You may replace the query in `ring()` with:

```ts
      const recipients = await membersWhoMay(tx, 'storefront.order.read');
```

and drop the imports it then no longer needs (`membershipRoles`, `memberships`, `permissions`, `rolePermissions`,
`roles`, `or`, `isNull`, if nothing else in the file uses them). The answer is the same (`{ userId }[]`, distinct
users), so the loop does not change. It is not required for this step. If you do it, the bell test in
`shop-orders.int.spec.ts` proves nothing changed.

## 9. What breaks, and what must change with it

| Change | What it touches |
|---|---|
| `notify()` returns `boolean` | Every caller ignores the value; no change needed. |
| New `OutboxEventType` | `outboxPayloadSchemas`, `QUEUE_OF` and `HandlerMap` stop type-checking until each names it. That is the guard. |
| New column on `memberships` | Old code is unaffected (default `true`). The console's view `platform_person_workspaces` and the function `platform_workspace_usage()` don't read it. |
| New route group | `routes.ts` (interface and value). `pnpm gen:openapi` writes `openapi.json`, and CI's `test:openapi` fails until you commit it. |
| New Shop orders words | `en.ts` and `bn.ts`, and the email's footer if you change the label. |

## 10. Sub-step 37.6: checks

Run here (rule 8):

- `pnpm typecheck` (or each package's), the unit tests, `pnpm format` (no `warn` line).
- The step's own tests: `shop-order-email.spec.ts`, the two integration files of § 6.3, and the Playwright file of
  § 7.5.
- `pnpm test:bundle-size`, `pnpm gen:openapi` then `pnpm test:openapi`, and the boundaries check.
- `pnpm db:migrate` on the dev database (migration `0120`).

Leave to CI: lint, the full integration and tenant-leak suites, every e2e suite and the build.

Break it on purpose (each must make a test fail, then put it back):

1. In `ring()`, change `rang ||= added` to `rang = true` (always emit). Then run the job twice by hand: in the test
   database, copy the `storefront.order_confirmed` row of an order in `outbox_events` back to `pending` (or call the
   handler twice in a quick script). Two emails arrive. With `||= added`, one.
2. In the handler, drop `eq(memberships.shopOrderEmails, true)`. The second integration test fails.
3. In the template, add `${input.zone}` → the shopper's phone (pass it in). The first integration test fails on
   `not.toContain(phone)`.
4. In the contract, change the `PUT`'s permission to `storefront.order.manage`. Nothing fails for the owner; that
   is expected (the owner holds every key). Put it back: M2 needs `.read`.

## 11. Deploy

1. Production: move Resend to a paid plan first (§ 1, "Before production").
2. Push to `dev`. The demo gets migration `0120` on deploy. Place an order on the demo shop and check the demo's
   Mailpit (`demo-mail.omnivosoft.com`): one email to each owner and order reader.
3. Merge into `main`. The migration runs on production with the old API still running, which § 5.1 says is safe.
4. Tell the shop owners: the emails start with the next order, and each person can untick the box on the Shop orders
   page.

## 12. What to update in the docs when this is built

- `CLAUDE.md`: a short section "New shop order emails (step 37)": who gets them (M1), the per-member column and its
  routes (M2), the event `storefront.order_email` on the `email` queue, sent only when `notify()` added a bell row,
  and the Resend limit.
- `CLAUDE.md`, App UI design system: under "Shop orders (`/storefront/orders`)", one sentence: under the search row,
  the checkbox "Email me when a new order comes in" with its 13px `ink-3` hint.
- This guide's status line, and a § 13 "What was built differently" if anything was.

## 13. What this step does not do

- **No daily summary** (M3). If a shop asks for one, it is a second value of the same choice (`each | daily | off`)
  and a scheduled job like `subscriptions.reminders`.
- **No email to the shopper.** The shopper gets the SMS and the tracking link (step 27). A shopper's account email is
  step 35a's sign-in code only.
- **No SMS or push to the team.** An SMS needs the shop's own provider (step 34b). A push to the installed app is a
  larger step (the service worker's push, keys per device).
- **No email for other order events** (a payment, a failed booking, a parcel that came back). Those keep the bell.
  Each can get its own email later with the same pattern: emit when `notify()` added a row.

## 14. What was built differently

- **The template's payment words** went into `Words` (§ 5.6). The first version read `COPY.en.payment` inside `COPY`,
  which fails the type check (TS7022, `COPY` becomes `any`).
- **`notFound('Membership')`**: `notFound()` takes the name of what was not found. The first version called it with
  no argument.
- **The migration** has a two-line comment on top, like the other migrations.

## 15. Checks that ran (2026-12-20)

Ran here, all green:

| Check | Result |
|---|---|
| `@omnivo/contracts` typecheck, unit tests (943), build | passed |
| `@omnivo/db` typecheck and build | passed |
| `@omnivo/api` typecheck | passed |
| `@omnivo/app` typecheck (app, scripts, e2e, sw) | passed |
| `src/mail/shop-order-email.spec.ts` | 4 passed |
| `shop-orders.int.spec.ts` (with the 3 new cases) | 26 passed |
| `storefront-orders.int.spec.ts`, `cod-check.int.spec.ts`, `notifications.int.spec.ts` (`notify()` changed) | 33 passed |
| Playwright `storefront-order-emails.e2e.ts`, desktop and phone | 2 passed |
| Playwright `storefront-orders.e2e.ts` and `storefront-cod-check.e2e.ts` (the page changed) | 28 passed |
| `gen-openapi.ts --check` | up to date and valid |
| Prettier on every changed file | clean |
| `pnpm --filter @omnivo/app build && pnpm test:bundle-size` (run by the owner) | passed |
| `pnpm db:migrate` on the dev database, migration `0120` (run by the owner) | done |
| Break it 2 (drop the `shopOrderEmails` filter in the handler) | the opt-out test failed, as it should; put back |

Not run here:

- **ESLint**: started, then stopped after 20 minutes, because the Mac ran out of room (swap 10.6 of 11 GB used,
  1.6 GB of disk free, with another project's type check running). Left to CI.
- **Break its 1, 3 and 4**: not run.
- The full suites (integration, tenant leak, every e2e, build): left to CI (rule 8).
