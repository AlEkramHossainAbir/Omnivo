-- Step 31a: a super admin can turn an account off (disabled_at, disabled_by), and every sign-in
-- writes when it happened (last_signed_in_at). Safe while the old API still runs: three nullable
-- columns, which the old code never reads or writes, and a check every old row passes (both NULL).
ALTER TABLE "users" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "disabled_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_signed_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_disabled_by_check" CHECK (("users"."disabled_at" IS NULL) = ("users"."disabled_by" IS NULL));