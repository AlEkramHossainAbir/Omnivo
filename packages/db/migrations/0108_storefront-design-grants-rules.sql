-- Custom SQL migration file, put your code below! --
-- Step 29e: the rules for choosing a design. 0107 made storefront_design_grants; this file gives it
-- the tenant rules, lets the ERP only read it and the console's role grant and revoke, keeps a shop
-- from losing the design it draws, opens a shop that is not launched to its own preview (F2), keeps
-- such a shop from taking orders (F3), and gives the console the one fact of the shop it shows.
--
-- Safe while the old API still runs: the old code never reads the new table or the new function,
-- never sets app.preview_tenant (so the changed policy answers exactly as before), and only places
-- orders in launched shops (so the new order policy refuses nothing it does).

-- 1) Row-level security, like every table with a tenant_id (rls-coverage.tenant-leak.int.spec.ts).
--    New and empty, so FORCE needs no backfill
ALTER TABLE storefront_design_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_design_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON storefront_design_grants
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 2) The ERP only reads it (11.3): the Design card lists the granted designs, and the design's save
--    and preview check the grant. The init script's default privileges (01-roles.sql) gave
--    omnivo_app every right on the new table. With them, a bug in any workspace's route could grant
--    its own shop a design made for another client
REVOKE ALL ON storefront_design_grants FROM omnivo_app;
GRANT SELECT ON storefront_design_grants TO omnivo_app;

-- 3) The console grants and revokes (F1), as omnivo_platform. A grant is added or deleted, never
--    changed: there is nothing in it to change, so no UPDATE. The workspace page has no workspace
--    context (a staff transaction never has one), so the role's policies see every row, like
--    0095's on tenant_subscriptions. The shop's roles get nothing: the shop draws the design saved
--    in storefront_settings and never asks who granted it
GRANT SELECT, INSERT, DELETE ON storefront_design_grants TO omnivo_platform;
CREATE POLICY platform_read ON storefront_design_grants
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON storefront_design_grants
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_delete ON storefront_design_grants
  FOR DELETE TO omnivo_platform USING (true);

-- 4) A grant of the design a shop draws now is never deleted (11.3: "Switch the shop to another
--    design first"), so a shop never loses its look without its owner knowing. The API checks it
--    first and answers 409 console_design_in_use; this is the rule for every other way in, and for
--    the race the API alone can't close: a member who switches the shop to Bento while a staff
--    member revokes Bento.
--
--    The race is closed by the settings row's lock. This function reads the row FOR SHARE, so it
--    waits for a design save that has the row (an UPDATE locks it), and then reads the saved
--    design. The save (29e.3) updates the row first and checks the grant after it, in the same
--    transaction, so whichever comes second sees the other's work:
--    - the revoke first: the save waits for the row, then finds no grant and is refused
--    - the save first: the revoke waits for the row, then reads Bento and is refused
--
--    SECURITY DEFINER: omnivo_platform may not read storefront_settings, and must not get a grant on
--    it. The function runs as its owner, the migrator. FOR SHARE needs the rows to pass the UPDATE
--    policies as well as the SELECT ones, and the migrator's own policy (0064's
--    storefront_host_lookup) is SELECT only, so the function sets app.tenant_id to the grant's
--    workspace for its one query (tenant_isolation, which covers every command, then shows the row)
--    and puts the caller's value back, as 0100's platform_workspace_usage() does. search_path is
--    fixed for 0064's reason. No row (the shop was never set up) draws nothing, so anything goes
CREATE FUNCTION storefront_design_grants_in_use() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  caller text := coalesce(current_setting('app.tenant_id', true), '');
  drawn text;
