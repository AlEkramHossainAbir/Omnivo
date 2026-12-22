# Step 39: Steadfast phone check on a shop order

Status: agreed and built 2026-12-21. What changed while building is in § 11.

## 1. What this step does

A shop member opens a Cash on Delivery order and wants to know: does this phone number usually take its parcels,
or does it often refuse them? Steadfast knows this, because it delivers for many shops. Its merchant panel has a
"Fraud check" page: type a phone number, see how many parcels that number received and how many it cancelled.

This step brings that number onto the ERP's shop order page. One button, "Check with Steadfast", asks Steadfast and
shows the answer under the shopper's phone:

> Steadfast: 12 parcels · 10 delivered · 2 cancelled · 83% delivered

It is information for the person who calls or packs. It never stops, cancels or changes an order by itself.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| P1 | **Steadfast only, read from its merchant panel** (owner, 2026-12-21). | Steadfast has no API for this. The booking API (`portal.packzy.com/api/v1`) has no such route. The panel page is the only source. Sunan Mart and nirvorshop both use Steadfast. |
| P2 | **Only on a button press** (owner, 2026-12-21). Never by itself when an order comes in. | Each check is a full sign-in to the panel. Doing that for every order looks like a bot to Steadfast and puts the shop's Steadfast account at risk. |
| P3 | **The panel sign-in (email and password) is saved on the courier account**, sealed with `CREDENTIALS_KEY` in its own box, beside the API keys. Optional. | The panel needs the merchant's own sign-in, not the API keys. One box per secret, so a change to one never touches the other. |
| P4 | **The check runs inside the request**, like "Test connection", with a time limit. No queue. | "Test connection" already calls the courier inside a request (`CourierAccountsService.test`). A queue would add a job, a status and polling for a 2 to 5 second call. |
| P5 | **The answer is kept 24 hours** in Redis, per workspace and phone. The page shows the kept answer without asking Steadfast again. "Check again" asks again. | Fewer sign-ins. The kept answer also shows to everyone who opens the order. |
| P6 | **At most 30 checks an hour per workspace.** | A safety limit, so a stuck script or a member clicking fast never signs in to Steadfast 200 times. |
| P7 | **Reading the kept answer needs `storefront.order.read`. Running a check needs `storefront.order.manage`.** | The same split as the rest of the order page: people who move orders may call outside services. |
| P8 | **Never a plan gate of its own.** The route is under the shop, which the plan already gates. | It starts no work and makes no rows that the plan counts. |
| P9 | **No phone number and no password in any log.** The audit row says a check ran, never the numbers. | The phone is the shopper's personal data. The password opens the merchant's whole Steadfast account, payouts too. |

### What is not built

- Pathao, RedX or any other courier.
- A check that runs when an order comes in, a risk pill in the order list, or a COD check that changes by the risk.
- Data shared between workspaces. One shop never sees what another shop's orders did (tenant isolation).

### Open point: the panel has never been called

