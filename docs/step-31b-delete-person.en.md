# Step 31b: Delete a person and the workspace they made

Step 31a gave the Omnivo team the People page: find a person, send the link again, confirm an email by hand, turn an
account off or on. It deletes nothing (31a, P6 and P14). This step adds the one thing left: a super admin deletes a
fake or dead sign-up, together with the workspace it made.

Why now: on 2026-12-08 a fake account (`xyz@gmail.com`) and its workspace `xyz` were deleted with hand-written SQL on
the production server. It was agreed that day that this never happens again: fake accounts are removed from the
console, with a reason and an audit row. A turned-off account (31a) does no harm, but it keeps its email and its
subdomain taken for ever, so the real company can't sign up with them.

This step also builds the delete that the "Delete unused workspaces after 3 months" job (Pending work in `CLAUDE.md`)
will use. There is one delete function, never two.

## 31b.0 Decisions (agreed 2026-12-22)

| #   | Decision |
| --- | -------- |
| R1  | **Hard delete.** The rows are really deleted. No `deleted_at`. A soft delete would keep the email and the subdomain taken, which is the problem this step fixes. |
| R2  | **Who can be deleted:** a person whose email is **not confirmed**, who is **not on the Omnivo team**, and whose only workspace is the one they made at sign-up (the workspace of their confirmation link, `email_verifications.tenant_id`). Such a person has never signed in (sign-in sends a new link instead), so their workspace holds only what sign-up made. |
| R3  | **The delete is refused** while anything below is true (the "blockers"). They are a safety net: under R2 they almost never are. |
| R4  | **A person with no workspace can be deleted too.** Then only their account goes. |
| R5  | **Files are deleted after the commit, by a worker job.** The transaction collects the file keys; the job deletes them from MinIO. A file left behind costs a few KB. A file deleted while its row survives (the other order) would be a broken record. |
| R6  | **Two audit rows**, with `platformAudit()`: `workspace.deleted` and `user.deleted`, with the reason, the email, the name, the subdomain and how many rows went. After the delete they are the only record of what was there. |
| R7  | **The dialog asks for the email, typed again, and a reason.** The API compares the email too. A delete can't be undone, so a wrong click must not be enough. |
| R8  | **A workspace with its own shop domain is refused.** Removing a Cloudflare hostname needs the outbox (step 29f). A person who never signed in has no domain, so this is only a net. |

The blockers, in the order the dialog lists them:

| Code | When |
| ---- | ---- |
| `staff` | The person is on the Omnivo team (`platform_staff`). |
| `email_confirmed` | `users.email_verified` is true. A confirmed person may have used the app: that is a workspace deletion, not this step. |
| `other_workspaces` | The person has a membership in any other workspace, **deleted memberships too** (their rows there may still name them). |
| `workspace_has_members` | Someone else is a member of the workspace (deleted memberships too), or an invitation is still open. |
| `workspace_has_records` | The workspace has a journal entry (every posted document makes one), a POS sale, a shop order, a plan payment (any status: `subscription_payments` is kept for ever by its trigger) or a shop design granted by the team. |
| `shop_launched` | `storefront_settings.launched_at` is set. |
| `own_domain` | A `storefront_domains` row exists (R8). |

Points found while writing this guide (not separate decisions, but worth knowing):

- **The database role that deletes is `omnivo_migrator`**, through `SECURITY DEFINER` functions. `omnivo_app` can't
  delete `audit_logs` (0004 took the right away), and no app role may ever get a right that wide.
- **Row-level security is `FORCE`d** (0001). So even the tables' owner, `omnivo_migrator`, sees only the rows a policy
  lets it see. The migration gives it one more policy on every workspace table, `workspace_purge`, that opens only the
  rows of the workspace being deleted, and only while the delete runs.
- **There is no list of tables.** The function finds them in Postgres's own catalog: every table with a foreign key to
  `tenants`, and every table with a `tenant_id` column. A table added next year is deleted too, with no change here.
  A test makes sure each such table has the `workspace_purge` policy.

## The parts

