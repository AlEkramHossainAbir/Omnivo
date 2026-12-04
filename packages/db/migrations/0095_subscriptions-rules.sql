-- Custom SQL migration file, put your code below! --
-- Step 24a: every workspace's subscription. 0094 made the table; this file gives every workspace
-- that exists now its 30-day trial, adds the row-level security every tenant table has, lets the
-- ERP only read it, lets the platform's role change it, and makes the database start a trial for
-- every new workspace by itself.
--
-- Safe while the old API still runs: the old code never reads this table, and the trigger in step
-- 5 only adds a row next to each workspace the old code makes.

-- 1) Every workspace that exists before step 24 gets a 30-day trial of everything, from the moment
--    this runs, then the usual 7 grace days (decision 13). Their owners never chose a plan, so
--    closing anything on the day of the deploy would be a surprise.
--    Before step 2 on purpose: once FORCE row-level security is on, the migrator too would need a
--    workspace context for each row. Deleted workspaces get one as well, so "every workspace has a
--    row" holds without an exception
INSERT INTO tenant_subscriptions (tenant_id, period_kind, period_started_at, access_ends_at,
  grace_ends_at)
SELECT id, 'trial', now(), now() + interval '30 days', now() + interval '37 days'
FROM tenants;

-- 2) Row-level security, like every table with a tenant_id (rls-coverage.tenant-leak.int.spec.ts)
ALTER TABLE tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_subscriptions
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 3) The ERP may only read it (decision 4). The init script's default privileges (01-roles.sql)
--    gave omnivo_app SELECT, INSERT, UPDATE and DELETE on every new table. With them, a bug in any
--    workspace's route could move its own access_ends_at a year on
REVOKE ALL ON tenant_subscriptions FROM omnivo_app;
GRANT SELECT ON tenant_subscriptions TO omnivo_app;

-- 4) The platform's role (0091) changes it: 24b's payments, 24d's console and the trial-to-Free
--    sweep. It reads and updates; it never inserts (step 5 makes every row) and never deletes (a
--    workspace that does not pay keeps its row, read only). Every column but the workspace, the
--    day the row was made and the plan the website's button named at sign-up.
--    These jobs work across workspaces (the sweep finds every ended trial; the console lists
--    every workspace's plan), so the role gets two policies of its own that see every row. They
--    are on this table only: omnivo_platform still has no right on any other workspace table, so
--    it can read who has which plan, never their books
GRANT SELECT ON tenant_subscriptions TO omnivo_platform;
GRANT UPDATE (period_kind, plan_product_id, plan_price_id, release_number, plan_code, plan_name_en,
  plan_name_bn, entitlements, period_started_at, access_ends_at, grace_ends_at, updated_at,
  updated_by, version) ON tenant_subscriptions TO omnivo_platform;
CREATE POLICY platform_read ON tenant_subscriptions
  FOR SELECT TO omnivo_platform
  USING (true);
CREATE POLICY platform_update ON tenant_subscriptions
  FOR UPDATE TO omnivo_platform
  USING (true)
  WITH CHECK (true);

-- 5) A new workspace starts its trial in the same transaction that makes it: 14 days of
--    everything, then 7 grace days (TRIAL_DAYS and GRACE_DAYS in the contracts' billing.ts; an
--    integration test in 24a.4 checks that the numbers here are the same). A trigger, not a call
--    in the sign-up's code, so every workspace has its row whichever code made it: the sign-up,
--    the old API during this deploy, the seed or a test's fixture. The API never has to handle
--    "no subscription".
--
--    The plan the website's button named (?plan=growth) comes from the transaction's setting
--    app.chosen_plan_code, which the sign-up sets just before it makes the workspace (24a.3). A
--    value that is not a plan code becomes NULL: it gives nothing, so it must never stop a sign-up.
--
--    SECURITY DEFINER: a trigger's queries run as the role that made the change, and omnivo_app
--    may not insert here (step 3). It runs as the owner, the migrator. FORCE row-level security
--    holds for the owner too, and the new workspace's context is not set yet when its tenants row
--    is made, so the migrator gets an INSERT policy of its own (as 0064 gave it a SELECT one: it
--    owns the table and could turn RLS off anyway, so this gives it nothing new). search_path is
--    fixed for 0064's reason
CREATE POLICY trial_start ON tenant_subscriptions
  FOR INSERT TO omnivo_migrator
  WITH CHECK (true);

CREATE FUNCTION tenants_start_trial() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  chosen text := NULLIF(current_setting('app.chosen_plan_code', true), '');
BEGIN
  -- NULL !~ … is NULL, and IF NULL does nothing, so an unset code stays NULL
  IF chosen !~ '^[a-z][a-z0-9_]{1,39}$' THEN
    chosen := NULL;
  END IF;
  INSERT INTO tenant_subscriptions (tenant_id, period_kind, period_started_at, access_ends_at,
    grace_ends_at, chosen_plan_code)
  VALUES (NEW.id, 'trial', now(), now() + interval '14 days', now() + interval '21 days', chosen);
  RETURN NULL;
END $$;

-- AFTER: the tenants row must exist before the subscription's foreign key can point at it
CREATE TRIGGER tenants_start_trial
  AFTER INSERT ON tenants
  FOR EACH ROW EXECUTE FUNCTION tenants_start_trial();

-- 6) The product a subscription names is a plan, and plan_code is that plan's code. The composite
--    key (0094) already makes the price the plan's own; a key cannot also say "type = 'plan'" (it
--    compares columns, not values), and the code is a copy that must not drift from its product.
--    An add-on as the plan would make combineEntitlements() start every limit from the wrong
--    rows. The API copies the type and the code from the release's snapshot; this is the guard
--    for a bug that copies the wrong one. It runs as the role that made the change, and
--    omnivo_platform may read plan_products (0091).
--    A missing code is left to tenant_subscriptions_plan_copy_check: a BEFORE trigger runs before
--    the checks, and each mistake should get its own error name
CREATE FUNCTION tenant_subscriptions_plan_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.plan_product_id IS NOT NULL AND NEW.plan_code IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM plan_products p
    WHERE p.id = NEW.plan_product_id AND p.type = 'plan' AND p.code = NEW.plan_code
  ) THEN
    RAISE EXCEPTION 'workspace % names product % as its plan %, which it is not',
      NEW.tenant_id, NEW.plan_product_id, NEW.plan_code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tenant_subscriptions_plan_kind';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tenant_subscriptions_plan_guard
  BEFORE INSERT OR UPDATE OF plan_product_id, plan_code ON tenant_subscriptions
  FOR EACH ROW EXECUTE FUNCTION tenant_subscriptions_plan_guard();
