-- Custom SQL migration file, put your code below! --
-- Step 29f: the rules for a shop's own domain. 0109 made storefront_domains; this file gives it the
-- tenant rules, keeps a row's name fixed, lets the shop read its own active domain, lets the
-- worker find the workspaces whose domain it must ask Cloudflare about, and finds a launched shop
-- by its own domain.
--
-- Safe while the old API still runs: the old code never reads the new table or the new function,
-- and storefront_tenant_for_subdomain() is left exactly as it is.

-- 1) Row-level security, like every table with a tenant_id (rls-coverage.tenant-leak.int.spec.ts).
--    New and empty, so FORCE needs no backfill. omnivo_app keeps the rights the init script's
--    default privileges gave it (01-roles.sql): the ERP's card adds and removes the row, and the
--    worker's jobs move its status, both as omnivo_app inside the workspace
ALTER TABLE storefront_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_domains FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON storefront_domains
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 2) A row's workspace and name never change. Cloudflare's custom hostname, the certificate and
--    every check belong to that one name, so "another name" is a remove and an add (the card has
--    no rename), and a row moved to another workspace would hand it a domain whose DNS another
--    workspace's owner set up. The API never does either; this is the rule for every other way in.
--    Not SECURITY DEFINER: it reads only the row it is given
CREATE FUNCTION storefront_domains_fixed() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tenant_id <> OLD.tenant_id OR NEW.hostname <> OLD.hostname
    OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'a shop domain keeps its workspace and its name (%)', OLD.hostname
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_domains_fixed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER storefront_domains_fixed
  BEFORE UPDATE ON storefront_domains
  FOR EACH ROW EXECUTE FUNCTION storefront_domains_fixed();

-- 3) The shop reads its own domain (publicShopSchema.ownDomain, 29f.1): with it, the subdomain
--    answers 301 to the domain (G5). As omnivo_public, so omnivo_shop gets it too (0071: INHERIT
--    TRUE). Only the three columns the answer needs: never Cloudflare's id or its words, which are
--    the ERP's business.
--    RESTRICTIVE, so it is AND-ed with tenant_isolation: only an active domain (a pending one does
--    not work yet, and a failed one stopped working, G6: the shop stays on its subdomain), and only
--    of a shop the role may see. The settings row's subquery runs as omnivo_public under 0064's
--    storefront_public_launched policy, so it follows that policy by itself: a launched shop, or
--    the shop this transaction previews (0108, F2)
GRANT SELECT (tenant_id, hostname, status) ON storefront_domains TO omnivo_public;
CREATE POLICY storefront_public_active ON storefront_domains
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (
    status = 'active'
    AND EXISTS (SELECT 1 FROM storefront_settings s WHERE s.tenant_id = storefront_domains.tenant_id)
  );

-- 4) The worker asks Cloudflare about the pending domains every 5 minutes and the active ones once
--    a day (STOREFRONT_DOMAIN_CHECK_MINUTES), in EVERY workspace, so tenant_isolation alone would
--    show it nothing. As 0078's parcel poll: it reads as omnivo_worker the workspace and the status
--    of those rows only, enough to know which workspaces to visit. The Cloudflare calls then run as
--    omnivo_app inside each one. A failed domain is not asked about: only "Check again" (one
--    workspace, from the card) starts it again
GRANT SELECT (tenant_id, status) ON storefront_domains TO omnivo_worker;
CREATE POLICY storefront_domains_check ON storefront_domains
  FOR SELECT
  TO omnivo_worker
  USING (status IN ('pending', 'active'));

-- 5) From the host to the workspace, for a host that is not under the shops' base domain
--    (www.sunanshop.com). The sibling of 0064's storefront_tenant_for_subdomain(), with the same
--    shape: one id for one name, never a list, so nobody can walk through every shop's domain with
--    it. Only an active domain (a pending one has no certificate yet, a failed one stopped working,
--    G6), of a launched shop (G4: a domain can be added before the launch, and the shop opens on it
--    on launch day), of a workspace that is not deleted.
--    Not one function for both kinds of host: the API knows which kind it has (under
--    SHOP_BASE_DOMAIN or not), and a single function would let a label like "www" match a domain's
--    first part. 0064's function stays as it is, because the old API calls it while this runs.
--    SECURITY DEFINER: it runs as its owner, the migrator. FORCE RLS holds for the owner too, so the
--    migrator gets a policy of its own to read across workspaces, as 0064 gave it on
--    storefront_settings (that policy is how the join below sees the settings row). search_path is
--    fixed for 0064's reason: a caller can't slip in a table of its own with the same name
CREATE POLICY storefront_host_lookup ON storefront_domains
  FOR SELECT TO omnivo_migrator
  USING (true);

CREATE FUNCTION storefront_tenant_for_domain(host text) RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT d.tenant_id
  FROM storefront_domains d
  JOIN storefront_settings s ON s.tenant_id = d.tenant_id
  JOIN tenants t ON t.id = d.tenant_id
  -- lower(): the Host header may come in capitals, and the rows are lower case (0109's check)
  WHERE d.hostname = lower(host) AND d.status = 'active'
    AND s.launched_at IS NOT NULL AND t.deleted_at IS NULL
$$;

-- Every role may run a new function (PUBLIC); this one is for the public API only (omnivo_shop
-- inherits it, as it does storefront_tenant_for_subdomain())
REVOKE EXECUTE ON FUNCTION storefront_tenant_for_domain(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION storefront_tenant_for_domain(text) TO omnivo_public;

-- 6) Decision G10 (agreed 2026-12-09): a name nobody could make work does not block its real owner.
--    hostname is UNIQUE across every workspace (0109), so a workspace that typed another business's
--    domain first would hold it for good: Cloudflare never makes it active (its DNS is not theirs),
--    and the real owner gets storefront_domain_taken. So a row that failed and was never active
--    (refused, or timed_out after its 7 days) gives the name up to the next workspace that adds it.
--    A pending row keeps it (at most 7 days, then it times out), and so does a row that was once
--    active (failed as stopped): that workspace did own the domain, and may fix its DNS.
--    The API calls this just before its INSERT, in the same transaction, as omnivo_app inside the
--    adding workspace. It deletes at most one row, never one of the caller's own workspace (that
--    one is storefront_domain_exists), and answers whether it did. The old row's Cloudflare
--    hostname is not deleted here (no call to Cloudflare from the database or a request): the new
--    row's worker job finds it by its name and makes it again (domains/, 29f.3).
--    SECURITY DEFINER for the reason of (5): omnivo_app sees only its own workspace's rows. The
--    migrator gets a DELETE policy for exactly those rows, so even a bug in this function cannot
--    delete a pending or an active domain of another shop
CREATE POLICY storefront_domain_release ON storefront_domains
  FOR DELETE TO omnivo_migrator
  USING (status = 'failed' AND active_at IS NULL);

CREATE FUNCTION storefront_domain_release(host text) RETURNS boolean
  LANGUAGE sql
  VOLATILE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  WITH released AS (
    DELETE FROM storefront_domains
    WHERE hostname = lower(host) AND status = 'failed' AND active_at IS NULL
      -- The caller's workspace, as tenant_isolation reads it. NULLIF: no workspace set is no
      -- workspace, and then the row is never "another workspace's" by mistake: nothing is deleted
      AND tenant_id IS DISTINCT FROM NULLIF(current_setting('app.tenant_id', true), '')::uuid
      AND NULLIF(current_setting('app.tenant_id', true), '') IS NOT NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM released)
$$;

REVOKE EXECUTE ON FUNCTION storefront_domain_release(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION storefront_domain_release(text) TO omnivo_app;