| Part | Files |
| ---- | ----- |
| Database | `packages/db/migrations/0123_platform-delete.sql` (new) |
| Contracts | `packages/contracts/src/console-people.ts`, `errors.ts`, `platform.ts`, `console.ts` (owners' email state) |
| API | `apps/api/src/platform/workspace-delete.ts` (new), `apps/api/src/storage/storage-purge-job.ts` and `storage-purge-queue.ts` (new), `console-people.service.ts`, `console-people.controller.ts`, `console.module.ts`, `console-workspace-read.ts`, `common/db/pg-errors.ts` |
| Worker | `apps/api/src/worker/storage-purge-runner.ts` (new), `worker.module.ts` |
| Words | `packages/i18n/src/locales/en.ts`, `bn.ts` (errors), `packages/i18n/src/locales/admin/en.ts` |
| Console | `apps/admin/src/components/person-delete-dialog.tsx` (new), `src/lib/people.ts`, `src/lib/audit.ts`, `src/routes/person.tsx`, `src/routes/workspace.tsx`, `src/mocks/people-data.ts`, `src/mocks/handlers.ts` |
| Tests | `apps/api/src/console/console-people-delete.int.spec.ts` (new), `console.tenant-leak.int.spec.ts`, `apps/admin/e2e/people-delete.e2e.ts` (new) |

Build it in this order: database, contracts, API, worker, console, tests. Each part type checks on its own.

## 31b.1 The database

Make the empty file with:

```sh
pnpm --filter @omnivo/db generate --custom --name platform-delete
```

It becomes `0123_platform-delete.sql`. The whole migration only adds a policy and functions, so the old API keeps
working while it runs on production (the rule for every migration).

### 1) The `workspace_purge` policy

```sql
-- Step 31b: the delete of a workspace runs as omnivo_migrator (SECURITY DEFINER below). RLS is
-- FORCEd on every workspace table (0001), so the owner sees only what a policy lets it see. This
-- opens the rows of one workspace, and only while app.purge_tenant names it. Nothing else ever
-- sets that name, so for every other statement (a migration, a test) the policy opens nothing.
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
    WHERE c.relkind = 'r' AND c.relrowsecurity
  LOOP
    EXECUTE format(
      'CREATE POLICY workspace_purge ON %I FOR ALL TO omnivo_migrator
         USING (tenant_id = nullif(current_setting(''app.purge_tenant'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;
```

- **Why a new setting, `app.purge_tenant`, and not `app.tenant_id`:** some policies use `app.tenant_id` with no `TO`,
  so they already apply to the migrator. But others are only `TO omnivo_app` or `TO omnivo_platform` (the
  subscription tables, for example). Under them the migrator would see **no** rows, and `DELETE` would delete nothing
  without an error. One policy of our own, on every table, makes the rule the same everywhere.
- **`nullif(…, '')`:** `current_setting(…, true)` gives `NULL` when the name was never set, but `''` after a
  `set_config(…, '', true)` in the same session. `''::uuid` is an error; `NULL::uuid` is not. With `NULL` the
  comparison is never true, so the policy opens nothing.
- **`FOR ALL` with no `WITH CHECK`:** `USING` then also checks new rows. This matters for one case: the sync triggers
  (0044) write a `sync_changes` row for every deleted product or customer. That insert runs as the migrator too, and
  its row has this workspace's `tenant_id`, so it passes.
- **Permissive policies add up with OR.** This policy opens more for the migrator only. The restrictive policies of the
  shop's roles (`TO omnivo_public`, `TO omnivo_shop`) don't name the migrator, so they don't limit it.
- **`c.relrowsecurity`:** a table without RLS needs no policy (and `CREATE POLICY` on it would be useless).
- **A new table later:** its migration must add the same policy. The test in 31b.5 fails until it does, so it can't
  be forgotten.

### 2) The tables to empty

```sql
-- Every place a workspace's rows live: the column of each foreign key to tenants (except the one
-- that clears itself: users.last_tenant_id is ON DELETE SET NULL), and every tenant_id column
-- (a table may point at tenants only through another table, e.g. (tenant_id, role_id) → roles).
-- From the catalog, so a table added later is found with no change here.
CREATE FUNCTION platform_workspace_targets()
  RETURNS TABLE (tbl regclass, col name)
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public
AS $$
  SELECT con.conrelid::regclass, a.attname
  FROM pg_constraint con
  JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
  WHERE con.contype = 'f'
    AND con.confrelid = 'public.tenants'::regclass
    AND array_length(con.conkey, 1) = 1
    AND con.confdeltype NOT IN ('n', 'd')
  UNION
  SELECT c.oid::regclass, a.attname
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
  WHERE c.relkind = 'r'
$$;

REVOKE EXECUTE ON FUNCTION platform_workspace_targets() FROM PUBLIC;
```

- **Why the foreign keys as well as `tenant_id`:** `refresh_tokens.active_tenant_id` points at `tenants` but has no
  `tenant_id` column. A list by column name alone would miss it, and the final `DELETE FROM tenants` would fail.
- **`confdeltype NOT IN ('n', 'd')`:** `n` is `SET NULL`, `d` is `SET DEFAULT`. Postgres fixes those rows by itself
  when the tenant goes. `users.last_tenant_id` is the one today; deleting **users** by it would be a disaster.
- **`array_length(con.conkey, 1) = 1`:** a foreign key on two columns to `tenants` does not exist; this keeps the
  `conkey[1]` read honest if one ever appears.
- **`UNION`, not `UNION ALL`:** most tables are found by both halves; each must come once.
- **No `SECURITY DEFINER` and no grant:** only the two functions below call it, and they already run as the migrator.

### 3) The blockers

```sql
-- The workspace's own blockers (R3): what a person who never signed in can't have made. The 3-month
-- job (Pending work) calls the delete below, which checks these again.
CREATE FUNCTION platform_workspace_delete_blockers(workspace uuid)
  RETURNS text[]
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  found text[] := '{}';
BEGIN
  PERFORM set_config('app.purge_tenant', workspace::text, true);
  IF EXISTS (SELECT 1 FROM journal_entries WHERE tenant_id = workspace)
     OR EXISTS (SELECT 1 FROM pos_sales WHERE tenant_id = workspace)
     OR EXISTS (SELECT 1 FROM storefront_orders WHERE tenant_id = workspace)
     OR EXISTS (SELECT 1 FROM subscription_payments WHERE tenant_id = workspace)
     OR EXISTS (SELECT 1 FROM storefront_design_grants WHERE tenant_id = workspace) THEN
    found := found || 'workspace_has_records';
  END IF;
  IF EXISTS (SELECT 1 FROM storefront_settings WHERE tenant_id = workspace AND launched_at IS NOT NULL) THEN
    found := found || 'shop_launched';
  END IF;
  IF EXISTS (SELECT 1 FROM storefront_domains WHERE tenant_id = workspace) THEN
    found := found || 'own_domain';
  END IF;
  PERFORM set_config('app.purge_tenant', '', true);
  RETURN found;
END $$;

-- The person's blockers (R2, R3) plus the workspace's. workspace is NULL for a person with no
-- workspace (R4).
CREATE FUNCTION platform_person_delete_blockers(person uuid, workspace uuid)
  RETURNS text[]
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  found text[] := '{}';
BEGIN
  IF EXISTS (SELECT 1 FROM platform_staff WHERE user_id = person) THEN
    found := found || 'staff';
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = person AND email_verified) THEN
    found := found || 'email_confirmed';
  END IF;
  -- Every membership, deleted ones too, in any workspace but this one. The migrator reads every
  -- membership through 0100's platform_owner_lookup policy (FOR SELECT TO omnivo_migrator)
  IF EXISTS (
    SELECT 1 FROM memberships m
    WHERE m.user_id = person AND (workspace IS NULL OR m.tenant_id <> workspace)
  ) THEN
    found := found || 'other_workspaces';
  END IF;
  IF workspace IS NOT NULL THEN
    PERFORM set_config('app.purge_tenant', workspace::text, true);
    IF EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = workspace AND m.user_id <> person)
       OR EXISTS (
         SELECT 1 FROM invitations i
         WHERE i.tenant_id = workspace AND i.accepted_at IS NULL AND i.revoked_at IS NULL
       ) THEN
      found := found || 'workspace_has_members';
    END IF;
    PERFORM set_config('app.purge_tenant', '', true);
    found := found || platform_workspace_delete_blockers(workspace);
  END IF;
  RETURN found;
END $$;

REVOKE EXECUTE ON FUNCTION platform_workspace_delete_blockers(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION platform_person_delete_blockers(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_workspace_delete_blockers(uuid) TO omnivo_platform;
GRANT EXECUTE ON FUNCTION platform_person_delete_blockers(uuid, uuid) TO omnivo_platform;
```

- **An array of codes, not a yes or no:** the dialog says what stops the delete, so Support knows what to do next
  (turn the account off instead, or ask a developer).
- **The workspace's blockers are a function of their own:** the 3-month job will delete workspaces whose people did
  sign in, so the person's rules (`email_confirmed`, `other_workspaces`, `workspace_has_members`) are not its rules.
  The workspace's rules are, until that job's own discussion changes them.
- **Why journal entries stand for "a posted document":** every posted invoice, bill, receipt, payment, stock
  adjustment and POS shift close writes a journal entry. Checking one table is simpler and safer than checking twenty.
  POS sales and shop orders are listed too because they hold money before their entry is made.
- **`subscription_payments` of any status:** its trigger refuses every `DELETE` (0097, "kept for ever"). Even a
  checkout that was never paid would make the delete fail later with a less clear error, so it is a blocker here.
- **`storefront_design_grants`:** the team gave this workspace something on purpose. Take it back on the workspace
  page first; deleting it here would hide a decision someone made.
- **`set_config(…, '', true)` at the end:** `true` means "until the transaction ends", but this function runs inside
  the bigger delete transaction. Clearing the name keeps the purge policy closed for the statements that follow
  (an audit row, for example). An error ends the transaction, and the setting goes with it.
- **`platform_staff` and `users` need no purge policy:** neither has RLS on a workspace (`platform_staff` has no
  `tenant_id`, `users` is global), and the migrator owns both.

### 4) What the workspace holds

```sql
-- For the dialog (counts) and for the delete (the counts go into the audit row; the file keys go
-- to the worker after the commit, R5). Reads only.
CREATE FUNCTION platform_workspace_contents(workspace uuid)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  target record;
  n int;
  counted jsonb := '{}';
  files jsonb;
  images jsonb;
BEGIN
  PERFORM set_config('app.purge_tenant', workspace::text, true);
  FOR target IN SELECT * FROM platform_workspace_targets() LOOP
    EXECUTE format('SELECT count(*)::int FROM %s WHERE %I = $1', target.tbl, target.col)
      INTO n USING workspace;
    IF n > 0 THEN
      counted := counted || jsonb_build_object(target.tbl::text, n);
    END IF;
  END LOOP;

  SELECT coalesce(jsonb_agg(k), '[]') INTO files FROM (
    SELECT storage_key AS k FROM attachments WHERE tenant_id = workspace
    UNION SELECT storage_key FROM document_files WHERE tenant_id = workspace AND storage_key IS NOT NULL
    UNION SELECT storage_key FROM report_exports WHERE tenant_id = workspace AND storage_key IS NOT NULL
  ) keys;
  SELECT coalesce(jsonb_agg(id), '[]') INTO images
    FROM attachments WHERE tenant_id = workspace AND purpose = 'storefront_image';

  PERFORM set_config('app.purge_tenant', '', true);
  RETURN jsonb_build_object('rows', counted, 'files', files, 'shopImages', images);
END $$;

REVOKE EXECUTE ON FUNCTION platform_workspace_contents(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_workspace_contents(uuid) TO omnivo_platform;
```

- **`format('… %s …', target.tbl)`:** a `regclass` prints itself already quoted when it must be, so `%s` is right
  here and `%I` would quote it twice. The column is a plain name, so it gets `%I`.
- **`USING workspace`, never string building:** the id is a value, not SQL.
- **`::int`:** `count(*)` is a `bigint`, which `jsonb` keeps as a number either way, but the TypeScript schema reads an
  integer and `int` says so plainly. A workspace with two billion rows in one table is not something this step deletes.
- **Only tables with rows go into the answer:** the dialog lists what goes, and 140 lines of zeros would hide it.
- **The shop's pictures come as ids:** a shop picture is several files (`storefront/<id>/small.webp`, `large.webp`,
  `wide.webp`, `icon.png`, 26g). Their names are built in TypeScript (`apps/api/src/storefront/media.ts`); building
  them again in SQL would be a second copy that drifts. The worker builds them.

