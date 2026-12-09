CREATE TABLE "storefront_design_grants" (
	"tenant_id" uuid NOT NULL,
	"design" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"granted_by" uuid NOT NULL,
	CONSTRAINT "storefront_design_grants_pkey" PRIMARY KEY("tenant_id","design"),
	CONSTRAINT "storefront_design_grants_design_check" CHECK ("storefront_design_grants"."design" ~ '^[a-z][a-z0-9-]{1,30}$')
);
--> statement-breakpoint
ALTER TABLE "storefront_design_grants" ADD CONSTRAINT "storefront_design_grants_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;