The panel's pages below come from an open-source package that reads them
([courier-fraud-checker-bd](https://packagist.org/packages/shahariar-ahmad/courier-fraud-checker-bd)), not from
Steadfast. Before the demo, sign in with a real Steadfast merchant account and check each step: the login form's
field names, what a wrong password answers, and the JSON of the check. If anything differs, change only
`steadfast-panel.ts`.

## 3. How the Steadfast panel is read

Four HTTP calls, all on `https://steadfast.com.bd`:

1. `GET /login`. The answer is the login page's HTML. It has a hidden `<input name="_token" value="…">` (Laravel's
   CSRF token, a value that proves the form came from this page) and sets cookies (the session).
2. `POST /login` as a form (`application/x-www-form-urlencoded`) with `_token`, `email` and `password`, plus the
   cookies. Do not follow redirects (`redirect: 'manual'`). A good sign-in answers `302` to the dashboard. A wrong
   password answers `302` back to `/login`. The answer sets new cookies: keep them.
3. `GET /user/frauds/check/<phone>` with the cookies and `accept: application/json`. The JSON has
   `total_delivered` and `total_cancelled`. The total is their sum.
4. `POST /logout` with the cookies and the header `X-XSRF-TOKEN` (the value of the `XSRF-TOKEN` cookie,
   URL-decoded). This ends the session. If it fails, nothing breaks: the session ends by itself later.

The phone goes in Steadfast's own form, 11 digits starting with `01` (`01786120356`). An order's phone is already
stored that way.

## 4. Data and migration

### 4.1 `packages/db/src/schema/storefront-shipping.ts`

Add two columns to `courierAccounts`, after `keyVersion`:

```ts
    // Step 39 (P3): the Steadfast merchant panel's sign-in, sealed with CREDENTIALS_KEY in its own
    // box ({"email":"…","password":"…"}). NULL: no panel sign-in, so the phone check is off for this
    // account. Optional, and only on an API account
    panelSealed: bytea('panel_sealed'),
    panelKeyVersion: smallint('panel_key_version'),
```

Why two columns, not a third field inside `keys_sealed`: the API keys are required and the panel sign-in is
optional. If they shared one box, saving only the password would need the API keys to be opened and sealed again,
and a server without the old key could lose them. Two boxes change apart.

Add one check to the table's list:

```ts
    // Step 39: both or neither, only on an API account, and a box of a sane size (an email and a
    // password of up to 200 characters each, as JSON, fit in 512 bytes)
    check(
      'courier_accounts_panel_check',
      sql`num_nonnulls(${table.panelSealed}, ${table.panelKeyVersion}) = 0
        OR (${table.provider} <> 'manual'
          AND num_nonnulls(${table.panelSealed}, ${table.panelKeyVersion}) = 2
          AND octet_length(${table.panelSealed}) BETWEEN ${sql.raw(String(SEALED_MIN_BYTES))} AND ${sql.raw(String(SEALED_MAX_BYTES))}
          AND ${table.panelKeyVersion} >= 1)`,
    ),
```

Why a check of its own and not a change to the existing provider check: the old check (`… WHEN 'manual' THEN
num_nonnulls(…) = 0`) does not name the new columns. Changing it means dropping and making it again, which takes a
lock and reads every row. A new check only adds a rule. The old API never writes the new columns, so it passes the
check while the migration runs.

### 4.2 Migration `packages/db/migrations/0122_courier-panel-login.sql`

Run `pnpm --filter @omnivo/db generate`, then read the SQL. It should be only:

```sql
-- Step 39 (P3): the Steadfast panel's sign-in on a courier account, sealed. Additive: the old code
-- never names the columns, and NULL passes the check.
ALTER TABLE "courier_accounts" ADD COLUMN "panel_sealed" bytea;
ALTER TABLE "courier_accounts" ADD COLUMN "panel_key_version" smallint;
ALTER TABLE "courier_accounts" ADD CONSTRAINT "courier_accounts_panel_check" CHECK (…);
```

No grant is needed: `omnivo_app` already has the table, and the shop's roles never read it.

No table keeps the answers. They live in Redis (P5), because they are a copy of Steadfast's numbers with a short
life, not a record of ours.

## 5. Contracts

### 5.1 `packages/contracts/src/shipping.ts`

In `courierAccountSchema`, after `hasWebhookToken`:

```ts
  // Step 39: whether a Steadfast panel sign-in is saved. The email and the password are never
  // answered, like the API keys
  hasPanelLogin: z.boolean(),
```

In the Steadfast branch of the create and update input schemas, two optional fields:

```ts
    // Step 39 (P3): the merchant panel's sign-in, for the phone check. Both or neither. On an
    // update, both empty keeps what is saved; panelRemove clears it
    panelEmail: z.string().trim().max(200).default(''),
    panelPassword: z.string().max(200).default(''),
    panelRemove: z.boolean().default(false),
```

Then a `superRefine` on the union (see § 11): if exactly one of `panelEmail` and `panelPassword` is filled, add the error
code `courier_panel_login_half` on the empty one. Why a separate `panelRemove` and not "both empty removes it":
the form starts these boxes empty (write-only, like the store password), so an empty box must mean "keep", or
every save would wipe the sign-in. Why no email format check: Steadfast's panel may accept a phone number as the
sign-in name. Only Steadfast knows. A wrong value shows up as `login_failed`.

### 5.2 New file `packages/contracts/src/storefront-courier-history.ts`

Its own file, so the order page's first load does not grow (the same reason as `storefront-bulk.ts`).

```ts
import { z } from 'zod';

import { defineRoute } from './define-route.js';
import { idParamsSchema } from './common.js';

// Step 39: what Steadfast's panel says about a phone. Only the numbers: the panel's other words
// (other shops' notes) are never kept or shown
export const courierHistorySchema = z.object({
  delivered: z.number().int().min(0),
  cancelled: z.number().int().min(0),
  total: z.number().int().min(0),
});

// - history: the numbers, with when they were read
// - none: nothing kept for this phone yet (the page shows the button)
// - unavailable: no active Steadfast account with a panel sign-in (the page says where to add one)
export const courierHistoryAnswerSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('history'),
    courier: z.literal('steadfast'),
    history: courierHistorySchema,
    checkedAt: z.iso.datetime(),
  }),
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('unavailable') }),
]);
export type CourierHistoryAnswer = z.infer<typeof courierHistoryAnswerSchema>;

export const courierHistoryRoutes = {
  // Reads only what is kept. Never calls Steadfast, so opening an order costs nothing
  getCourierHistory: defineRoute({
    method: 'GET',
    path: '/storefront/orders/:id/courier-history',
    summary: "What Steadfast said about this order's phone, if it was asked in the last 24 hours",
    auth: 'bearer',
    permission: 'storefront.order.read',
    status: 200,
    params: idParamsSchema,
    response: courierHistoryAnswerSchema,
  }),
  // Asks Steadfast now (P4) and keeps the answer 24 hours (P5)
  checkCourierHistory: defineRoute({
    method: 'POST',
    path: '/storefront/orders/:id/courier-history',
    summary: "Ask Steadfast's panel about this order's phone",
    auth: 'bearer',
    permission: 'storefront.order.manage',
    status: 200,
    params: idParamsSchema,
    response: courierHistoryAnswerSchema,
  }),
};
```

Why the route names the order and not the phone: the API reads the phone from the order inside the workspace's
transaction. A route that took a phone would let a member look up any number in Bangladesh with the shop's
Steadfast account, and the audit log could not say why.

Why the POST answers the same shape as the GET: the page replaces its kept answer with the POST's answer, with no
second request.

Check your import paths against the real names in the package (`defineRoute`, `idParamsSchema`). Export the file
from the package's index, and register both routes where the other storefront routes are registered for the
OpenAPI document.

New error codes in `ERROR_CODES` (and their text in `errors.*` in `en.ts`, then `bn.ts`):

- `courier_panel_login_half`: "Type both the panel email and the password."
- `courier_panel_login_failed` (422): "Steadfast refused the panel sign-in. Check it in Shop couriers."
- `courier_panel_unreadable` (503): "Steadfast's panel answered in a way Omnivo can't read. Try again later."
- `courier_panel_unreachable` (503): "Steadfast did not answer. Try again in a minute."
- `courier_history_limit` (429): "Too many checks this hour. Try again later."

Why errors and not more `kind`s in the answer: the GET never meets them, and the page shows a failed POST like
every other failed action (the error text under the card). A union with error kinds would make every reader handle
them.

### 5.3 `packages/contracts/src/gating.ts`

The POST starts no work the plan counts (P8). Run `pnpm --filter @omnivo/contracts test gating` after adding the
routes. If `gating.spec.ts` fails because it lists every POST, add `courierHistoryRoutes.checkCourierHistory` to its
`FINISHING` list with a comment: "reads an outside service, makes no rows". Do not put it in
`PLAN_GATED_ROUTES`. Read-only workspaces: a check writes nothing in the database, but it is a POST. If the
read-only test wants it named, add it to `READ_ONLY_ALLOWED_ROUTES`: a read-only shop still ships the orders it
has.

## 6. The API

### 6.1 New file `apps/api/src/shipping/phone-history.ts`

```ts
import type { CourierProblem } from './courier.js';

// Step 39: a courier's merchant panel, read with the merchant's own sign-in. Kept apart from
// CourierAdapter on purpose: that one is the courier's official API, this one reads a web page
// that may change any day. When the panel breaks, booking must not
export interface PanelLogin {
  email: string;
  password: string;
}

export type PhoneHistoryAnswer =
  | { kind: 'history'; delivered: number; cancelled: number }
  // The panel refused the email and password (or the login form changed so much that it looks
  // like a refusal)
  | { kind: 'login_failed' }
  // The panel answered, but not in a shape we know. Kept apart from 'problem' so the log says
  // "the page changed", not "Steadfast is down"
  | { kind: 'unreadable' }
  | { kind: 'problem'; problem: CourierProblem };

export interface PhoneHistoryReader {
  check(login: PanelLogin, phone: string): Promise<PhoneHistoryAnswer>;
}
```

Why `total` is not in the answer: the panel does not send it. The service adds the two numbers, so there is one
place that decides what "total" means.

### 6.2 New file `apps/api/src/shipping/steadfast-panel.ts`

```ts
import { Logger } from '@nestjs/common';
import { z } from 'zod';

import type { PanelLogin, PhoneHistoryAnswer, PhoneHistoryReader } from './phone-history.js';

const PANEL = 'https://steadfast.com.bd';
// Each call. Four calls in a row, so a check takes at most about 32 seconds; most take 2 to 5
const TIMEOUT_MS = 8_000;

// Only the two numbers. Anything else the page sends is ignored and never kept
const checkSchema = z.object({
  total_delivered: z.coerce.number().int().min(0),
  total_cancelled: z.coerce.number().int().min(0),
});

// A tiny cookie jar: name → value. Only what a session needs. No paths, no expiry: the jar lives
// for one check
class Jar {
  private readonly cookies = new Map<string, string>();

  take(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(';', 1)[0] ?? '';
      const at = pair.indexOf('=');
      if (at > 0) this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
  }

  header(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  get(name: string): string | null {
    return this.cookies.get(name) ?? null;
  }
}

export class SteadfastPanel implements PhoneHistoryReader {
  private readonly logger = new Logger(SteadfastPanel.name);

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async check(login: PanelLogin, phone: string): Promise<PhoneHistoryAnswer> {
    const jar = new Jar();
    try {
      // 1. The login page: its CSRF token and the first cookies
      const page = await this.send(jar, '/login', { method: 'GET' });
      const token = /name="_token"\s+value="([^"]+)"/.exec(await page.text())?.[1];
      if (token === undefined) return this.unreadable('no _token on the login page');

      // 2. Sign in. A 302 away from /login is a good sign-in
      const signIn = await this.send(jar, '/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ _token: token, email: login.email, password: login.password }),
      });
      const to = signIn.headers.get('location') ?? '';
      if (signIn.status !== 302 || to.endsWith('/login')) return { kind: 'login_failed' };

      // 3. The check
      const answer = await this.send(jar, `/user/frauds/check/${encodeURIComponent(phone)}`, {
        method: 'GET',
        headers: { accept: 'application/json' },
      });
      // A redirect here means the session was not taken: the same as a refused sign-in
      if (answer.status === 302 || answer.status === 401 || answer.status === 419) {
        return { kind: 'login_failed' };
      }
      if (answer.status >= 500) return { kind: 'problem', problem: 'unreachable' };
      const parsed = checkSchema.safeParse(await answer.json().catch(() => null));
      if (!parsed.success) return this.unreadable(`HTTP ${String(answer.status)}`);
      return {
        kind: 'history',
        delivered: parsed.data.total_delivered,
        cancelled: parsed.data.total_cancelled,
      };
    } catch (error) {
      this.logger.warn(
        `Steadfast's panel did not answer: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      return { kind: 'problem', problem: 'unreachable' };
    } finally {
      await this.signOut(jar);
    }
  }

  private send(jar: Jar, path: string, init: RequestInit): Promise<Response> {
    return this.fetchFn(`${PANEL}${path}`, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { ...init.headers, cookie: jar.header(), 'user-agent': 'Omnivo' },
    }).then((response) => {
      jar.take(response);
      return response;
    });
  }

  // Best effort: a session left open ends by itself. Never throws
  private async signOut(jar: Jar): Promise<void> {
    const xsrf = jar.get('XSRF-TOKEN');
    if (xsrf === null) return;
    try {
      await this.send(jar, '/logout', {
        method: 'POST',
        headers: { 'x-xsrf-token': decodeURIComponent(xsrf) },
      });
    } catch {
      // Nothing to do: the check's answer is already decided
    }
  }

  private unreadable(why: string): PhoneHistoryAnswer {
    // Says what changed, never the phone or the sign-in
    this.logger.warn(`Steadfast's panel is not readable: ${why}`);
    return { kind: 'unreadable' };
  }
}
```

Notes on the code:

- **`redirect: 'manual'` on every call.** Laravel answers a sign-in with a `302`. If `fetch` followed it, we would
  get the dashboard's HTML and never see where the redirect went, so we could not tell a good sign-in from a wrong
  password. It also keeps the cookies of every step in our jar: a followed redirect drops the `Set-Cookie` of the
  `302`.
- **The jar is a `Map`, not a library.** One check is four calls on one host. A full cookie library (paths,
  domains, expiry) adds a dependency for nothing here. `getSetCookie()` is in Node 20 and later, and returns each
  cookie on its own (the plain `get('set-cookie')` joins them with commas, which breaks cookie values that hold a
  date).
- **The token regex expects `name` before `value`.** That is Laravel's `@csrf` output. If Steadfast's page puts
  them the other way, the regex finds nothing and the check answers `unreadable`, which the log names. That is the
  right failure: loud, and booking is not touched.
- **`z.coerce.number()`.** PHP often sends numbers as strings (`"12"`). Coerce takes both. `.int().min(0)` refuses a
  negative number or `"N/A"`, which becomes `unreadable`, never a wrong number on screen.
- **`401` and `419` as a failed sign-in.** `419` is Laravel's "page expired" (a CSRF token it did not take).
- **The `finally` signs out** whatever happened, even after a failed parse, so no session is left open when one was
  made.
- **`user-agent: 'Omnivo'`.** Honest about who calls, and never a browser's name. Do not try to look like a browser.
- **Never logs the phone, the email or the password.** Only the step that failed.

### 6.3 New file `apps/api/src/shipping/fake-phone-history.ts`

For `COURIER_MODE=fake` (development, CI, the demo). Its answer is picked by the phone's last digits, like
`FakeCourier`:

```ts
import type { PanelLogin, PhoneHistoryAnswer, PhoneHistoryReader } from './phone-history.js';

