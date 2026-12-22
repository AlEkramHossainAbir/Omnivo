-- Custom SQL migration file, put your code below! --
-- Step 31b: the console deletes a person who never confirmed their email, with the workspace they
-- made (docs/step-31b-delete-person.en.md, R1–R8). Everything runs here, as omnivo_migrator (the
-- tables' owner), through SECURITY DEFINER functions that only omnivo_platform may run: omnivo_app
-- can't delete audit_logs (0004), and no workspace's own code may ever reach a delete this wide.
--
-- Safe while the old API still runs: this adds one policy per table, for the migrator only and
-- closed unless app.purge_tenant is set (nothing sets it but the functions below), and functions
-- that nothing calls yet.

-- 1) RLS is FORCEd on every workspace table (0001), so even the owner sees only what a policy lets
--    it see. Some tables' policies are only TO omnivo_app or TO omnivo_platform, and under them a
--    DELETE as the migrator would delete nothing, with no error. This policy opens the rows of one
--    workspace, while app.purge_tenant names it. nullif: '' (a cleared setting) is not a uuid, NULL
--    is, and compares as never true. FOR ALL with no WITH CHECK: USING checks new rows too, which
--    lets the sync triggers (0044) write their sync_changes rows during the delete. A table added
--    later needs the same policy in its migration (a test in console-people-delete.int.spec.ts
--    names any table without it).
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

-- 2) Every place a workspace's rows live, from the catalog, so a table added later is found with
--    no change here: the column of each foreign key to tenants (refresh_tokens.active_tenant_id has
--    no tenant_id column), except SET NULL / SET DEFAULT ones, which Postgres fixes by itself
--    (users.last_tenant_id: deleting users by it would be a disaster); and every tenant_id column
--    (a table may reach tenants only through another table's composite key). UNION: most tables
--    are found by both halves. No grant: only the functions below call it, as the migrator.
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

-- 3) The workspace's own blockers (R3): what a person who never signed in can't have made. A
--    journal entry stands for every posted document (each one makes one); POS sales and shop
--    orders hold money before their entry. A plan payment of any status: 0097's trigger keeps
--    every one for ever, so the delete would fail later with a worse error. A design the team
--    granted is a decision someone made: take it back on the workspace's page first. The 3-month
--    job (Pending work) deletes through the same function and will decide its own rules.
--    The setting is cleared at the end: this runs inside the delete's transaction, and the
--    statements after it (an audit row) must not see the policy open.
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
    found := found || 'workspace_has_records'::text;
  END IF;
  IF EXISTS (
    SELECT 1 FROM storefront_settings WHERE tenant_id = workspace AND launched_at IS NOT NULL
  ) THEN
    found := found || 'shop_launched'::text;
  END IF;
  IF EXISTS (SELECT 1 FROM storefront_domains WHERE tenant_id = workspace) THEN
    found := found || 'own_domain'::text;
  END IF;
  PERFORM set_config('app.purge_tenant', '', true);
  RETURN found;
END $$;

-- 4) The person's blockers (R2, R3), then the workspace's. workspace is NULL for a person with no
--    workspace of their own (R4). Every membership counts, deleted ones too: their rows in that
--    workspace may still name the person. The migrator reads every membership through 0100's
--    platform_owner_lookup policy; platform_staff and users have no RLS. The order is the one the
--    console lists them in (CONSOLE_PERSON_DELETE_BLOCKERS).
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
    found := found || 'staff'::text;
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = person AND email_verified) THEN
    found := found || 'email_confirmed'::text;
  END IF;
  IF EXISTS (
    SELECT 1 FROM memberships m
    WHERE m.user_id = person AND (workspace IS NULL OR m.tenant_id <> workspace)
  ) THEN
    found := found || 'other_workspaces'::text;
  END IF;
  IF workspace IS NOT NULL THEN
    PERFORM set_config('app.purge_tenant', workspace::text, true);
    IF EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = workspace AND m.user_id <> person)
       OR EXISTS (
         SELECT 1 FROM invitations i
         WHERE i.tenant_id = workspace AND i.accepted_at IS NULL AND i.revoked_at IS NULL
       ) THEN
      found := found || 'workspace_has_members'::text;
    END IF;
    PERFORM set_config('app.purge_tenant', '', true);
    found := found || platform_workspace_delete_blockers(workspace);
  END IF;
  RETURN found;
END $$;

