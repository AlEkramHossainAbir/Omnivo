-- Step 45: the shop's pages link to the shop's bot (docs/step-45-telegram-button.en.md).
-- Safe while the old API still runs: it never reads chat_channels as omnivo_public.

-- As omnivo_public, so omnivo_shop gets it too (0071: INHERIT TRUE). Named columns only: never the
-- sealed token, the webhook's secret, the greeting or the AI's notes. shop_button,
-- disconnected_at and problem are here because the policy below reads them as this role.
GRANT SELECT (tenant_id, provider, username, shop_button, disconnected_at, problem)
  ON chat_channels TO omnivo_public;

-- RESTRICTIVE, so it is AND-ed with tenant_isolation: only a bot the owner ticked, connected, and
-- not known to be dead (its token refused, or another server took its messages). A bot that did not
-- answer once stays: Telegram keeps the customer's message until it can deliver it.
-- The settings row's subquery runs as omnivo_public under 0108's policy: a launched shop, or the
-- shop this transaction previews.
CREATE POLICY storefront_public_button ON chat_channels
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (
    shop_button
    AND disconnected_at IS NULL
    AND (problem IS NULL OR problem NOT IN ('rejected', 'webhook_taken'))
    AND EXISTS (SELECT 1 FROM storefront_settings s WHERE s.tenant_id = chat_channels.tenant_id)
  );