// Step 39: the panel in fake mode. The phone's last three digits pick the answer, so a test (and
// the demo) can show every case:
//   …000  no parcels yet
//   …111  a risky phone: 2 delivered, 8 cancelled
//   …999  the panel refuses the sign-in
//   …998  the panel's page changed
//   else  a good phone: 18 delivered, 2 cancelled
export class FakePhoneHistory implements PhoneHistoryReader {
  check(_login: PanelLogin, phone: string): Promise<PhoneHistoryAnswer> {
    const end = phone.slice(-3);
    const answer: PhoneHistoryAnswer =
      end === '000'
        ? { kind: 'history', delivered: 0, cancelled: 0 }
        : end === '111'
          ? { kind: 'history', delivered: 2, cancelled: 8 }
          : end === '999'
            ? { kind: 'login_failed' }
            : end === '998'
              ? { kind: 'unreadable' }
              : { kind: 'history', delivered: 18, cancelled: 2 };
    return Promise.resolve(answer);
  }
}
```

### 6.4 `apps/api/src/shipping/create-couriers.ts`

Add beside `createCouriers()`:

```ts
// Step 39: the panel reader of this process, by COURIER_MODE, like the adapters. Fake mode never
// calls steadfast.com.bd, so CI and the demo never sign in anywhere
export function createPhoneHistory(config: ShippingConfig): PhoneHistoryReader {
  return config.mode === 'fake' ? new FakePhoneHistory() : new SteadfastPanel();
}
```

Then provide it as a new token `PHONE_HISTORY` where `COURIERS` is provided (in the API's `InfraModule`). The worker
does not need it: the check runs in the API (P4).

### 6.5 `apps/api/src/storefront/shipping/courier-keys.ts`

Add `sealPanel()` and `openPanel()` next to `sealKeys()` and `openKeys()`, with the same shape:

```ts
const panelSchema = z.object({ email: z.string().min(1), password: z.string().min(1) });

