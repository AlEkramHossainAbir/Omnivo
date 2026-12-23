# Step 41: Delete unused workspaces

Many people sign up, look around and never come back. Their workspaces stay for ever: they keep a subdomain taken,
they keep an email taken, and they fill the database and the backups. Step 31b gave the Omnivo team a way to delete
one fake sign-up by hand. This step does the same work by itself, every hour, with a warning email first.

It runs on production's real data, and a deleted workspace can't come back. So it is built in four parts, each its own
deploy, and the real delete is switched on last, after the team has watched a dry run for at least two weeks.

## 41.0 Decisions (agreed 2026-12-23)

| #   | Decision |
| --- | -------- |
| U1  | **"Used" is any signed-in use of the workspace:** a sign-in into it, a switch into it, and every token refresh while a tab is open. A refresh happens every 15 minutes while someone works, so a person who stays signed in ("Keep me signed in") counts as using it. The POS's sync needs a token too, so it is counted the same way. A shop order needs no code here: a launched shop is never deleted (U3). |
| U2  | **One column says it: `tenants.last_active_at`.** Not `users.last_signed_in_at`: that one is per person, not per workspace, a switch never changes it, and a person who stays signed in never signs in again. It is written at most once an hour per workspace, so it costs almost nothing. |
| U3  | **A workspace that is never deleted by the job:** it has a journal entry, a POS sale, a shop order, a plan payment of any status (so a paying workspace, now or ever), a granted shop design, a launched shop or its own domain. These are exactly 31b's workspace blockers (`platform_workspace_delete_blockers()`), so the job uses that function as it is. No new blocker. |
| U4  | **Books are never deleted in this step.** Rule U3 keeps every workspace with a journal entry. The VAT law asks for records to be kept for years; deleting them needs its own discussion later. What this step removes is the sign-up that was never used for real work. |
| U5  | **The timing:** 90 days with no use, then one warning email, then the delete 7 days later. Any use in those 7 days keeps the workspace, and the 90 days start again. |
| U6  | **The warning goes to the owners only,** each in their own language (`users.language`, English when empty), on the first run after 09:00 in the workspace's time zone. The words are the draft agreed on 2026-11-29 (in `CLAUDE.md`). |
| U7  | **Its button opens the sign-in page of that workspace** (`/login?workspace=<subdomain>`). Signing in is what keeps it; the link itself changes nothing. The sign-in page reads the address's `workspace` first, so an owner of two workspaces opens the right one. |
| U8  | **The people go with it.** Every person who had a membership in the workspace (a removed one too) and has no other workspace is deleted. A person with another workspace only loses this membership. The Omnivo team's own accounts are never deleted. |
| U9  | **An account that never confirmed its email goes after 7 days, with no warning.** The address may not be real, and the person could never sign in anyway. These are exactly the people 31b's console delete is for, so the job uses 31b's own rules (`platform_person_delete_blockers()`) and the same delete code. |
| U10 | **A mode, in `.env`:** `WORKSPACE_CLEANUP_MODE=off \| dry_run \| live`. Left out = `off`. `dry_run` sends nothing and deletes nothing: the console's Cleanup page shows what would happen. `warn_only` is not a mode: warnings without deletes would promise a date that never comes. |
| U11 | **Every step is in the platform's audit log** (`platformAudit()`, the server as the actor): the warning, the keep, the delete of the workspace and of each person, with the reason in words. |
| U12 | **At most 20 deletes per run.** A run that finds more deletes 20 and leaves the rest for the next hour. A run stays short, and a wrong rule can never empty the database in one go. |

Points found while writing this guide:

- **The access token lives 15 minutes**, so every working tab asks `/auth/refresh` at least four times an hour. That is
  why the refresh is the best sign of use, and why "once an hour" in U2 loses nothing.
- **Every token comes from one method,** `AuthService.reissue()` (sign-in, refresh, switch, the email link). One line
  there covers all of U1.
- **The sign-in page does not read the address today.** Its workspace hint comes from the browser's own memory. U7
  needs a small change there.
- **The workspace delete already exists** (31b, migration `0123`). This step only adds the job, a table for the
  warnings, a column, one SQL function and a console page.

## The parts

| Part | Files |
| ---- | ----- |
| Database | `packages/db/src/schema/tenants.ts`, `packages/db/src/schema/workspace-cleanup.ts` (new), `schema/index.ts`, migrations `0125_workspace-cleanup.sql` (generated) and `0126_workspace-cleanup-rules.sql` (custom) |
| Contracts | `packages/contracts/src/workspace-cleanup.ts` (new), `console-cleanup.ts` (new), `numbering.ts` (`hourIn()` moves here), `platform.ts` (audit actions), `index.ts` |
| API | `apps/api/src/platform/workspace-activity.ts` (new), `auth/auth.service.ts`, `config.ts`, `platform/person-delete.ts` (new, moved out of the People service), `console/console-people.service.ts`, `console/console-cleanup.*` (new), `console.module.ts` |
| Worker | `apps/api/src/platform/workspace-cleanup.ts` (new), `platform/cleanup-candidates.ts` (new), `platform/deletion-warning.handler.ts` (new), `mail/workspace-deletion-email.ts` (new), `mail/layout.ts`, `common/outbox/outbox.ts`, `worker/queues.ts`, `worker/job-runner.ts`, `worker/handlers.ts`, `worker/worker.module.ts`, `billing/subscription-reminders.ts` (imports `hourIn()`) |
| App | `apps/app/src/routes/login.tsx` (the `workspace` in the address) |
| Console | `apps/admin/src/routes/cleanup.tsx` (new), `src/lib/cleanup.ts` (new), `src/router.tsx`, the sidebar, `src/routes/workspace.tsx` (the warning's notice), `src/mocks/*`, `packages/i18n/src/locales/admin/en.ts` |
| Infra | both stacks' `.env`: `WORKSPACE_CLEANUP_MODE` |
| Tests | `packages/contracts/src/workspace-cleanup.spec.ts`, `apps/api/src/mail/workspace-deletion-email.spec.ts`, `apps/api/src/platform/workspace-cleanup.int.spec.ts`, `workspace-activity.int.spec.ts`, `console.tenant-leak.int.spec.ts`, `apps/admin/e2e/cleanup.e2e.ts` |

## The four deploys

| Deploy | What goes | Mode on production |
| ------ | --------- | ------------------ |
| A | 41.1 to 41.3: the column, its backfill, the writes on every token, the login hint. Also the table, the rules and the job's code (the job does nothing while `off`). | `off` |
| B | 41.5: the console's Cleanup page. Then set `dry_run` and watch the list for at least 2 weeks. | `dry_run` |
| C | Take a backup of production (`docs/vps-deploy.en.md`, "Backups"). Set `live`. The first warnings go; the first deletes come 7 days later. | `live` |
| D | Notes in `CLAUDE.md`, the Pending work item removed (41.8). | `live` |

A and B can be one push if the console is ready; what matters is that `live` comes last and only after the backup.
The demo goes first at each deploy, like every step.

## 41.1 The database

### The schema

`packages/db/src/schema/tenants.ts`, one column:

```ts
import { pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

// ...inside the columns, after setupStatus:
    // Step 41 (U2): the last time anyone used this workspace: a sign-in, a switch or a token
    // refresh (AuthService.reissue). Written at most once an hour (workspace-activity.ts), so the
    // value may be up to an hour old. The cleanup job reads it; nothing else should.
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull().defaultNow(),
```

`NOT NULL` with `DEFAULT now()`: a new workspace starts "used now", which is true, and the job never has to guess
what `NULL` means. Postgres adds a column with a default that is fixed at the moment of the `ALTER` without
rewriting the table, so this is fast on production, and the old API (which does not know the column) keeps working.

A new file, `packages/db/src/schema/workspace-cleanup.ts`:

```ts
import { WORKSPACE_NOTICE_CLOSE_REASONS } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { baseColumns } from '../base-columns.js';
import { tenants } from './tenants.js';

// Step 41 (U5, U6): one row per warning email. The platform's table: omnivo_app has no right on
// it (0126), so a workspace's own code can't write that it was warned, or close a warning.
export const workspaceDeletionNotices = pgTable(
  'workspace_deletion_notices',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // The use the 90 days counted from, as it was when the warning went. The email names it
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull(),
    warnedAt: timestamp('warned_at', { withTimezone: true }).notNull().defaultNow(),
    // warned_at + 7 days. The day in the email is this moment in the workspace's time zone
    deletesAt: timestamp('deletes_at', { withTimezone: true }).notNull(),
    // NULL while the warning is open. 'used': someone used it after the warning (U5). 'blocked':
    // it got a blocker after the warning (a first invoice, a launched shop: U3)
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedReason: text('closed_reason', { enum: WORKSPACE_NOTICE_CLOSE_REASONS }),
  },
  (table) => [
    // At most one open warning per workspace. The job's insert uses ON CONFLICT DO NOTHING, so two
    // workers (or a run again after a crash) never send the email twice
    uniqueIndex('workspace_deletion_notices_open_idx')
      .on(table.tenantId)
      .where(sql`${table.closedAt} IS NULL`),
    index('workspace_deletion_notices_tenant_idx').on(table.tenantId, table.warnedAt),
    check(
      'workspace_deletion_notices_closed_check',
      sql`(${table.closedAt} IS NULL) = (${table.closedReason} IS NULL)`,
    ),
    check(
      'workspace_deletion_notices_dates_check',
      sql`${table.deletesAt} > ${table.warnedAt} AND ${table.lastActiveAt} <= ${table.warnedAt}`,
    ),
  ],
);
```

Why each part:

- **A table, not a column on `tenants`.** The history matters: the console shows "warned 30 Nov, kept 2 Dec", and a
  workspace may be warned again three months later. A column would forget the first one.
- **`tenant_id` with a foreign key to `tenants`.** 31b's delete finds every table with a `tenant_id` column (and every
  foreign key to `tenants`) in the catalog, so this table's rows go with the workspace, with no change to the delete.
  After the delete, the audit log is the record (U11).
