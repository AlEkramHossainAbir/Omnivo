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
--    workspace it opens. Never token_hash (with it, anyone who read the console's queries could
--    finish someone else's sign-in) or session_id. The table has row-level security (0089) and the
--    console has no tenant context, so the role gets a policy that sees every row; the column
--    grant keeps the rest closed. FOR SELECT and TO omnivo_platform only: omnivo_app's writes
--    still pass only the tenant policy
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
--    device columns are per person per workspace and leave revoked devices out: a revoked device
--    can never sync again, and counting it would make "2 devices" mean nothing. security_barrier
--    keeps the view's own WHERE first, so a condition the caller adds never runs on rows the view
--    leaves out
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
--    platform_staff, and must not get one. search_path is fixed for 0064's reason.
--
--    WHEN is checked before the function runs, so a turn-on, a sign-in's last_signed_in_at and
--    every other update of users cost nothing. UPDATE OF disabled_at alone is not enough: SET
--    disabled_at = disabled_at names the column without changing it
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