// Step 39 (P3): the panel's sign-in, in its own box. Its own seal context, so the API keys' box
// copied into this column (or the other way round) does not open
export function sealPanel(key: CredentialsKey, tenantId: string, login: PanelLogin) {
  const text = JSON.stringify({ email: login.email, password: login.password });
  return sealSecret(key, 'courier_accounts.panel', tenantId, text);
}
```

`openPanel()` is `openKeys()` with `panelSealed`, `panelKeyVersion`, the context `'courier_accounts.panel'` and
`panelSchema`. Why its own context string: the seal's context is part of what is checked when a box opens. With
the same context, someone who can write to the database could swap the two boxes, and the panel code would read
the API keys as a sign-in (or the other way round). A different context makes that a failed open.

### 6.6 `apps/api/src/storefront/shipping/courier-accounts.service.ts`

- **`create()`**: when the Steadfast input has both panel fields, seal them with `sealPanel()` and set
  `panelSealed` and `panelKeyVersion`.
- **`update()`**: `panelRemove` sets both columns to `null`. Else, both fields filled seals the new pair. Else (both
  empty) leave the columns out of the `set()`, so they keep their value. The audit row says
  `panelLogin: { from: null, to: 'changed' }` or `'removed'`, never the values, like the keys today.
- **`toAccount()`**: `hasPanelLogin: row.panelSealed !== null`.
- A manual account never takes panel fields: the input schema has no such fields for it, and the DB check refuses
  them anyway.

### 6.7 New file `apps/api/src/storefront/orders/courier-history.service.ts`

```ts
// Step 39: the Steadfast phone check of a shop order
@Injectable()
export class CourierHistoryService {
  private readonly logger = new Logger(CourierHistoryService.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(SHIPPING_CONFIG) private readonly shipping: ShippingConfig,
    @Inject(PHONE_HISTORY) private readonly panel: PhoneHistoryReader,
  ) {}

