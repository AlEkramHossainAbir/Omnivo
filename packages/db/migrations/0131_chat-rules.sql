-- Custom SQL migration file, put your code below! --
-- Step 44a: who may read and write the chat tables 0130 made.

-- 1) The tenant rules (as in 0078), and the delete of a whole workspace (as in 0126): without
--    workspace_purge the console could not delete a workspace that has a chat
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY['chat_channels', 'chat_conversations', 'chat_messages'])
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

-- 2) From a webhook's address to its workspace. Telegram knows only the channel's id, so no
--    app.tenant_id is set yet. The function answers one row for one id: the workspace and the
--    secret's hash. Nothing for an unknown id, a disconnected bot or a deleted workspace.
--    SECURITY DEFINER with a policy for its owner, as 0078's courier_account_for_webhook
CREATE POLICY chat_webhook_lookup ON chat_channels
  FOR SELECT TO omnivo_migrator
  USING (true);

CREATE FUNCTION chat_channel_for_webhook(channel_id uuid, provider_name text)
  RETURNS TABLE (tenant_id uuid, webhook_secret_hash text)
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT c.tenant_id, c.webhook_secret_hash
  FROM chat_channels c
  JOIN tenants t ON t.id = c.tenant_id
  WHERE c.id = channel_id AND c.provider = provider_name AND c.disconnected_at IS NULL
    AND t.deleted_at IS NULL
$$;

REVOKE EXECUTE ON FUNCTION chat_channel_for_webhook(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chat_channel_for_webhook(uuid, text) TO omnivo_app;

-- 3) No grant to omnivo_public or omnivo_shop: the shop's website never reads a chat
