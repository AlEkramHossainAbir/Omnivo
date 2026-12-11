# Step 31a: People in the Admin console

This step gives the Omnivo team a way to help a person who is stuck, without SQL on the server. A super admin finds
any person by email or name, sees their workspaces, sends the email confirmation link again, marks the email as
confirmed by hand, and turns an account off (and on again).

Why now: on 2026-12-08 Sunan Mart's owner signed up, did not open the email link in time, and could not get in. The
only fix was SQL on the server. The same day a fake account (`xyz@gmail.com`) and its workspace were removed with SQL
too. The Pending work item "Staff manage people's accounts" in `CLAUDE.md` asks for this screen.

Ideas taken from the Dental project (Chamber, [docs/ideas-from-dental.en.md](ideas-from-dental.en.md) § 3 and § 7):
every action needs a reason, every action is one transaction with its audit row, a dialog says in one sentence what
will happen, and staff never sign in as someone else.

## 31a.0 Decisions (agreed 2026-12-11)

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **Super admin only.** Two new staff keys, `platform.accounts.read` and `platform.accounts.manage`, both given only to `super_admin`. Support, Finance and the catalog manager see no People link and get 403 from the routes.                                                                                                                                                                                                              |
| P2  | **No email** to the person when their account is turned off or on.                                                                                                                                                                                                                                                                                                                                                                     |
| P3  | **A turned-off account sees a message at sign-in:** 403 `account_disabled`, "This account is turned off, so it can't sign in. If you think this is a mistake, contact the Omnivo team." It is said only after the password is right, so a stranger can't use the sign-in page to learn which addresses are turned off.                                                                                                                    |
| P4  | **Turning off ends every sign-in at once:** every `sessions` row of the person is deleted, and their refresh tokens go with it (`ON DELETE CASCADE`). An access token already given out works for its last minutes (at most 15), like after a password reset (step 30, H2). Devices are **not** revoked (see P5).                                                                                                                         |
| P5  | **The console never acts inside a workspace.** Revoking a device is a workspace's own act (its audit log, its `revoked_by`, its POS shift). A workspace owner who wants a fired employee's laptop cleared revokes it on Devices, as today. A device opened offline with its PIN stays open until it is online again, then its refresh fails and it signs out (the same as step 30's H7).                                                    |
| P6  | **Nothing is deleted.** Turning off sets `users.disabled_at`; turning on clears it. The person signs in again with their password. Memberships, devices and data stay as they were.                                                                                                                                                                                                                                                    |
| P7  | **Never on a member of the Omnivo team** (`platform_staff`). The API refuses it (409 `console_person_is_staff`) and a trigger refuses it in the database too. Staff are managed on the Team page and with the `staff` command.                                                                                                                                                                                                           |
| P8  | **Every change needs a reason** (10 to 500 characters, the same rule as "More days"), except "Send the link again", which is harmless and the same as the person's own button. Every action is written with `platformAudit()`, entity type `user`, with the workspace when the action belongs to one (the confirmation link's workspace).                                                                                                 |
| P9  | **Marking the email confirmed by hand does what the link does:** the address is confirmed, the link stops working, and `workspace.created` is emitted (the welcome email and the first setup jobs), exactly once. Nothing is written in the workspace's own audit log: a staff change never lands there (`CLAUDE.md`, "Audit with `platformAudit()`").                                                                                     |
| P10 | **"Send the link again" uses the person's own limits** (`VerificationLimits`: one a minute, a few an hour). Over the limit is 429 `console_link_limit`, so a double click never sends two emails.                                                                                                                                                                                                                                         |
| P11 | **A new column `users.last_signed_in_at`**, written at every sign-in (password, email link, invitation). Accounts that have not signed in since the deploy show "Not known yet". Step 31b's three-month job (Pending work) uses the same column.                                                                                                                                                                                         |
| P12 | **What the console shows of a person:** name, email, whether it is confirmed, whether it is turned off (by whom and when), when they joined Omnivo and last signed in, how many sign-ins are open, and per workspace: its name and address, owner or member, when they joined, how many devices are active and when one last synced. Never their roles' names, permissions, phone, or anything inside a workspace.                  |
| P13 | **The last owner may be turned off.** The dialog names every workspace that would have no owner who can sign in, so the super admin knows before they confirm.                                                                                                                                                                                                                                                                        |
| P14 | **Deleting a person is not in 31a.** Removing a fake account means removing the workspace it made, which is a workspace deletion. It shares one delete function with "Delete unused workspaces after 3 months", so both come together in step 31b. Until then a fake account can be turned off, so it does no harm.                                                                                                                     |
| P15 | Two people acting on one person at once: the person row's `version` decides. The second gets 409 `version_conflict` and sees the new state.                                                                                                                                                                                                                                                                                            |

Words: in code it is `disabled` (`users.disabled_at`, `account_disabled`, the routes `/disable` and `/enable`), because
the Pending work item and the database already use that word. On screen it is "turned off" and "turned on", which
reads more plainly.

## The parts

| Part  | What                                                                                       |
| ----- | ------------------------------------------------------------------------------------------ |
| 31a.1 | Contracts: the staff keys, the routes, the schemas, the error codes, the audit actions      |
| 31a.2 | Database: three columns on `users` (migration `0112`) and the console's rules (`0113`)       |
| 31a.3 | API: the sign-in rules, the shared link functions, the People service and its routes        |
| 31a.4 | API tests                                                                                   |
| 31a.5 | The console's screens, the mock API and the browser tests; the app's sign-in message        |
| 31a.6 | Checks, and the notes in `CLAUDE.md`                                                        |

<!-- PART 31a.1 -->

## 31a.1 The contracts

Nothing visible changes in this part. One check fails until 31a.3: the API's `src/contract.spec.ts` asks every route
in the contracts for a handler.

### The staff keys

`packages/contracts/src/platform.ts`, at the end of `STAFF_PERMISSIONS`:

```ts
  // Step 31a (P1): People. Find any person by email or name and see their workspaces (read); send
  // the confirmation link again, mark the email confirmed, turn an account off and on (manage).
  // Super admins only: these act on every workspace the person is in at once
  'platform.accounts.read',
  'platform.accounts.manage',
```

And in `STAFF_ROLE_PERMISSIONS.super_admin`, after `'platform.designs.manage'`:

```ts
    'platform.accounts.read',
    'platform.accounts.manage',
```

Why two keys and not one: a later step may give Support the read key (to look a person up on the phone) without the
power to turn accounts off. Today both keys sit on the same role, but the routes already ask for the right one, so
that later change is one line here and no change in the API.

`satisfies Record<StaffRole, readonly StaffPermission[]>` keeps this safe: a typo in a key fails the type check.

### The audit actions

Same file, at the end of `PLATFORM_AUDIT_ACTIONS`:

```ts
  // Step 31a: People. The reason is in the changes (P8). 'user.link_sent' has none: it is the
  // person's own "Send the link again", pressed for them
  'user.link_sent',
  'user.email_confirmed',
  'user.disabled',
  'user.enabled',
```

And `'user'` at the end of `PLATFORM_AUDIT_ENTITY_TYPES`, with a comment: `// 'user' (31a): the entity id is the
person's user id`.

Why `user` and not `staff`: `staff` already means a member of the Omnivo team, and these rows are about people who are
not on it (P7). The audit page's filter uses the entity type, so the two must not mix.

`apps/admin/src/lib/audit.ts` maps every action to a word with `satisfies Record<PlatformAuditAction, …>`, so the
console's type check fails until 31a.5 adds the four words. That is wanted: an action the audit page can't name is a
bug.

### The error codes

`packages/contracts/src/errors.ts`, in `ERROR_CODES`: `account_disabled` next to `email_not_verified` (it is a sign-in
answer), and the console's codes after `console_design_in_use`:

```ts
  // Step 31a
  'console_person_is_staff',
  'console_person_disabled',
  'console_email_confirmed',
  'console_no_email_link',
  'console_link_limit',
```

| Code                      | Status | When                                                                                          |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------- |
| `account_disabled`        | 403    | The sign-in, after the right password, or accepting an invitation with an existing account    |
| `console_person_is_staff` | 409    | Any of the four actions on someone in `platform_staff` (P7)                                   |
| `console_person_disabled` | 409    | Send the link or mark confirmed on a turned-off account: turn it on first                     |
| `console_email_confirmed` | 409    | Send the link or mark confirmed when the email is confirmed already                           |
| `console_no_email_link`   | 409    | Send the link for someone who has no confirmation link (they joined by an invitation)          |
| `console_link_limit`      | 429    | Send the link over the person's limits (P10)                                                  |

409 and not 400 for the state refusals, as in step 24d: the request is well formed, but the person is not in the state
it needs. The page hides the buttons that would get these answers, so a person sees them only in a race.

### The schemas and routes

A new file, `packages/contracts/src/console-people.ts`. Its own file, like `storefront-design-choice.ts`: only the
console and the API read it, and `console.ts` is already 940 lines.

