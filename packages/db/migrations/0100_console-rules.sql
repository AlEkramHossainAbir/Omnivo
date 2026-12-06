-- Custom SQL migration file, put your code below! --
-- Step 24d: who may read and write what the Admin console and the reminder emails need. 0098 made
-- the payment notes and the reminders, and added the bank transfer's columns and the audit log's
-- workspace; this file adds row-level security to the two new tables, keeps the ERP out of them,
-- lets the platform's role read the few facts of a workspace the console shows, and adds the rules
-- a CHECK cannot hold.
--
-- Safe while the old API still runs: the old code never reads the new tables, the view or the
-- function, the new columns are NULL on every row it writes, and the two guards replaced in steps 7
-- and 8 refuse nothing the old code does.

-- 1) Row-level security on the two new tables with a tenant_id, like every tenant table
--    (rls-coverage.tenant-leak.int.spec.ts). Both are new and empty, so FORCE needs no backfill
ALTER TABLE subscription_payment_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payment_notes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscription_payment_notes
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE subscription_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_reminders FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscription_reminders
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 2) Closed to the ERP. The init script's default privileges (01-roles.sql) gave omnivo_app every
--    right on both. The notes are the team's (D17), and a workspace's own code has no reason to
--    write that it was reminded: the job adds the row as omnivo_platform (24d.3)
REVOKE ALL ON subscription_payment_notes, subscription_reminders FROM omnivo_app;

-- 3) The platform's role reads and adds, never changes or deletes: a note is only ever added (D7),
--    and a reminder's row is the proof the email went. Its policies see every workspace, like
--    0097's on the payments: the console's payment page has no workspace context, and the reminder
--    job looks across every workspace
GRANT SELECT, INSERT ON subscription_payment_notes, subscription_reminders TO omnivo_platform;

CREATE POLICY platform_read ON subscription_payment_notes
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON subscription_payment_notes
  FOR INSERT TO omnivo_platform WITH CHECK (true);

CREATE POLICY platform_read ON subscription_reminders
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON subscription_reminders
  FOR INSERT TO omnivo_platform WITH CHECK (true);

-- 4) What the console shows of a workspace (D3, D4), as column grants: a column not named here is
--    refused, even to a SELECT *.
--    - tenants: its name, its address in the app (slug), when it was made, and whether it was
--      deleted (the lists leave those out). tenants has no tenant_id and no row-level security
--    - tenant_settings: only the time zone, for the workspace's page and for the reminders, which
--      go after 09:00 there (D10). Never the legal name, BIN, phone or address: they are the
--      workspace's own data. The table has row-level security, so the role gets a policy that sees
--      every row; the column grant is what keeps the rest of each row closed
GRANT SELECT (id, name, slug, created_at, deleted_at) ON tenants TO omnivo_platform;
GRANT SELECT (tenant_id, timezone) ON tenant_settings TO omnivo_platform;
CREATE POLICY platform_read ON tenant_settings
  FOR SELECT TO omnivo_platform USING (true);

-- 5) Who owns each workspace (D3, D18). The list shows the owner and searches by an owner's email
--    across every workspace, so the console needs this one fact of every workspace's team. A view
--    gives it without a grant on memberships, membership_roles or roles: a view reads its tables
--    with its owner's rights (the migrator), and answers only its three columns, only for owners.
--    The console's role never sees the other members, the roles or their permissions.
--
--    FORCE row-level security holds for the owner too, so the migrator gets a policy of its own on
--    the three tables to read across workspaces, as 0064 and 0078 did (it owns the tables and
--    could turn RLS off anyway, so this gives it nothing new).
--
--    The rules are holds-permission.ts's for the owner role: a removed member owns nothing, and
--    neither does a removed role or a role taken away. security_barrier keeps the view's own WHERE
--    first, so a condition the caller adds is never run on the rows the view leaves out
CREATE POLICY platform_owner_lookup ON memberships
  FOR SELECT TO omnivo_migrator USING (true);
CREATE POLICY platform_owner_lookup ON membership_roles
  FOR SELECT TO omnivo_migrator USING (true);
CREATE POLICY platform_owner_lookup ON roles
  FOR SELECT TO omnivo_migrator USING (true);

