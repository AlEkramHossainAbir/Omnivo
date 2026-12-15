-- Step 35a: who may read and write the shoppers' accounts (0117), and the order's link to one.
--
-- Safe while the old API still runs: the old code never names the new tables or columns, every old
-- order belongs to no account, and every shop's switch is off.

-- 1) ENABLE + FORCE RLS + tenant_isolation, as in 0071. No TO, so it holds for every role
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT unnest(ARRAY['storefront_shoppers', 'storefront_shopper_sessions',
      'storefront_shopper_codes', 'storefront_shopper_addresses', 'storefront_shopper_saved'])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)
         WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;
--> statement-breakpoint
-- 2) The account an order is in: one of this workspace's, checked by the key itself. Deleting an
--    account clears only shopper_id (a plain SET NULL would clear tenant_id too, see 0102)
ALTER TABLE storefront_orders
  ADD CONSTRAINT storefront_orders_shopper_fk
  FOREIGN KEY (tenant_id, shopper_id)
  REFERENCES storefront_shoppers (tenant_id, id)
  ON DELETE SET NULL (shopper_id);
--> statement-breakpoint
-- 3) The shop's order and account routes write as omnivo_shop. The pages' read role, omnivo_public,
--    gets nothing: no page that anyone can open ever reads a shopper
GRANT SELECT, INSERT, UPDATE, DELETE ON storefront_shoppers, storefront_shopper_addresses,
  storefront_shopper_codes TO omnivo_shop;
-- A session and a saved item are never changed, only made and deleted
GRANT SELECT, INSERT, DELETE ON storefront_shopper_sessions, storefront_shopper_saved TO omnivo_shop;
-- Joining an order to an account, and letting it go. Added to 0071's and 0116's list
GRANT UPDATE (shopper_id, shopper_added) ON storefront_orders TO omnivo_shop;
--> statement-breakpoint
-- 4) The ERP has no business with a shopper's sign-ins: a member must not be able to read, or to
--    make, a session that opens a shopper's orders. (The init script's default privileges give
--    omnivo_app every new table.)
REVOKE ALL ON storefront_shopper_sessions, storefront_shopper_codes FROM omnivo_app;
