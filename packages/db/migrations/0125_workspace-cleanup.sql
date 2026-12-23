CREATE TABLE "workspace_deletion_notices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"last_active_at" timestamp with time zone NOT NULL,
	"warned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deletes_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_reason" text,
	CONSTRAINT "workspace_deletion_notices_closed_check" CHECK (("workspace_deletion_notices"."closed_at" IS NULL) = ("workspace_deletion_notices"."closed_reason" IS NULL)),
	CONSTRAINT "workspace_deletion_notices_dates_check" CHECK ("workspace_deletion_notices"."deletes_at" > "workspace_deletion_notices"."warned_at" AND "workspace_deletion_notices"."last_active_at" <= "workspace_deletion_notices"."warned_at")
);
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "last_active_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_deletion_notices" ADD CONSTRAINT "workspace_deletion_notices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_deletion_notices_open_idx" ON "workspace_deletion_notices" USING btree ("tenant_id") WHERE "workspace_deletion_notices"."closed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "workspace_deletion_notices_tenant_idx" ON "workspace_deletion_notices" USING btree ("tenant_id","warned_at");--> statement-breakpoint
CREATE INDEX "tenants_last_active_idx" ON "tenants" USING btree ("last_active_at") WHERE "tenants"."deleted_at" IS NULL;