- **The partial unique index** is the "send once" rule. Without it, two job runs at the same moment could both see "no
  open warning" and both insert one.
- **The two checks** keep impossible rows out: closed without a reason, or a delete date before the warning. A bug that
  writes one fails loudly in the test instead of deleting a workspace on a wrong day.

Add `export * from './workspace-cleanup.js';` to `packages/db/src/schema/index.ts`.

Then generate the migration from the schema:

```sh
pnpm --filter @omnivo/db generate --name workspace-cleanup
```

It becomes `0125_workspace-cleanup.sql`: the `ALTER TABLE tenants ADD COLUMN` and the `CREATE TABLE`. Read it before
going on: it must add, never drop or rename (the old API runs while it runs).

### The rules: `0126_workspace-cleanup-rules.sql`

```sh
pnpm --filter @omnivo/db generate --custom --name workspace-cleanup-rules
```

#### 1) The backfill

```sql
-- Step 41 (U2): the last use of every workspace that exists before this step, from what the
-- database already knows. GREATEST skips NULLs, so a workspace with none of the three gets its
-- created_at. The three:
--   - refresh_tokens: one row per refresh, kept after it is used (used_at), with the workspace the
--     tab was in. The best sign: every working tab makes one every 15 minutes
--   - devices.last_sync_at: the device's last sync (0113 gave the migrator a policy to read devices)
--   - users.last_signed_in_at (31a), for the person's last workspace only: it is per person
-- Rows of sessions that ended were deleted with them, so this can be too old, never too new. Too
-- old only means a warning comes early, and the warning is the safety net (U5)
UPDATE tenants t
SET last_active_at = GREATEST(
  t.created_at,
  (SELECT max(rt.created_at) FROM refresh_tokens rt WHERE rt.active_tenant_id = t.id),
  (SELECT max(d.last_sync_at) FROM devices d WHERE d.tenant_id = t.id),
  (SELECT max(u.last_signed_in_at) FROM users u WHERE u.last_tenant_id = t.id)
);
```

This runs as `omnivo_migrator`. Row-level security is forced on `devices`, so the migrator sees its rows only through
a policy; 0113's `platform_person_lookup` gives it that. `refresh_tokens` and `users` have no row-level security. If
the backfill sets every `last_active_at` to `created_at` on the demo, a policy is missing: check with
`SELECT count(*) FROM devices` as the migrator.

