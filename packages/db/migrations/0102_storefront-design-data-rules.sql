-- Custom SQL migration file, put your code below! --
-- Step 29b: the rules for 0101's columns and table that drizzle cannot write: the spotlight's
-- foreign key, the search indexes on the second names, and the tenant rules and the shop's read
-- of the new storefront_design_settings table.

-- 1) The spotlight's listing (8.6), a listing of this workspace. ON DELETE SET NULL
--    (spotlight_listing_id): a deleted listing only clears the spotlight, and the design draws its
--    own choice. The column list matters: a plain SET NULL on a two-column key would also set
--    tenant_id to NULL, and the row would fail its NOT NULL (the list is Postgres 15+; the servers
--    run 17). Here and not in the schema file: drizzle cannot write a column list after SET NULL,
--    so drizzle's snapshot never knows this FK, and a later generate never drops it.
--    No index for it: on a listing's delete, Postgres finds the storefront_settings row by
--    tenant_id (its primary key; one row per workspace)
ALTER TABLE storefront_settings
  ADD CONSTRAINT storefront_settings_spotlight_fk
  FOREIGN KEY (tenant_id, spotlight_listing_id)
  REFERENCES storefront_listings (tenant_id, id)
  ON DELETE SET NULL (spotlight_listing_id);

-- 2) The shop's search also looks in the second names (8.2), like 0064's index on lower(name).
--    An index on NULL values costs nothing: a GIN index of lower(NULL) stores no key
CREATE INDEX storefront_listings_alt_name_trgm_idx
  ON storefront_listings USING gin (lower(alt_name) gin_trgm_ops);
CREATE INDEX storefront_categories_alt_name_trgm_idx
  ON storefront_categories USING gin (lower(alt_name) gin_trgm_ops);

-- 3) The design settings (8.8): the tenant rules every table has (ENABLE + FORCE RLS +
--    tenant_isolation, with NULLIF, as in 0064). No TO, so it holds for every role. omnivo_app gets
--    SELECT, INSERT, UPDATE and DELETE from the default privileges
--    (infra/docker/postgres/init/01-roles.sql), like every table the migrator makes
ALTER TABLE storefront_design_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_design_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON storefront_design_settings
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 4) The public shop reads its design's settings (the answer's design.settings), only while the
--    shop is launched, like every other storefront table (0064, part 5). The subquery reads
--    storefront_settings as omnivo_public, so its launched_at policy is part of it. omnivo_shop is
--    a member of omnivo_public with INHERIT TRUE (0071), so it needs nothing more. Step 29e's
--    preview opens a shop that is not launched: it must change this policy, or read another way
GRANT SELECT ON storefront_design_settings TO omnivo_public;
CREATE POLICY storefront_public_launched ON storefront_design_settings
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (EXISTS (
    SELECT 1 FROM storefront_settings s WHERE s.tenant_id = storefront_design_settings.tenant_id
  ));