-- 5) What the workspace holds: the tables with rows (for the dialog and the audit row), the files
--    to delete after the commit (R5), and the shop's pictures by id (their file names are built in
--    TypeScript, storefront/media.ts, never a second copy here). Reads only.
--    format('%s', regclass): a regclass prints itself quoted when it must be; %I would quote it
--    twice. The id goes in with USING, never into the SQL text.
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

  SELECT coalesce(jsonb_agg(k ORDER BY k), '[]') INTO files FROM (
    SELECT storage_key AS k FROM attachments WHERE tenant_id = workspace
    UNION SELECT storage_key FROM document_files
      WHERE tenant_id = workspace AND storage_key IS NOT NULL
    UNION SELECT storage_key FROM report_exports
      WHERE tenant_id = workspace AND storage_key IS NOT NULL
  ) keys;
  SELECT coalesce(jsonb_agg(id ORDER BY id), '[]') INTO images
    FROM attachments WHERE tenant_id = workspace AND purpose = 'storefront_image';

  PERFORM set_config('app.purge_tenant', '', true);
  RETURN jsonb_build_object('rows', counted, 'files', files, 'shopImages', images);
END $$;

-- 6) The only delete of a workspace (the 3-month job uses it too). Every row of the workspace in
--    every table, in passes: a DELETE a foreign key refuses is tried again in the next pass, once
--    the rows pointing at it are gone. Only foreign_key_violation is caught (each DELETE in its
--    own small savepoint): a guard trigger's check_violation ends the whole delete, so a failure
--    is always "nothing deleted", never "half deleted". The guard triggers are not touched: the
--    blockers make sure their tables are empty.
--    EXIT when a pass deletes nothing. The sync triggers add sync_changes rows while products and
--    customers go; the next pass deletes them. 50 passes is a safety stop far above the longest
--    chain of keys. The final loop catches what passes can't solve (two tables holding each
--    other) and names the table. app.tenant_id is set for the sync triggers' insert, which goes
--    through sync_changes' normal policy.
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
  -- One delete at a time per workspace: a second one waits here, then finds nothing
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
        -- Another table's row still points here; its own DELETE comes later
        NULL;
      END;
    END LOOP;
    EXIT WHEN pass_total = 0;
    IF passes >= 50 THEN
      RAISE EXCEPTION 'workspace %: the delete did not finish in 50 passes', workspace
        USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_delete_incomplete';
    END IF;
  END LOOP;

  FOR target IN SELECT * FROM platform_workspace_targets() LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', target.tbl, target.col)
      INTO left_over USING workspace;
    IF left_over THEN
      RAISE EXCEPTION 'workspace %: rows left in %', workspace, target.tbl
        USING ERRCODE = 'check_violation', CONSTRAINT = 'workspace_delete_incomplete';
    END IF;
  END LOOP;

  -- tenants has no RLS (0001 left it out); users.last_tenant_id clears itself (SET NULL)
  DELETE FROM tenants WHERE id = workspace;
  PERFORM set_config('app.purge_tenant', '', true);
  PERFORM set_config('app.tenant_id', '', true);
END $$;

-- 7) The person, after their workspace. Sessions, accounts, refresh tokens and password resets go
--    with the row (ON DELETE CASCADE). A row in any other workspace that names them (a membership,
--    an approval) is a foreign_key_violation, which the API answers as not deletable. The staff
--    check again: the API checks first (P7), this is the net for every other way in.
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

-- 8) omnivo_platform only: the API uses that role only in staff routes, behind the StaffGuard. If
--    omnivo_app could run these, a bug in any workspace route could delete any workspace by its id
--    (the tenant leak spec checks it can't)
REVOKE EXECUTE ON FUNCTION platform_workspace_delete_blockers(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION platform_person_delete_blockers(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION platform_workspace_contents(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION platform_delete_workspace(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION platform_delete_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_workspace_delete_blockers(uuid) TO omnivo_platform;
GRANT EXECUTE ON FUNCTION platform_person_delete_blockers(uuid, uuid) TO omnivo_platform;
GRANT EXECUTE ON FUNCTION platform_workspace_contents(uuid) TO omnivo_platform;
GRANT EXECUTE ON FUNCTION platform_delete_workspace(uuid) TO omnivo_platform;
GRANT EXECUTE ON FUNCTION platform_delete_user(uuid) TO omnivo_platform;
