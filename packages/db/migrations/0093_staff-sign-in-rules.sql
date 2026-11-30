-- Custom SQL migration file, put your code below! --
-- Step 23b: who may touch the staff sign-in's tables, and the rules a CHECK cannot hold. 0092 made
-- three tables and gave platform_staff the authenticator app's columns; this file closes the new
-- tables to the ERP and opens to omnivo_platform exactly what the sign-in and the team page need.
--
-- Safe while the old API still runs: it never reads the new tables, and its one read of
-- platform_staff (the staff guard's role) names its columns, so the new ones change nothing for it.

-- 1) Closed to omnivo_app, as 0091 did for the first seven. The init script's default privileges
--    gave it every right on every new table. A refresh token or a challenge it could read would be a
--    way into the console for any bug in a workspace's route
REVOKE ALL ON platform_staff_challenges, platform_staff_recovery_codes,
  platform_staff_refresh_tokens FROM omnivo_app;

-- 2) What omnivo_platform may do, by table. Still no INSERT on platform_staff: a person joins the
--    team only by the command on the server, which runs as the migrator (decision 6)
--
-- The team page changes a role and takes a person off; the sign-in sets the app up, records each
-- accepted code's step and the time of the sign-in; a super admin's reset empties the app's
-- columns. Never the user id (the key) and never who made the row
GRANT UPDATE (role, totp_sealed, totp_key_version, totp_enabled_at, totp_last_step,
  last_signed_in_at, updated_at, updated_by, version) ON platform_staff TO omnivo_platform;
GRANT DELETE ON platform_staff TO omnivo_platform;
-- A challenge is made, read, counts its wrong tries, and is deleted
GRANT SELECT, INSERT, DELETE ON platform_staff_challenges TO omnivo_platform;
GRANT UPDATE (tries) ON platform_staff_challenges TO omnivo_platform;
-- A recovery code is made, used once, and deleted with the rest at a new setup
GRANT SELECT, INSERT, DELETE ON platform_staff_recovery_codes TO omnivo_platform;
GRANT UPDATE (used_at) ON platform_staff_recovery_codes TO omnivo_platform;
-- A refresh token is made, used once, and deleted with its family at a sign-out
GRANT SELECT, INSERT, DELETE ON platform_staff_refresh_tokens TO omnivo_platform;
GRANT UPDATE (used_at) ON platform_staff_refresh_tokens TO omnivo_platform;
--
-- Nothing on sessions (mine 43). The foreign keys need no grant to check a session or to follow it
-- when it is deleted: Postgres runs those checks as the table's owner. Ending a staff sign-in
-- means deleting its refresh tokens here, in the same transaction as the change that ends it, and
-- that is already enough: without a refresh token the sign-in can't go on. The API deletes the
-- session itself afterwards, as omnivo_app. A DELETE on sessions here would let the console's role
-- sign anyone out of the ERP

-- 3) A code is never accepted twice (decision 1). The API accepts a code only with
--    "totp_last_step < the code's step" in the UPDATE's WHERE; this is the guard for a bug that
--    writes an older step and so opens the door to a code that was already used. A new setup (a new
--    totp_enabled_at) or a reset (NULL) starts again; a new CREDENTIALS_KEY (the same enabled_at, a
--    new sealed value) does not
CREATE FUNCTION platform_staff_totp_step() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.totp_last_step IS NOT NULL
     AND NEW.totp_enabled_at IS NOT DISTINCT FROM OLD.totp_enabled_at
     AND (NEW.totp_last_step IS NULL OR NEW.totp_last_step < OLD.totp_last_step) THEN
    RAISE EXCEPTION 'staff % cannot go back to an earlier two-step code', OLD.user_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'platform_staff_totp_step_back';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER platform_staff_totp_step
  BEFORE UPDATE OF totp_last_step ON platform_staff
  FOR EACH ROW EXECUTE FUNCTION platform_staff_totp_step();

-- 4) Used means used, for a recovery code and for a refresh token. A code whose used_at went back
--    to NULL would work a second time; a refresh token that did would no longer show as copied
--    when it comes back. One function for both tables, named by the table it fires on
CREATE FUNCTION platform_staff_used_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.used_at IS NOT NULL AND NEW.used_at IS DISTINCT FROM OLD.used_at THEN
    RAISE EXCEPTION '% % was already used', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = TG_TABLE_NAME || '_used_once';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER platform_staff_recovery_codes_used_once
  BEFORE UPDATE OF used_at ON platform_staff_recovery_codes
  FOR EACH ROW EXECUTE FUNCTION platform_staff_used_once();

CREATE TRIGGER platform_staff_refresh_tokens_used_once
  BEFORE UPDATE OF used_at ON platform_staff_refresh_tokens
  FOR EACH ROW EXECUTE FUNCTION platform_staff_used_once();

-- 5) The team always keeps a super admin (decision 6): without one, nobody could change a role or
--    reset a lost phone again, short of a command on the server. The API checks first, to answer
--    staff_last_super_admin; this holds it for a bug, for the command line, and for two super
--    admins who take each other off at the same moment.
--
--    That last case is why the trigger takes a lock first. Without it, each of the two
--    transactions would still see the other's super admin (not committed yet), and both would
--    pass. With it, the second waits until the first commits; its next query then sees the first
--    one's change (in READ COMMITTED each statement reads the database anew), finds no super admin
--    left, and is refused. Only a change that takes a super admin away takes the lock, so a sign-in
--    never waits for it. Deleting the account (the foreign key's cascade) counts too: the last super
--    admin's account can't be deleted until someone else is one.
--
--    SECURITY DEFINER: the check runs as its owner, the migrator. A trigger's queries run as the
--    role that made the change, and that may be omnivo_app, whose DELETE on users cascades here:
--    omnivo_app can't read platform_staff (0091), so without this the ERP could never delete the
--    account of anyone who was ever a super admin ("permission denied", found by the checks).
--    search_path is fixed for 0064's reason: a caller can't slip in a table of its own named
--    platform_staff
CREATE FUNCTION platform_staff_last_super_admin() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.role = 'super_admin' AND (TG_OP = 'DELETE' OR NEW.role <> 'super_admin') THEN
    -- One fixed key for every such change, made like the plan draft's lock (plan-draft-lock.ts)
    PERFORM pg_advisory_xact_lock(hashtextextended('platform_staff_super_admins', 0));
    IF NOT EXISTS (SELECT 1 FROM platform_staff WHERE role = 'super_admin') THEN
      RAISE EXCEPTION 'the team must keep at least one super admin'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'platform_staff_last_super_admin';
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- AFTER, so the row's own change is already made when the check looks for the others
CREATE TRIGGER platform_staff_last_super_admin
  AFTER UPDATE OF role OR DELETE ON platform_staff
  FOR EACH ROW EXECUTE FUNCTION platform_staff_last_super_admin();
