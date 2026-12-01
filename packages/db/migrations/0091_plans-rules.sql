-- Custom SQL migration file, put your code below! --
-- Step 23a: who may read and write the platform's plans. 0090 made the seven tables; this file
-- closes them to the ERP, makes the role the Admin console's routes run as (omnivo_platform), lets
-- the website's read see the releases, and adds the rules a CHECK cannot hold.
--
-- No row-level security: none of the seven tables has a tenant_id (rls-coverage's test looks only
-- at tables that have one). Their rows belong to the platform, so the guard is who may touch the
-- table at all. Safe while the old API still runs: it never reads these tables.

-- 1) Closed to omnivo_app. The init script's default privileges (01-roles.sql) gave it SELECT,
--    INSERT, UPDATE and DELETE on every new table, these seven too. Without this, a bug in any
--    workspace's route could read the draft or point a plan at another price
REVOKE ALL ON plan_products, plan_prices, plan_entitlements, plan_releases, plan_preview_tokens,
  platform_staff, platform_audit_logs FROM omnivo_app;

-- 2) The console's role (decision 11). NOLOGIN, made here, and IF NOT EXISTS, for 0064's reasons
--    (roles are the whole server's; an init script runs only on a new volume). The API connects
--    as omnivo_app and a staff route's transaction starts with SET LOCAL ROLE omnivo_platform, so
--    the database, not only the route's guard, says which code may touch a price
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'omnivo_platform') THEN
    CREATE ROLE omnivo_platform NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO omnivo_platform;
-- SET TRUE: omnivo_app may become it. INHERIT FALSE: omnivo_app does not get these rights by being
-- a member, which would undo step 1
GRANT omnivo_platform TO omnivo_app WITH INHERIT FALSE, SET TRUE;

-- 3) What omnivo_platform may do: only what step 23a's routes need. No default privileges, so a
--    table added later is closed to it, and it gets no workspace table at all: a bug in the
--    console cannot read a workspace's books (step 24 opens what it needs, by name)
--
-- A product is added, changed, archived and restored, never deleted (from step 24 a subscription
-- names it). Every column may change but the id, the type (chosen once) and who made it
GRANT SELECT, INSERT ON plan_products TO omnivo_platform;
GRANT UPDATE (code, name_en, name_bn, audience_en, audience_bn, bullets, badge_en, badge_bn,
  highlight, show_on_website, contact_sales, month_price_id, year_price_id, sort_order, released_at,
  archived_at, updated_at, updated_by, version) ON plan_products TO omnivo_platform;
-- A price is made, never changed or deleted (decision 4; the trigger below holds it for everyone)
GRANT SELECT, INSERT ON plan_prices TO omnivo_platform;
-- A product's entitlements are replaced whole when it is saved: DELETE, then INSERT
GRANT SELECT, INSERT, DELETE ON plan_entitlements TO omnivo_platform;
-- A release is made, never changed or deleted (the trigger below)
GRANT SELECT, INSERT ON plan_releases TO omnivo_platform;
-- A preview link is made, read, and deleted once it has ended
GRANT SELECT, INSERT, DELETE ON plan_preview_tokens TO omnivo_platform;
-- The staff guard reads a person's role. Only read in 23a: 23b's command adds the first super admin
GRANT SELECT ON platform_staff TO omnivo_platform;
-- The audit log is append-only, like a workspace's (0004 took UPDATE and DELETE from omnivo_app)
GRANT SELECT, INSERT ON platform_audit_logs TO omnivo_platform;
-- Names for "changed by" and the guard's "is this account still there". Four columns: never a
-- password (that is in accounts, closed to it) and never the workspace a person was in last
GRANT SELECT (id, email, full_name, deleted_at) ON users TO omnivo_platform;

-- 4) The website's read (GET /public/v1/plans) runs as omnivo_public, like every public route. It
--    sees what the website shows: a release's number, snapshot and day. Not the note or who
--    published it, which are the team's. omnivo_shop inherits this (0071), which is harmless: the
--    prices are on the website for everyone anyway
GRANT SELECT (number, snapshot, published_at) ON plan_releases TO omnivo_public;

