ALTER TABLE "products" ADD COLUMN "origin_country" text;--> statement-breakpoint
ALTER TABLE "storefront_order_lines" ADD COLUMN "origin_country" text;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_origin_country_check" CHECK ("products"."origin_country" IS NULL OR "products"."origin_country" ~ '^[A-Z]{2}$');