```ts
import { z } from 'zod';

import { CONSOLE_REASON_MAX, CONSOLE_REASON_MIN } from './console.js';
import { errorCode } from './errors.js';
import { versionSchema } from './fields.js';
import { defineRoute } from './http.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { platformAuditPageSchema } from './staff.js';

// Step 31a: the Admin console's People page. Every person with an Omnivo account, for the super
// admins (P1). What it shows of a person is P12's list, nothing from inside a workspace.

// The list's filter. No value = everyone
export const CONSOLE_PERSON_FILTERS = ['unconfirmed', 'disabled'] as const;
export type ConsolePersonFilter = (typeof CONSOLE_PERSON_FILTERS)[number];

export const consolePersonQuerySchema = pageQuerySchema.extend({
  // An email or a name, or a part of one. 64 like the payments' search: longer is never a real
  // address part, and the database's ILIKE gets nothing long to chew on
  search: z.string().trim().max(64).optional(),
  filter: z.enum(CONSOLE_PERSON_FILTERS).optional(),
});
export type ConsolePersonQuery = z.output<typeof consolePersonQuerySchema>;

export const consolePersonRowSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  emailConfirmed: z.boolean(),
  disabledAt: z.iso.datetime().nullable(),
  // On the Omnivo team: the page shows a pill and offers no action (P7)
  isStaff: z.boolean(),
  // Workspaces not deleted that the person is a member of now
  workspaceCount: z.number().int().min(0),
  // NULL = not signed in since 31a was deployed (P11)
  lastSignedInAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ConsolePersonRow = z.output<typeof consolePersonRowSchema>;

export const consolePersonPageSchema = pageOf(consolePersonRowSchema);
export type ConsolePersonPage = z.output<typeof consolePersonPageSchema>;

export const consolePersonWorkspaceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  subdomain: z.string(),
  owner: z.boolean(),
  // The person is the workspace's one owner: turning them off leaves it with no owner who can
  // sign in (P13)
  onlyOwner: z.boolean(),
  joinedAt: z.iso.datetime(),
  activeDevices: z.number().int().min(0),
  lastSyncAt: z.iso.datetime().nullable(),
});
export type ConsolePersonWorkspace = z.output<typeof consolePersonWorkspaceSchema>;

export const consolePersonSchema = consolePersonRowSchema.extend({
  // users.version: every action sends it back (P15)
  version: versionSchema,
  disabledBy: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
  // Sessions that have not ended. A tab, a phone, a POS: each sign-in is one
  openSignIns: z.number().int().min(0),
  // The confirmation link of the person who signed up. NULL for someone who joined by an
  // invitation: the invitation proved the address, and there is no link to send
  emailLink: z
    .object({
      workspaceId: z.uuid(),
      // NULL while the worker has not sent it yet
      sentAt: z.iso.datetime().nullable(),
      expiresAt: z.iso.datetime(),
      confirmedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  workspaces: z.array(consolePersonWorkspaceSchema),
});
export type ConsolePerson = z.output<typeof consolePersonSchema>;

// Mark confirmed, turn off, turn on (P8)
export const consolePersonActionInputSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(CONSOLE_REASON_MIN, errorCode('console_reason_short'))
    .max(CONSOLE_REASON_MAX),
  version: versionSchema,
});
export type ConsolePersonActionInput = z.output<typeof consolePersonActionInputSchema>;
export type ConsolePersonActionFormValues = z.input<typeof consolePersonActionInputSchema>;

// Send the link again: no reason (P8), only the version the page read
export const consolePersonVersionInputSchema = z.object({ version: versionSchema });

const personParamsSchema = z.object({ userId: z.uuid() });

// Every action answers the person again, read after the commit, like 24d's extend routes, so the
// page shows the new state with no second request
export const consolePeopleRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/admin/people',
    summary: 'Every person with an Omnivo account, newest first',
    auth: 'staff',
    staffPermission: 'platform.accounts.read',
    status: 200,
    query: consolePersonQuerySchema,
    response: consolePersonPageSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/admin/people/:userId',
    summary: 'One person: their email, their sign-ins and their workspaces',
    auth: 'staff',
    staffPermission: 'platform.accounts.read',
    status: 200,
    params: personParamsSchema,
    response: consolePersonSchema,
  }),
  history: defineRoute({
    method: 'GET',
    path: '/admin/people/:userId/history',
    summary: 'What the Omnivo team did to one person, newest first',
    auth: 'staff',
    staffPermission: 'platform.accounts.read',
    status: 200,
    params: personParamsSchema,
    query: pageQuerySchema,
    response: platformAuditPageSchema,
  }),
  sendLink: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/send-link',
    summary: 'Send the email confirmation link again',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonVersionInputSchema,
    response: consolePersonSchema,
  }),
  confirmEmail: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/confirm-email',
    summary: "Mark the person's email as confirmed, with a reason",
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonActionInputSchema,
    response: consolePersonSchema,
  }),
  disable: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/disable',
    summary: 'Turn an account off: no sign-in, every sign-in ends',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonActionInputSchema,
    response: consolePersonSchema,
  }),
  enable: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/enable',
    summary: 'Turn an account on again',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    body: consolePersonActionInputSchema,
    response: consolePersonSchema,
  }),
};
```

Notes on the file:

- **`emailConfirmed`, not `emailVerified`.** The screen says "confirmed", like the app's "Confirm your email". The
  database column keeps its Better Auth name; the service maps it.
- **The reason schema is copied from `extendDaysInputSchema`, not shared.** `CONSOLE_REASON_MIN` and `_MAX` are
  shared, so the rule is one rule. The `.trim()` comes before `.min()`: ten spaces are not a reason.
- **`version` on "Send the link"** although sending changes no column: it stops a link going to someone whose page
  is out of date (confirmed in another tab a moment ago). The service checks the state too; the version makes the
  answer `version_conflict`, which the page knows how to show (a reload), instead of a surprise.
- **`personParamsSchema` uses `z.uuid()`**, so `/admin/people/abc` is a 400 before the service runs, never a
  Postgres cast error (a 500).
- **A circular import?** `console-people.ts` imports from `console.ts`, and nothing in `console.ts` imports this
  file. Keep it that way.

Then wire it up, as `console.ts` is wired:

- `packages/contracts/src/index.ts`: `export * from './console-people.js';` after the `console.js` line.
- `packages/contracts/src/routes.ts`: import `consolePeopleRoutes`, add `consolePeople: typeof consolePeopleRoutes;`
  to the type after `consoleDesigns`, and `consolePeople: consolePeopleRoutes,` to the object. The OpenAPI file and the
  API's contract spec both read this object, so a route left out of it would exist in neither.

### The words

`packages/i18n/src/locales/en.ts`, in `errors`, next to `email_not_verified`:

```ts
    // Step 31a (P3): said only after the right password. No address: the website's contact page
    // is where the team is reached, and an address written here would go stale
    account_disabled:
      "This account is turned off, so it can't sign in. If you think this is a mistake, contact the Omnivo team.",
```

And after the other `console_*` errors:

```ts
    console_person_is_staff:
      'This person is on the Omnivo team. Change their account on the Team page.',
    console_person_disabled: 'This account is turned off. Turn it on first.',
    console_email_confirmed: 'This email is confirmed already.',
    console_no_email_link:
      'This person joined by an invitation, so there is no confirmation link to send.',
    console_link_limit: 'A link was sent a moment ago. Wait a minute, then send it again.',
```

`bn.ts` gets the same keys (the type check fails while one is missing). Only `account_disabled` is ever seen by a
Bangla reader (the console is English only), but `errors.*` is one block for both:

```ts
    account_disabled:
      'এই অ্যাকাউন্টটা বন্ধ করা আছে, তাই সাইন ইন করা যাবে না। ভুল মনে হলে Omnivo টিমের সাথে যোগাযোগ করুন।',
    console_person_is_staff: 'এই মানুষটা Omnivo টিমে আছেন। Team পেজ থেকে তাঁর অ্যাকাউন্ট বদলান।',
    console_person_disabled: 'এই অ্যাকাউন্টটা বন্ধ। আগে চালু করুন।',
    console_email_confirmed: 'এই ইমেইল আগেই confirm করা হয়েছে।',
    console_no_email_link: 'ইনি invitation দিয়ে যোগ দিয়েছেন, তাই পাঠানোর মতো কোনো confirmation link নেই।',
    console_link_limit: 'একটু আগেই একটা link গেছে। এক মিনিট পর আবার পাঠান।',
```

### The tests

`packages/contracts/src/console-people.spec.ts`, next to the file:

- `consolePersonActionInputSchema` refuses a reason of 9 characters and ten spaces (`console_reason_short`), takes
  10, and refuses 501.
- `consolePersonQuerySchema` drops nothing it should keep: `{ search: ' rahman ', filter: 'disabled' }` parses to
  `search: 'rahman'`; an unknown filter is refused.
- `STAFF_ROLE_PERMISSIONS` gives both new keys to `super_admin` only (one `it` per other role, with
  `staffRoleCan()`), so a later edit that hands them to Support by mistake fails here.

<!-- PART 31a.2 -->

## 31a.2 The database

Two migrations: one made by `drizzle-kit` from the schema, one written by hand for the rights.

### The columns

`packages/db/src/schema/users.ts`. Add `check` and `timestamp` to the `drizzle-orm/pg-core` import and `sql` from
`drizzle-orm`, then three columns after `lastTenantId`:

```ts
    // Step 31a (P6): when a super admin turned the account off. NULL = it may sign in. Nothing else
    // changes: the person, their memberships and their devices stay
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    // Which staff member did it. No foreign key, like platform_audit_logs.actor_user_id: the row
    // must outlive the staff member's own account
    disabledBy: uuid('disabled_by'),
    // Step 31a (P11): every sign-in writes it (password, email link, invitation), never a refresh or
    // a switch. NULL = not signed in since this column came
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
```

And in the table's extra list, after the unique index:

```ts
    // Both or neither: an account turned off by nobody, or a "by" with no "when", is a bug
    check(
      'users_disabled_by_check',
      sql`(${table.disabledAt} IS NULL) = (${table.disabledBy} IS NULL)`,
    ),
```

Why no foreign key on `disabled_by`: a foreign key to `users` would need `ON DELETE SET NULL`, and then deleting a staff
account would break the check above (a "when" with no "by"). The audit row says who did it anyway; this column only
lets the page say it without reading the log.

Why `last_signed_in_at` on `users` and not in a workspace's audit log: the audit rows are per workspace and RLS keeps
them there, and the three-month job (31b) needs one fact per person across every workspace. One column is also one
cheap write, in the update the sign-in already does (`rememberWorkspace`, 31a.3).

Better Auth maps its `user` model onto this table. It never writes these columns, and they are nullable, so its
inserts and updates are not affected.

Run `pnpm --filter @omnivo/db generate --name users-disabled`. It writes `0112_users-disabled.sql`, a snapshot and a
journal entry. Add three comment lines on top, so the file reads:

```sql
-- Step 31a: a super admin can turn an account off (disabled_at, disabled_by), and every sign-in
-- writes when it happened (last_signed_in_at). Safe while the old API still runs: three nullable
-- columns, which the old code never reads or writes, and a check every old row passes (both NULL).
ALTER TABLE "users" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "disabled_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_signed_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_disabled_by_check" CHECK (("users"."disabled_at" IS NULL) = ("users"."disabled_by" IS NULL));
```

Compare it with what `drizzle-kit` wrote; keep the generated lines if they differ in form. Adding a nullable column
with no default does not rewrite the table in Postgres, so it is quick on production's `users` too.

### The rules

`pnpm --filter @omnivo/db generate --custom --name console-people-rules` makes an empty `0113_console-people-rules.sql`.
Its content:

```sql
-- Custom SQL migration file, put your code below! --
-- Step 31a: what the console's People page may read, and the rule that keeps the team's own
-- accounts out of it. The writes (turn off, confirm, send the link) run as omnivo_app, which owns
-- users, sessions and email_verifications already, so the console's role gets reads only.
--
-- Safe while the old API still runs: the old code never reads the view, the old columns' grants
-- are unchanged, and the trigger fires only when disabled_at is set, which the old code never does.

-- 1) users: the console's role read id, email, full_name and deleted_at since 0091 (the audit
--    log's names). Now also what P12 shows. Never image, language, theme or last_tenant_id: they are
--    the person's own settings, and the console has no use for them
GRANT SELECT (email_verified, created_at, version, disabled_at, disabled_by, last_signed_in_at)
  ON users TO omnivo_platform;

-- 2) sessions: only enough to count the open sign-ins. Never the token, the address or the
--    browser. sessions has no tenant_id and no row-level security
GRANT SELECT (user_id, expires_at) ON sessions TO omnivo_platform;

-- 3) The confirmation link: when it was sent, until when it works, when it was used, and which
--    workspace it opens. Never token_hash or session_id. The table has row-level security (0089), so
--    the role gets a policy that sees every row; the column grant keeps the rest closed
GRANT SELECT (user_id, tenant_id, expires_at, sent_at, verified_at)
  ON email_verifications TO omnivo_platform;
CREATE POLICY platform_read ON email_verifications
  FOR SELECT TO omnivo_platform USING (true);

-- 4) A person's workspaces. Like 0100's platform_workspace_owners, a view: it reads memberships,
--    membership_roles, roles and devices with its owner's rights (the migrator), and answers only
--    its columns. 0100 gave the migrator a policy on the first three; devices needs one too. The
--    console's role never sees a role's name, a permission, a device's name or its branch.
--
--    is_owner is holds-permission.ts's rule for the owner role, the same words as 0100's view. The
--    device counts are per person per workspace: active = not revoked
CREATE POLICY platform_person_lookup ON devices
  FOR SELECT TO omnivo_migrator USING (true);

CREATE VIEW platform_person_workspaces WITH (security_barrier = true) AS
  SELECT
    m.tenant_id,
    m.user_id,
    m.created_at AS joined_at,
    EXISTS (
      SELECT 1
      FROM membership_roles mr
      JOIN roles r ON r.tenant_id = mr.tenant_id AND r.id = mr.role_id
      WHERE mr.tenant_id = m.tenant_id AND mr.membership_id = m.id
        AND mr.deleted_at IS NULL AND r.deleted_at IS NULL AND r.kind = 'owner'
    ) AS is_owner,
    (
      SELECT count(*)::int FROM devices d
      WHERE d.tenant_id = m.tenant_id AND d.user_id = m.user_id AND d.revoked_at IS NULL
    ) AS active_devices,
    (
      SELECT max(d.last_sync_at) FROM devices d
      WHERE d.tenant_id = m.tenant_id AND d.user_id = m.user_id AND d.revoked_at IS NULL
    ) AS last_sync_at
  FROM memberships m
  WHERE m.deleted_at IS NULL;

-- The init script's default privileges count a view as a table, so omnivo_app got every right on
-- it just now. Taken back: through the view, the ERP's role would read every workspace's members
-- past row-level security
REVOKE ALL ON platform_person_workspaces FROM PUBLIC, omnivo_app;
GRANT SELECT ON platform_person_workspaces TO omnivo_platform;

-- 5) The team's own accounts are never turned off from the People page (P7). The API checks it
--    first and answers 409 console_person_is_staff; this is the net for every other way in (a bug,
--    a hand-written UPDATE). SECURITY DEFINER: omnivo_app, which writes users, has no right on
--    platform_staff, and must not get one. search_path is fixed for 0064's reason. Turning on is
--    never refused, so the trigger looks only at a value being set
CREATE FUNCTION users_disabled_not_staff() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM platform_staff s WHERE s.user_id = NEW.id) THEN
    RAISE EXCEPTION 'user % is on the Omnivo team, so the account is not turned off here', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'users_disabled_not_staff';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER users_disabled_not_staff
  BEFORE UPDATE OF disabled_at ON users
  FOR EACH ROW
  WHEN (NEW.disabled_at IS NOT NULL AND OLD.disabled_at IS NULL)
  EXECUTE FUNCTION users_disabled_not_staff();
```

Why each part is written this way:

- **Column grants, not table grants.** A table grant would show `users.image`, `sessions.token` and
  `email_verifications.token_hash` to the console's role. `token_hash` matters most: with it, anyone who could read
  the console's queries could finish someone else's sign-in. A column not named is refused, even to `SELECT *`.
- **No write rights for `omnivo_platform`.** The actions run as `omnivo_app` in the same transaction as the platform's
  audit row, switching roles with step 24b's `asPlatform()` / `asApp()` (31a.3). So the console's role stays a reader
  of other people's tables, and the database still says which code may change an account.
- **`platform_read` on `email_verifications` with `USING (true)`.** The console has no tenant context (a staff
  transaction never has one), and `tenant_isolation` would then show no row. The policy is `FOR SELECT` and
  `TO omnivo_platform` only: `omnivo_app`'s writes still pass only the tenant policy.
