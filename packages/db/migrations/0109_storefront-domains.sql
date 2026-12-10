CREATE TABLE "storefront_domains" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"hostname" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"failure" text,
	"detail" text,
	"cf_hostname_id" text,
	"checked_at" timestamp with time zone,
	"active_at" timestamp with time zone,
	"waiting_since" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "storefront_domains_hostname_check" CHECK ("storefront_domains"."hostname" ~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$' AND length("storefront_domains"."hostname") <= 253),
	CONSTRAINT "storefront_domains_status_check" CHECK ("storefront_domains"."status" IN ('pending', 'active', 'failed')),
	CONSTRAINT "storefront_domains_failure_check" CHECK (("storefront_domains"."status" = 'failed') = ("storefront_domains"."failure" IS NOT NULL) AND coalesce("storefront_domains"."failure" IN ('refused', 'timed_out', 'stopped'), true)),
	CONSTRAINT "storefront_domains_active_check" CHECK ("storefront_domains"."status" <> 'active' OR ("storefront_domains"."cf_hostname_id" IS NOT NULL AND "storefront_domains"."active_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "storefront_domains" ADD CONSTRAINT "storefront_domains_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_domains_tenant_idx" ON "storefront_domains" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_domains_hostname_idx" ON "storefront_domains" USING btree ("hostname");