### 5) The delete

```sql
-- Step 31b: the only delete of a workspace (the 3-month job uses it too). It deletes every row of
-- the workspace in every table, in passes: a table that a foreign key still holds is tried again
-- in the next pass, after the rows that point at it are gone. It never touches the guard triggers:
-- the blockers make sure the guarded tables are empty, and if one is not, its trigger refuses and
-- the whole transaction rolls back. A failure is always "nothing deleted", never "half deleted".
CREATE FUNCTION platform_delete_workspace(workspace uuid)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  target record;
  deleted bigint;
  pass_total bigint;
  passes int := 0;
  blockers text[];
  left_over boolean;
BEGIN
  -- One delete at a time per workspace, and a sign-up can't reuse the id under us
  PERFORM 1 FROM tenants WHERE id = workspace FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'workspace % does not exist', workspace USING ERRCODE = 'no_data_found';
  END IF;

  blockers := platform_workspace_delete_blockers(workspace);
  IF cardinality(blockers) > 0 THEN
    RAISE EXCEPTION 'workspace % can''t be deleted: %', workspace, blockers
      USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_not_deletable';
  END IF;

  PERFORM set_config('app.purge_tenant', workspace::text, true);
  -- The sync triggers (0044) write sync_changes rows through the tables' normal policy
  PERFORM set_config('app.tenant_id', workspace::text, true);

  LOOP
    passes := passes + 1;
    pass_total := 0;
    FOR target IN SELECT * FROM platform_workspace_targets() LOOP
      BEGIN
        EXECUTE format('DELETE FROM %s WHERE %I = $1', target.tbl, target.col) USING workspace;
        GET DIAGNOSTICS deleted = ROW_COUNT;
        pass_total := pass_total + deleted;
      EXCEPTION WHEN foreign_key_violation THEN
        -- Another table's row still points here. Its own DELETE comes later in this pass or in
        -- the next one; this table is tried again then
        NULL;
      END;
    END LOOP;
    EXIT WHEN pass_total = 0;
    IF passes >= 50 THEN
      RAISE EXCEPTION 'workspace %: the delete did not finish in 50 passes', workspace
        USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_delete_incomplete';
    END IF;
  END LOOP;

  -- Nothing may be left. A pass that deleted nothing can still leave rows behind (two tables
  -- that hold each other), and then this names the table
  FOR target IN SELECT * FROM platform_workspace_targets() LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', target.tbl, target.col)
      INTO left_over USING workspace;
    IF left_over THEN
      RAISE EXCEPTION 'workspace %: rows left in %', workspace, target.tbl
        USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_delete_incomplete';
    END IF;
  END LOOP;

  DELETE FROM tenants WHERE id = workspace;
  PERFORM set_config('app.purge_tenant', '', true);
  PERFORM set_config('app.tenant_id', '', true);
END $$;

REVOKE EXECUTE ON FUNCTION platform_delete_workspace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_delete_workspace(uuid) TO omnivo_platform;
```

- **Passes, not a hand-written order:** 140 tables and their foreign keys change with every step. A wrong order in a
  list would fail on production the first time a new table had a row. Passes find a working order by themselves: a
  `DELETE` that a foreign key refuses is simply tried again after its referrers are gone.
- **`BEGIN … EXCEPTION`** makes a small savepoint around each `DELETE`. A refused `DELETE` rolls back only itself, and
  the loop goes on. Only `foreign_key_violation` is caught: a guard trigger's `check_violation` is **not**, so it ends
  the whole delete (this is what makes "never half deleted" true).
- **`EXIT WHEN pass_total = 0`:** once a full pass deletes nothing, more passes can't help. The sync triggers add
  `sync_changes` rows while products are deleted; those are deleted in the next pass, which deleted something, so the
  loop runs once more. A pass with nothing left to delete ends it.
- **The 50-pass limit:** a safety stop. The longest chain of foreign keys today is far shorter. Without a limit, a
  bug that keeps adding rows would run until the request times out.
- **The final check** catches the one case the loop can't: two tables whose rows point at each other with
  non-deferrable keys. Then the error names the table, so a developer knows where to look.
- **`DELETE FROM tenants` last**, after nothing points at it. `users.last_tenant_id` (`SET NULL`) clears itself here.
- **`FOR UPDATE` on the tenant:** the console has one button, but two super admins could press it at once. The second
  waits, then finds no tenant (`no_data_found`), which the API answers as 404.
- **`tenants` has no RLS** (0001 left it out on purpose), so its lock and its delete need no policy.

### 6) Deleting the person

```sql
-- After the workspace. The person's sessions, accounts, refresh tokens and password resets go with
-- the row (ON DELETE CASCADE). A row in any other workspace that names them (a membership, an
-- approval) is a foreign_key_violation: the API answers that as console_person_not_deletable.
CREATE FUNCTION platform_delete_user(person uuid)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM platform_staff WHERE user_id = person) THEN
    RAISE EXCEPTION 'user % is on the Omnivo team', person
      USING ERRCODE = 'check_violation', CONSTRAINT = 'users_delete_not_staff';
  END IF;
  DELETE FROM users WHERE id = person;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user % does not exist', person USING ERRCODE = 'no_data_found';
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION platform_delete_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_delete_user(uuid) TO omnivo_platform;
```

- **The staff check again, in the database:** the API checks it first (31a, P7); this is the net for every other way
  in, like 0113's trigger for turning off.
- **No check of other memberships here:** the foreign keys do it. A membership in another workspace (deleted or not)
  points at the user with `ON DELETE no action`, so the `DELETE` fails and nothing is deleted.

### Why `omnivo_platform` and never `omnivo_app`

Every function is granted to `omnivo_platform` only. The API uses that role only in staff routes (through
`PlatformDb` or `asPlatform()`), behind the `StaffGuard`. If `omnivo_app` could run `platform_delete_workspace`, a bug in
any workspace route (or an SQL injection) could delete any workspace by its id. The tenant leak spec checks this
(31b.5).

## 31b.2 The contracts

### The audit actions

In `packages/contracts/src/platform.ts`, at the end of `PLATFORM_AUDIT_ACTIONS`:

```ts
  // Step 31b: a person and the workspace they made, deleted for good (R6). Their email, name,
  // the subdomain and the reason are in the changes, because nothing else is left
  'user.deleted',
  'workspace.deleted',
```

`apps/admin/src/lib/audit.ts` maps every action to words with `satisfies Record<PlatformAuditAction, …>`, so the
console does not compile until it gets the two words (31b.6).

### The error codes

In `packages/contracts/src/errors.ts`, after `console_link_limit`:

```ts
  // Step 31b: the person or the workspace can't be deleted (409; the dialog shows the blockers
  // from GET …/deletion), and the email typed in the dialog is not theirs (422, under the box)
  'console_person_not_deletable',
  'console_delete_email_mismatch',
```

### The schemas and routes

In `packages/contracts/src/console-people.ts`, after `consolePersonVersionInputSchema`:

```ts
// Step 31b: what stops a delete (R3), in the order the dialog lists them
export const CONSOLE_PERSON_DELETE_BLOCKERS = [
  'staff',
  'email_confirmed',
  'other_workspaces',
  'workspace_has_members',
  'workspace_has_records',
  'shop_launched',
  'own_domain',
] as const;
export type ConsolePersonDeleteBlocker = (typeof CONSOLE_PERSON_DELETE_BLOCKERS)[number];

// The dialog's first answer: who goes, which workspace goes with them, what stops it, and how much
// goes. It carries the person's version, so the dialog works from the workspace page too, where
// the person was never read
export const consolePersonDeletionSchema = z.object({
  person: z.object({
    id: z.uuid(),
    fullName: z.string(),
    email: z.string(),
    version: versionSchema,
  }),
  // NULL: the person has no workspace of their own (R4)
  workspace: z.object({ id: z.uuid(), name: z.string(), subdomain: z.string() }).nullable(),
  blockers: z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS)),
  // The tables that have rows, most rows first. Only the team sees them
  tables: z.array(z.object({ name: z.string(), rows: z.number().int().min(1) })),
  files: z.number().int().min(0),
});
export type ConsolePersonDeletion = z.output<typeof consolePersonDeletionSchema>;

// The reason and the version like every action (P8, P15), and the email typed again (R7). The API
// compares the email with the person's own, case ignored
export const consolePersonDeleteInputSchema = consolePersonActionInputSchema.extend({
  email: z.string().trim().min(1, errorCode('console_delete_email_mismatch')).max(320),
});
export type ConsolePersonDeleteInput = z.output<typeof consolePersonDeleteInputSchema>;
export type ConsolePersonDeleteFormValues = z.input<typeof consolePersonDeleteInputSchema>;
```

- **The enum is strict** (no `.catch`): the console and the API ship in the same deploy (the `web` image is built from
  the same commit), so an unknown blocker can't reach a console that does not know it.
- **`.extend()` of the action input:** the reason has the same 10–500 rule and error as every other action. One rule,
  one place.
- **`max(320)`:** the longest legal email address. Without a max, a huge body would reach the compare for nothing.

In `consolePeopleRoutes`, after `enable`:

```ts
  deletion: defineRoute({
    method: 'GET',
    path: '/admin/people/:userId/deletion',
    summary: 'What deleting a person would take with them, and what stops it',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 200,
    params: personParamsSchema,
    response: consolePersonDeletionSchema,
  }),
  remove: defineRoute({
    method: 'POST',
    path: '/admin/people/:userId/delete',
    summary: 'Delete a person who never confirmed their email, and the workspace they made',
    auth: 'staff',
    staffPermission: 'platform.accounts.manage',
    status: 204,
    params: personParamsSchema,
    body: consolePersonDeleteInputSchema,
    response: z.void(),
  }),
```

- **`deletion` needs `.manage`, not `.read`:** only someone who may delete needs to know what a delete would take.
  Today both keys are the super admin's, but they may not stay together.
- **`POST …/delete`, not `DELETE`:** the request has a body (the reason, the email, the version). A body on `DELETE`
  is allowed by HTTP but dropped by some proxies and clients, and Fastify needs extra set-up for it. The other actions
  are `POST` too.
- **204:** after the delete there is no person to answer with. The console leaves the page.

### The workspace's owners

The workspace page offers "Delete workspace" only when its one owner never confirmed the email. In
`packages/contracts/src/console.ts`, `consoleWorkspaceSchema.owners`:

```ts
  owners: z.array(
    z.object({
      userId: z.uuid(),
      fullName: z.string(),
      email: z.string(),
      // Step 31b: the delete button shows only for a workspace whose one owner never confirmed
      // the email (R2). true when an older API leaves it out: then no button
      emailConfirmed: z.boolean().default(true),
    }),
  ),
```

`.default(true)` is the safe side: a console that runs before its API (a deploy in progress) shows no button rather
than a button the API would refuse.

### The words

`packages/i18n/src/locales/en.ts`, in `errors`, after `console_link_limit`:

```ts
    console_person_not_deletable:
      'This person can’t be deleted now. Open the delete again to see why.',
    console_delete_email_mismatch: 'Type the person’s email exactly as it is shown.',
```

`bn.ts`:

```ts
    console_person_not_deletable:
      'এই মানুষটাকে এখন মোছা যাবে না। কেন, দেখতে delete আবার খুলুন।',
    console_delete_email_mismatch: 'মানুষটার email ঠিক যেমন দেখানো আছে তেমন লিখুন।',
```

The console is English only, but `errors.*` lives in both files and the type check fails if `bn.ts` misses a key.

## 31b.3 The API

### The error helper

`apps/api/src/common/db/pg-errors.ts` checks a foreign key error by its constraint name. Deleting a user can fail on
any of 14 foreign keys, so add one that ignores the name:

```ts
// 23503 with any constraint. Step 31b: deleting a user fails on whichever row in another workspace
// still names them, and every one of those means the same: not deletable
export function isAnyForeignKeyViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if ('code' in current && current.code === '23503') return true;
  }
  return false;
}

// P0002 = no_data_found: the delete functions (0123) raise it for a workspace or a person that is
// already gone
export function isNoDataFound(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if ('code' in current && current.code === 'P0002') return true;
  }
  return false;
}
```

The loop over `.cause` is the same walk as `hasPgError`: Drizzle wraps the Postgres error in its own.

### The shared delete: `apps/api/src/platform/workspace-delete.ts`

```ts
import { CONSOLE_PERSON_DELETE_BLOCKERS, type ConsolePersonDeleteBlocker } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 31b: the one delete of a workspace and of a person (R1). The console's People page uses it
// now; the 3-month job (Pending work) will use the same functions, never a copy. Everything runs in
// the database (migration 0123) as omnivo_migrator, so the caller's transaction must be
// omnivo_platform first (PlatformDb, or asPlatform()): only that role may EXECUTE them.

const contentsSchema = z.object({
  rows: z.record(z.string(), z.number().int().min(1)),
  files: z.array(z.string()),
  shopImages: z.array(z.uuid()),
});
export type WorkspaceContents = z.output<typeof contentsSchema>;

export async function workspaceContents(
  tx: Transaction,
  tenantId: string,
): Promise<WorkspaceContents> {
  const [row] = z
    .array(z.object({ contents: contentsSchema }))
    .parse(await tx.execute(sql`SELECT platform_workspace_contents(${tenantId}::uuid) AS contents`));
  if (row === undefined) throw new Error('platform_workspace_contents gave no row');
  return row.contents;
}

export async function personDeleteBlockers(
  tx: Transaction,
  userId: string,
  tenantId: string | null,
): Promise<ConsolePersonDeleteBlocker[]> {
  const [row] = z
    .array(z.object({ blockers: z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS)) }))
    .parse(
      await tx.execute(
        sql`SELECT platform_person_delete_blockers(${userId}::uuid, ${tenantId}::uuid) AS blockers`,
      ),
    );
  if (row === undefined) throw new Error('platform_person_delete_blockers gave no row');
  return row.blockers;
}

// Deletes every row of the workspace and the workspace itself. Answers what was there, read just
// before, for the audit row and the files (R5, R6)
export async function deleteWorkspace(
  tx: Transaction,
  tenantId: string,
): Promise<WorkspaceContents> {
  const contents = await workspaceContents(tx, tenantId);
  await tx.execute(sql`SELECT platform_delete_workspace(${tenantId}::uuid)`);
  return contents;
}

export async function deletePerson(tx: Transaction, userId: string): Promise<void> {
  await tx.execute(sql`SELECT platform_delete_user(${userId}::uuid)`);
}
```

- **Every answer is parsed with Zod.** `tx.execute` gives `unknown`-shaped rows; a cast would hide a wrong column name.
  Parsing the blockers with the contract's own enum means a new code in SQL without one in the contract fails loudly
  in the test, not quietly in the dialog.
- **`${tenantId}::uuid` with a `null`:** Drizzle sends `null` as a parameter, and `NULL::uuid` is the "no workspace"
  of R4.
- **The contents are read in the same transaction as the delete,** right before it, so the counts in the audit row are
  exactly what was deleted.
- **This file is in `platform/`,** not `console/`: the worker's 3-month job will import it, and `console/` belongs to
  the staff routes.

### The file job: `apps/api/src/storage/storage-purge-job.ts` and `storage-purge-queue.ts`