- **A view, not a function, for the workspaces.** The list page needs the count for many people in one query, and a
  view joins like a table. `security_barrier` keeps the view's own `WHERE` first, so a condition the caller adds is
  never run on rows the view leaves out (0100's reason).
- **The device subqueries leave revoked devices out.** A revoked device can never sync again; counting it would make
  "2 devices" mean nothing.
- **The trigger fires only on `NULL → a time`.** `WHEN` is checked before the function runs, so a turn-on, a
  sign-in's `last_signed_in_at` update and every other update of `users` cost nothing. `UPDATE OF disabled_at` alone is
  not enough: an `UPDATE … SET disabled_at = disabled_at` names the column without changing it.

Then the view in the Drizzle schema, so the service can join it with types. `packages/db/src/schema/platform.ts`,
after `platformWorkspaceOwners` (add `boolean` and `integer` to its import if missing):

```ts
// Step 31a: a person's workspaces for the console's People page (migration 0113). Read only, and
// only by omnivo_platform. .existing(): the migration makes it; drizzle-kit must not try to
export const platformPersonWorkspaces = pgView('platform_person_workspaces', {
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull(),
  isOwner: boolean('is_owner').notNull(),
  activeDevices: integer('active_devices').notNull(),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
}).existing();
```

It is exported from `@omnivo/db` already, through `schema/index.ts`'s `export * from './platform.js'`.

**Checks for 31a.2:** every migration on a fresh Postgres 17 (a throwaway container, never the dev database), then as
the roles: `omnivo_platform` reads the new `users` columns and is refused `users.image` and `sessions.token`
(`permission denied`); it reads `email_verifications.sent_at` across two workspaces and is refused `token_hash`; it reads
the view; `omnivo_app` is refused the view. An `UPDATE users SET disabled_at = now(), disabled_by = …` on a staff
member's row is refused with `users_disabled_not_staff`; on anyone else it passes; `disabled_at` without `disabled_by`
is refused with `users_disabled_by_check`.

<!-- PART 31a.3 -->

## 31a.3 The API

Four pieces: the sign-in learns the new rule, the link's code is shared between the person's button and the console,
the People service does the work, and its controller gives the routes.

### The sign-in rules

`apps/api/src/auth/auth.service.ts`. First the error, next to `emailNotVerified()`:

```ts
// Step 31a (P3): a super admin turned the account off. Only after the right password: a stranger
// learns nothing about an address from the sign-in page
function accountDisabled(): AppError {
  return new AppError(403, 'account_disabled', 'This account is turned off.');
}
```

Then one helper beside `isEmailVerified`, which reads the same row:

```ts
  // Step 31a: users has no RLS (a global table), so the plain connection reads it
  private async isDisabled(userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, userId));
    // No row = the account was deleted between two reads: it may not sign in either
    return row === undefined || row.disabledAt !== null;
  }
```

Why `row === undefined` counts as turned off: the shorter `row?.disabledAt != null` would be `false` for a missing row,
so an account deleted a moment ago would pass this check. A rule that keeps people out must fail closed. The type of
`row.disabledAt` is `Date | null` (a nullable `timestamp` column), so after the `undefined` check the comparison is a
plain, typed one.

Now each way in.

**`login`**, right after `verifyPassword`, before anything about workspaces is read:

```ts
    // Step 31a (P3): before the workspace is picked, so the answer is the same whatever workspaces
    // the person has. Better Auth already made a session for the right password; nothing may use it
    if (await this.isDisabled(identity.userId)) {
      await this.auth.revokeSession(identity.sessionId);
      throw accountDisabled();
    }
```

Why before `pickWorkspace`: a turned-off person with no workspace would otherwise get `not_a_member`, and one with an
unconfirmed email would get a new confirmation link. Neither is true or useful.

Why `revokeSession`: Better Auth's `signInEmail` makes a `sessions` row before we see the answer. Left there, it is an
open sign-in nobody holds, and it would count in the console's "open sign-ins".

**`refresh`**, after `rotate`:

```ts
    // Step 31a: turning off deletes every session, so a refresh normally fails in rotate already.
    // This is the net for a session made in the same moment (a sign-in racing the turn-off).
    // session_ended, not account_disabled: a tab that gets it signs out the way it always does,
    // and the sign-in page then says why
    if (await this.isDisabled(grant.userId)) {
      await this.auth.revokeSession(grant.sessionId);
      throw sessionEnded();
    }
```

A refresh runs every 15 minutes per tab, and this adds one read by primary key. That is cheap next to
`findMembership`, which the same method already runs.

**`startSessionIn`** (accepting an invitation with an existing account), at the top:

```ts
    if (await this.isDisabled(identity.userId)) {
      await this.auth.revokeSession(identity.sessionId);
      throw accountDisabled();
    }
```

Without it, a turned-off person who still had an invitation link in their inbox could sign in through it.

**`verifyEmail`**: in the locked read, add `isNull(users.disabledAt)` to the `and(…)` list. A turned-off person who
opens an old link gets `verification_link_invalid`, and the sign-in then tells them why. The link is not used up, so
it still works if the account is turned on before it ends.

**`forgotPassword`**: read `disabledAt` with the id, and stop quietly:

```ts
    const [user] = await this.db
      .select({ id: users.id, disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.email, email));
    // Step 31a: a turned-off account gets no reset email. The answer stays 204 (step 30, H6)
    if (!user || user.disabledAt !== null) return;
```

**`findWorkingReset`**: join `users` and add `isNull(users.disabledAt)`, so a link asked for before the turn-off says
"no longer works". This covers the email already in the queue: the worker still sends it, but it opens nothing.

```ts
    const query = executor
      .select({ userId: passwordResets.userId })
      .from(passwordResets)
      .innerJoin(users, eq(users.id, passwordResets.userId))
      .where(
        and(
          eq(passwordResets.tokenHash, hash),
          isNull(passwordResets.usedAt),
          gt(passwordResets.expiresAt, new Date()),
          isNull(users.disabledAt),
        ),
      );
    const [row] = options.lock
      ? await query.for('update', { of: passwordResets })
      : await query;
```

`{ of: passwordResets }`: with a join, a bare `FOR UPDATE` would lock the `users` row too, and a sign-in's
`rememberWorkspace` would then wait for the reset's password hashing. Lock only the row the reset changes.

**`rememberWorkspace`** writes `last_signed_in_at` (P11). Give it a third parameter and pass `new Date()` from the
three sign-ins (`login`, `verifyEmail`, `startSessionIn`), never from `switchTenant`:

```ts
  // Step 3b: where the next sign-in goes. Step 31a (P11): a sign-in also says when, in the same
  // update; a switch passes nothing, so last_signed_in_at stays. updated_at is kept as it was
  private async rememberWorkspace(
    userId: string,
    tenantId: string,
    signedInAt?: Date,
  ): Promise<void> {
    await this.db
      .update(users)
      .set({
        lastTenantId: tenantId,
        ...(signedInAt !== undefined && { lastSignedInAt: signedInAt }),
        updatedAt: sql`${users.updatedAt}`,
      })
      .where(eq(users.id, userId));
  }
```

Why the switch does not count: the three-month job asks "has anyone opened this workspace", and a switch keeps a sign-in
that already counted. Why not the refresh either: a tab left open for weeks would look like daily use.

`version` is not raised here, on purpose: the console sends `users.version` back with every action (P15), and a
sign-in in the middle must not make the super admin's click a conflict.

### The shared link functions

The person's "Send the link again" and the console's must do the same thing. Today the two lines live in
`AuthService` as a private `killLink` followed by `emit`. A new file, `apps/api/src/auth/account-links.ts`, holds them
once:

```ts
import { emailVerifications, users } from '@omnivo/db';
import { eq, sql } from 'drizzle-orm';

import { emit } from '../common/outbox/outbox.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 31a: the confirmation link's two writes, for the person's own "Send the link again"
// (AuthService) and the console's (ConsolePeopleService). Both need a transaction in the link's
// workspace (email_verifications and the outbox have RLS), as omnivo_app.

// A new link: the old one stops at once (no hash to match), sent_at NULL tells the worker this row
// waits for an email, and the worker makes the token right before sending
// (verification-email.handler.ts)
export async function restartVerificationLink(tx: Transaction, userId: string): Promise<void> {
  await tx
    .update(emailVerifications)
    .set({ tokenHash: null, sentAt: null })
    .where(eq(emailVerifications.userId, userId));
  await emit(tx, 'account.verification_requested', { userId });
}

// Step 31a (P9): the console's "Mark as confirmed", the same as opening the link (verifyEmail)
// minus the sign-in and minus the workspace's own audit row (a staff change never lands there).
// withLink = the person has a link row in this transaction's workspace: it is used up, and the
// welcome email goes, as the link would have sent it
export async function confirmEmailByHand(
  tx: Transaction,
  userId: string,
  now: Date,
  withLink: boolean,
): Promise<void> {
  if (withLink) {
    await tx
      .update(emailVerifications)
      .set({ tokenHash: null, verifiedAt: now })
      .where(eq(emailVerifications.userId, userId));
  }
  await tx
    .update(users)
    .set({ emailVerified: true, updatedAt: now, version: sql`${users.version} + 1` })
    .where(eq(users.id, userId));
  if (withLink) await emit(tx, 'workspace.created', { userId });
}
```

Then in `AuthService`: `resendVerification` and `sendLinkForSignIn` call `restartVerificationLink(tx, userId)` in
place of their two lines, and the private `killLink` is deleted (nothing else calls it). This is a move, not a change:
the integration tests of step 3b and step 30 must still pass untouched, which is the proof.

Why `workspace.created` only `withLink`: a person with no link joined by an invitation into someone else's workspace.
The welcome email and the setup jobs belong to the person who made a workspace; sending them to an invited member
would greet them as an owner of a workspace they did not make.

Why `version + 1` here but not in `rememberWorkspace`: confirming is something the super admin's page shows and acts on
(the buttons change), so another open page must see a conflict. A sign-in is not.

### The People service

Two small files and the service.

`apps/api/src/console/console-person-read.ts` reads a person as `omnivo_platform` (the grants of 0113):

```ts
import type { ConsolePerson } from '@omnivo/contracts';
import {
  emailVerifications,
  platformPersonWorkspaces,
  platformStaff,
  platformWorkspaceOwners,
  sessions,
  tenants,
  users,
} from '@omnivo/db';
import { and, asc, count, eq, gt, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { notFound } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 31a: how the console reads one person. The transaction is omnivo_platform already
// (PlatformDb.staff, or asPlatform), with no tenant context: 0113's grants show the columns of
// P12 and nothing else, and the view gives the workspaces. Nothing here may read another column:
// the grants refuse it, and that is the point

// A workspace's owners, counted, for P13's "only owner". Through 0100's view, so the console
// still reads nothing of the workspace's team but who owns it
const ownerCount = sql<number>`(
  SELECT count(*)::int FROM ${platformWorkspaceOwners} o
  WHERE o.tenant_id = ${platformPersonWorkspaces.tenantId}
)`;

const disabler = alias(users, 'disabler');

export async function readConsolePerson(
  tx: Transaction,
  userId: string,
  now: Date,
): Promise<ConsolePerson> {
  const [person] = await tx
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      emailVerified: users.emailVerified,
      disabledAt: users.disabledAt,
      lastSignedInAt: users.lastSignedInAt,
      createdAt: users.createdAt,
      version: users.version,
      disablerId: disabler.id,
      disablerName: disabler.fullName,
      isStaff: sql<boolean>`EXISTS (
        SELECT 1 FROM ${platformStaff} s WHERE s.user_id = ${users.id}
      )`,
    })
    .from(users)
    // A left join: the staff member's own account may be gone (no foreign key, 0112)
    .leftJoin(disabler, eq(disabler.id, users.disabledBy))
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
  if (!person) throw notFound('Person');

  const [open] = await tx
    .select({ count: count() })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, now)));

  const [link] = await tx
    .select({
      tenantId: emailVerifications.tenantId,
      sentAt: emailVerifications.sentAt,
      expiresAt: emailVerifications.expiresAt,
      verifiedAt: emailVerifications.verifiedAt,
    })
    .from(emailVerifications)
    .where(eq(emailVerifications.userId, userId));

  const workspaces = await tx
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      owner: platformPersonWorkspaces.isOwner,
      owners: ownerCount,
      joinedAt: platformPersonWorkspaces.joinedAt,
      activeDevices: platformPersonWorkspaces.activeDevices,
      lastSyncAt: platformPersonWorkspaces.lastSyncAt,
    })
    .from(platformPersonWorkspaces)
    .innerJoin(tenants, eq(tenants.id, platformPersonWorkspaces.tenantId))
    .where(and(eq(platformPersonWorkspaces.userId, userId), isNull(tenants.deletedAt)))
    .orderBy(asc(tenants.name));

  return {
    id: person.id,
    fullName: person.fullName,
    email: person.email,
    emailConfirmed: person.emailVerified,
    disabledAt: person.disabledAt?.toISOString() ?? null,
    isStaff: person.isStaff,
    workspaceCount: workspaces.length,
    lastSignedInAt: person.lastSignedInAt?.toISOString() ?? null,
    createdAt: person.createdAt.toISOString(),
    version: person.version,
    disabledBy:
      person.disablerId === null || person.disablerName === null
        ? null
        : { id: person.disablerId, fullName: person.disablerName },
    openSignIns: open?.count ?? 0,
    emailLink:
      link === undefined
        ? null
        : {
            workspaceId: link.tenantId,
            sentAt: link.sentAt?.toISOString() ?? null,
            expiresAt: link.expiresAt.toISOString(),
            confirmedAt: link.verifiedAt?.toISOString() ?? null,
          },
    workspaces: workspaces.map((row) => ({
      id: row.id,
      name: row.name,
      subdomain: row.slug,
      owner: row.owner,
      onlyOwner: row.owner && row.owners === 1,
      joinedAt: row.joinedAt.toISOString(),
      activeDevices: row.activeDevices,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    })),
  };
}
```

Notes:

- **`isNull(users.deletedAt)`**: a deleted account is gone for the console too, like a deleted workspace in
  `workspaceRow`. Better Auth never sets it, but step 31b will.
- **`alias(users, 'disabler')`**: the same table twice in one query needs a second name, or Postgres can't tell the
  two `users` apart. The staff member's `id` and `full_name` are among the columns `omnivo_platform` could read since
  0091.
- **`gt(sessions.expiresAt, now)`**: an ended session that nobody cleaned up is not an open sign-in.
- **`emailLink` with `verifiedAt` set is still returned.** The page then says "Confirmed by the link on 3 Dec", which
  helps Support more than nothing.
- **`count()` returns a number** in Drizzle (`count()` maps `count(*)` with `Number`), so `open.count` is `number`
  and fits the schema's `int`.

The list query (in the service below) needs the same `isStaff` and a workspace count, so put two exported `sql`
fragments in this file too, and use them in both places:

```ts
export const isStaffSql = sql<boolean>`EXISTS (
  SELECT 1 FROM ${platformStaff} s WHERE s.user_id = ${users.id}
)`;

export const workspaceCountSql = sql<number>`(
  SELECT count(*)::int FROM ${platformPersonWorkspaces} pw
  JOIN ${tenants} t ON t.id = pw.tenant_id AND t.deleted_at IS NULL
  WHERE pw.user_id = ${users.id}
)`;
```

(and use `isStaff: isStaffSql` in `readConsolePerson`). One fragment, so the list and the page can never disagree about
who is on the team.

`apps/api/src/console/console-people.service.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import type {
  ConsolePerson,
  ConsolePersonActionInput,
  ConsolePersonPage,
  ConsolePersonQuery,
  PlatformAuditPage,
} from '@omnivo/contracts';
import { pageQuerySchema } from '@omnivo/contracts';
import { type Db, emailVerifications, platformAuditLogs, platformStaff, users } from '@omnivo/db';
import { and, desc, eq, isNull, isNotNull, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { confirmEmailByHand, restartVerificationLink } from '../auth/account-links.js';
import { VerificationLimits } from '../auth/verification-limits.js';
import { asApp, asPlatform } from '../billing/billing-roles.js';
import { isCheckViolation } from '../common/db/pg-errors.js';
import { containsPattern } from '../common/db/search.js';
import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import type { WithUser } from '../common/tenant/with-user.js';
import { DB, WITH_TENANT, WITH_USER } from '../infra/tokens.js';
import { platformAudit } from '../platform/platform-audit.js';
import { platformAuditPage } from '../platform/platform-audit-read.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { isoText } from '../storefront/listing-sql.js';
import { isStaffSql, readConsolePerson, workspaceCountSql } from './console-person-read.js';

// Step 31a: the console's People page (P1–P15). Reads go through PlatformDb as omnivo_platform.
// Writes start as omnivo_app (it owns users, sessions, email_verifications and the outbox) and
// switch to omnivo_platform for the platform's own rows (platform_staff, platform_audit_logs),
// with step 24b's asPlatform / asApp, so the change and its audit row commit together.

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

function personIsStaff(): AppError {
  return new AppError(409, 'console_person_is_staff', 'This person is on the Omnivo team.');
}
function personDisabled(): AppError {
  return new AppError(409, 'console_person_disabled', 'This account is turned off.');
}
function emailConfirmed(): AppError {
  return new AppError(409, 'console_email_confirmed', 'This email is confirmed already.');
}
function noEmailLink(): AppError {
  return new AppError(409, 'console_no_email_link', 'This person has no confirmation link.');
}
function linkLimit(): AppError {
  return new AppError(429, 'console_link_limit', 'A link was sent a moment ago.');
}

interface LockedPerson {
  version: number;
  emailVerified: boolean;
  disabledAt: Date | null;
}

// The person's row, locked until the transaction ends, as omnivo_app (FOR UPDATE needs UPDATE
// rights, which the console's role does not have). Every action takes it first, so two super
// admins on one person run one after the other, and the second sees the first's version (P15)
async function lockPerson(tx: Transaction, userId: string): Promise<LockedPerson> {
  const [row] = await tx
    .select({
      version: users.version,
      emailVerified: users.emailVerified,
      disabledAt: users.disabledAt,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for('update');
  if (!row) throw notFound('Person');
  return row;
}

// P7, as omnivo_platform (only that role reads platform_staff)
async function refuseStaff(tx: Transaction, userId: string): Promise<void> {
  const [staff] = await tx
    .select({ userId: platformStaff.userId })
    .from(platformStaff)
    .where(eq(platformStaff.userId, userId));
  if (staff) throw personIsStaff();
}

@Injectable()
export class ConsolePeopleService {
  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(DB) private readonly db: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(WITH_USER) private readonly withUser: WithUser,
    private readonly verificationLimits: VerificationLimits,
  ) {}

  list(query: ConsolePersonQuery): Promise<ConsolePersonPage> {
    return this.platformDb.staff(
      async (tx) => {
        const filters: SQL[] = [isNull(users.deletedAt)];
        if (query.search !== undefined && query.search !== '') {
          const pattern = containsPattern(query.search);
          const match = or(
            sql`${users.email} ILIKE ${pattern}`,
            sql`${users.fullName} ILIKE ${pattern}`,
          );
          if (match) filters.push(match);
        }
        if (query.filter === 'unconfirmed') {
          filters.push(eq(users.emailVerified, false), isNull(users.disabledAt));
        }
        if (query.filter === 'disabled') filters.push(isNotNull(users.disabledAt));
        const cursor = decodeCursor(query.cursor, cursorSchema);
        if (cursor !== undefined) {
          const [createdAt, id] = cursor;
          filters.push(
            sql`(${users.createdAt}, ${users.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
          );
        }
        const rows = await tx
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            emailVerified: users.emailVerified,
            disabledAt: users.disabledAt,
            lastSignedInAt: users.lastSignedInAt,
            createdAt: users.createdAt,
            createdKey: isoText(sql`${users.createdAt}`).mapWith(String),
            isStaff: isStaffSql,
            workspaceCount: workspaceCountSql,
          })
          .from(users)
          .where(and(...filters))
          .orderBy(desc(users.createdAt), desc(users.id))
          .limit(query.limit + 1);
        const page = toPage(rows, query.limit, (last) => [last.createdKey, last.id]);
        return {
          items: page.items.map((row) => ({
            id: row.id,
            fullName: row.fullName,
            email: row.email,
            emailConfirmed: row.emailVerified,
            disabledAt: row.disabledAt?.toISOString() ?? null,
            isStaff: row.isStaff,
            workspaceCount: row.workspaceCount,
            lastSignedInAt: row.lastSignedInAt?.toISOString() ?? null,
            createdAt: row.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }

  get(userId: string): Promise<ConsolePerson> {
    return this.platformDb.staff((tx) => readConsolePerson(tx, userId, new Date()), {
      readOnly: true,
    });
  }

  history(userId: string, query: z.output<typeof pageQuerySchema>): Promise<PlatformAuditPage> {
    return this.platformDb.staff(
      async (tx) => {
        // 404 for someone who does not exist, as the workspace's history does
        await readConsolePerson(tx, userId, new Date());
        return platformAuditPage(
          tx,
          and(eq(platformAuditLogs.entityType, 'user'), eq(platformAuditLogs.entityId, userId)),
          query,
        );
      },
      { readOnly: true },
    );
  }

  async disable(userId: string, input: ConsolePersonActionInput): Promise<ConsolePerson> {
    const now = new Date();
    try {
      await this.db.transaction(async (tx) => {
        const person = await lockPerson(tx, userId);
        if (person.version !== input.version) throw versionConflict();
        // Off already (a second tab that read an older version gets the conflict above; one with
        // the same version cannot exist, since turning off raised it): nothing to do, nothing logged
        if (person.disabledAt !== null) return;
        await asPlatform(tx);
        await refuseStaff(tx, userId);
        await asApp(tx, async () => {
          await tx
            .update(users)
            .set({
              disabledAt: now,
              disabledBy: currentStaffId(),
              updatedAt: now,
              updatedBy: currentStaffId(),
              version: sql`${users.version} + 1`,
            })
            .where(eq(users.id, userId));
          // P4: every sign-in, every workspace, every device's browser. The refresh tokens go
          // with them (ON DELETE CASCADE); the confirmation link's session_id becomes NULL
          await tx.delete(sessions).where(eq(sessions.userId, userId));
        });
        await platformAudit(tx, {
          action: 'user.disabled',
          entityType: 'user',
          entityId: userId,
          changes: {
            reason: { from: null, to: input.reason },
            disabledAt: { from: null, to: now.toISOString() },
          },
        });
      });
    } catch (error) {
      // The trigger (0113) is the net under refuseStaff: someone put on the team a moment ago
      if (isCheckViolation(error, 'users_disabled_not_staff')) throw personIsStaff();
      throw error;
    }
    return this.get(userId);
  }

  async enable(userId: string, input: ConsolePersonActionInput): Promise<ConsolePerson> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      const person = await lockPerson(tx, userId);
      if (person.version !== input.version) throw versionConflict();
      if (person.disabledAt === null) return;
      await asPlatform(tx);
      await refuseStaff(tx, userId);
      await asApp(tx, () =>
        tx
          .update(users)
          .set({
            disabledAt: null,
            disabledBy: null,
            updatedAt: now,
            updatedBy: currentStaffId(),
            version: sql`${users.version} + 1`,
          })
          .where(eq(users.id, userId)),
      );
      await platformAudit(tx, {
        action: 'user.enabled',
        entityType: 'user',
        entityId: userId,
        changes: {
          reason: { from: null, to: input.reason },
          disabledAt: { from: person.disabledAt.toISOString(), to: null },
        },
      });
    });
    return this.get(userId);
  }

  async confirmEmail(userId: string, input: ConsolePersonActionInput): Promise<ConsolePerson> {
    const now = new Date();
    const link = await this.openLinkOf(userId);
    const work = async (tx: Transaction) => {
      const person = await lockPerson(tx, userId);
      if (person.version !== input.version) throw versionConflict();
      if (person.emailVerified) throw emailConfirmed();
      if (person.disabledAt !== null) throw personDisabled();
      await asPlatform(tx);
      await refuseStaff(tx, userId);
      await asApp(tx, () => confirmEmailByHand(tx, userId, now, link !== null));
      await platformAudit(tx, {
        action: 'user.email_confirmed',
        entityType: 'user',
        entityId: userId,
        // The workspace the link opens, so its page lists it too. None for an invited member
        ...(link !== null && { workspaceId: link.tenantId }),
        changes: {
          reason: { from: null, to: input.reason },
          emailConfirmed: { from: false, to: true },
        },
      });
    };
    // With a link: in its workspace, where RLS lets omnivo_app write the link row and the outbox.
    // Without: a plain transaction, which only touches users (no RLS)
    if (link !== null) {
      await runWithTenant(link.tenantId, () => this.withTenant(work));
    } else {
      await this.db.transaction(work);
    }
    return this.get(userId);
  }

  async sendLink(userId: string, input: { version: number }): Promise<ConsolePerson> {
    const link = await this.openLinkOf(userId);
    if (link === null) throw noEmailLink();
    await runWithTenant(link.tenantId, () =>
      this.withTenant(async (tx) => {
        const person = await lockPerson(tx, userId);
        if (person.version !== input.version) throw versionConflict();
        if (person.emailVerified) throw emailConfirmed();
        if (person.disabledAt !== null) throw personDisabled();
        await asPlatform(tx);
        await refuseStaff(tx, userId);
        // The person's own limits (P10), taken last, so a refusal above costs no slot
        if (!(await this.verificationLimits.take(userId))) throw linkLimit();
        await asApp(tx, () => restartVerificationLink(tx, userId));
        await platformAudit(tx, {
          action: 'user.link_sent',
          entityType: 'user',
          entityId: userId,
          workspaceId: link.tenantId,
        });
      }),
    );
    return this.get(userId);
  }

  // The person's confirmation link that has not been used, or null. Read as the person
  // (own_verification, migration 0089), like AuthService.resendVerification: the workspace is not
  // known yet, and this is the read that finds it. A row's workspace never changes once written
  private async openLinkOf(userId: string): Promise<{ tenantId: string } | null> {
    const [row] = await this.withUser(userId, (tx) =>
      tx
        .select({ tenantId: emailVerifications.tenantId, verifiedAt: emailVerifications.verifiedAt })
        .from(emailVerifications)
        .where(eq(emailVerifications.userId, userId)),
    );
    return row !== undefined && row.verifiedAt === null ? { tenantId: row.tenantId } : null;
  }
}
```

Add `sessions` to the `@omnivo/db` import (it is used in `disable`). Why each part is written this way:

- **`lockPerson` before the version check, and both before anything else.** The lock makes two super admins run one
  after the other. Without it, both could read version 4, both pass, and the second would quietly undo the first's
  reason in the log.
- **`asPlatform` only after `lockPerson`.** `FOR UPDATE` needs the right to update the row, which only `omnivo_app`
  has. The order is: lock as the app, check the team as the platform, write as the app, audit as the platform.
- **The transaction ends as `omnivo_platform`.** That is fine: `SET LOCAL ROLE` ends with the transaction, so the pooled
  connection is `omnivo_app` again for the next request (step 24b's note in `billing-roles.ts`).
- **A second click is no error and no audit row**, like a design grant given twice (29e). But it can only happen with
  the new version, so in practice the second tab gets `version_conflict`, which is the clearer answer.
- **`enable` also calls `refuseStaff`.** It can never matter for a real staff member (they were never turned off), but
  it keeps the rule "the People page never changes a team member's account" true for every action, with one sentence
  to explain it.
- **`person.disabledAt.toISOString()` in `enable`** type checks because the `if (person.disabledAt === null) return;`
  line above narrows it to `Date`.
- **`sendLink` takes the limit inside the transaction, after the checks.** Redis is not part of the transaction: if the
  commit later fails, one slot is used for nothing. That is cheaper than the other order, where every refused click
  (a conflict, a confirmed email) would eat a slot and block the next real one.
- **The link emits in the link's workspace.** `emit()` writes the workspace's outbox, which has row-level security; the
  worker's `VerificationEmailHandler` reads the row in the event's tenant. Any other workspace and the worker finds no
  row.
- **`confirmEmail` without a link** runs in a plain transaction. `confirmEmailByHand(…, false)` then writes only `users`,
  which has no row-level security, so no tenant is needed.
- **The reads answer after the commit** (`return this.get(userId)` outside the transaction), so the page shows exactly
  what was saved, the new version included.

`currentStaffId()` returns the staff member's user id from the staff guard's context. `runWithTenant` starts a new
tenant context; it does not remove the staff context, which lives in its own `AsyncLocalStorage`
(`staff-context.ts`), so `platformAudit` still finds the actor.

### The routes

`apps/api/src/console/console-people.controller.ts`, built like `console-designs.controller.ts`:

```ts
import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { ConsolePeopleService } from './console-people.service.js';