CREATE VIEW platform_workspace_owners WITH (security_barrier = true) AS
  SELECT m.tenant_id, m.user_id, m.created_at AS joined_at
  FROM memberships m
  WHERE m.deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM membership_roles mr
      JOIN roles r ON r.tenant_id = mr.tenant_id AND r.id = mr.role_id
      WHERE mr.tenant_id = m.tenant_id AND mr.membership_id = m.id
        AND mr.deleted_at IS NULL AND r.deleted_at IS NULL AND r.kind = 'owner'
    );

--    The init script's default privileges count a view as a table, so omnivo_app got every right on
--    it just now. Taken back: through the view, the ERP's role would read every workspace's owners
--    past row-level security
REVOKE ALL ON platform_workspace_owners FROM PUBLIC, omnivo_app;
GRANT SELECT ON platform_workspace_owners TO omnivo_platform;

-- 6) How much of each limit a workspace uses (D4), as counts only. 24a's usageOf() counts the same
--    things as omnivo_app inside the workspace's own transaction; the console's role has no right
--    on those tables, and must not get one. So this function counts for it, with the same rules:
--    - users: the members not removed, plus the open invitations (not accepted, not revoked, not
--      expired): each is a seat promised
--    - branches and POS registers not archived
--    - invoices posted since the 1st of this month in the workspace's time zone, by when they were
--      posted, with the database's clock
--    and the month that count is for ('2026-12'). An integration test (24d.4) runs both on the same
--    workspace and wants the same numbers, so the two copies can't drift apart unnoticed.
--
--    SECURITY DEFINER: it runs as its owner, the migrator. FORCE row-level security holds for the
--    owner too, so the function sets app.tenant_id to the workspace first: tenant_isolation then
--    shows it that workspace's rows, without any new policy. It counts into variables, puts the
--    caller's value back, and only then answers, so a staff transaction is never left with a
--    workspace context, and a caller already inside a workspace's transaction keeps its own. (A
--    `SET app.tenant_id` clause on the function would do the putting back by itself, but Postgres
--    lets only a superuser name a setting it does not know in a function's SET clause.) Every
--    query still names the workspace: the migrator reads memberships across workspaces for the
--    view (step 5). search_path is fixed for 0064's reason
CREATE FUNCTION platform_workspace_usage(workspace uuid)
  RETURNS TABLE (users integer, branches integer, pos_registers integer,
    invoices_this_month integer, invoice_month text)
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  caller text := coalesce(current_setting('app.tenant_id', true), '');
  zone text;
  members int;
  invited int;
  open_branches int;
  open_registers int;
  posted int;
  month text;
BEGIN
  -- Local to the transaction (true), like the API's own SET LOCAL
  PERFORM set_config('app.tenant_id', workspace::text, true);
  -- The same fallback as plan-limits.ts's zoneOf(): every workspace has its settings row, but a
  -- missing one must not make the count fail
  SELECT s.timezone INTO zone FROM tenant_settings s WHERE s.tenant_id = workspace;
  zone := coalesce(zone, 'Asia/Dhaka');

  SELECT count(*)::int INTO members FROM memberships m
    WHERE m.tenant_id = workspace AND m.deleted_at IS NULL;
  SELECT count(*)::int INTO invited FROM invitations i
    WHERE i.tenant_id = workspace AND i.accepted_at IS NULL AND i.revoked_at IS NULL
      AND i.expires_at > now();
  SELECT count(*)::int INTO open_branches FROM branches b
    WHERE b.tenant_id = workspace AND b.archived_at IS NULL;
  SELECT count(*)::int INTO open_registers FROM pos_registers r
    WHERE r.tenant_id = workspace AND r.archived_at IS NULL;
  SELECT count(*)::int INTO posted FROM invoices v
    WHERE v.tenant_id = workspace
      AND v.posted_at >= (date_trunc('month', now() AT TIME ZONE zone) AT TIME ZONE zone);
  month := to_char(now() AT TIME ZONE zone, 'YYYY-MM');

  -- An error above ends the caller's transaction (or rolls back to its savepoint, which takes the
  -- set_config back with it), so this line is the only way out that needs it
  PERFORM set_config('app.tenant_id', caller, true);
  RETURN QUERY SELECT members + invited, open_branches, open_registers, posted, month;
END $$;