```ts
// storage-purge-job.ts
import { z } from 'zod';

// Step 31b (R5): files of a deleted workspace, deleted from the storage after the delete's commit.
// Not an outbox event: the outbox row would belong to the workspace, which is gone. So the API puts
// the job on its own BullMQ queue, like the website's purge (website/website-purge-job.ts).
export const STORAGE_QUEUE = 'storage';
export const STORAGE_PURGE_JOB = 'storage.purge';

export const storagePurgeJobSchema = z.object({
  // The workspace's id, only for the log line
  tenantId: z.uuid(),
  // Keys as stored (attachments, document_files, report_exports)
  files: z.array(z.string().min(1)).max(10_000),
  // Shop pictures by id: the worker names their files with storefront/media.ts
  shopImages: z.array(z.uuid()).max(10_000),
});
export type StoragePurgeJob = z.infer<typeof storagePurgeJobSchema>;
```

`storage-purge-queue.ts` is a copy of `auth/account-mail-queue.ts` with three changes:

- the queue is `STORAGE_QUEUE`, made on the first job (so a test with no files needs no Redis);
- `add(job: StoragePurgeJob): Promise<boolean>` adds `STORAGE_PURGE_JOB` with
  `jobId: \`purge-${job.tenantId}\`` (one job per workspace, so a retry of the request never queues a second),
  `attempts: 8` and an exponential backoff from 30 seconds (about two hours: storage down that long is noticed);
- it never throws. The rows are deleted already; a lost job leaves files nobody can reach (R5), which the log says.

`.max(10_000)`: a Redis job of a few hundred KB at most. A deletable workspace has a handful of files; a bigger list
would mean the 3-month job, which then sends several jobs.

### The People service

In `apps/api/src/console/console-people.service.ts`.

**`lockPerson` reads two more columns,** because the delete compares the email and writes the name into the audit:

```ts
interface LockedPerson {
  version: number;
  emailVerified: boolean;
  disabledAt: Date | null;
  email: string;
  fullName: string;
}
```

and `email: users.email, fullName: users.fullName` in its `select`. The other actions ignore them.

**The constructor** gets `private readonly entitlements: EntitlementService` (the global `BillingModule` gives it, as in
`ConsoleWorkspacesService`) and `private readonly storagePurge: StoragePurgeQueue`.

**Two new errors** at the top, next to the others:

```ts
function notDeletable(): AppError {
  return new AppError(409, 'console_person_not_deletable', 'This person can’t be deleted now.');
}
function emailMismatch(): AppError {
  return new AppError(422, 'console_delete_email_mismatch', 'The email does not match.', {
    fieldErrors: { email: ['console_delete_email_mismatch'] },
  });
}
```

`fieldErrors` puts the message under the email box in the dialog (`applyApiError` reads it), not at the top.

**The preview:**

```ts
  async deletion(userId: string): Promise<ConsolePersonDeletion> {
    const tenantId = (await this.openLinkOf(userId))?.tenantId ?? null;
    return this.platformDb.staff(
      async (tx) => {
        const [person] = await tx
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            version: users.version,
          })
          .from(users)
          .where(and(eq(users.id, userId), isNull(users.deletedAt)));
        if (!person) throw notFound('Person');
        const blockers = await personDeleteBlockers(tx, userId, tenantId);
        if (tenantId === null) return { person, workspace: null, blockers, tables: [], files: 0 };

        const [workspace] = await tx
          .select({ id: tenants.id, name: tenants.name, subdomain: tenants.slug })
          .from(tenants)
          .where(eq(tenants.id, tenantId));
        if (!workspace) return { person, workspace: null, blockers, tables: [], files: 0 };
        const contents = await workspaceContents(tx, tenantId);
        const tables = Object.entries(contents.rows)
          .map(([name, rows]) => ({ name, rows }))
          .sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
        return {
          person,
          workspace,
          blockers,
          tables,
          files: contents.files.length + contents.shopImages.length,
        };
      },
      { readOnly: true },
    );
  }
```

- **`openLinkOf` first, outside the staff transaction:** it reads as the person (31a), in its own transaction. Only a
  link not used yet gives a workspace; a confirmed person gets `null` and the `email_confirmed` blocker.
- **The workspace from the link, never from a request:** R2 says "the workspace they made". The console can't name
  another workspace to delete through this route.
- **`readOnly: true`:** `platform_workspace_contents` only reads, and `set_config` is allowed in a read-only
  transaction. A mistake that tried to write would fail here, not delete.
- **A link to a workspace that is gone** (an old half-done delete by hand) gives `workspace: null`: then only the
  person goes, which is R4.
- **The sort:** most rows first, then by name, so the list is the same every time the dialog opens.

**The delete:**

```ts
  async remove(userId: string, input: ConsolePersonDeleteInput): Promise<void> {
    const tenantId = (await this.openLinkOf(userId))?.tenantId ?? null;
    let contents: WorkspaceContents | null;
    try {
      contents = await this.db.transaction(async (tx) => {
        const person = await lockPerson(tx, userId);
        if (person.version !== input.version) throw versionConflict();
        if (input.email.toLowerCase() !== person.email.toLowerCase()) throw emailMismatch();
        await asPlatform(tx);
        const blockers = await personDeleteBlockers(tx, userId, tenantId);
        if (blockers.length > 0) throw notDeletable();

        let deleted: WorkspaceContents | null = null;
        if (tenantId !== null) {
          const [workspace] = await tx
            .select({ name: tenants.name, slug: tenants.slug })
            .from(tenants)
            .where(eq(tenants.id, tenantId));
          if (workspace) {
            deleted = await deleteWorkspace(tx, tenantId);
            await platformAudit(tx, {
              action: 'workspace.deleted',
              entityType: 'workspace',
              entityId: tenantId,
              workspaceId: tenantId,
              changes: {
                reason: { from: null, to: input.reason },
                name: { from: workspace.name, to: null },
                subdomain: { from: workspace.slug, to: null },
                rows: { from: Object.values(deleted.rows).reduce((a, b) => a + b, 0), to: 0 },
                files: { from: deleted.files.length + deleted.shopImages.length, to: 0 },
              },
            });
          }
        }
        await deletePerson(tx, userId);
        await platformAudit(tx, {
          action: 'user.deleted',
          entityType: 'user',
          entityId: userId,
          ...(tenantId !== null && { workspaceId: tenantId }),
          changes: {
            reason: { from: null, to: input.reason },
            email: { from: person.email, to: null },
            fullName: { from: person.fullName, to: null },
          },
        });
        return deleted;
      });
    } catch (error) {
      if (
        isCheckViolation(error, 'workspace_not_deletable') ||
        isCheckViolation(error, 'users_delete_not_staff') ||
        isAnyForeignKeyViolation(error)
      ) {
        throw notDeletable();
      }
      if (isNoDataFound(error)) throw notFound('Person');
      throw error;
    }

    // After the commit (R5). Neither may undo the delete, so neither throws
    if (tenantId !== null) await this.entitlements.invalidate([tenantId]);
    if (contents !== null && contents.files.length + contents.shopImages.length > 0) {
      await this.storagePurge.add({
        tenantId: tenantId ?? '',
        files: contents.files,
        shopImages: contents.shopImages,
      });
    }
  }
```

Line by line, the parts that matter:

- **`lockPerson` first, as `omnivo_app`:** it takes the person's row `FOR UPDATE`, like every 31a action, so a second
  super admin (or the person's own email link, which updates `users`) waits. `FOR UPDATE` needs the `UPDATE` right,
  which only `omnivo_app` has; that is why the switch to `omnivo_platform` comes after it.
- **The version, then the email:** a stale page gets `version_conflict` (and reads the person again) before anything
  about the email, as in 31a (P15).
- **`toLowerCase()` on both:** an address's domain has no case, and people type `Karim@…` for `karim@…`. The point of
  R7 is "you looked at whom you delete", not "you matched the case".
- **The blockers again, inside the transaction:** the dialog read them a minute ago; something may have changed since
  (someone accepted an invitation). The SQL delete checks the workspace's blockers a third time under the tenant's
  lock, which is the one that can't race.
- **`contents = await this.db.transaction(…)` returns the value** instead of setting a variable inside the callback.
  TypeScript does not see assignments inside a callback: after `let x = null; await run(() => { x = … })` it still
  types `x` as `null`, and the code after would not compile (or would need a cast, which we don't write).
- **The workspace before the person:** the workspace's rows (`memberships`, `approval_rounds.submitted_by`…) point at
  the user. Deleting the user first would hit those foreign keys.
- **Both audit rows after both deletes, in the same transaction:** if anything fails, there is no audit row for a
  delete that did not happen, and no delete without its audit row. `platform_audit_logs.workspace_id` has no foreign
  key (0099), so the row survives its workspace: Support finds it on the Audit page.
- **`rows` and `files` as numbers:** audit values are only text, numbers, booleans or null (`auditValueSchema`). The
  table-by-table list was shown in the dialog; the total is enough for the record.
- **The catch:** every database refusal is the same answer for the console, "not deletable now", and the dialog
  reads the blockers again. `no_data_found` means someone else deleted it a moment ago: 404, and the console goes to
  the list.
- **`entitlements.invalidate` after the commit:** the plan cache (`t:<tenant>:plan`, 5 minutes) would otherwise answer
  for a workspace that no longer exists. Clearing before the commit could let a request fill it again from the old rows.

### The controller and the module

`console-people.controller.ts`:

```ts
  @Endpoint(routes.consolePeople.deletion)
  deletion({ params }: RouteInput<Routes['deletion']>): Promise<RouteResponse<Routes['deletion']>> {
    return this.people.deletion(params.userId);
  }

  @Endpoint(routes.consolePeople.remove)
  remove({ params, body }: RouteInput<Routes['remove']>): Promise<RouteResponse<Routes['remove']>> {
    return this.people.remove(params.userId, body);
  }
```

`console.module.ts`: add `StoragePurgeQueue` to `providers`. (`EntitlementService` is global already.)

### The owners' email state

`apps/api/src/console/console-workspace-read.ts`, the owners `select`, add:

```ts
      emailConfirmed: users.emailVerified,
```

`omnivo_platform` may read `users.email_verified` since 0113, so no grant is needed.

## 31b.4 The worker

### `apps/api/src/worker/storage-purge-runner.ts`

Built like `website-purge-runner.ts` (only `worker/` may run a BullMQ `Worker`, `.dependency-cruiser.cjs`):

```ts
  private async process(job: Job): Promise<void> {
    const data = storagePurgeJobSchema.safeParse(job.data);
    // A job we can't read never becomes readable: no retries
    if (!data.success) throw new UnrecoverableError(`Job ${String(job.id)} has broken data`);
    const keys = [
      ...data.data.files,
      ...data.data.shopImages.flatMap((id) => [
        ...STOREFRONT_IMAGE_SIZE_NAMES.map((size) => shopImageKey(id, size)),
        shopIconKey(id),
      ]),
    ];
    // One at a time: a few files, and a storage that is slow should not get a burst
    for (const key of keys) await this.storage.delete(key);
    this.logger.log(`workspace ${data.data.tenantId}: ${String(keys.length)} files deleted`);
  }
```

- **Deleting a key that is not there is not an error** in S3 or MinIO (`DeleteObject` answers 204), so a retry after a
  half-done run deletes the rest and passes.
- **The shop picture names come from `storefront/media.ts`**, the same functions the image job writes with. A size
  added there is deleted here with no change.
- `concurrency: 1` in the `Worker` options: this job is rare and never urgent.

Register it in `worker.module.ts` next to `WebsitePurgeRunner`.

### Mail jobs that find no person

Checked, no change needed: the password reset job joins `users` and sends nothing when the row is gone
(`password-reset-mail.ts:45`), and the confirmation email handler stops when it finds no context
(`verification-email.handler.ts:68`). Its outbox event is deleted with the workspace anyway.

## 31b.5 The API tests

### `apps/api/src/console/console-people-delete.int.spec.ts`

Set up like `console-people.int.spec.ts` (its own Postgres and Redis, the same three staff members). People:

- **Karim** signs up for Karim Electronics and never opens the link: the one who can be deleted.
- **Farhana** signs up for Rahman Garments and confirms: blocked (`email_confirmed`).
- **Rina** signs up for Rina Pharma, and Farhana invites her address into Rahman. She accepts with her account
  (`account: 'existing'`), so Rina has another workspace. Accepting an invitation may confirm her email (the invitation
  proves the address), so the test then sets `users.email_verified = false` for her as the superuser. That leaves
  `other_workspaces` as her only blocker, and the test checks exactly that rule.

The `describe`s:

1. **Who may:** Support and the catalog manager get 403 from both routes; the super admin gets the preview.
2. **The preview:** Karim's answer has his version, Karim Electronics, `blockers: []`, a `tables` list that includes
   `tenants`-side rows (`memberships`, `roles`, `tenant_settings`, `tenant_subscriptions`, `email_verifications`) and
   no table with 0 rows. Farhana's has `['email_confirmed']`. Rina's has `['other_workspaces']`. A staff member's
   has `staff` first.
3. **Refusals, nothing deleted:** a wrong version (409 `version_conflict`); a wrong email (422, `fieldErrors.email`);
   a reason of 9 characters (422 `console_reason_short`); Farhana (409 `console_person_not_deletable`). After each,
   Karim's row and his workspace are still there.
4. **The delete:** Karim with the right email in capitals, a reason and his version: 204. Then:
   - `SELECT count(*) FROM users WHERE id = $karim` is 0, and `tenants` has no Karim Electronics.
   - **No row anywhere:** as the superuser, loop over every table with a `tenant_id` column and check none has Karim
     Electronics' id. This is the test that proves the passes work.
   - Two `platform_audit_logs` rows: `workspace.deleted` (with `subdomain` `karimelectronics` and the reason) and
     `user.deleted` (with his email), both with `workspace_id` set.
   - **Sign up again** with the same email and the same subdomain: 201. This is the reason the step exists.
   - The deleted person's page is 404, and a second delete is 404.
5. **The delete function alone, on a workspace with data:** Farhana's workspace (confirmed) gets a role, an
   invitation, a customer and a product with a variant through the normal routes. Then, as the superuser,
   `SET ROLE omnivo_platform; SELECT platform_delete_workspace($rahman)`. It must work, and no row of Rahman may be
   left in any table. This is the run that exercises the passes over many tables and the sync triggers (a product
   and a customer are synced entities). Then post one journal entry in a second workspace and check that
   `platform_delete_workspace` refuses it with `workspace_not_deletable`, and that its rows are all still there.
6. **Every workspace table has the purge policy:**

   ```ts
   it('gives every RLS table with tenant_id the workspace_purge policy', async () => {
     const missing = await sql`
       SELECT c.relname
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
       WHERE c.relkind = 'r' AND c.relrowsecurity
         AND NOT EXISTS (
           SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'workspace_purge'
         )`;
     expect(missing).toEqual([]);
   });
   ```

   A table added by a later migration without the policy fails this test, with its name in the message.

### The tenant leak spec

In `apps/api/src/console/console.tenant-leak.int.spec.ts`, one case per function: as `omnivo_app` (the app's own
connection) and as `omnivo_public`, `SELECT platform_delete_workspace(…)`, `platform_delete_user(…)`,
`platform_workspace_contents(…)` and `platform_person_delete_blockers(…)` each fail with `42501`
(insufficient_privilege), and the workspace is still there.

### Break it on purpose

Run each, see the named test fail, then put it back:

- Remove the final "nothing may be left" loop from `platform_delete_workspace` and add a table that points at another
  with a foreign key the passes can't solve: the "no row anywhere" check fails. (Simpler: comment out the `EXIT WHEN`
  check and set the limit to 1; the delete of Rahman fails.)
- Grant `EXECUTE ON FUNCTION platform_delete_workspace(uuid) TO omnivo_app`: the tenant leak case fails.
- Remove `workspace_purge` from one table in the migration: the policy test names it.
- Drop the email compare in `remove()`: the wrong-email case deletes Karim, and the test fails.

## 31b.6 The screens

### What the super admin sees

On a person's page, with `platform.accounts.manage` and never for someone on the team: **"Delete account"**
(secondary, `Delete02`) after "Turn off account". On a workspace's page, with the same key, when the workspace has
exactly one owner and that owner's email is not confirmed: **"Delete workspace"** (secondary, `Delete02`). Both
open the same dialog for that person. Neither is the page's primary button: a delete must never look like the
thing to click.

The dialog, at 520px:

- Title "Delete Karim Hossain’s account?". Description: "This deletes the account and Karim Electronics with
  everything in it. It can’t be undone. Their email and the address karimelectronics can be used again."
  (Without a workspace: "This deletes the account. It can’t be undone. Their email can be used again.")
- While the preview loads, one `role="status"` line, "Checking what goes…". If it fails, the error and Retry.
- **With blockers:** one `warn` notice (`Alert02`) per blocker, with what to do instead, and no form. The footer has
  only Close.
- **Without:** "What goes" as a 1px `line` box (radius 10px): one row for the person (name, email), one for the
  workspace (name, subdomain in `Geist Mono`), then "214 rows in 12 tables · 0 files" (13.5px `ink-2`) with a
  `<details>` ("Show the tables", a `brand` text link) of the tables in `Geist Mono` 12px `ink-3` with their counts
  right-aligned. Then "Type their email to confirm" (an input with `Mail01`, `autocomplete="off"`, the email shown
  in the hint), then Why (the text area of the other actions).
- Footer: Cancel (secondary) and "Delete for good" (primary), disabled until the typed email matches (case ignored)
  and while it works ("Deleting…").
- After: the toast "Karim Hossain and Karim Electronics deleted" (or "Karim Hossain deleted"), and the page goes to
  `/people` (from a person) or `/workspaces` (from a workspace), with `replace`, so Back does not open a 404.

Blocker sentences (`admin.personDelete.blockers.*`):

| Code | Words |
| ---- | ----- |
| `staff` | "They are on the Omnivo team. Remove them on the Team page first." |
| `email_confirmed` | "Their email is confirmed, so they may have used Omnivo. Turn the account off instead." |
| `other_workspaces` | "They are in another workspace too. Turn the account off instead." |
| `workspace_has_members` | "Someone else is in their workspace, or an invitation is open." |
| `workspace_has_records` | "Their workspace has records: posted documents, sales, orders or payments." |
| `shop_launched` | "Their workspace’s shop is open." |
| `own_domain` | "Their workspace’s shop has its own domain. Remove it first." |

### The design system

Before writing the dialog, add this line to `CLAUDE.md`, App UI design system → Components, after "Person action
dialog" (the rule: extend the section first, then use it):

> - **Person delete dialog (since 31b):** "Delete Karim Hossain’s account?", what goes (a 1px `line` box: the person,
>   the workspace with its subdomain in `Geist Mono`, "214 rows in 12 tables · 0 files" and a `<details>` of the
>   tables), the email typed again (`Mail01`) and Why; "Delete for good" (primary) only when the email matches. A
>   blocker is a `warn` notice (`Alert02`) with what to do instead, and then there is no form. Opened by "Delete
>   account" on a person's page and "Delete workspace" on a workspace's page (secondary, `Delete02`).

### The files

**`apps/admin/src/lib/people.ts`:**

```ts
export function personDeletionQuery(userId: string) {
  return queryOptions({
    queryKey: [...PEOPLE_KEY, 'deletion', userId],
    queryFn: () => call(consolePeopleRoutes.deletion, { params: { userId } }),
    // Always fresh: the dialog decides from it, and a blocker may have gone a minute ago
    staleTime: 0,
  });
}
```

Under `PEOPLE_KEY`, so every action that invalidates the People queries also refreshes an open preview.

**`apps/admin/src/components/person-delete-dialog.tsx`:** built like `person-action-dialog.tsx` (the same
`zodResolver(…, { error: contractErrorMap }, { raw: true })`, `applyApiError`, `FormAlert`):

```tsx
export function PersonDeleteDialog({
  userId,
  onDeleted,
}: {
  userId: string;
  onDeleted: () => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const preview = useQuery(personDeletionQuery(userId));
  // …loading and error states, then:
  // preview.data.blockers.length > 0 → the notices and a Close button
  // else → <DeleteForm deletion={preview.data} onDeleted={…} />
}
```

`DeleteForm` gets the preview as a prop, so `useForm`'s `defaultValues` have the version from the start
(`{ reason: '', email: '', version: deletion.person.version }`): a form whose default changes after its first render
keeps the old one. The submit:

```tsx
  const typed = watch('email');
  const matches = typed.trim().toLowerCase() === deletion.person.email.toLowerCase();

  const onSubmit = handleSubmit(async (values) => {
    try {
      await call(consolePeopleRoutes.remove, {
        params: { userId: deletion.person.id },
        body: values,
      });
      // The person and their workspace are gone: drop what the console kept of them, so nothing
      // shows them again from the cache
      queryClient.removeQueries({ queryKey: personQuery(deletion.person.id).queryKey });
      if (deletion.workspace !== null) {
        queryClient.removeQueries({ queryKey: workspaceQuery(deletion.workspace.id).queryKey });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PEOPLE_KEY }),
        queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY }),
      ]);
      toast(/* admin.personDelete.done or doneWithWorkspace */);
      onDeleted();
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
      // Refused now (409) or stale (version_conflict): read the preview again, so the dialog
      // shows the blocker or the new version
      if (
        error instanceof ApiRequestError &&
        (error.code === 'console_person_not_deletable' || error.code === 'version_conflict')
      ) {
        void queryClient.invalidateQueries({ queryKey: personDeletionQuery(userId).queryKey });
      }
    }
  });
```

- `FIELD_NAMES = ['reason', 'email'] as const satisfies readonly Path<ConsolePersonDeleteFormValues>[]`: the two
  boxes the API may name.
- **`removeQueries`, not `invalidateQueries`, for the person and the workspace:** invalidating would ask the API again
  and get a 404 for a page that is about to close.
- **The button's `matches` is only a convenience.** The API compares again; the button just saves a round trip.
- No `lazy()`: the console has no chunk budget, and the dialog is small. (The app's dialogs are lazy because of the
  app's budgets.)

**`apps/admin/src/routes/person.tsx`:** in `PersonView`, a second state `const [deleting, setDeleting] =
useState(false)`, the "Delete account" button after the turn-off button inside `actions` (same `canManage`), and a
second `<Dialog open={deleting} …>` with `<PersonDeleteDialog userId={person.id} onDeleted={() => void
navigate({ to: '/people', replace: true })} />`. `navigate` comes from `useNavigate()`.

**`apps/admin/src/routes/workspace.tsx`:** in the header's `actions`:

```tsx
  const [owner] = workspace.owners;
  const deletable =
    canManagePeople && workspace.owners.length === 1 && owner !== undefined && !owner.emailConfirmed;
```

with `canManagePeople = useCan('platform.accounts.manage')`, the "Delete workspace" button when `deletable`, and the
dialog for `owner.userId`, going to `/workspaces` after. `owner !== undefined` narrows the destructured first item
(with `noUncheckedIndexedAccess` it is `… | undefined`) without a `!`.

**`apps/admin/src/lib/audit.ts`:** add `'user.deleted': 'accountDeleted'` and `'workspace.deleted':
'workspaceDeleted'` to the map.

### The words (`packages/i18n/src/locales/admin/en.ts`)

In `audit.actions`: `accountDeleted: 'Deleted an account'`, `workspaceDeleted: 'Deleted a workspace'`.

In `person`: `deleteAccount: 'Delete account'`. In `workspace`: `deleteWorkspace: 'Delete workspace'`.

A new block:

```ts
  // Step 31b: the delete dialog (R7)
  personDelete: {
    title: 'Delete {{name}}’s account?',
    description:
      'This deletes the account and {{workspace}} with everything in it. It can’t be undone. Their email and the address {{subdomain}} can be used again.',
    descriptionNoWorkspace:
      'This deletes the account. It can’t be undone. Their email can be used again.',
    checking: 'Checking what goes…',
    loadFailed: 'Could not check what goes.',
    whatGoes: 'What goes',
    rows_one: '{{count}} row in {{tables}} tables · {{files}} files',
    rows_other: '{{count}} rows in {{tables}} tables · {{files}} files',
    showTables: 'Show the tables',
    email: 'Type their email to confirm',
    emailHint: 'Their email is {{email}}.',
    reasonPlaceholder: 'A fake sign-up: the company and the email do not exist',
    submit: 'Delete for good',
    deleting: 'Deleting…',
    done: '{{name}} deleted',
    doneWithWorkspace: '{{name}} and {{workspace}} deleted',
    blockers: {
      staff: 'They are on the Omnivo team. Remove them on the Team page first.',
      email_confirmed:
        'Their email is confirmed, so they may have used Omnivo. Turn the account off instead.',
      other_workspaces: 'They are in another workspace too. Turn the account off instead.',
      workspace_has_members: 'Someone else is in their workspace, or an invitation is open.',
      workspace_has_records:
        'Their workspace has records: posted documents, sales, orders or payments.',
      shop_launched: 'Their workspace’s shop is open.',
      own_domain: 'Their workspace’s shop has its own domain. Remove it first.',
    },
  },
```

`blockers` is keyed by the codes themselves, so `t(\`admin.personDelete.blockers.${code}\`)` type-checks for every
member of `ConsolePersonDeleteBlocker` and fails for a new code without words.

### The mock API

`apps/admin/src/mocks/people-data.ts`:

- `personDeletion(userId)`: `find()`, then the blockers by the same rules (`isStaff`, `emailConfirmed`, more than one
  workspace, and for the mock's one unconfirmed sign-up a fixed `tables` list such as `memberships 1`, `roles 1`,
  `tenant_settings 1`, `tenant_subscriptions 1`, `email_verifications 1`).
- `deletePerson(userId, body, actor)`: `checked()`, then 422 with `fieldErrors` on a wrong email, 409 with blockers,
  else take the person out of `people` (and their workspace out of `console-data.ts`'s list), and `recordAudit` the two
  actions.

`handlers.ts`: two `staffRoute(…)` entries after `enable`, like the others; the delete answers with
`reply(consolePeopleRoutes.remove, undefined)` (the mock's `reply` answers 204 with no body for a 204 route).

### The browser test: `apps/admin/e2e/people-delete.e2e.ts`

On the mock:

1. A person with a confirmed email: "Delete account" opens the dialog with the `email_confirmed` notice and no
   "Delete for good".
2. The unconfirmed one: "Delete for good" is disabled; typing the email in capitals enables it; a reason of 3
   characters shows the error under Why; a good reason deletes, the toast names both, and the page is `/people`
   without the person in the list.
3. From the workspace page of an unconfirmed owner: "Delete workspace", the same dialog, and `/workspaces` after.
4. Support (`platform.accounts.read` missing) sees neither button.

## 31b.7 Checks, and the notes in `CLAUDE.md`

### Which checks run where (rule 8)

**Here:** the type check, the unit tests, `pnpm format`, `pnpm db:migrate`, the step's own tests
(`console-people-delete.int.spec.ts`, the tenant leak spec, `people-delete.e2e.ts`), OpenAPI, boundaries (the new
runner in `worker/`, the queue in `storage/`) and the "break it on purpose" checks above.

**Left to CI:** lint, the full integration suite, the full tenant leak suite, every e2e suite and the build.

**What ran here on 2026-12-22, and passed:**

- The type check of `@omnivo/api`, `@omnivo/admin` and everything they use (12 tasks).
- The unit tests of `@omnivo/contracts` (944), `@omnivo/admin` (42) and `@omnivo/api` (406). One run of the API's
  `documents/pdf.spec.ts` timed out while other suites ran at the same time; alone it passes (5 of 5).
- `pnpm format`: no `warn` line in the repo's files. (It does warn about `.playwright-mcp/`, old browser snapshots
  that are not in git.)
- ESLint on every changed file: no error.
- `pnpm db:migrate` on the dev database, and the delete of `acme` tried as `omnivo_platform` inside a rolled-back
  transaction (105 rows in 13 tables, about 250 ms).
- The step's own tests: `console-people-delete.int.spec.ts` (15), `console.tenant-leak.int.spec.ts` (8), and, because
  the service and the workspace answer changed, `console-people.int.spec.ts`, `console-designs.int.spec.ts` and
  `console-workspaces.int.spec.ts`. In the console: `people-delete.e2e.ts`, `people.e2e.ts`, `workspaces.e2e.ts` and
  `audit.e2e.ts`, on the computer and the phone (42).
- OpenAPI (`openapi.json` regenerated: the two new routes) and boundaries (no violation).
- The four "break it on purpose" checks, each run, seen to fail, and put back:
  - A grant of `platform_delete_workspace` to `omnivo_app`: the tenant leak case fails (`23514` in place of `42501`:
    the function ran).
  - No `workspace_purge` on `roles`: the policy test names `roles`.
  - The pass limit at 1: every delete fails ("did not finish in 50 passes"), the set-up workspace's too.
  - No email compare in `remove()`: the wrong email deletes Karim (204), and the test fails.

### Built differently from this guide

- **A reason that is too short is 400 `invalid_input`** with `fieldErrors.reason`, like every schema error, not 422.
  The wrong email stays 422: the service compares it, not the schema.
- **Farhana's preview is `['email_confirmed', 'other_workspaces']`**, with no workspace. Her link was opened, so no
  workspace is hers to take along (R4), and Rahman Garments counts as another one. She is refused either way.
- **The test's second role is "Pattern master":** the garments setup already makes a "Store keeper".
- **The console's mock has a new person:** Rafiq Uddin with Bogura Mart (two days old, nothing in it) is the one the
  dialog lets go. Abdul Karim stays, and his preview says `workspace_has_records` (his workspace has payments and a
  design). A mock owner has an optional `emailConfirmed`, so Bogura Mart's page shows "Delete workspace".
- **`.dependency-cruiser.cjs`:** `storage/storage-purge-queue.ts` is the fifth file allowed to use BullMQ outside
  `worker/`, with the reason beside it (a deleted workspace has no outbox left to write to).

### On production

The migration only adds a policy and functions. Nothing runs at deploy. After the deploy, the first real use is the
person found on 2026-12-08's pattern: check the preview's table list before pressing the button.

### The notes in `CLAUDE.md`

- In "Pending work", remove **"Staff delete a person"**. In **"Delete unused workspaces after 3 months"**, add: the
  delete is `platform_delete_workspace()` (migration `0123`) through `apps/api/src/platform/workspace-delete.ts`, and
  `platform_workspace_contents()` is its dry run; the job's own rules decide later whether a workspace with records
  may go (then `platform_workspace_delete_blockers()` changes).
- Under "Platform routes and plans" → **People**, add: "Deleting (since 31b): a person who never confirmed the email,
  is not on the team and is in no other workspace, with the workspace they made, only when it has no records, no open
  shop and no own domain. `GET /admin/people/:userId/deletion` and `POST …/delete` (`platform.accounts.manage`, the
  email typed again and a reason). The rows are deleted for good by `SECURITY DEFINER` functions as
  `omnivo_migrator` (migration `0123`, granted to `omnivo_platform` only), through the `workspace_purge` policy every
  workspace table has (a new table's migration adds it, or a test fails); the files after the commit on the `storage`
  queue. Audited `user.deleted` and `workspace.deleted`. Guide: docs/step-31b-delete-person.en.md."
- In the App UI design system, the "Person delete dialog" line (31b.6).

## What is not covered

- **Deleting a confirmed person or a workspace with records.** That is the 3-month job, with its own discussion (books
  may have a legal keep period).
- **Removing a shop's own domain as part of a delete** (R8): it stays a blocker.
- **An email to the deleted person.** Their address may not be real, and there is nobody left to tell.
- **Undo.** There is none. The audit row says what went; the nightly backup is the only way back, by hand.