type Routes = typeof routes.consolePeople;

// Step 31a: the People page. The StaffGuard reads each route's key from the contract
// (platform.accounts.read or .manage, super admins only, P1)
@Controller()
export class ConsolePeopleController {
  constructor(private readonly people: ConsolePeopleService) {}

  @Endpoint(routes.consolePeople.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.people.list(query);
  }

  @Endpoint(routes.consolePeople.get)
  get({ params }: RouteInput<Routes['get']>): Promise<RouteResponse<Routes['get']>> {
    return this.people.get(params.userId);
  }

  @Endpoint(routes.consolePeople.history)
  history({
    params,
    query,
  }: RouteInput<Routes['history']>): Promise<RouteResponse<Routes['history']>> {
    return this.people.history(params.userId, query);
  }

  @Endpoint(routes.consolePeople.sendLink)
  sendLink({
    params,
    body,
  }: RouteInput<Routes['sendLink']>): Promise<RouteResponse<Routes['sendLink']>> {
    return this.people.sendLink(params.userId, body);
  }

  @Endpoint(routes.consolePeople.confirmEmail)
  confirmEmail({
    params,
    body,
  }: RouteInput<Routes['confirmEmail']>): Promise<RouteResponse<Routes['confirmEmail']>> {
    return this.people.confirmEmail(params.userId, body);
  }

