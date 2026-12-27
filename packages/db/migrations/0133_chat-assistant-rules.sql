-- Custom SQL migration file, put your code below! --
-- Step 44b: who may read and write the two tables 0132 made: the workspace itself (as in 0131), and
-- the delete of a whole workspace. No grant to omnivo_public or omnivo_shop: the shop's website never
-- reads a draft. omnivo_shop only writes the draft's id on the order it places, and the foreign key
-- checks it without a grant

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY['chat_order_drafts', 'chat_assistant_runs'])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)
         WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
    EXECUTE format(
      'CREATE POLICY workspace_purge ON %I FOR ALL TO omnivo_migrator
         USING (tenant_id = NULLIF(current_setting(''app.purge_tenant'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;