-- 5) The place on the pricing page is unique among the products that are not archived (archived
--    ones have NULL, and NULLs never clash). DEFERRABLE, even though it is checked at once
--    (INITIALLY IMMEDIATE): a deferrable unique key is checked at the end of each statement, not
--    after each row. So one UPDATE can swap two products (2 → 3 and 3 → 2), and archiving can close
--    its gap (every later one minus 1); a plain unique key would refuse both halfway. Here and not
--    in the schema file: drizzle cannot write a deferrable key
ALTER TABLE plan_products ADD CONSTRAINT plan_products_sort_order_key UNIQUE (sort_order)
  DEFERRABLE INITIALLY IMMEDIATE;

-- 6) What a product may never change. The type is chosen once: a plan that became an add-on would
--    change what every subscriber of it has. Once a release has had the product (released_at), its
--    code is fixed, because the website's links and (from step 24) subscriptions name it, and
--    released_at itself stays. The API checks the code first, to answer plan_code_locked on the
--    box; this is the guard for a bug that skips that check
CREATE FUNCTION plan_products_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type <> OLD.type THEN
    RAISE EXCEPTION 'plan product % cannot change its type', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_type_fixed';
  END IF;
  IF OLD.released_at IS NOT NULL THEN
    IF NEW.code <> OLD.code THEN
      RAISE EXCEPTION 'plan product % was released, so its code cannot change', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_code_locked';
    END IF;
    IF NEW.released_at IS DISTINCT FROM OLD.released_at THEN
      RAISE EXCEPTION 'plan product % keeps the day it was first released', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_released_fixed';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_products_guard
  BEFORE UPDATE ON plan_products
  FOR EACH ROW EXECUTE FUNCTION plan_products_guard();

-- 7) A product's month price is a month price, and its year price a year price. The foreign keys
--    already make sure each one is this product's own; a key cannot also hold "interval = 'month'"
--    (it compares columns, not values). A price that does not exist is left to the foreign key, so
--    each mistake gets its own error
CREATE FUNCTION plan_products_price_interval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM plan_prices WHERE id = NEW.month_price_id AND interval <> 'month')
     OR EXISTS (SELECT 1 FROM plan_prices WHERE id = NEW.year_price_id AND interval <> 'year') THEN
    RAISE EXCEPTION 'plan product % points at a price of the other interval', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_price_interval';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_products_price_interval
  BEFORE INSERT OR UPDATE OF month_price_id, year_price_id ON plan_products
  FOR EACH ROW EXECUTE FUNCTION plan_products_price_interval();

-- 8) A price never changes and is never deleted, not even by the migrator or a hand-run fix on the
--    server: a subscription (step 24) keeps the price's id, and it must keep meaning the same
--    amount. A wrong price is put right with a new row. The grants already stop omnivo_platform;
--    this stops everyone else
CREATE FUNCTION plan_prices_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'plan price % cannot be changed or deleted', OLD.id
    USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_prices_immutable';
END $$;

CREATE TRIGGER plan_prices_immutable
  BEFORE UPDATE OR DELETE ON plan_prices
  FOR EACH ROW EXECUTE FUNCTION plan_prices_immutable();

-- 9) A release is what the website showed: it never changes and is never deleted, for the same
--    reason. A new one takes the next number and no other, so the numbers have no gap and "Release
--    4" always means one thing. Two people who publish at once both ask for the same next number;
--    the unique key makes the second wait for the first, then refuses it (the API answers
--    plan_release_conflict)
CREATE FUNCTION plan_releases_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  next_number integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'plan release % cannot be changed or deleted', OLD.number
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_releases_immutable';
  END IF;
  SELECT coalesce(max(number), 0) + 1 INTO next_number FROM plan_releases;
  IF NEW.number <> next_number THEN
    RAISE EXCEPTION 'the next plan release is %, not %', next_number, NEW.number
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_releases_number_next';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_releases_guard
  BEFORE INSERT OR UPDATE OR DELETE ON plan_releases
  FOR EACH ROW EXECUTE FUNCTION plan_releases_guard();
