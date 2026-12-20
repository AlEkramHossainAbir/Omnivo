-- Shop favicons: the worker's image job now also makes a square icon.png of every shop picture
-- (apps/api/src/storefront/media.ts → shopIconKey), and a shop's favicon is its logo's icon.
-- Logos made before that have no icon.png. When the worker starts, it looks for them in EVERY
-- workspace (storefront/logo-icons.ts), so tenant_isolation alone would show it nothing. As 0110's
-- domain check: it reads as omnivo_worker only the workspace and the logo's id of a shop that has a
-- logo, enough to know which pictures to look at. It makes the icon as omnivo_app inside each
-- workspace.
--
-- Not an outbox event per logo: the old worker keeps running while this migration runs, and its
-- relay would mark an event of a type it does not know as published without queuing it, so the
-- icon would never be made. The check at start-up runs only in the new worker, and again after
-- every restart, so nothing is lost.
GRANT SELECT (tenant_id, logo_image_id) ON storefront_settings TO omnivo_worker;
--> statement-breakpoint
CREATE POLICY storefront_settings_logo_icons ON storefront_settings
  FOR SELECT
  TO omnivo_worker
  USING (logo_image_id IS NOT NULL);
