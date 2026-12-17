-- The photos and the description of a deleted shop listing, kept with its variant until it is added
-- to the shop again.
--
-- Safe while the old API still runs: it never names the table, and deletes a listing as before.
-- Deleting the product deletes them too (the cascade), so they never block it.
CREATE TABLE "storefront_kept_listings" (
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"images" jsonb NOT NULL,
	"description_sections" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "storefront_kept_listings_pkey" PRIMARY KEY("tenant_id","variant_id"),
	CONSTRAINT "storefront_kept_listings_images_check" CHECK (jsonb_typeof("storefront_kept_listings"."images") = 'array' AND CASE WHEN jsonb_typeof("storefront_kept_listings"."images") = 'array' THEN jsonb_array_length("storefront_kept_listings"."images") END <= 4),
	CONSTRAINT "storefront_kept_listings_sections_check" CHECK (jsonb_typeof("storefront_kept_listings"."description_sections") = 'array' AND CASE WHEN jsonb_typeof("storefront_kept_listings"."description_sections") = 'array' THEN jsonb_array_length("storefront_kept_listings"."description_sections") END <= 12)
);
--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" ADD CONSTRAINT "storefront_kept_listings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" ADD CONSTRAINT "storefront_kept_listings_variant_fk" FOREIGN KEY ("tenant_id","product_id","variant_id") REFERENCES "public"."product_variants"("tenant_id","product_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Written by hand: ENABLE + FORCE RLS + tenant_isolation, as in 0118. omnivo_app has its rights from
-- the init script's default privileges; the shop's roles get none, because no page reads this table
ALTER TABLE "storefront_kept_listings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "storefront_kept_listings"
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