  // The kept answer, or 'none' / 'unavailable'. Never calls Steadfast
  async get(orderId: string): Promise<CourierHistoryAnswer> {
    const { phone, account } = await this.withTenant((tx) => this.read(tx, orderId));
    if (account === null) return { kind: 'unavailable' };
    const kept = await this.redis.get(this.keyOf(getTenantId(), phone));
    return kept === null ? { kind: 'none' } : this.parseKept(kept);
  }

  async check(orderId: string): Promise<CourierHistoryAnswer> {
    const tenantId = getTenantId();
    // 1. Read the order's phone and the account in a short transaction, then let it go: no row
    //    stays locked while Steadfast thinks (the same as CourierAccountsService.test)
    const { phone, account } = await this.withTenant((tx) => this.read(tx, orderId));
    if (account === null) return { kind: 'unavailable' };
    const login = openPanel(this.shipping.credentialsKey, account);
    if (login === null) throw courierPanelLoginFailed();

    // 2. The hourly limit (P6), counted before the call, so a failing panel counts too
    await this.countCheck(tenantId);

    // 3. Ask the panel
    const answer = await this.panel.check(login, phone);
    if (answer.kind === 'login_failed') throw courierPanelLoginFailed();
    if (answer.kind === 'unreadable') throw courierPanelUnreadable();
    if (answer.kind === 'problem') throw courierPanelUnreachable();

    // 4. Keep it 24 hours (P5), and write the audit row without the numbers (P9)
    const result: CourierHistoryAnswer = {
      kind: 'history',
      courier: 'steadfast',
      history: {
        delivered: answer.delivered,
        cancelled: answer.cancelled,
        total: answer.delivered + answer.cancelled,
      },
      checkedAt: new Date().toISOString(),
    };
    await this.redis.set(this.keyOf(tenantId, phone), JSON.stringify(result), 'EX', 24 * 60 * 60);
    await this.withTenant((tx) =>
      audit(tx, {
        action: 'storefront_order.courier_history_checked',
        entityType: 'storefront_order',
        entityId: orderId,
        changes: created({ courier: 'steadfast' }),
      }),
    );
    return result;
  }

