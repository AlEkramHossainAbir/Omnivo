-- Step 32 (K5): a shop category may remember one ERP product category, so a bulk "Add to shop" puts
-- that category's products here without asking.
--
-- Safe while the old API still runs: the old code never names the column, and every old row is
-- "no link". No new grant: omnivo_app has its rights on the whole table already.
ALTER TABLE "storefront_categories" ADD COLUMN "product_category_id" uuid;--> statement-breakpoint
-- One product category fills at most one shop category in a workspace. tenant_id first, so it also
-- serves the preview's "which shop category does this one fill?"
CREATE UNIQUE INDEX "storefront_categories_product_category_idx" ON "storefront_categories" USING btree ("tenant_id","product_category_id") WHERE "storefront_categories"."product_category_id" IS NOT NULL;--> statement-breakpoint
-- Written by hand (drizzle cannot write a column list after SET NULL, see 0102's spotlight): the
-- product category is one of this workspace, checked by the key itself, not only by the API.
-- Deleting a product category clears the link and never blocks; a plain SET NULL on a two-column
-- key would also clear tenant_id, and the row would fail its NOT NULL
ALTER TABLE "storefront_categories"
  ADD CONSTRAINT "storefront_categories_product_category_fk"
  FOREIGN KEY ("tenant_id", "product_category_id")
  REFERENCES "product_categories" ("tenant_id", "id")
  ON DELETE SET NULL ("product_category_id");