Why the backfill matters: without it every workspace would start "used today" (the column's default), and nothing
would be warned for 90 days. That would be safe, but it would also hide a wrong rule for 90 days. With it, the dry run
shows real candidates at once.

#### 2) Who may read and write the column

```sql
-- The console's role reads the last use (the Cleanup page, the workspace page). 0100 named five
-- columns of tenants; this is the sixth
GRANT SELECT (last_active_at) ON tenants TO omnivo_platform;

-- omnivo_app writes it (workspace-activity.ts). The init script's default privileges already gave
-- omnivo_app UPDATE on tenants; said again here so the rule is written where it is used
GRANT UPDATE (last_active_at) ON tenants TO omnivo_app;
```

No other role writes it. The worker's job reads it as `omnivo_platform` and locks the row as `omnivo_app` (41.4).

#### 3) The notices table

```sql
-- Row-level security like every table with tenant_id. omnivo_app has no right at all: a
-- workspace's own code never reads or writes that it was warned
ALTER TABLE workspace_deletion_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_deletion_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON workspace_deletion_notices FROM omnivo_app;

-- The platform's role reads every row (the job and the console look across workspaces), adds a
-- warning and closes it. It may change only the two closing columns
GRANT SELECT, INSERT ON workspace_deletion_notices TO omnivo_platform;
GRANT UPDATE (closed_at, closed_reason) ON workspace_deletion_notices TO omnivo_platform;
CREATE POLICY platform_read ON workspace_deletion_notices
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON workspace_deletion_notices
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_update ON workspace_deletion_notices
  FOR UPDATE TO omnivo_platform USING (true) WITH CHECK (true);

-- 31b's delete (CLAUDE.md: "A new table with tenant_id and RLS gets that policy in its migration")
CREATE POLICY workspace_purge ON workspace_deletion_notices FOR ALL TO omnivo_migrator
  USING (tenant_id = nullif(current_setting('app.purge_tenant', true), '')::uuid);

-- A warning is closed once and never opened again: a reopened row would bring back a delete date
-- that the owner was already told is gone
CREATE FUNCTION workspace_deletion_notices_close_once() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'a closed warning can''t change'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_deletion_notices_closed_once';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER workspace_deletion_notices_close_once
  BEFORE UPDATE ON workspace_deletion_notices
  FOR EACH ROW EXECUTE FUNCTION workspace_deletion_notices_close_once();
```

The `workspace_purge` policy is not optional. Without it, 31b's delete would see no row of this table, delete nothing
in it, then fail on its last check ("rows left in workspace_deletion_notices"), and the whole delete would roll back.
The test `console-people-delete.int.spec.ts` already names any table that misses it, so a forgotten line shows at once.

#### 4) The people of a workspace

```sql
-- Step 41 (U8): every person who has, or had, a membership in the workspace. Removed members too:
-- their membership row goes with the workspace, and then nothing may be left that names them.
-- Read before the delete; after it, each one is asked again with platform_person_delete_blockers().
-- SECURITY DEFINER: omnivo_platform has no right on memberships. 0100's platform_owner_lookup policy
-- lets the migrator read every membership
CREATE FUNCTION platform_workspace_people(workspace uuid)
  RETURNS uuid[]
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT coalesce(array_agg(DISTINCT m.user_id ORDER BY m.user_id), '{}')
  FROM memberships m
  WHERE m.tenant_id = workspace
$$;

REVOKE EXECUTE ON FUNCTION platform_workspace_people(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_workspace_people(uuid) TO omnivo_platform;
```

The view `platform_person_workspaces` (0113) is not enough: it leaves out removed memberships (`deleted_at IS NULL`).
A removed member who has no other workspace would then be left with an account that belongs to nothing.

The function only answers ids. The names and emails for the audit row come from `users`, through the columns 0091 and
0113 already grant.

#### 5) The index the job reads by

```sql
-- The job and the Cleanup page ask "which workspaces were last used before this moment" every hour
CREATE INDEX tenants_last_active_idx ON tenants (last_active_at) WHERE deleted_at IS NULL;
```

`tenants` is small today, but the job reads it every hour for ever, and an index costs nothing here.

Run it on the dev database: `pnpm db:migrate`. Then the Drizzle snapshot is up to date and `pnpm typecheck` passes.

## 41.2 The contracts

### `hourIn()` moves next to `todayIn()`

24d's `hourIn()` (`apps/api/src/billing/subscription-reminders.ts:34`) is private to the reminders. The cleanup needs
the same rule (U6: after 09:00 in the workspace's time zone). Move it into `packages/contracts/src/numbering.ts`
beside `todayIn()`, export it, and import it in `subscription-reminders.ts`. One copy, so the two jobs can never read
the hour differently.

### `packages/contracts/src/workspace-cleanup.ts` (new)

The rules as pure functions, so their unit test walks the days without a database.

```ts
// Step 41: the rules of the unused-workspace cleanup (decisions U1–U12 in
// docs/step-41-workspace-cleanup.en.md). Zod-free and pure: the worker and the console both use it.

export const WORKSPACE_CLEANUP_MODES = ['off', 'dry_run', 'live'] as const;
export type WorkspaceCleanupMode = (typeof WORKSPACE_CLEANUP_MODES)[number];

export const WORKSPACE_NOTICE_CLOSE_REASONS = ['used', 'blocked'] as const;
export type WorkspaceNoticeCloseReason = (typeof WORKSPACE_NOTICE_CLOSE_REASONS)[number];

// U5, U9, U12
export const CLEANUP_IDLE_DAYS = 90;
export const CLEANUP_WARNING_DAYS = 7;
export const CLEANUP_UNCONFIRMED_DAYS = 7;
export const CLEANUP_HOUR = 9;
export const CLEANUP_MAX_DELETES = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CleanupFacts {
  lastActiveAt: Date;
  // platform_workspace_delete_blockers() said anything (U3)
  blocked: boolean;
  // The open warning, or null
  notice: { warnedAt: Date; deletesAt: Date } | null;
  // The hour now in the workspace's time zone (hourIn)
  localHour: number;
}

export type CleanupStep =
  | { kind: 'none' }
  | { kind: 'warn'; deletesAt: Date }
  | { kind: 'close'; reason: WorkspaceNoticeCloseReason }
  | { kind: 'delete' };

// What the job does for one workspace now. The order of the checks is the order of safety:
// a use after the warning wins over everything, then a blocker, and only then the date
export function cleanupStep(facts: CleanupFacts, now: Date): CleanupStep {
  const { notice } = facts;
  if (notice !== null) {
    if (facts.lastActiveAt > notice.warnedAt) return { kind: 'close', reason: 'used' };
    if (facts.blocked) return { kind: 'close', reason: 'blocked' };
    if (now >= notice.deletesAt) return { kind: 'delete' };
    return { kind: 'none' };
  }
  if (facts.blocked) return { kind: 'none' };
  if (facts.lastActiveAt > idleBefore(now)) return { kind: 'none' };
  if (facts.localHour < CLEANUP_HOUR) return { kind: 'none' };
  return { kind: 'warn', deletesAt: new Date(now.getTime() + CLEANUP_WARNING_DAYS * DAY_MS) };
}

// A workspace last used before this moment is unused (U5)
export function idleBefore(now: Date): Date {
  return new Date(now.getTime() - CLEANUP_IDLE_DAYS * DAY_MS);
}

// An account made before this moment that never confirmed its email goes (U9)
export function unconfirmedBefore(now: Date): Date {
  return new Date(now.getTime() - CLEANUP_UNCONFIRMED_DAYS * DAY_MS);
}
```

Why it is written this way:

- **`lastActiveAt > warnedAt` comes first.** If an owner signs in on day 6 and, in the same hour, someone also posts a
  first invoice, the answer is "kept because it was used". Both keep it, but "used" is the reason the owner was told
  would work.
- **A blocker closes an open warning** (`blocked`) instead of leaving it open. An open warning with a blocker would be
  deleted the moment the blocker went (an archived invoice cannot go, but a domain can be removed), on a date the owner
  thinks no longer counts.
- **`now >= deletesAt`, not "the same day".** The delete comes on the first run after the exact moment, so it is never
  early in any time zone.
- **The hour check is only for the warning.** The email should arrive in the morning (24d's rule). The delete may run at
  any hour: the date in the email is a day, and the delete comes on that day at the latest.
- **Strict `>` for `idleBefore`.** A workspace used exactly 90 days ago is not idle yet. One hour either way does not
  matter; the strict rule only makes the unit test's edge plain.

Export it from `packages/contracts/src/index.ts`.

### The audit actions (`packages/contracts/src/platform.ts`)

```ts
  // Step 41 (U11): the cleanup job, the server as the actor. 'workspace.deleted' and 'user.deleted'
  // (31b) are used again for its deletes; the reason in the changes says it was the job
  'workspace.deletion_warned',
  'workspace.deletion_kept',
```

The deletes use 31b's own actions on purpose: the Audit page and the workspace page already show them, and someone
looking for "what happened to xyz" searches one action, not two.

### The outbox event (`apps/api/src/common/outbox/outbox.ts`)

```ts
  // Step 41 (U6): the warning email. Only the notice's id: the worker reads the notice, the
  // workspace and the owners when it sends, so a warning closed in between sends nothing
  'workspace.deletion_warning': z.object({ noticeId: z.uuid() }),
```

And in `apps/api/src/worker/queues.ts`'s `QUEUE_OF`: `'workspace.deletion_warning': 'email'`. The type checks fail
until both are there, because `QUEUE_OF` is a `Record` over every event type.

### The console's route: `packages/contracts/src/console-cleanup.ts` (new)

```ts
import { z } from 'zod';

import { defineRoute } from './define-route.js';
import { WORKSPACE_CLEANUP_MODES } from './workspace-cleanup.js';

// Step 41: what the cleanup will do, worked out at the moment of the request with the job's own
// rules (cleanup-candidates.ts). Nothing here is the job's memory: a dry run writes nothing, so the
// page must work it out itself, and it shows the same list whatever the mode
export const consoleCleanupSchema = z.object({
  mode: z.enum(WORKSPACE_CLEANUP_MODES),
  workspaces: z.array(
    z.object({
      tenantId: z.uuid(),
      name: z.string(),
      subdomain: z.string(),
      lastActiveAt: z.iso.datetime(),
      // 'due': no warning yet, the next run after 09:00 sends it. 'warned': the email went
      state: z.enum(['due', 'warned']),
      warnedAt: z.iso.datetime().nullable(),
      deletesAt: z.iso.datetime().nullable(),
    }),
  ),
  // U9: accounts that never confirmed their email, past the 7 days and with no blocker
  signups: z.array(
    z.object({
      userId: z.uuid(),
      email: z.string(),
      fullName: z.string(),
      createdAt: z.iso.datetime(),
      // The workspace their link opens, or null (31b's R4)
      workspace: z.object({ tenantId: z.uuid(), name: z.string(), subdomain: z.string() }).nullable(),
    }),
  ),
  // More than the page shows: it lists the first 200 of each
  more: z.object({ workspaces: z.boolean(), signups: z.boolean() }),
});
export type ConsoleCleanup = z.output<typeof consoleCleanupSchema>;

export const consoleCleanupRoutes = {
  read: defineRoute({
    method: 'GET',
    path: '/admin/cleanup',
    auth: 'staff',
    staffPermission: 'platform.workspaces.read',
    summary: 'What the unused-workspace cleanup will warn about and delete next',
    response: consoleCleanupSchema,
  }),
} as const;
```

`platform.workspaces.read` (super admin, Support, Finance): the page only reads, and Support is the team that answers
"where did my workspace go". There is no button on the page: the team never deletes or keeps from here (see "What is
not covered"). Copy the exact shape of `defineRoute()` from `console-people.ts` (its field names may differ from the
sketch above), and add the routes to the OpenAPI list the same way `consolePeopleRoutes` is added.

## 41.3 The API

### The writes: `apps/api/src/platform/workspace-activity.ts` (new)

```ts
import { sql } from 'drizzle-orm';

import type { Db } from '../infra/db.js';

// Step 41 (U1, U2): the workspace was used now. At most one write an hour per workspace: the WHERE
// makes every other call a read of one row by its key, which changes nothing and takes no lock.
// The plain connection is omnivo_app, which may update this one column (0126). tenants has no
// row-level security, so no tenant context is needed.
//
// updated_at is not touched: it means "the workspace's own data changed", and a refresh changes
// nothing a person typed (the same rule as 31a's last_signed_in_at)
export async function touchWorkspace(db: Db, tenantId: string): Promise<void> {
  await db.execute(sql`
    UPDATE tenants
    SET last_active_at = now()
    WHERE id = ${tenantId}::uuid
      AND last_active_at < now() - interval '1 hour'
  `);
}
```

Why an hour: the job counts in days (90, 7), so an hour of difference can never change its answer, while a write on
every refresh would be four writes an hour for every open tab on the same row. Why `now()` in SQL and not a `Date`
from Node: the job compares with the database's own clock, so both sides use one clock.

Check one thing before writing this: whether `tenants` has a trigger that runs on any `UPDATE` (`\d tenants` in psql).
0044's sync trigger runs only `AFTER UPDATE OF name`, so it does not fire. If another trigger fires on every update, it
must be limited to its own columns first.

### One line in `AuthService.reissue()` (`apps/api/src/auth/auth.service.ts:654`)

```ts
  private async reissue(input: Parameters<Auth['issueTokens']>[0]): Promise<IssuedTokens> {
    let issued: IssuedTokens;
    try {
      issued = await this.auth.issueTokens(input);
    } catch (error) {
      if (error instanceof AuthError) {
        throw sessionEnded();
      }
      throw error;
    }
    // Step 41 (U1): a token for this workspace is a use of it. After the token is made, so a
    // refused refresh counts nothing. Never fails the request: a lost write costs at most an hour
    // of the 90 days, and a sign-in must never fail because of the cleanup's bookkeeping
    await touchWorkspace(this.db, input.claims.tenantId).catch((error: unknown) => {
      this.logger.warn(`touchWorkspace ${input.claims.tenantId}: ${String(error)}`);
    });
    return issued;
  }
```

`reissue()` is the only way a token is made: `login`, `refresh`, `switchTenant` and the email link all call it, and
the refresh checks the membership before it. So a person removed from the workspace whose old tab still refreshes
gets `access_revoked`, and counts nothing.

Type notes: `input.claims.tenantId` is a `string` (the claims always name the workspace, see the call sites at
`auth.service.ts:500` and `:535`). `let issued: IssuedTokens` with no initial value is fine: TypeScript's definite
assignment check sees that every path through the `try` either sets it or throws. If `AuthService` has no `logger` yet,
add `private readonly logger = new Logger(AuthService.name);`.

Not counted, on purpose: a staff member's work on the workspace in the console (it is the team's, not the workspace's
use), a shop shopper's visit (a launched shop is never deleted anyway, U3), and an email the workspace sends.

### The mode (`apps/api/src/config.ts`)

Like `DOMAINS_MODE` (`config.ts:80`):

```ts
  // Step 41 (U10). Left out: off. The API reads it too, for the console's Cleanup page
  WORKSPACE_CLEANUP_MODE: z.enum(WORKSPACE_CLEANUP_MODES).optional(),
```

and in both the API's and the worker's config objects:

```ts
    cleanupMode: e.WORKSPACE_CLEANUP_MODE ?? 'off',
```

`off` as the default, in every environment, production too: the job deletes only after someone wrote `live` on
purpose. CI and the tests set it per test (41.6). Add `WORKSPACE_CLEANUP_MODE=off` to **both** stacks' `.env` files on
the server before deploy A (the rule in `CLAUDE.md`), and to `infra/staging/.env.example` if it lists the names.

### The sign-in page reads the address (`apps/app/src/routes/login.tsx:57`)

U7: the warning's button is `/login?workspace=nirvorshop`. Today the page takes its hint only from the browser's
memory (`rememberedWorkspace`). Add the address first:

```ts
    // Step 41 (U7): a link that names the workspace (the deletion warning's button) wins over this
    // browser's memory: the owner of two workspaces must open the one the email is about, because
    // only a sign-in into it keeps it. Checked against the same format as the API's hint, so a
    // broken address is ignored, never sent
    const fromLink = workspaceSlugFormat.safeParse(
      new URLSearchParams(window.location.search).get('workspace'),
    );
    const hint = fromLink.success ? fromLink.data : rememberedWorkspace();
```

The API already treats the hint as a hint (`pick-workspace.ts`): a person who is not a member of the named workspace
simply opens their own. So a forwarded link can't open someone else's workspace. If the route uses TanStack Router's
`validateSearch`, read it there instead of `window.location`; the rule is the same.

### One delete for the console and the job: `apps/api/src/platform/person-delete.ts` (new)

31b's `ConsolePeopleService.remove()` (`console-people.service.ts:398`) holds the delete of a person and their
workspace, with its two audit rows. U9 is the same delete, started by the job. Move its middle part into a function
both call, so there is still only one delete:

```ts
// Step 31b's delete of a person and the workspace their link opens, moved here in step 41 so the
// console (a super admin's click) and the cleanup job (U9) run the same steps. The caller has
// locked the person's row and switched to omnivo_platform (asPlatform). Answers what was deleted,
// for the file purge after the commit.
export async function removePersonAndWorkspace(
  tx: Transaction,
  input: {
    userId: string;
    tenantId: string | null;
    person: { email: string; fullName: string };
    reason: string;
    // null: the server (the job). Left out: the staff member behind the request
    actorUserId?: string | null;
  },
): Promise<WorkspaceContents | null> {
  const blockers = await personDeleteBlockers(tx, input.userId, input.tenantId);
  if (blockers.length > 0) throw new PersonNotDeletable(blockers);
  // ...the rest of 31b's body, unchanged: workspaceRef(), deleteWorkspace(), the two
  // platformAudit() calls (now passing actorUserId), deletePerson()
}
```

`ConsolePeopleService.remove()` keeps its lock, its version and email checks and its error mapping, and calls this.
`PersonNotDeletable` is a small `Error` subclass; the console maps it to its existing 409 `console_person_not_deletable`,
and the job logs it and moves on. Run 31b's tests after the move: they must pass unchanged, which is the proof the move
changed nothing.

## 41.4 The worker

### The candidates: `apps/api/src/platform/cleanup-candidates.ts` (new)

The same reads for the job and the console page, so the page shows exactly what the job will do.

```ts
// Step 41: who the cleanup looks at now. Read as omnivo_platform (PlatformDb.staff, read only): the
// workspaces last used 90 days ago or more, and every workspace with an open warning (a warned
// workspace that was used again must be found too, to close its warning). Each with its blockers,
// asked from 31b's function, and its time zone (0100's column grant on tenant_settings).
export async function workspaceCandidates(tx: Transaction, now: Date, limit: number) {
  const rows = await tx
    .select({
      tenantId: tenants.id,
      name: tenants.name,
      subdomain: tenants.slug,
      lastActiveAt: tenants.lastActiveAt,
      timeZone: tenantSettings.timezone,
      noticeId: workspaceDeletionNotices.id,
      warnedAt: workspaceDeletionNotices.warnedAt,
      deletesAt: workspaceDeletionNotices.deletesAt,
      blockers: sql<unknown>`platform_workspace_delete_blockers(${tenants.id})`,
    })
    .from(tenants)
    .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
    .leftJoin(
      workspaceDeletionNotices,
      and(
        eq(workspaceDeletionNotices.tenantId, tenants.id),
        isNull(workspaceDeletionNotices.closedAt),
      ),
    )
    .where(
      and(
        isNull(tenants.deletedAt),
        or(lt(tenants.lastActiveAt, idleBefore(now)), isNotNull(workspaceDeletionNotices.id)),
      ),
    )
    // The longest unused first: if a run stops at the limit, the oldest go first
    .orderBy(asc(tenants.lastActiveAt), asc(tenants.id))
    .limit(limit + 1);
  return {
    more: rows.length > limit,
    rows: rows.slice(0, limit).map((row) => ({
      ...row,
      // Parsed with the contract's enum, like workspace-delete.ts: a code added in SQL without
      // one in the contract fails in the test, not quietly here
      blockers: z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS)).parse(row.blockers),
    })),
  };
}
```

Notes:

- **`sql<unknown>` and a parse, never `sql<string[]>`.** The driver gives a Postgres `text[]` as a JavaScript array,
  but nothing checks it. The `<string[]>` form would be a type that only looks checked (rule 3).
- **`limit + 1`** tells "there are more" without a second count query.
- **The blockers are worked out for every candidate.** The function opens the purge setting and clears it again
  (0123), which is allowed in a read-only transaction. It runs a few `EXISTS` queries per workspace, hourly, on a list
  that is small once the first runs have deleted the backlog.
- A blocked workspace without a warning stays in the result (the job answers `none` for it). The console leaves it out
  (41.5), so its list is only what will happen.

The unconfirmed accounts (U9), in the same file:

```ts
// Step 41 (U9): accounts older than 7 days that never confirmed their email, with the workspace
// their link opens (or none: 31b's R4). 0113's column grants on users and email_verifications,
// and its platform_read policy on email_verifications. The blockers are asked per person by the
// job, inside its transaction (31b's own rule), so this list may hold a few that will be refused
export async function unconfirmedCandidates(tx: Transaction, now: Date, limit: number) {
  const rows = await tx
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      createdAt: users.createdAt,
      tenantId: emailVerifications.tenantId,
    })
    .from(users)
    .leftJoin(
      emailVerifications,
      and(eq(emailVerifications.userId, users.id), isNull(emailVerifications.verifiedAt)),
    )
    .where(
      and(
        isNull(users.deletedAt),
        eq(users.emailVerified, false),
        lt(users.createdAt, unconfirmedBefore(now)),
      ),
    )
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(limit + 1);
  return { more: rows.length > limit, rows: rows.slice(0, limit) };
}
```

A person who confirmed by hand (31a) has `email_verified = true` and is never a candidate. A staff member who never
confirmed is listed, then refused by the `staff` blocker in the job, so the team's own accounts are safe even here.

### The job: `apps/api/src/platform/workspace-cleanup.ts` (new)

```ts
// Step 41 (U5–U12): every hour, the unused workspaces and the unconfirmed sign-ups. Provided by
// WorkerModule only.
//
// Like 24d's reminders: the candidates are read across every workspace as omnivo_platform, then
// each one is judged again in its own short transaction, with the workspace's row locked. The lock
// is the answer to the one race that matters: a person signing in at the moment of the delete.
// touchWorkspace's UPDATE waits for the lock; if the job deletes, the update then finds no row and
// the sign-in finds no membership; if the person was first, the job reads the new last_active_at
// and keeps the workspace.
@Injectable()
export class WorkspaceCleanup {
  private readonly logger = new Logger(WorkspaceCleanup.name);

  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(DB) private readonly db: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly entitlements: EntitlementService,
    private readonly storagePurge: StoragePurgeQueue,
  ) {}

  async run(now: Date = new Date()): Promise<CleanupCounts> {
    const counts: CleanupCounts = { warned: 0, kept: 0, deleted: 0, signups: 0 };
    // U10: dry_run and off write nothing at all. The console works the list out itself
    if (this.config.cleanupMode !== 'live') return counts;

    const found = await this.platformDb.staff(
      async (tx) => ({
        workspaces: await workspaceCandidates(tx, now, 500),
        signups: await unconfirmedCandidates(tx, now, CLEANUP_MAX_DELETES),
      }),
      { readOnly: true },
    );

    for (const candidate of found.workspaces.rows) {
      // U12: once this run has deleted its share, it only warns and closes
      const mayDelete = counts.deleted < CLEANUP_MAX_DELETES;
      try {
        const done = await this.judge(candidate.tenantId, now, mayDelete);
        if (done !== null) counts[done] += 1;
      } catch (error) {
        // One broken workspace never stops the others; the next hour tries it again
        this.logger.error(`cleanup ${candidate.tenantId}: ${String(error)}`);
      }
    }
    for (const signup of found.signups.rows) {
      try {
        if (await this.removeSignup(signup)) counts.signups += 1;
      } catch (error) {
        this.logger.error(`cleanup signup ${signup.userId}: ${String(error)}`);
      }
    }
    return counts;
  }
```

`500` workspaces a run for the warnings and the closes: those are cheap (an insert and an outbox event). The deletes
stop at 20 (U12). In `dry_run` the method returns before reading anything, so a dry run on production is truly
harmless; the console page is where its result is seen.

One workspace:

```ts
  // The workspace judged again on its locked row. Answers what was done, or null
  private async judge(
    tenantId: string,
    now: Date,
    mayDelete: boolean,
  ): Promise<'warned' | 'kept' | 'deleted' | null> {
    let deleted: { contents: WorkspaceContents } | null = null;
    const done = await runWithTenant(tenantId, () =>
      this.withTenant(async (tx) => {
        // As omnivo_app first: FOR UPDATE needs the UPDATE right, which the platform's role has not
        const [row] = await tx
          .select({ lastActiveAt: tenants.lastActiveAt, name: tenants.name, slug: tenants.slug })
          .from(tenants)
          .where(and(eq(tenants.id, tenantId), isNull(tenants.deletedAt)))
          .for('update');
        if (row === undefined) return null;
        await asPlatform(tx);

        const blockers = await workspaceDeleteBlockers(tx, tenantId);
        const [notice] = await tx
          .select()
          .from(workspaceDeletionNotices)
          .where(
            and(
              eq(workspaceDeletionNotices.tenantId, tenantId),
              isNull(workspaceDeletionNotices.closedAt),
            ),
          );
        const timeZone = await timeZoneOf(tx, tenantId);
        const step = cleanupStep(
          {
            lastActiveAt: row.lastActiveAt,
            blocked: blockers.length > 0,
            notice: notice === undefined ? null : notice,
            localHour: hourIn(timeZone, now),
          },
          now,
        );

        switch (step.kind) {
          case 'none':
            return null;
          case 'warn':
            return (await this.warn(tx, tenantId, row.lastActiveAt, now, step.deletesAt)) ? 'warned' : null;
          case 'close':
            // notice is there: only an open warning can be closed (cleanupStep's first branch)
            if (notice === undefined) return null;
            await this.close(tx, tenantId, notice.id, step.reason);
            return 'kept';
          case 'delete':
            if (!mayDelete || notice === undefined) return null;
            deleted = { contents: await this.deleteAll(tx, tenantId, row, notice) };
            return 'deleted';
          default: {
            const never: never = step;
            return never;
          }
        }
      }),
    );
    // After the commit, like 31b: neither may undo the delete, and neither throws
    if (deleted !== null) await this.afterDelete(tenantId, deleted.contents);
    return done;
  }
```

Notes:

- **`workspaceDeleteBlockers()`** is a new export in `workspace-delete.ts`, next to `personDeleteBlockers()`, with the
  same parse: `SELECT platform_workspace_delete_blockers(${tenantId}::uuid) AS blockers`.
- **`timeZoneOf()`** reads `tenant_settings.timezone` (0100's grant) and falls back to
  `DEFAULT_SETTINGS.timezone`, like the reminders.
- **The `switch` ends with a `never` check,** so a fifth kind of step added to `cleanupStep()` later fails the type
  check here instead of silently doing nothing.
- **`deleted` is set inside the callback and read after it.** TypeScript narrows a `let` that a callback assigns back to
  its declared type, which is why it is an object or `null`, not left undefined. If the type checker still complains,
  return the contents from the transaction instead, like 31b's `remove()` does.

The warning:

```ts
  private async warn(
    tx: Transaction,
    tenantId: string,
    lastActiveAt: Date,
    now: Date,
    deletesAt: Date,
  ) {
    // warnedAt is the job's clock, like deletesAt, never the database's default: the two must
    // agree, and a use after it (lastActiveAt > warnedAt) closes the warning
    const [added] = await tx
      .insert(workspaceDeletionNotices)
      .values({ tenantId, lastActiveAt, warnedAt: now, deletesAt })
      .onConflictDoNothing()
      .returning({ id: workspaceDeletionNotices.id });
    // Another run got there first (the partial unique index)
    if (added === undefined) return false;
    await platformAudit(tx, {
      action: 'workspace.deletion_warned',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actorUserId: null,
      changes: { deletesAt: { from: null, to: deletesAt.toISOString() } },
    });
    // The outbox is the workspace's table: as omnivo_app, in the same transaction, so the row and
    // the email commit together (24d's rule): never twice, never lost
    await asApp(tx, () => emit(tx, 'workspace.deletion_warning', { noticeId: added.id }));
    return true;
  }
```

The close:

```ts
  private async close(
    tx: Transaction,
    tenantId: string,
    noticeId: string,
    reason: WorkspaceNoticeCloseReason,
  ) {
    await tx
      .update(workspaceDeletionNotices)
      .set({ closedAt: sql`now()`, closedReason: reason })
      .where(eq(workspaceDeletionNotices.id, noticeId));
    await platformAudit(tx, {
      action: 'workspace.deletion_kept',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actorUserId: null,
      changes: { reason: { from: null, to: reason } },
    });
  }
```

No email when a workspace is kept: the owner signed in, so the owner already knows. A `blocked` close sends none
either: the workspace started real work, which is good news for nobody to be told about.

The delete:

```ts
  // U8: the workspace, then each of its people who has nothing else. 31b's functions, in order
  private async deleteAll(
    tx: Transaction,
    tenantId: string,
    workspace: { name: string; slug: string },
    notice: { warnedAt: Date; lastActiveAt: Date },
  ): Promise<WorkspaceContents> {
    // Read before the delete: after it, the memberships are gone
    const people = await workspacePeople(tx, tenantId);
    const contents = await deleteWorkspace(tx, tenantId);
    await platformAudit(tx, {
      action: 'workspace.deleted',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actorUserId: null,
      changes: {
        reason: { from: null, to: `Not used since ${notice.lastActiveAt.toISOString()}; warned ${notice.warnedAt.toISOString()}` },
        name: { from: workspace.name, to: null },
        subdomain: { from: workspace.slug, to: null },
        rows: { from: Object.values(contents.rows).reduce((sum, n) => sum + n, 0), to: 0 },
        files: { from: contents.files.length + contents.shopImages.length, to: 0 },
      },
    });

    for (const userId of people) {
      // A savepoint per person: a refusal (a row elsewhere names them) undoes only that person,
      // never the workspace's delete above
      await tx.transaction(async (sp) => {
        const blockers = await personDeleteBlockers(sp, userId, null);
        // A confirmed email is no reason to keep someone whose only workspace is gone (31b needed
        // it; this job does not). Staff and other workspaces still keep the account
        if (blockers.some((code) => code !== 'email_confirmed')) return;
        const person = await personRef(sp, userId);
        if (person === undefined) return;
        await deletePerson(sp, userId);
        await platformAudit(sp, {
          action: 'user.deleted',
          entityType: 'user',
          entityId: userId,
          workspaceId: tenantId,
          actorUserId: null,
          changes: {
            reason: { from: null, to: 'Their only workspace was deleted for not being used' },
            email: { from: person.email, to: null },
            fullName: { from: person.fullName, to: null },
          },
        });
      }).catch((error: unknown) => {
        if (!isAnyForeignKeyViolation(error)) throw error;
        this.logger.warn(`cleanup ${tenantId}: kept person ${userId}: a row elsewhere names them`);
      });
    }
    return contents;
  }
```

Why each part:

- **`platform_delete_workspace()` checks the blockers a third time,** under its own lock, and refuses with
  `workspace_not_deletable`. The job lets that error end the transaction: nothing is deleted, the error is logged, and
  the next run closes the warning as `blocked`.
- **`personDeleteBlockers(sp, userId, null)`** asks the person's own blockers only (`null` = no workspace of theirs to
  ask about, 31b's R4). The workspace's members are gone by then, so `other_workspaces` is true only for a real other
  workspace.
- **The savepoint and its `.catch()`.** Drizzle's nested `tx.transaction()` is a `SAVEPOINT`. Without it, one foreign
  key error would abort the whole Postgres transaction and the workspace's delete would roll back with it.
- **`personRef()`** reads `users.email` and `users.full_name` (0091's grant), for the audit row: after the delete it is
  the only record of who it was.
- **The reason is English, fixed text.** The Audit page shows it to the team, and the team's console is English only.

After the commit:

```ts
  private async afterDelete(tenantId: string, contents: WorkspaceContents): Promise<void> {
    // The cached plan would answer for a workspace that is gone for 5 minutes
    await this.entitlements.invalidate([tenantId]);
    const { files, shopImages } = contents;
    if (files.length + shopImages.length > 0) {
      await this.storagePurge.add({ tenantId, files, shopImages });
    }
  }
```

Both copy 31b. `StoragePurgeQueue` is the API's own BullMQ queue (`storage`); a queue's producer works in any process,
so add `StoragePurgeQueue` to `WorkerModule`'s providers (`worker.module.ts`), next to `EntitlementService` (line 257).
The worker's own `StoragePurgeRunner` then deletes the files, as for the console's delete.

The unconfirmed account:

```ts
  // U9: 31b's delete, started by the job. The person locked as omnivo_app, then the shared delete
  private async removeSignup(signup: { userId: string; tenantId: string | null }) {
    let contents: WorkspaceContents | null = null;
    try {
      contents = await this.db.transaction(async (tx) => {
        const person = await lockPerson(tx, signup.userId);
        // Confirmed a moment ago: no longer a candidate
        if (person.emailVerified) return null;
        await asPlatform(tx);
        return removePersonAndWorkspace(tx, {
          userId: signup.userId,
          tenantId: signup.tenantId,
          person,
          reason: `Email not confirmed within ${String(CLEANUP_UNCONFIRMED_DAYS)} days`,
          actorUserId: null,
        });
      });
    } catch (error) {
      // A blocker (an invitation was sent, a member joined): kept, and asked again next hour
      if (error instanceof PersonNotDeletable) return false;
      throw error;
    }
    if (signup.tenantId !== null && contents !== null) {
      await this.afterDelete(signup.tenantId, contents);
    }
    return true;
  }
```

`lockPerson()` moves from `console-people.service.ts` into `person-delete.ts` with the rest, and is exported. The
deletes of unconfirmed accounts count toward their own limit (`unconfirmedCandidates(…, CLEANUP_MAX_DELETES)`), so the
two kinds never starve each other.

### The schedule

`apps/api/src/worker/queues.ts`:

```ts
// Step 41: every hour, the unused workspaces and the unconfirmed sign-ups (U5, U9). Hourly: a
// warning goes on the first run after 09:00 in the workspace's time zone, like the reminders
export const WORKSPACE_CLEANUP = 'workspaces.cleanup';

  async scheduleWorkspaceCleanup(): Promise<void> {
    await this.queues.jobs.upsertJobScheduler(
      'workspaces-cleanup',
      { every: HOUR_MS },
      { name: WORKSPACE_CLEANUP },
    );
  }
```

`apps/api/src/worker/job-runner.ts`, next to the reminders (line 93 and line 162):

```ts
    await this.queues.scheduleWorkspaceCleanup();

    // Step 41: no retries of its own, like the sweeps; the next run is an hour later
    if (job.name === WORKSPACE_CLEANUP) {
      const done = await this.cleanup.run();
      if (done.warned + done.kept + done.deleted + done.signups > 0) {
        this.logger.log(`cleanup: ${JSON.stringify(done)}`);
      }
      return;
    }
```

The scheduler is added in every mode. The job itself checks the mode on each run, so changing `.env` and restarting
the worker is enough to move from `dry_run` to `live`, or back to `off` in an emergency.

### The warning email: `apps/api/src/mail/workspace-deletion-email.ts` (new)

First, the frame. `EmailBody` in `apps/api/src/mail/layout.ts:14` gets two optional fields:

```ts
  // Step 41: a small line above the title ("Action required") and a title in bold. Left out by
  // every other email, so they look exactly as before
  eyebrow?: string;
  title?: string;
```

In `emailHtml()`, before the intro, and both through `escapeHtml` like the rest:

```ts
  const eyebrow =
    body.eyebrow === undefined
      ? ''
      : `<p style="margin:0 0 8px;font-size:12px;font-weight:500;color:#B25E09">${escapeHtml(body.eyebrow)}</p>`;
  const title =
    body.title === undefined
      ? ''
      : `<p style="margin:0 0 16px;font-size:20px;font-weight:600;line-height:1.3">${escapeHtml(body.title)}</p>`;
```

`#B25E09` is the App UI's `warn` color (the eyebrow says "act now", which is `warn`'s meaning, never `crit`: nothing
has gone yet). Inline styles only, like the rest of the layout, because mail apps drop `<style>`. `emailText()` gets the
same two lines, the eyebrow in capitals. Every existing email's spec must pass unchanged.

Then the template, built like `subscription-reminder-email.ts`, one language per email, with the words agreed on
2026-11-29:

```ts
// Step 41 (U6, U7): the one warning before an unused workspace is deleted. Omnivo's own email, one
// per owner, in that owner's language. The button opens the sign-in of that workspace: signing in
// is what keeps it, so a forwarded email gives nobody else anything
interface WorkspaceDeletionEmailInput {
  to: string;
  language: LanguageCode;
  name: string;
  workspace: string;
  // Already in the language's words and digits: "30 Nov 2026" / "৩০ নভে, ২০২৬"
  deletesOn: string;
  lastUsedOn: string;
  signInUrl: string;
}

const COPY = {
  en: {
    subject: (i: WorkspaceDeletionEmailInput) => `${i.workspace} will be deleted on ${i.deletesOn}`,
    eyebrow: 'Action required',
    title: (i: WorkspaceDeletionEmailInput) => `Your workspace will be deleted on ${i.deletesOn}`,
    intro: (i: WorkspaceDeletionEmailInput) =>
      `Hi ${i.name}, nobody has used ${i.workspace} since ${i.lastUsedOn}, so it will be deleted on ${i.deletesOn}. ` +
      `After that day every record in it (accounts, stock, customers, files and the online shop) is deleted and cannot be brought back. ` +
      `To keep it, sign in before ${i.deletesOn}. Signing in once is enough.`,
    button: 'Keep my workspace',
    why: (i: WorkspaceDeletionEmailInput) => `You get this email because you are an owner of ${i.workspace} on Omnivo.`,
    thanks: 'Thanks, the Omnivo team',
  },
  bn: {
    subject: (i: WorkspaceDeletionEmailInput) => `${i.workspace} ${i.deletesOn} তারিখে মুছে ফেলা হবে`,
    eyebrow: 'জরুরি',
    title: (i: WorkspaceDeletionEmailInput) => `আপনার workspace ${i.deletesOn} তারিখে মুছে ফেলা হবে`,
    intro: (i: WorkspaceDeletionEmailInput) =>
      `${i.name}, ${i.lastUsedOn}-এর পর থেকে ${i.workspace} কেউ ব্যবহার করেননি, তাই এটা ${i.deletesOn} তারিখে মুছে ফেলা হবে। ` +
      `ওই দিনের পর এর সব তথ্য (হিসাব, স্টক, কাস্টমার, ফাইল আর অনলাইন শপ) মুছে যাবে, আর ফেরত আনা যাবে না। ` +
      `রাখতে চাইলে ${i.deletesOn}-এর আগে সাইন ইন করুন। একবার সাইন ইন করলেই হবে।`,
    button: 'Workspace রাখুন',
    why: (i: WorkspaceDeletionEmailInput) => `আপনি Omnivo-তে ${i.workspace}-এর একজন owner বলে এই ইমেইল পেয়েছেন।`,
    thanks: 'ধন্যবাদ, Omnivo টিম',
  },
} satisfies Record<LanguageCode, unknown>;

export function workspaceDeletionEmail(input: WorkspaceDeletionEmailInput): MailMessage {
  const copy = COPY[input.language];
  const body: EmailBody = {
    language: input.language,
    eyebrow: copy.eyebrow,
    title: copy.title(input),
    intro: copy.intro(input),
    button: { label: copy.button, href: input.signInUrl },
    footer: [copy.why(input), copy.thanks],
  };
  return { to: input.to, subject: copy.subject(input), html: emailHtml(body), text: emailText(body) };
}
```

Notes:

- **The words live in the template, not in `en.ts`/`bn.ts`,** like every other email (CLAUDE.md's draft says so).
- **`satisfies Record<LanguageCode, unknown>`** makes the type check fail if a third language is added and this email
  forgets it, without widening `COPY`'s own type (so `COPY.bn.subject` stays a function).
- **The names are typed by people** (the workspace's name, the owner's name). The layout escapes every field, so the
  template never builds HTML itself.
- The draft's extra sentence for a lapsed plan ("If its plan has ended, choose a plan after you sign in.") is not
  needed: a workspace that ever paid is never a candidate (U3), and a trial that ended is on the Free plan or read only,
  where signing in is still allowed and still keeps it.
- Match `MailMessage`'s real field names from `mail.service.ts`; the sketch above assumes `to`, `subject`, `html`,
  `text`.

### The handler: `apps/api/src/platform/deletion-warning.handler.ts` (new)

```ts
// Step 41 (U6): the warning, emailed to every owner of the workspace, each in their own language.
// Read when it sends: the notice (as omnivo_platform: the app's role has no right on it), then the
// workspace, its time zone and its owners (as omnivo_app, the workspace's own rows). A warning
// closed since (someone signed in a minute after the job) sends nothing.
@Injectable()
export class DeletionWarningEmailHandler implements EventHandler<'workspace.deletion_warning'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  async handle(event: OutboxEvent<'workspace.deletion_warning'>): Promise<void> {
    const tenantId = getTenantId();
    const job = await this.withTenant(async (tx) => {
      const notice = await asPlatformRead(tx, (ptx) =>
        ptx
          .select()
          .from(workspaceDeletionNotices)
          .where(eq(workspaceDeletionNotices.id, event.payload.noticeId)),
      );
      if (notice === undefined || notice.closedAt !== null) return null;
      const [workspace] = await tx
        .select({ name: tenants.name, slug: tenants.slug, timeZone: tenantSettings.timezone })
        .from(tenants)
        .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      const owners = await tx
        .selectDistinct({ email: users.email, fullName: users.fullName, language: users.language })
        .from(memberships)
        .innerJoin(membershipRoles, /* the membership's roles, not deleted */)
        .innerJoin(roles, /* kind = 'owner', not deleted */)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(isNull(memberships.deletedAt), isNull(users.deletedAt)));
      return { notice, workspace, owners };
    });
    if (job === null || job.workspace === undefined) return;

    const timeZone = job.workspace.timeZone ?? DEFAULT_SETTINGS.timezone;
    for (const owner of job.owners) {
      const language = owner.language ?? 'en';
      await this.mail.send(
        workspaceDeletionEmail({
          to: owner.email,
          language,
          name: owner.fullName,
          workspace: job.workspace.name,
          deletesOn: formatIsoDate(todayIn(timeZone, job.notice.deletesAt), language),
          lastUsedOn: formatIsoDate(todayIn(timeZone, job.notice.lastActiveAt), language),
          signInUrl: `${this.config.appOrigin}/login?workspace=${encodeURIComponent(job.workspace.slug)}`,
        }),
      );
    }
  }
}
```

Notes:

- **The owners' query** is the rule of `holds-permission.ts` and 0100's `platform_workspace_owners` view: a membership
  not removed, with a role whose `kind` is `owner`, neither deleted. Copy the joins from
  `apps/api/src/notifications/recipients.ts:49`, leaving out the permission part (U6: owners only, not billing
  managers).
- **`asPlatformRead()`** stands for "switch to `omnivo_platform` for one read and back". Use `asPlatform(tx)` before
  the notice's read and wrap the rest in `asApp(tx, …)`, the same pair the reminders' job uses (`billing-roles.ts`).
- **The dates are worked out in the workspace's time zone** with `todayIn()`, then formatted with the UI's format
  (`formatIsoDate`): a delete at 01:00 Dhaka time is that day in Dhaka, not the day before in UTC.
- **A workspace with no owner left** (support removed the last one) sends nothing. The delete still comes on its date:
  nobody could have signed in as an owner to keep it, and any member's sign-in still keeps it.
- Register it in `apps/api/src/worker/handlers.ts` next to `BillingReminderEmailHandler`, and add it to
  `WorkerModule`'s providers.

## 41.5 The console's Cleanup page

### The API: `apps/api/src/console/console-cleanup.service.ts` and `.controller.ts` (new)

The service reads, as `omnivo_platform`, read only, with the two functions of 41.4, and shapes the answer:

```ts
  async read(): Promise<ConsoleCleanup> {
    const now = new Date();
    const found = await this.platformDb.staff(
      async (tx) => ({
        workspaces: await workspaceCandidates(tx, now, 200),
        signups: await unconfirmedCandidates(tx, now, 200),
      }),
      { readOnly: true },
    );
    return {
      mode: this.config.cleanupMode,
      // Only what will happen: a blocked workspace with no warning is never touched (U3)
      workspaces: found.workspaces.rows
        .filter((row) => row.blockers.length === 0 || row.noticeId !== null)
        .map((row) => ({
          tenantId: row.tenantId,
          name: row.name,
          subdomain: row.subdomain,
          lastActiveAt: row.lastActiveAt.toISOString(),
          state: row.noticeId === null ? 'due' : 'warned',
          warnedAt: row.warnedAt?.toISOString() ?? null,
          deletesAt: row.deletesAt?.toISOString() ?? null,
        })),
      signups: /* the rows, each with its workspace's name and subdomain, or null */,
      more: { workspaces: found.workspaces.more, signups: found.signups.more },
    };
  }
```

A warned workspace that got a blocker stays in the list until the next run closes it: the page shows the real state,
not the next one. The signups' list does not ask each person's blockers (that would be 200 function calls per page
view); a person refused by a blocker simply stays on the list, and the page says so in one line. The controller is one
`GET`, like `console-people.controller.ts`; add both to `console.module.ts`.

### The screen: `apps/admin/src/routes/cleanup.tsx` (new)

On the App UI design system, like People and Workspaces:

- **The sidebar:** "Cleanup" after Workspaces, icon `Delete02`, with `platform.workspaces.read`.
- **The page header:** "Cleanup", the description "Workspaces nobody has used for 90 days, and sign-ups that never
  confirmed their email. Nothing with books, payments or an open shop is ever here."
- **The mode** as a document notice under the header: `off` neutral ("The cleanup is off. Nothing is warned or
  deleted."), `dry_run` neutral with `InformationCircle` ("Dry run. This is what would happen; nothing is sent or
  deleted."), `live` `warn` with `Alert02` ("Live. Warnings are emailed and workspaces are deleted on their date.").
- **"Unused workspaces"**, a section header, then a data table (cards on a phone), not sortable, in the API's order:
  Workspace (the `Building06` tile, the name as a link to its console page, the subdomain in `Geist Mono` `ink-3`),
  Last used (the date, and "93 days ago" in `ink-3`), State (a pill: `brand` "Warning goes next" with `Clock01` for
  `due`, `warn` "Warned" with `Mail01` for `warned`), Deletes on (the date, or "7 days after the warning"). Empty:
  "No unused workspace" (`CheckmarkCircle02`).
- **"Sign-ups not confirmed"**, the same kind of table: Person (the name, the email), Signed up (date), Workspace (name
  and subdomain, or "None"), and one line under the table: "Deleted on the next run. Someone who was invited or invited
  others stays until they are removed."
- **More than 200:** a 13px `ink-3` line "Showing the first 200." under the table.
- Online only, like every console page.

The workspace page (`apps/admin/src/routes/workspace.tsx`) gets one `warn` document notice (`Hourglass`) while it has
an open warning: "Not used since 28 Aug 2026. Its owners were warned on 23 Nov 2026; it is deleted on 30 Nov 2026
unless someone signs in." For that, `GET /admin/workspaces/:tenantId` answers one more field, `deletionNotice: { warnedAt,
deletesAt, lastActiveAt } | null` (default `null` in the schema, so the mock and the old console keep working), read
in `console-workspace-read.ts`.

The words go into `packages/i18n/src/locales/admin/en.ts` (English only, the console's rule). The mock API
(`apps/admin/src/mocks/`) gets a `GET /admin/cleanup` answer with two workspaces (one `due`, one `warned`) and one
sign-up, in `dry_run`.

### As built (deploy B, 2026-12-23)

A few small points differ from the plan above:

- The answer also has `serverTime`. The page counts "94 days ago" from the server's clock, not the computer's, like
  every other console page, so a wrong clock on the team's computer never says 89 days for 91.
- The limit of 200 is one constant, `CONSOLE_CLEANUP_LIMIT` in `console-cleanup.ts`.
- The sign-ups' workspaces are read with one query (`inArray` on the ids), not one per row.
- In the sidebar, Cleanup comes after People (a super admin's list is Workspaces, People, Cleanup), because helping
  a person is daily work and the cleanup list is read less often. Support and Finance see Workspaces, then Cleanup.
- A workspace row opens its console page. A sign-up row opens nothing: the People page needs
  `platform.accounts.read`, which Support does not have.
- The mock has two new trial workspaces, Comilla Traders (due) and Narayanganj Knit (warned, with its
  `deletionNotice`), and the sign-up Monirul Haque of Jashore Pharma.
- Tests: `apps/admin/e2e/cleanup.e2e.ts` (the lists and pills, the workspace page's notice, Support reads it, a
  catalog manager has no link and is sent away from `/cleanup`), and a describe block at the end of
  `workspace-cleanup.int.spec.ts`: the page lists a due and a warned workspace and the sign-up, leaves out a
  blocked one and a used one, the workspace page has `deletionNotice`, reading writes nothing, a catalog manager
  gets 403 and no token gets 401.

## 41.6 Tests

### Unit: `packages/contracts/src/workspace-cleanup.spec.ts`

`cleanupStep()` walked day by day with fixed dates:

- used 89 days ago: `none`; 91 days ago at 08:59 local: `none`; at 09:00: `warn`, with `deletesAt` 7 days later.
- blocked and 200 days old: `none`.
- warned, used on day 3: `close` / `used`; warned, blocker on day 3: `close` / `blocked`; warned, used **and** blocked:
  `used`.
- warned, day 6 and 23 hours: `none`; exactly `deletesAt`: `delete`; `deletesAt` at 02:00 local: still `delete` (the
  hour rule is the warning's only).

### Email: `apps/api/src/mail/workspace-deletion-email.spec.ts`

Both languages: the subject, the title, the dates as given, the button's address, the footer. A workspace named
`<b>Rahman & Sons</b>` comes out escaped in the HTML and as typed in the text. The existing email specs still pass
(the layout's two new fields are optional).

### Integration: `apps/api/src/platform/workspace-activity.int.spec.ts`

- A sign-in, a refresh and a switch each move `last_active_at` of their workspace (set it to 2 hours ago first).
- A second refresh in the same hour writes nothing (the value stays).
- A refresh refused (`access_revoked` for a removed member) writes nothing.
- A sign-in into workspace A leaves workspace B alone.

### Integration: `apps/api/src/platform/workspace-cleanup.int.spec.ts`

Each test makes its own workspaces and moves their clocks with SQL (`UPDATE tenants SET last_active_at = …` as the
migrator), then calls `WorkspaceCleanup.run(now)` with a fixed `now`.

- **Off and dry run do nothing:** a 100-day-old workspace stays, no notice row, no outbox event, no audit row.
- **Live warns once:** one notice, one `workspace.deletion_warning` event, one audit row; a second run in the same hour
  adds nothing; a run before 09:00 in the workspace's time zone adds nothing.
- **The email:** the handler sends one email per owner, in each owner's language, and none to a member who is not an
  owner; with the notice closed first, it sends nothing.
- **A sign-in keeps it:** warn, sign in through the real `/auth/login`, run 8 days later: the notice is `used`, the
  workspace and its data are there, a `workspace.deletion_kept` audit row exists.
- **The delete:** warn, run 7 days later: the workspace, its rows, its notice and its owner (whose only workspace it
  was) are gone; a member who is also in another workspace keeps the account and the other membership; a removed
  member with nothing else is gone too; a staff member who was a member keeps the account; the files are on the
  `storage` queue; `workspace.deleted` and one `user.deleted` per person are in the platform audit log.
- **Every blocker keeps it,** one test each: a posted journal entry, a POS sale, a shop order, a plan payment (also a
  failed one), a granted design, a launched shop, an own domain. Each also with an open warning: the next run closes it
  `blocked`.
- **The limit:** 25 warned workspaces past their date: one run deletes 20, the next run the other 5.
- **Unconfirmed sign-ups:** an account 8 days old that never confirmed goes, with its workspace; one 6 days old stays;
  one with an open invitation in its workspace stays; a staff member's unconfirmed account stays.
- **The race:** start a `judge()` that holds the tenant's lock (a test hook, or two connections), sign in meanwhile:
  after both, either the workspace is gone and the sign-in failed, or the workspace is there with its notice `used`.
  Never a workspace that is gone with a sign-in that succeeded.

### The tenant leak spec: `apps/api/src/console/console.tenant-leak.int.spec.ts`

- `omnivo_app` can't read, insert or update `workspace_deletion_notices`.
- `omnivo_app` can't run `platform_workspace_people()`.
- `omnivo_platform` can update only `closed_at` and `closed_reason`, and a closed notice can't change (the trigger).
- `console-people-delete.int.spec.ts`'s check that every table with `tenant_id` and row-level security has
  `workspace_purge` passes with the new table.

### Console: `apps/admin/e2e/cleanup.e2e.ts`

On the mock: the page lists the two workspaces with their pills, the sign-up, the dry run's notice, and a workspace's
name opens its page with the warning's notice. A Catalog manager (no `platform.workspaces.read`) has no Cleanup link.

### Break it on purpose

Run each, see the named test fail, then put it back:

1. Remove the `workspace_purge` policy line from 0126: `console-people-delete.int.spec.ts` names the table, and the
   delete test fails with `workspace_delete_incomplete`.
2. Swap the first two branches of `cleanupStep()` (blocker before use): the unit test "used and blocked" fails.
3. Drop the `.for('update')` in `judge()`: the race test fails (or becomes flaky: run it 20 times).
4. Remove the savepoint around a person's delete and make one person undeletable (a row in another workspace): the
   workspace's delete rolls back, and the delete test fails.
5. Set `WORKSPACE_CLEANUP_MODE=dry_run` in the live test: it fails, proving the dry run writes nothing.

## 41.7 Checks (rule 8)

| Check | Where |
| ----- | ----- |
| `pnpm typecheck`, the unit tests, `pnpm format` | here |
| `workspace-activity.int.spec.ts`, `workspace-cleanup.int.spec.ts`, `console-people-delete.int.spec.ts` (after the move of 31b's delete), `console-people.int.spec.ts`, `console.tenant-leak.int.spec.ts`, `auth.int.spec.ts` | here, by name |
| `apps/admin/e2e/cleanup.e2e.ts`, the app's login e2e | here, by name |
| Bundle size, OpenAPI, boundaries | here |
| `pnpm db:migrate` on the dev database, and the backfill checked (`SELECT slug, last_active_at FROM tenants ORDER BY last_active_at`) | here |
| The "break it on purpose" list above | here |
| The full integration suite, the full e2e suites, lint, build | left to CI |

The step's guide says at the end which of these ran and which were left to CI, so nobody reads "not run" as "passed".

### On production

1. Deploy A with `WORKSPACE_CLEANUP_MODE=off` in both `.env` files. Check `last_active_at` of a few workspaces the team
   knows are used (nirvorshop, Sunan Mart): they must be today, and they must move after a sign-in.
2. Deploy B, set `dry_run`, restart the worker. Read the Cleanup page every few days for at least 2 weeks. Every
   workspace on it must be one the team agrees is unused. A known active workspace on the list is a bug: set `off` and
   look at its signals first.
3. Take a backup of production's database (the runbook's "Backups") and keep it outside the server.
4. Set `live`, restart the worker. The first warnings go on the next run after 09:00 Dhaka time; the first deletes 7
   days later. Watch the worker's log (`cleanup: {"warned":…}`) and the Audit page on those days.
5. To stop at any moment: set `off` and restart the worker. Open warnings stay open and are judged again when it is
   turned back on; a warned workspace whose date passed while it was off is deleted on the first `live` run, unless it
   was used. If that is not wanted after a long pause, close those warnings first with SQL as the migrator
   (`closed_reason = 'used'`), and they start again.

## 41.8 The notes in `CLAUDE.md`

When the step is done:

- Remove the "Delete unused workspaces after 3 months" item from "Pending work" (with its email draft: the words are
  in the template now).
- Add a short section, "Unused workspaces (step 41)", under "Platform routes and plans", after "Deleting a person":
  the column `tenants.last_active_at` (written by `reissue()`, at most hourly), the hourly job
  `workspaces.cleanup` and its mode (`WORKSPACE_CLEANUP_MODE`, `off` by default), the rules (90 days, one email to the
  owners at 09:00 local, 7 days, U3's blockers, 20 deletes a run, unconfirmed accounts after 7 days), the table
  `workspace_deletion_notices` (platform only, closed once), the `?workspace=` hint on the sign-in page, the console's
  Cleanup page, and the guide's link.

## What is not covered

- **Deleting a workspace that has books** (journal entries, VAT records). Kept for ever by U3 and U4. It needs the
  legal keep period checked first, and maybe an export for the owner before the delete.
- **A button to keep a workspace** from the console (for an owner who calls). Today the team asks the owner to sign in
  once, which is what keeps it. A "Keep for 90 days" action would need a staff permission and a reason.
- **More than one warning** (30, 7 and 1 days before). The old draft had three; one was agreed on 2026-12-08.
- **Counting a shop shopper's visit** as use. Not needed while a launched shop is never deleted.
- **Soft-deleted workspaces** (`tenants.deleted_at`): left out of the job. None are made today; if a feature starts
  making them, decide then whether the job cleans them.
