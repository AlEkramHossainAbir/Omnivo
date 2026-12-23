-- Step 41: the unused-workspace cleanup's rules (docs/step-41-workspace-cleanup.en.md, 41.1).
-- 0125 added tenants.last_active_at and workspace_deletion_notices. This adds the backfill, the
-- rights, the table's row-level security, and one function. Everything here only adds, so the old
-- API keeps working while it runs on production.

-- 1) The last use of every workspace that exists before this step, from what the database already
--    knows. GREATEST skips NULLs, so a workspace with none of the three keeps its created_at:
--    - refresh_tokens: one row per refresh, kept after it is used, with the workspace the tab was
--      in. The best sign: every working tab makes one every 15 minutes
--    - devices.last_sync_at (0113 gave the migrator a policy to read every device)
--    - users.last_signed_in_at (31a), for the person's last workspace only: it is per person
--    The rows of sessions that ended went with them, so this can be too old, never too new. Too
--    old only means a warning comes early, and the warning is the safety net (U5)
UPDATE tenants t
SET last_active_at = GREATEST(
  t.created_at,
  (SELECT max(rt.created_at) FROM refresh_tokens rt WHERE rt.active_tenant_id = t.id),
  (SELECT max(d.last_sync_at) FROM devices d WHERE d.tenant_id = t.id),
  (SELECT max(u.last_signed_in_at) FROM users u WHERE u.last_tenant_id = t.id)
);

-- 2) Who reads and writes the column. The console's role reads it (the Cleanup page and the
--    workspace page; 0100 named five columns of tenants, this is the sixth). omnivo_app writes it
--    (workspace-activity.ts): the init script's default privileges already gave it UPDATE on
--    tenants, said again here so the rule is written where it is used
GRANT SELECT (last_active_at) ON tenants TO omnivo_platform;
GRANT UPDATE (last_active_at) ON tenants TO omnivo_app;

-- 3) The notices. Row-level security like every table with tenant_id; omnivo_app has no right at
--    all (the default privileges gave it every right just now): a workspace's own code never reads
--    or writes that it was warned
ALTER TABLE workspace_deletion_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_deletion_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON workspace_deletion_notices FROM omnivo_app;

--    The platform's role sees every row (the job and the console look across workspaces), adds a
--    warning and closes it, and may change only the two closing columns
GRANT SELECT, INSERT ON workspace_deletion_notices TO omnivo_platform;
GRANT UPDATE (closed_at, closed_reason) ON workspace_deletion_notices TO omnivo_platform;
CREATE POLICY platform_read ON workspace_deletion_notices
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON workspace_deletion_notices
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_update ON workspace_deletion_notices
  FOR UPDATE TO omnivo_platform USING (true) WITH CHECK (true);

--    31b's delete runs as the migrator and sees only what a policy opens (0123's rule for every
--    new table with tenant_id and row-level security). Without it the delete would find rows left
--    here, refuse with workspace_delete_incomplete and roll back
CREATE POLICY workspace_purge ON workspace_deletion_notices FOR ALL TO omnivo_migrator
  USING (tenant_id = nullif(current_setting('app.purge_tenant', true), '')::uuid);

--    A warning is closed once and never opened again: a reopened row would bring back a delete
--    date the owner was told is gone
CREATE FUNCTION workspace_deletion_notices_close_once() RETURNS trigger
  LANGUAGE plpgsql
AS $$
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

-- 4) Every person who has, or had, a membership in the workspace (U8). Removed members too: their
--    membership row goes with the workspace, and then nothing may be left that names them. The job
--    reads it before the delete, then asks each person again with platform_person_delete_blockers().
--    SECURITY DEFINER: omnivo_platform has no right on memberships, and 0100's
--    platform_owner_lookup policy lets the migrator read every membership. The 0113 view
--    platform_person_workspaces is not enough: it leaves removed memberships out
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
