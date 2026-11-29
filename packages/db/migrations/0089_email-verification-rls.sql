-- Row-level security for email_verifications (made in 0088 without it). The table has a tenant_id,
-- so it gets the same guard as every other tenant table (rls-coverage.tenant-leak.int.spec.ts).
-- Safe while the old API still runs: the old code never reads this table.
ALTER TABLE "email_verifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_verifications" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Every write, and every read once the workspace is known
CREATE POLICY tenant_isolation ON "email_verifications"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- The email's link is opened before anyone is known, so there is no tenant context yet. Like
-- invitation_by_token (0010): read only, and only the row whose token_hash is exactly this value.
-- Without the token, no row shows. The link's writes come after, in the row's own tenant.
CREATE POLICY verification_by_token ON "email_verifications"
  FOR SELECT
  USING (token_hash = NULLIF(current_setting('app.verification_token_hash', true), ''));--> statement-breakpoint
-- A sign-in and "Send the link again" know the person, not the workspace yet. Like own_memberships
-- (0004): read only, and only that person's own row (createWithUser sets app.user_id).
CREATE POLICY own_verification ON "email_verifications"
  FOR SELECT
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
