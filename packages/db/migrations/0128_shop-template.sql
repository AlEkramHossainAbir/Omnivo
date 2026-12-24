-- Custom SQL migration file, put your code below! --
-- Step 42: each workspace's shop has one template (Classic or Bento), and only the console's super
-- admin picks it. Two functions for omnivo_platform, which has no right on storefront_settings and
-- gets none here. No row of any shop is read or changed by this migration itself: every shop keeps
-- the design and the colors it has.
--
-- Safe while the old API still runs: it never calls either function, and no table, policy or
-- trigger changes.

-- 1) Change the design of one workspace's shop. Answers the design it drew before, or NULL when the
--    workspace has never set its shop up (then storefront_design_grants alone holds the template
--    until it does). Only the design and the row's version and time: never the colors, the logo or
--    anything else, so a change and a change back leaves the shop as it was. The version goes up
--    because Shop settings and Logo and colors send it: a form opened before the change is refused
--    and read again, like after any other save of the row.
--
--    SECURITY DEFINER as the migrator, with app.tenant_id set to the workspace for the two
--    statements (tenant_isolation covers UPDATE; the migrator's own policies are SELECT only) and
--    the caller's value put back, as 0108's trigger does. search_path is fixed for 0064's reason.
--    storefront_settings_design_check refuses a text that is not a design id
CREATE FUNCTION platform_set_shop_design(workspace uuid, new_design text)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  caller text := coalesce(current_setting('app.tenant_id', true), '');
  drawn text;
BEGIN
  PERFORM set_config('app.tenant_id', workspace::text, true);
  SELECT s.design INTO drawn FROM storefront_settings s
    WHERE s.tenant_id = workspace
    FOR UPDATE;
  IF drawn <> new_design THEN
    UPDATE storefront_settings s
      SET design = new_design, version = s.version + 1, updated_at = now()
      WHERE s.tenant_id = workspace;
  END IF;
  PERFORM set_config('app.tenant_id', caller, true);
  RETURN drawn;
END $$;
--> statement-breakpoint

-- 2) Every shop's design, and whether it is open, for the Templates page. Two facts and no more, as
--    platform_workspace_design() (0108) answers one. Read through 0064's storefront_host_lookup
--    policy, so it needs no workspace context
CREATE FUNCTION platform_shop_designs()
  RETURNS TABLE (tenant_id uuid, design text, launched boolean)
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT s.tenant_id, s.design, s.launched_at IS NOT NULL FROM storefront_settings s
$$;
--> statement-breakpoint

-- Every role may run a new function (PUBLIC); these are for the console only. omnivo_app must
-- never run the first one: it would let a workspace pick its own template
REVOKE EXECUTE ON FUNCTION platform_set_shop_design(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION platform_shop_designs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_set_shop_design(uuid, text) TO omnivo_platform;
GRANT EXECUTE ON FUNCTION platform_shop_designs() TO omnivo_platform;