BEGIN
  PERFORM set_config('app.tenant_id', OLD.tenant_id::text, true);
  SELECT s.design INTO drawn FROM storefront_settings s
    WHERE s.tenant_id = OLD.tenant_id
    FOR SHARE;
  PERFORM set_config('app.tenant_id', caller, true);

  IF drawn = OLD.design THEN
    RAISE EXCEPTION 'workspace % draws its shop in % now, so that grant stays', OLD.tenant_id,
      OLD.design
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_design_grants_in_use';
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER storefront_design_grants_in_use
  BEFORE DELETE ON storefront_design_grants
  FOR EACH ROW EXECUTE FUNCTION storefront_design_grants_in_use();

-- 5) The preview of a shop that is not launched (F2). Every shop read goes through 0064's
--    RESTRICTIVE policy on storefront_settings: "launched". It becomes "launched, or the workspace
--    this transaction previews". Only the API sets app.preview_tenant, with set_config(…, true)
--    inside ShopDb.read's transaction, and only after the preview token matched in Redis (29e.3);
--    the shop's server never reaches the database. tenant_isolation still holds (the two are
--    AND-ed), so the value opens only the workspace the transaction is already in.
--
--    Every other public policy follows by itself, because each one asks for its shop's settings
--    row in a subquery that runs as omnivo_public, under this policy: the categories, listings,
--    banners, collections and their items, home blocks and pages (0064), the coupons (0074), the
--    stock holds (0071) and the design settings (0102), and through the listings the variants,
--    products and stock (0064). units and tenant_settings have tenant_isolation only. A draft
--    listing stays out (storefront_public_published): the preview shows what the shop would show
--    once launched, not what it would show if every draft were in it.
--    storefront_tenant_for_subdomain() is left as it is: it still finds launched shops only, so a
--    host without a token can't open a shop that is not launched. The preview knows its workspace
--    from the token instead.
--
--    ALTER POLICY, not DROP and CREATE: the policy is never missing, not even inside this
--    transaction
ALTER POLICY storefront_public_launched ON storefront_settings
  USING (
    launched_at IS NOT NULL
    OR tenant_id = NULLIF(current_setting('app.preview_tenant', true), '')::uuid
  );

-- 6) A shop that is not launched takes no order (F3), even if a bug set app.preview_tenant in an
--    order's transaction. Until now the order routes could only reach a launched shop
--    (storefront_tenant_for_subdomain), so nothing said it in the database; step 5 is the first
--    way to see a shop that is not. RESTRICTIVE, so it is AND-ed with tenant_isolation; TO
--    omnivo_shop, the only role that places orders (the ERP's omnivo_app does not inherit it).
--    launched_at is asked here in so many words, not only through step 5's policy, which a
--    preview opens. The lines, holds and payments hang off an order, so they need no rule of
--    their own. A launched shop's preview is refused by the API (29e.3): the database can't tell a
--    previewing shopper from a real one
CREATE POLICY storefront_shop_launched ON storefront_orders
  AS RESTRICTIVE FOR INSERT TO omnivo_shop
  WITH CHECK (EXISTS (
    SELECT 1 FROM storefront_settings s
    WHERE s.tenant_id = storefront_orders.tenant_id AND s.launched_at IS NOT NULL
  ));

-- 7) Which design a workspace's shop draws, for the console's Shop designs card (F1): the console
--    can't revoke the design in use, and shows which one it is. omnivo_platform has no right on
--    storefront_settings (24d gave it only what the console shows), so this function answers the
--    one value: the design id, or NULL when the workspace has never set its shop up. It reads as
--    its owner, the migrator, through 0064's storefront_host_lookup policy (SELECT across every
--    workspace), so it needs no workspace context. search_path is fixed for 0064's reason
CREATE FUNCTION platform_workspace_design(workspace uuid)
  RETURNS text
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT s.design FROM storefront_settings s WHERE s.tenant_id = workspace
$$;

-- Every role may run a new function (PUBLIC); this one is for the console only
REVOKE EXECUTE ON FUNCTION platform_workspace_design(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_workspace_design(uuid) TO omnivo_platform;
