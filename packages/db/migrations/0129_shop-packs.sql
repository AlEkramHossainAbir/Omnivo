-- Step 43: a shop listing can sell a pack ("Box of 42") as well as the base unit. unit_id NULL is the
-- base unit, so every listing, kept row and order line of before stays exactly what it was.
--
-- With the old API still running: the shop's pages, the quote and new orders go on (an order line
-- without the new columns is NULL and 1). Only the ERP's "Add to shop" and "Delete listing" answer an
-- error until the new API has started, because their ON CONFLICT names the two old unique indexes.
DROP INDEX "storefront_listings_variant_idx";--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" DROP CONSTRAINT "storefront_kept_listings_pkey";--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" ADD COLUMN "unit_id" uuid;--> statement-breakpoint
ALTER TABLE "storefront_listings" ADD COLUMN "unit_id" uuid;--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD COLUMN "unit_id" uuid;--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD COLUMN "factor" numeric(19, 6) DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD COLUMN "unit_name" text;--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD COLUMN "base_unit_name" text;--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" ADD CONSTRAINT "storefront_kept_listings_unit_fk" FOREIGN KEY ("tenant_id","unit_id") REFERENCES "public"."units"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- DEFERRABLE by hand: a product's save deletes its product_units and writes them again, in one
-- transaction, so the check waits for the commit
ALTER TABLE "storefront_listings" ADD CONSTRAINT "storefront_listings_product_unit_fk" FOREIGN KEY ("tenant_id","product_id","unit_id") REFERENCES "public"."product_units"("tenant_id","product_id","unit_id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD CONSTRAINT "storefront_order_lines_unit_fk" FOREIGN KEY ("tenant_id","unit_id") REFERENCES "public"."units"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_kept_listings" ADD CONSTRAINT "storefront_kept_listings_variant_unit_key" UNIQUE NULLS NOT DISTINCT("tenant_id","variant_id","unit_id");--> statement-breakpoint
ALTER TABLE "storefront_listings" ADD CONSTRAINT "storefront_listings_variant_unit_key" UNIQUE NULLS NOT DISTINCT("tenant_id","variant_id","unit_id");--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD CONSTRAINT "storefront_order_lines_unit_check" CHECK ("storefront_order_lines"."factor" > 0
        AND ("storefront_order_lines"."unit_id" IS NULL) = ("storefront_order_lines"."unit_name" IS NULL)
        AND ("storefront_order_lines"."unit_id" IS NULL) = ("storefront_order_lines"."base_unit_name" IS NULL)
        AND ("storefront_order_lines"."unit_id" IS NOT NULL OR "storefront_order_lines"."factor" = 1));--> statement-breakpoint
-- Written by hand: what the shop reads of a pack (omnivo_shop inherits it). tenant_isolation keeps the
-- role inside one workspace; the RESTRICTIVE policy keeps it to the packs the shop sells, like
-- 0064's policies on products and product_variants
GRANT SELECT (tenant_id, product_id, unit_id, factor, sale_price) ON product_units TO omnivo_public;--> statement-breakpoint
CREATE POLICY storefront_public_listed ON product_units
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (EXISTS (
    SELECT 1 FROM storefront_listings l
    WHERE l.tenant_id = product_units.tenant_id AND l.product_id = product_units.product_id
      AND l.unit_id = product_units.unit_id
  ));