-- Every role may run a new function (PUBLIC); this one is for the console only
REVOKE EXECUTE ON FUNCTION platform_workspace_usage(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_workspace_usage(uuid) TO omnivo_platform;

-- 7) 0097's guard on the payments, with the bank transfer's three columns in the list of what never
--    changes: the day the money arrived, the bank's reference and who typed it are part of the
--    record of what the workspace paid. The grants already keep the platform's role from updating
--    them (0097's UPDATE list does not name them); this holds for everyone, the migrator too.
--    Everything else is 0097's function as it was
CREATE OR REPLACE FUNCTION subscription_payments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'subscription payment % is kept for ever', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_kept';
  END IF;

  IF (NEW.id, NEW.tenant_id, NEW.kind, NEW.method, NEW.tran_id, NEW.release_number,
      NEW.plan_product_id, NEW.plan_price_id, NEW.plan_code, NEW.plan_name_en, NEW.plan_name_bn,
      NEW.interval, NEW.plan_rank, NEW.lines, NEW.subtotal, NEW.discount, NEW.credit, NEW.total,
      NEW.coupon_id, NEW.coupon_code, NEW.coupon_months, NEW.created_at, NEW.created_by,
      NEW.received_on, NEW.bank_reference, NEW.recorded_by)
    IS DISTINCT FROM
     (OLD.id, OLD.tenant_id, OLD.kind, OLD.method, OLD.tran_id, OLD.release_number,
      OLD.plan_product_id, OLD.plan_price_id, OLD.plan_code, OLD.plan_name_en, OLD.plan_name_bn,
      OLD.interval, OLD.plan_rank, OLD.lines, OLD.subtotal, OLD.discount, OLD.credit, OLD.total,
      OLD.coupon_id, OLD.coupon_code, OLD.coupon_months, OLD.created_at, OLD.created_by,
      OLD.received_on, OLD.bank_reference, OLD.recorded_by) THEN
    RAISE EXCEPTION 'subscription payment % cannot change what it buys or costs', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_fixed';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       OLD.status = 'started'
    OR (OLD.status IN ('not_opened', 'failed', 'cancelled', 'expired') AND NEW.status = 'paid')
  ) THEN
    RAISE EXCEPTION 'subscription payment % cannot move from % to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_status_move';
  END IF;

  IF OLD.status = 'paid' AND (NEW.paid_at, NEW.val_id, NEW.card_type, NEW.bank_tran_id,
      NEW.store_amount, NEW.receipt_no)
    IS DISTINCT FROM (OLD.paid_at, OLD.val_id, OLD.card_type, OLD.bank_tran_id,
      OLD.store_amount, OLD.receipt_no) THEN
    RAISE EXCEPTION 'subscription payment % was paid, so its answer and receipt stay', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_paid_fixed';
  END IF;

  IF OLD.applied_at IS NOT NULL AND (NEW.applied_at, NEW.starts_at, NEW.ends_at)
    IS DISTINCT FROM (OLD.applied_at, OLD.starts_at, OLD.ends_at) THEN
    RAISE EXCEPTION 'subscription payment % was applied, so its days stay', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_applied_fixed';
  END IF;

  RETURN NEW;
END $$;

-- 8) 0097's guard on the coupons, locked earlier (D9): once any payment names the coupon, even a try
--    that never paid, what it gives stays. That payment and the console's payment page show the
--    code, and a try that did not pay may still become paid later (0097's step 5). 0097 locked it
--    only once a payment was paid (uses > 0); the console's form says so from the first try
--    (planCouponSchema's `locked`), and the database now agrees with it.
--
--    It runs as the role that made the change. The console's role sees every payment (0097's
--    platform_read), so the EXISTS is right for it, and subscription_payments_coupon_idx (0098)
--    makes it one index lookup. The migrator sees no payment through FORCE row-level security, so
--    for a hand-run fix the lock stays 0097's: uses > 0
CREATE OR REPLACE FUNCTION plan_coupons_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'plan coupon % is kept: payments name it', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_kept';
  END IF;
  IF NEW.uses < OLD.uses THEN
    RAISE EXCEPTION 'plan coupon % cannot count fewer uses', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_uses_down';
  END IF;
  IF (NEW.code, NEW.kind, NEW.value, NEW.duration, NEW.months)
      IS DISTINCT FROM (OLD.code, OLD.kind, OLD.value, OLD.duration, OLD.months)
    AND (OLD.uses > 0
      OR EXISTS (SELECT 1 FROM subscription_payments p WHERE p.coupon_id = OLD.id)) THEN
    RAISE EXCEPTION 'plan coupon % was used, so what it gives stays', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_used_fixed';
  END IF;
  RETURN NEW;
END $$;