  @Endpoint(routes.consolePeople.disable)
  disable({ params, body }: RouteInput<Routes['disable']>): Promise<RouteResponse<Routes['disable']>> {
    return this.people.disable(params.userId, body);
  }

  @Endpoint(routes.consolePeople.enable)
  enable({ params, body }: RouteInput<Routes['enable']>): Promise<RouteResponse<Routes['enable']>> {
    return this.people.enable(params.userId, body);
  }
}
```

`apps/api/src/auth/auth.module.ts`: add `VerificationLimits` to `exports`, so the console can take the same limits.
`apps/api/src/console/console.module.ts`: import `AuthModule`, add `ConsolePeopleController` to `controllers` and
`ConsolePeopleService` to `providers`, with a `// Step 31a: People` comment. `AuthModule` does not import
`ConsoleModule`, so this adds no circle.

Run `pnpm test:openapi` to write the new routes into the OpenAPI file (the same as step 30's last part of 30.3).

<!-- PART 31a.4 -->

## 31a.4 The API tests

A new spec, `apps/api/src/console/console-people.int.spec.ts`, set up like `console-designs.int.spec.ts`: Postgres and
Redis containers, `createTestApp`, a super admin, a Support member and a catalog manager made with `staffMember()`, and
these people:

- Farhana, who signs up for Rahman Garments with `signUp()` (confirmed, an owner).
- Karim, who signs up for Karim Electronics with a plain `POST /auth/sign-up` and never opens the link (not confirmed).
  Read his link's `tenant_id` from `email_verifications` with the superuser connection.
- Mitu, invited into Rahman Garments by Farhana and accepted (a member, confirmed by the invitation, no link).

The describes run in order, like the designs spec. What each checks:

**Who may**

- Support and the catalog manager get 403 on `GET /admin/people` and on every POST. A member's own token gets 401
  `staff_only` (it has the wrong audience).
- The super admin's list has Farhana, Karim and Mitu, newest first. `search=karim` finds Karim by name and by
  `karimelectronics`; `filter=unconfirmed` finds Karim alone; the staff accounts show `isStaff: true`.

**The person's page**

- Farhana's: confirmed, one workspace, `owner: true`, `onlyOwner: true`, `openSignIns` at least 1, a
  `lastSignedInAt` (P11: the sign-in wrote it).
- Mitu's: `owner: false`, `emailLink: null`.
- An unknown id is 404; `/admin/people/abc` is 400.

**Send the link**

- For Karim: 200, the answer's `emailLink.sentAt` is `null` (the worker has not sent it), the outbox has one more
  `account.verification_requested` for him in Karim Electronics, and the platform's log has `user.link_sent` with
  `workspace_id` Karim Electronics.
- A second at once: 429 `console_link_limit`, and no second outbox row.
- For Mitu: 409 `console_no_email_link`. For Farhana: 409 `console_no_email_link` too (her link is used).
- With an old version: 409 `version_conflict`.

**Mark confirmed**

- Reason of 9 characters: 400 with `console_reason_short` under `reason`.
- For Karim with a reason: 200, `emailConfirmed: true`, his link's `token_hash` is `NULL` and `verified_at` set, one
  `workspace.created` in the outbox, `user.email_confirmed` in the platform's log with the reason. **His workspace's own
  `audit_logs` has no new row** (P9).
- Karim can now sign in with his password and gets tokens (the proof the confirmation counts).
- Again: 409 `console_email_confirmed`.

**Turn off**

- For Farhana with a reason: 200, `disabledAt` set, `disabledBy` is the super admin, `openSignIns: 0`, `version` one
  higher. Her `sessions` rows are gone, and so are her `refresh_tokens`.
- Her old refresh cookie: `POST /auth/refresh` is 401 `session_ended`.
- Her sign-in with the right password: 403 `account_disabled`, and **no new `sessions` row** is left (count them).
- With a wrong password: 401 `invalid_credentials` (P3: a stranger learns nothing).
- `POST /auth/forgot-password` for her: 204 and no job on the `account-mail` queue.
- Turning off the super admin's own account (or any staff member): 409 `console_person_is_staff`.
- The trigger as the net: with the superuser connection, `UPDATE users SET disabled_at = now(), disabled_by = …` on a
  staff row fails with `users_disabled_not_staff`.

**Turn on**

- For Farhana: 200, `disabledAt: null`, and her sign-in works again with the same password. Her workspace, membership
  and devices are as before.
- Send the link or mark confirmed on a turned-off account: 409 `console_person_disabled` (turn Karim off, try, turn
  him on).

**History**

- Farhana's history has `user.enabled` then `user.disabled`, newest first, each with the reason.

Two more places:

- `apps/api/src/auth/auth.int.spec.ts`: one test that a turned-off person who accepts a new invitation with their
  existing account gets 403 `account_disabled` from the accept route, and one that a turned-off person's old
  confirmation link gets `verification_link_invalid`.
- `apps/api/src/console/console.tenant-leak.int.spec.ts`: as `omnivo_platform`, `SELECT image FROM users`,
  `SELECT token FROM sessions` and `SELECT token_hash FROM email_verifications` are each refused
  (`permission denied`), and as `omnivo_app`, `SELECT * FROM platform_person_workspaces` is refused. These pin 0113's
  grants: a later migration that widens them fails here.

**Break it on purpose** (rule 8), one at a time, and see a test fail each time: remove the `isDisabled` check from
`login` (the `account_disabled` test fails); remove the `sessions` delete from `disable` (the refresh test passes when
it must not); remove `refuseStaff` from `disable` (the trigger then answers, so the test still gets 409, which proves the
net works; put it back and remove the trigger too, and the test fails).

<!-- PART 31a.5 -->

## 31a.5 The screens

### What the super admin sees

**The sidebar:** "People" (`UserSearch01`) right after Workspaces, only with `platform.accounts.read`. Support's
sidebar does not change.

**People (`/people`):** the page header ("People", "Everyone with an Omnivo account, newest first. Find a person who is
stuck, and help them in."), then a filter row like Workspaces': a search box ("Email or name") and a select
(`FilterHorizontal`: "Everyone", "Email not confirmed", "Turned off"), both in the address with `replace`. Then a data
table (cards on a phone), paged by the server, not sortable:

| Column          | What                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| Person          | A 30px avatar tile with initials, the name, the email in 12px `ink-3`; a `brand` "Omnivo team" pill    |
| Email           | `good` "Confirmed" (`CheckmarkCircle02`) or `warn` "Not confirmed" (`Alert02`)                         |
| Workspaces      | "2", or "None" in `ink-3`                                                                               |
| Last signed in  | The date and time, or "Not known yet" in `ink-3`                                                        |
| Joined          | The day the account was made                                                                            |
| Status          | `good` "Active" (`CheckmarkCircle02`) or `crit` "Turned off" (`UserBlock01`)                            |

A row click opens the person. Empty: "No one has an account yet" (`UserSearch01`), or "No one matches" with "Show
everyone".

Why `warn` for "Not confirmed": that person can't get in until someone acts, which is what `warn` means in the design
system. Why `crit` for "Turned off": it is the same weight as a workspace's Read only, a state that blocks every use.

**A person (`/people/$userId`):** a "People" back link (`ArrowLeft01`), the name as the title with its pills (the
email pill and the status pill), the email as a `mailto:` link and "Joined 2 Dec 2026" under it. On the right, only
with `platform.accounts.manage` and never for a team member: "Turn off account" (secondary, `UserBlock01`) or "Turn on
account" (secondary, `UserCheck01`). There is no primary button on this page: none of its actions is the page's main
job, and a turn-off should never look like the thing to click.

Under the header, one document notice when it applies:

- Turned off: neutral, `UserBlock01`, "Turned off on 11 Dec 2026, 14:05 by Nusrat Jahan. They can't sign in." (the why
  is in the history card below).
- On the team: neutral, `InformationCircle`, "This person is on the Omnivo team. Change their account on the Team page."
  with a "Team" text link.

Then, two columns from `lg`:

- **Email** card: "Confirmed" with the day the link was opened, or "Not confirmed" and the link's state in one sentence
  ("A link was sent on 10 Dec at 17:48. It works until 11 Dec at 17:48." / "The link ended on …" / "The link is on its
  way."); for an invited member, "Confirmed by the invitation to Rahman Garments." The buttons, only while not
  confirmed, not turned off, with the manage key: "Send the link again" (secondary `sm`, `MailSend01`, no question,
  a toast "Link sent to karim@karimelectronics.com.bd") and "Mark as confirmed" (secondary `sm`, `MailValidation01`,
  opens the dialog).
- **Sign-in** card: "Last signed in" (or "Not known yet"), "Open sign-ins" ("3 open sign-ins", "None"), each a row with
  a caption label.
- **Workspaces** card (across both columns): one row per workspace with 1px `line` rules: a `Building06` avatar tile,
  the name as a link to `/workspaces/$tenantId` and the subdomain in `Geist Mono` `ink-3`, a neutral "Owner" pill
  (`Crown`) or nothing for a member, "Only owner" in 12px `ink-3` beside it, "Joined 2 Dec 2026", and "2 devices · last
  synced 3 hours ago" or "No device" in 12px `ink-3`. None: "Not in any workspace."
- **What the team did** card: the platform audit rows of this person, newest first, with the reason as a `<q>`, and
  "Show more", the same rows as the workspace page's card.

**The action dialog** (one component for the three actions with a reason):

| Action        | Title                           | What it says (description)                                                                                                                                                                                                                                           | Button              |
| ------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Mark confirmed | "Confirm Karim Hasan's email?" | "Do this only when you know the address is theirs, for example they wrote to us from it. The link stops working, and they get the welcome email."                                                                                                                      | "Mark as confirmed" |
| Turn off      | "Turn off Farhana Rahman's account?" | "They can't sign in to any workspace, and every open sign-in ends within 15 minutes. Nothing is deleted, and you can turn it on again. They get no email."                                                                                                          | "Turn off account"  |
| Turn on       | "Turn on Farhana Rahman's account?" | "They can sign in again with their password. Their workspaces and devices are as they were."                                                                                                                                                                       | "Turn on account"   |

Under the description, for a turn-off only, a `warn` document notice when the person is an only owner: "Rahman
Garments will have no owner who can sign in." (one line per workspace). Then "Why" (a text area, required, "Only the
team reads this. It goes into the audit log.") and the buttons: Cancel (secondary) and the action (primary). A
`version_conflict` shows at the top of the form ("Someone changed this account a moment ago…"), and the page reads the
person again.

### The files

**`apps/admin/src/lib/nav.ts`:** add `'/people'` to `LinkTo`, and after the Workspaces link:

```ts
  // Step 31a: People, super admins only (P1). After Workspaces: helping a stuck person is daily
  // work for the team, like a workspace's days
  {
    to: '/people',
    label: 'people',
    icon: UserSearch01Icon,
    permission: 'platform.accounts.read',
  },
```

`nav.spec.ts` checks which links each role sees; add `People` to the super admin's expected list. The other roles'
lists stay as they are, which is the test that P1 holds on screen.

**`apps/admin/src/lib/people.ts`:** the search parser and the queries, like `console.ts`'s workspace ones:

```ts
import {
  CONSOLE_PERSON_FILTERS,
  type ConsolePersonFilter,
  consolePeopleRoutes,
} from '@omnivo/contracts';
import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import { call } from './api';

// /people?search=karim&filter=unconfirmed
export interface PeopleSearch {
  search?: string | undefined;
  filter?: ConsolePersonFilter | undefined;
}

export function peopleSearch(search: Record<string, unknown>): PeopleSearch {
  const text = typeof search.search === 'string' ? search.search.trim().slice(0, 64) : '';
  const filter = CONSOLE_PERSON_FILTERS.find((value) => value === search.filter);
  return { search: text === '' ? undefined : text, filter };
}

export const PEOPLE_KEY = ['people'] as const;
const PAGE = 50;

export function peopleQuery(search: PeopleSearch) {
  return infiniteQueryOptions({
    queryKey: [...PEOPLE_KEY, 'list', search.search ?? '', search.filter ?? 'all'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consolePeopleRoutes.list, {
        query: {
          limit: PAGE,
          ...(search.search !== undefined && { search: search.search }),
          ...(search.filter !== undefined && { filter: search.filter }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

export function personQuery(userId: string) {
  return queryOptions({
    queryKey: [...PEOPLE_KEY, 'one', userId],
    queryFn: () => call(consolePeopleRoutes.get, { params: { userId } }),
  });
}
```

`find` with `value === search.filter` narrows `unknown` to the filter's type without a cast (rule 3): the result's type
is `'unconfirmed' | 'disabled' | undefined`. `.slice(0, 64)` matches the schema's `max(64)`, so a long address typed in
the address bar never becomes a 400. `PAGE` is 50, the same as `console.ts`'s (`lib/console.ts:97`, not exported).
Export it from there and import it here, so the console's lists keep one page size. The history query copies `workspaceHistoryQuery` with
`consolePeopleRoutes.history` and the key `[...PEOPLE_KEY, 'history', userId]`.

**`apps/admin/src/router.tsx`:** two routes, like Workspaces' two:

```ts
const peopleRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/people',
  validateSearch: peopleSearch,
  beforeLoad: needs('platform.accounts.read'),
  component: lazyRouteComponent(() => import('./routes/people'), 'PeoplePage'),
});

const personRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/people/$userId',
  beforeLoad: needs('platform.accounts.read'),
  component: lazyRouteComponent(() => import('./routes/person'), 'PersonPage'),
});
```

and both in the route tree's children. `needs()` sends a person without the key to the first page they may open, as on
every other page; the API is still the real guard.

**`apps/admin/src/routes/people.tsx`:** copy `workspaces.tsx`'s shape: `useSearch({ from: '/console/people' })`,
`useInfiniteQuery(peopleQuery(search))`, the `filter()` helper with `replace: true`, `SearchBox`, a `SelectField` with
`FilterHorizontalIcon` and the options `''` (Everyone), `unconfirmed`, `disabled`, and a `DataTable` whose columns are
the table above, each with `meta.card` for the phone (`title` the person, `subtitle` the email pill, `trailing` the
status, `detail` the rest). Use `initials()` from `lib/staff.ts` for the avatar, and `format.dateTime` for the last
sign-in.

**`apps/admin/src/routes/person.tsx`:** `useParams({ from: '/console/people/$userId' })`, `useQuery(personQuery(userId))`
and the history with `useInfiniteQuery`. The page owns one piece of state for the dialog:

```ts
type PersonAction = 'confirm' | 'disable' | 'enable';
const [action, setAction] = useState<PersonAction | null>(null);
```

and renders `<Dialog open={action !== null} onOpenChange={(open) => !open && setAction(null)}>` with
`{action !== null && person && <PersonActionDialog action={action} person={person} onDone={() => setAction(null)} />}`.
Keep the history card's markup apart in a small component (`components/history-card.tsx`) and use it from the workspace
page too, so the two lists of the team's actions can never drift apart. That is a move of the workspace page's
existing card, with no change to how it looks.

"Send the link again" is a `useMutation`:

```ts
const sendLink = useMutation({
  mutationFn: (version: number) =>
    call(consolePeopleRoutes.sendLink, { params: { userId }, body: { version } }),
  onSuccess: (saved) => {
    queryClient.setQueryData(personQuery(saved.id).queryKey, saved);
    toast(t('admin.person.linkSent', { email: saved.email }));
    void queryClient.invalidateQueries({ queryKey: [...PEOPLE_KEY, 'history', saved.id] });
  },
  onError: (error) => {
    toast(error instanceof ApiRequestError ? problemText(error) : t('errors.unknown_error'));
    if (error instanceof ApiRequestError && error.code === 'version_conflict') {
      void queryClient.invalidateQueries({ queryKey: personQuery(userId).queryKey });
    }
  },
});
```

The button is `disabled={sendLink.isPending}`, so a double click sends once even before the server's limit answers.

**`apps/admin/src/components/person-action-dialog.tsx`:** built like `extend-days-dialog.tsx`: `zodResolver(
consolePersonActionInputSchema, { error: contractErrorMap }, { raw: true })`, `defaultValues: { reason: '', version:
person.version }`, `FIELD_NAMES = ['reason'] as const satisfies readonly Path<ConsolePersonActionFormValues>[]`, and the
route picked by the action:

```ts
const ROUTES = {
  confirm: consolePeopleRoutes.confirmEmail,
  disable: consolePeopleRoutes.disable,
  enable: consolePeopleRoutes.enable,
} as const satisfies Record<PersonAction, unknown>;
```

`satisfies Record<PersonAction, unknown>` makes a fourth action a type error until it has a route. On success:
`setQueryData` with the answer, `invalidateQueries({ queryKey: PEOPLE_KEY })` (the list's pills change), a toast ("Karim
Hasan's email is confirmed", "Farhana Rahman's account is turned off", "… is turned on"), and `onDone()`. On error,
`applyApiError` puts `console_reason_short` under the box and everything else at the top; on `version_conflict` also
invalidate the person, so the page shows what changed.

The only-owner notice reads `person.workspaces.filter((workspace) => workspace.onlyOwner)`, which is typed from the
contract, so no list is kept twice.

**The workspace page** (`routes/workspace.tsx`): in the Owners card, an owner's name becomes a link to
`/people/$userId` when `useCan('platform.accounts.read')` is true (the same hook the page already uses for
`canRecord`, `routes/workspace.tsx:82`). Without the key it stays plain text. This is the way Support's question
"the owner of Karim Electronics can't get in" becomes one click for a super admin.

**The audit page** (`routes/audit.tsx`, `lib/audit.ts`): the four actions in `ACTION_KEYS`
(`'user.link_sent': 'linkSent'`, `'user.email_confirmed': 'emailConfirmed'`, `'user.disabled': 'accountDisabled'`,
`'user.enabled': 'accountEnabled'`) and `user: 'People'` in `entityTypes`. A row of entity `user` gets an "Open the
person" link to `/people/$entityId`, like a payment's "Open the payment".

### The words

`packages/i18n/src/locales/admin/en.ts` (the console is English only): `nav.people: 'People'`; in `audit.actions`
`linkSent: 'Sent the confirmation link again'`, `emailConfirmed: 'Marked an email as confirmed'`, `accountDisabled:
'Turned an account off'`, `accountEnabled: 'Turned an account on'`, `openPerson: 'Open the person'`; and two new
groups, `people` (the list's title, description, search placeholder, filter options, column names, pills, empty states)
and `person` (the cards, the notices, the buttons, the dialog's titles, descriptions, reason label and hint, toasts).
Every sentence is in the tables above; write them exactly so, in sentence case. `messages.ts` gets the same keys (the
type check fails while one is missing).

Names inside a sentence (`{{name}}`, `{{email}}`) go through i18next's escaping, as everywhere in the console.

### The mock API

`apps/admin/src/mocks/people-data.ts`: a list of six people that covers every state: Farhana (owner, confirmed, two
devices), Karim (not confirmed, link sent yesterday), Mitu (invited member, no link), Rafiq (turned off by Nusrat, with
a reason), a person in no workspace, and Nusrat herself (`isStaff`). Handlers in `mocks/handlers.ts` for the seven
routes, with the same refusals as the API (409 for staff, for confirmed, for no link; 429 on a second "Send the link"
within a minute; `version_conflict` on an old version). The mock's data starts again on every page load (its handlers
live in the page), like the other mock data.

### The browser tests

`apps/admin/e2e/people.e2e.ts`, on the mock, at both sizes (`desktop` and `phone`):

- A super admin opens People from the sidebar, searches "karim" and opens him; the email pill says "Not confirmed".
- "Send the link again" shows the toast; a second click shows the limit's words.
- "Mark as confirmed" with a 5-character reason shows the error under the box; with a real reason the pill turns
  "Confirmed", the email card's buttons go, and the history card lists the action with the reason.
- Turning Farhana off shows the only-owner notice for Rahman Garments in the dialog; after it, the status pill is "Turned
  off" and the notice names Nusrat; turning on puts it back.
- Nusrat's own page has no action buttons and shows the team notice.
- `test.use({ signedInAs: 'support' })`: no People link, and `/people` sends Support to Workspaces.
- On the phone, the page never scrolls sideways (the helper the other tests use).

### The app's sign-in

No code changes on the sign-in page: it shows any refusal's code through `errors.*`, so `account_disabled` gets its
words from 31a.1. Two small additions prove it:

- `apps/app/src/mocks/handlers.ts`, in the login handler next to `unverified-password`: `if (body.password ===
  'turned-off-password') return problem(403, 'account_disabled');` and a line in the comment above it that lists the
  mock's special passwords.
- `apps/app/e2e/auth-password-reset.e2e.ts` is the app's only test file about the sign-in page itself. Add one test
  there (in its own `describe`, "A turned-off account"): the sign-in with `turned-off-password` shows the turned-off
  sentence and stays on `/login`.

Check after: the app's first-load budget. The new error sentence is in the first load (the sign-in page needs it), and
step 30 left it at 265.3 KB of 270 KB.

<!-- PART 31a.6 -->

## 31a.6 Checks, and the notes in `CLAUDE.md`

### Which checks run where

As in step 30, the full suites GitHub CI runs are left to CI (`CLAUDE.md` rule 8). Run here:

```sh
pnpm install --frozen-lockfile
pnpm format
pnpm build
pnpm typecheck
pnpm test
pnpm test:bundle-size
pnpm test:openapi
pnpm boundaries
cd apps/api && npx vitest run console-people auth.int password-reset console.tenant-leak && cd ../..
pnpm --filter @omnivo/admin test:e2e people workspaces audit
pnpm --filter @omnivo/app test:e2e auth-password-reset onboarding invite
pnpm db:migrate
```

Why these: `console-people` is the step's own spec; `auth.int` and `password-reset` share every method this step
touched in `AuthService` (the moved link code must change nothing); `console.tenant-leak` pins the new grants. In the
console, `workspaces` and `audit` use the moved history card and the new links. The Classic guard is not run: nothing in
`apps/shop` changes.

**Left to CI:** lint, the whole integration and tenant-leak suites, every app's whole e2e suite, the PWA e2e, and build.

The guide's section in the finished step must say which of these ran and which were left to CI, so nobody reads "not
run" as "passed" (rule 8).

### What ran when step 31a was built (2026-12-11, on the Windows machine)

Ran here and passed:

- The type check of `@omnivo/api`, `@omnivo/admin` and `@omnivo/app` (after building `@omnivo/contracts`,
  `@omnivo/db`, `@omnivo/auth` and `@omnivo/i18n`).
- The unit tests: contracts (926, the new `console-people.spec.ts` among them), i18n (21), admin (42, with the new
  People link in `nav.spec.ts`) and the API's unit tests (388).
- `pnpm --filter @omnivo/contracts test:openapi`, after `gen:openapi` wrote the seven new routes.
- `pnpm boundaries`: no violation.
- `pnpm --filter @omnivo/app test:bundle-size`: the first load is 254.9 KB of 270 KB.
- Prettier on every file this step changed (`prettier --check`: all pass).
- The console's e2e: `people.e2e.ts` (12, desktop and phone), and `workspaces`, `audit`, `shop-designs`,
  `bank-transfer` and `team` (36), which use the moved history card and the new links.
- The app's e2e `auth-password-reset.e2e.ts`: the new "A turned-off account" test passes on both sizes.

**Not run here, so not known to pass:**

- **The API's integration tests** (`console-people.int.spec.ts`, the new grant test in `console.tenant-leak.int.spec.ts`)
  and **`pnpm db:migrate`** (migrations `0112` and `0113`). This machine has no Docker, so no Postgres or Redis
  container starts. CI runs the integration suites on the push; run `pnpm db:migrate` on a machine with the dev
  database before using the People page there.
- **The "break it on purpose" checks** of 31a.4. They need the integration tests above.
- **`pnpm format` for the whole repo.** On this clone it flags about 1,670 files, because `core.autocrlf=true` checks
  every file out with CRLF line endings (`CLAUDE.md` rule 7). That is the clone, not this step: the files this step
  changed were checked one by one and pass.

**Already failing before this step:** in `apps/app/e2e/auth-password-reset.e2e.ts`, the two tests "the email's link sets
a new password…" and "a link that no longer works…" fail on both sizes: the `/reset-password` page never shows its
title. They fail the same way with this step's two app changes set aside, so step 31a did not cause it. Look at it with
step 30's page and mock.

Left to CI: lint, the whole integration and tenant-leak suites, every app's whole e2e suite, the PWA e2e, and build.

**Changes from the guide made while building it:**

- The two extra checks the guide put in `auth.int.spec.ts` (a turned-off person accepting an invitation, and a
  turned-off person's old confirmation link) are in `console-people.int.spec.ts` instead. That spec already has a super
  admin who can turn an account off; `auth.int.spec.ts` has no staff.
- The console's `Notice` (`apps/admin/src/components/notice.tsx`) got an optional `icon` and a `warn` tone, for the
  turned-off notice (`UserBlock01`) and the dialog's only-owner warning. Its defaults are as before.
- `PERMISSION_NAMES` (`apps/admin/src/lib/staff.ts`) and the Team page's words got the two new keys: the type check
  asks for them.
- `people.e2e.ts` waits for the search to reach the address before it clicks a row. The search box writes the address
  300 ms after the last key, and a click before that was undone by the late write (it took the page back to the list).
  Workspaces' search has the same delay; a person who clicks that fast sees the same thing there.

### The notes in `CLAUDE.md`

- Under "Platform routes and plans", a new bullet "**People (since 2026-12-1x, step 31a)**" with the rules a later
  change must keep: super admins only (`platform.accounts.read` / `.manage`); the console reads a person through 0113's
  column grants and `platform_person_workspaces`, never a workspace's tables; the writes run as `omnivo_app` and switch to
  `omnivo_platform` for `platform_staff` and `platformAudit()`; `users.disabled_at` ends every session and is checked at
  sign-in, refresh, invitation accept, the email link and the password reset; the team's own accounts are never turned
  off here (API + trigger); `last_signed_in_at` is written only by a sign-in.
- In the App UI design system, after "Console workspace page": entries for "Console People", "Console person page" and
  "Person action dialog", with the pills ("Confirmed", "Not confirmed", "Active", "Turned off", "Omnivo team").
- In "Pending work", the item "Staff manage people's accounts": remove the parts that are built, and keep only "Delete a
  person" with a line that it is step 31b, together with "Delete unused workspaces after 3 months" (P14).
- In the Admin console's description ("The Admin console (`apps/admin`)"), add People to the sidebar's list.

### After you apply step 31a

1. `pnpm db:migrate` on your dev database: migrations `0112` and `0113`.
2. Restart the API (the worker does not change).
3. In development: sign up a new workspace and do not open the link. As the super admin, open People, find the new
   owner, send the link again (Mailpit gets it), then mark the email as confirmed instead and sign in as the owner.
4. Turn that owner off: their open tab signs out within 15 minutes, and their sign-in shows the turned-off sentence.
   Turn them on and sign in again.
5. On the demo, after the push to `dev`: the same, with Mailpit at `demo-mail`.
6. On production (after the merge into `main`): open People and check that Sunan Mart's and nirvorshop's owners show as
   confirmed, with their workspaces. Change nothing there unless someone is stuck.

### What is not covered

- **Deleting a person and their workspace** (P14): step 31b, with the three-month job.
- **Changing a person's email or name** from the console. A person changes their own name in the app; a wrong email
  needs its own decisions (the old address, a new confirmation).
- **An email when an account is turned off or on** (P2, by decision).
- **Support with the read key.** One line in `STAFF_ROLE_PERMISSIONS` when it is wanted; the routes are ready.
- **Adding a turned-off person to the team** with the `staff add` command. Nothing stops it, and then the trigger would
  never let the account be turned off again from People. Rare enough to leave; the command could refuse it later.
- **The access token's last minutes.** A turned-off person keeps working on online pages for at most 15 minutes, as
  after a password reset. Closing that gap means a database read on every request; not worth it for this.