  // The phone is hashed in the key, so a Redis dump does not list shoppers' phones
  private keyOf(tenantId: string, phone: string): string {
    const hash = createHash('sha256').update(phone).digest('hex');
    return `t:${tenantId}:courier-history:${hash}`;
  }
}
```

Notes on the code:

- **`read(tx, orderId)`** finds the order in this workspace (a 404 for another workspace's id, through RLS like
  every read) and picks the account: the default courier account if it is an active Steadfast account with a panel
  sign-in, else the oldest active Steadfast account with one, else `null`. Why the default first: it is the
  account the shop ships with, so Steadfast's numbers come from the sign-in the shop uses every day.
- **A paid online order** can be checked too. It is rarer to need it, but the route has no reason to refuse.
- **The panel sign-in that cannot be opened** (no `CREDENTIALS_KEY`, or a box sealed by another key) is the same
  answer as a refused sign-in: the member types it again in Shop couriers, which seals it with this server's key.
  `CourierAccountsService.test` does the same with the keys.
- **`countCheck()`** is `INCR t:<tenant>:courier-history-count:<hour>` with `EXPIRE 3600` on the first. Over 30 it
  throws `courier_history_limit` (429). Look at `shop-limits.ts` for the pattern used elsewhere.
- **The key holds the tenant.** Two shops with the same shopper never share an answer: each shop's check runs with
  its own Steadfast sign-in, and each keeps its own copy.
- **`parseKept()`** parses the kept JSON with `courierHistoryAnswerSchema`. A shape it can't read (an older deploy
  wrote it) answers `{ kind: 'none' }`, so the member just checks again. Never `JSON.parse(...) as CourierHistoryAnswer`.
- **The audit row** is written in its own short transaction after the call. If Steadfast fails, no audit row is
  written. That is fine: nothing was learned.

Add the two handlers to `storefront-orders.controller.ts` (or a small `courier-history.controller.ts` in the same
folder). Declare them **before** `getOrder` if the controller has routes that could catch
`/storefront/orders/:id/courier-history` (see the comment on `courierExport` in the contract).

## 7. The app

### 7.1 Courier account dialog

`apps/app/src/components/` (the courier account dialog's file): on a Steadfast account, under the two API key
boxes, a group "Steadfast panel sign-in (optional)":

- "Panel email" (`Mail01`) and "Panel password" (`LockKeyhole`). Both write-only, like Secret key: they start empty,
  with "Saved" as the placeholder once `hasPanelLogin` is true, `autocomplete="new-password"` on the password, and
  `autocomplete="off"` on the email so the browser does not fill in the member's own Omnivo email.
- The hint, in plain words: "Used only for the phone check on shop orders. Omnivo signs in to your Steadfast panel
  with it. Anyone with this password can use your whole Steadfast account, so use an account you trust Omnivo
  with."
- When saved, a "Remove the panel sign-in" text link that sets `panelRemove`.

### 7.2 The shop order page

`apps/app/src/routes/storefront-order.tsx`, in `ShopperCard`, inside the phone's `Fact`, under the
`phoneHistory` line. Put the new part in its own file (`apps/app/src/components/storefront-courier-history.tsx`)
and load it with `lazy()`, so the order page's chunk does not grow.

What it draws, by the GET's answer:

- **`unavailable`**: a 12px `ink-3` line: "Add a Steadfast panel sign-in in Shop couriers to check this phone.",
  "Shop couriers" a text link (only with `storefront.manage`; else the sentence alone).
- **`none`**: "Check with Steadfast" (secondary `sm`, `Search01`), only with `storefront.order.manage`.
- **`history`**: the line "Steadfast: 12 parcels · 10 delivered · 2 cancelled" (`tabular-nums`), then a pill:
  - `total` is 0: neutral "No Steadfast parcels yet" (`MinusSignCircle`).
  - delivered ÷ total is under 50%: `warn` "Often cancelled" (`Alert02`). Not `crit`: it is information, not a
    reason the order can't go on.
  - else: `good` "83% delivered" (`CheckmarkCircle02`).
  
  Then "Checked 2 hours ago" in 12px `ink-3` and a "Check again" text link (with `storefront.order.manage`).
- While the POST works: the button says "Checking…" and is disabled. A failed POST shows its error text under the
  line in `crit` with `Alert02`, like other failed actions.

Put the rule "under 50%" in one pure function in `apps/app/src/lib/storefront-orders.ts`
(`courierHistoryTone(history)` returning `'none' | 'warn' | 'good'`) with a unit test beside the existing ones, so
the number is in one place and easy to change.

Use TanStack Query: `useQuery` for the GET (key `['storefront-order', id, 'courier-history']`, no refetch every
minute: the answer only changes when someone presses the button). The POST's `onSuccess` writes its answer into the
same key with `setQueryData`.

Offline: the order page is online only already, so nothing new.

### 7.3 Words

`storefront.order.courierHistory.*` in `packages/i18n/src/locales/en.ts`, then `bn.ts`. Keep "Steadfast" in
English in the Bangla text. The new `errors.courier_panel_*` and `errors.courier_history_limit` as well.

### 7.4 The mock

`apps/app/src/mocks/`: handlers for both routes that use the fake's rule (the phone's last digits), so `dev:mock`
and the app's e2e test show every state.

## 8. Tests

| Where | What |
|---|---|
| `apps/api/src/shipping/steadfast-panel.spec.ts` (unit, `fetchFn` faked) | A good sign-in reads the numbers; a `302` to `/login` is `login_failed`; a page with no `_token` is `unreadable`; numbers as strings are read; `"N/A"` is `unreadable`; a timeout is `problem`; sign-out is called after every outcome that had a session; no log line holds the phone or the password. |
| `apps/api/src/storefront/orders/courier-history.int.spec.ts` | GET is `unavailable` with no panel sign-in, `none` before a check, `history` after. POST needs `storefront.order.manage`. A refused sign-in is 422. The 31st check in an hour is 429. The audit row holds no numbers and no phone. A manual account can't take panel fields (the DB check). |
| `…courier-history.tenant-leak.int.spec.ts` | Another workspace's order id is 404 on both routes, and one workspace never reads another's kept answer for the same phone. |
| `apps/api/src/storefront/shipping/couriers.int.spec.ts` (add cases) | Save, keep (empty boxes), change and remove the panel sign-in; `hasPanelLogin`; the API never answers the email or the password. |
| `apps/app/src/lib/storefront-orders.spec.ts` | `courierHistoryTone()` at 0 parcels, 49%, 50% and 100%. |
| `apps/app/e2e/storefront-courier-history.e2e.ts` | On the mock: the button, a good answer, a risky answer, a refused sign-in; the courier dialog's panel fields. |

## 9. Checks

Run here (rule 8): `pnpm typecheck`, the unit tests, `pnpm format`, the new specs above by name, `pnpm db:migrate`
on the dev database, bundle size (the order page's chunk must not grow: the part is lazy), OpenAPI and boundaries.

Break it on purpose:

1. Change the `_token` regex to a wrong name. A check must answer 503 `courier_panel_unreadable`, the log must say
   "no _token on the login page", and booking a parcel must still work.
2. Save a wrong panel password. The page must say Steadfast refused the sign-in and point to Shop couriers.
3. `grep` the API's log after a test run for a test phone number and a test password. Both must be absent.

Left to CI: lint, the full integration suite, tenant leak, every e2e suite, build.

## 10. After it is built

- Run the open point in § 2 with a real Steadfast merchant account on the demo first.
- Add a short "Steadfast phone check (step 39)" section to `CLAUDE.md` with what is here in one paragraph, and the
  pill and the courier dialog's fields to the design system's lists.

## 11. What was built differently

- **The pair check is on the union, not on the Steadfast branch.** A Zod 4 object with a refinement can't be
  extended, and the update's branch extends the create's. `panelPairCheck()` in `shipping.ts` runs on both unions
  and skips a manual account.
- **503, not 502, for a panel that can't be read or did not answer.** The API's `ErrorStatus` has no 502, and 503
  ("try again later") says the same to the page.
- **`gating.spec.ts` needed no change.** It passed with the new POST in neither list.
- **A save that types only the panel sign-in never opens the keys' box.** Before, any save with a typed secret
  opened the saved keys to compare them. Now the keys' branch runs only when a key box was typed, so a server that
  can't open old keys still saves a new panel sign-in.
- **The mock** has the same fake rule in `apps/app/src/mocks/courier-history-data.ts`, and the seed's default
  account (Steadfast Dhaka) has a panel sign-in, so the check works in `dev:mock`.
- **No tenant-leak spec of its own.** `courier-history.int.spec.ts` checks that another workspace gets 404 on both
  routes, and the Redis key holds the workspace's id.
- **The app e2e test is smaller than § 8 says** (added 2026-12-22). It covers the button and a good answer, the kept
  answer on the next visit and "Check again", the panel fields in the courier dialog (remove a saved sign-in, then
  the error when only one box is filled), the line with its link when no account has a sign-in, and no button for
  someone who only reads orders. It does not cover a risky answer or a refused sign-in: no order in the mock has a
  phone that ends in 111 or 999. The unit test `courierHistoryTone()` covers the pill rule, and the API's
  integration spec covers both answers.

### Checks run here (2026-12-21)

- Type check: contracts, API and app. Passed.
- Unit tests: contracts (943), API (406), app (328), i18n (21). Passed.
- The step's own integration specs: `courier-history.int.spec.ts` (9), and the changed `couriers.int.spec.ts`
  with its tenant-leak spec (36). Passed.
- `pnpm db:migrate` on the dev database: `0122` applied.
- The app e2e test `storefront-courier-history.e2e.ts` (2026-12-22): 3 tests, on desktop and phone. They passed 3
  times in a row (18 runs). In the first run, 3 tests failed when the browser closed while many workers ran at once
  ("session closed"). The same tests then passed.
- `pnpm format`: every changed file passes. The only warnings are old browser snapshots in `.playwright-mcp/`,
  which git does not track.
- OpenAPI: `openapi.json` regenerated, then checked. Boundaries: no violations. Bundle size: within budget (the
  order page's route chunk is 150.4 KB of 170 KB; the new part is its own lazy chunk).

Left to CI: lint, the full integration suite, tenant leak, every e2e suite, build.

Not run yet: the "break it on purpose" checks in § 9, and the open point in § 2 (a real Steadfast merchant account).

