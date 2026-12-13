ALTER TABLE "storefront_settings" ADD COLUMN "cod_check" text DEFAULT 'sms_code' NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "cod_check" text;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "called_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "called_by" uuid;--> statement-breakpoint
CREATE INDEX "storefront_orders_phone_idx" ON "storefront_orders" USING btree ("tenant_id","phone") WHERE "storefront_orders"."status" <> 'pending';--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_cod_check_check" CHECK ("storefront_settings"."cod_check" IN ('sms_code', 'call', 'none'));--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD CONSTRAINT "storefront_orders_cod_check_check" CHECK (("storefront_orders"."cod_check" IS NULL OR ("storefront_orders"."payment_method" = 'cod' AND "storefront_orders"."status" <> 'pending'
          AND "storefront_orders"."cod_check" IN ('sms_code', 'call', 'none')))
        AND ("storefront_orders"."called_at" IS NULL OR "storefront_orders"."cod_check" IS NOT DISTINCT FROM 'call')
        AND ("storefront_orders"."called_by" IS NULL OR "storefront_orders"."called_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD CONSTRAINT "storefront_orders_call_first_check" CHECK ("storefront_orders"."cod_check" IS DISTINCT FROM 'call' OR "storefront_orders"."called_at" IS NOT NULL
        OR ("storefront_orders"."status" IN ('confirmed', 'cancelled')
          AND num_nonnulls("storefront_orders"."sales_order_id", "storefront_orders"."document_error") = 0));--> statement-breakpoint
-- Written by hand. The confirm (omnivo_shop) copies the shop's check onto the order in the same
-- UPDATE that gives it its number, so the new column joins 0071's list. called_at and called_by do
-- not: only a member in the ERP calls a shopper. No grant for storefront_settings.cod_check:
-- omnivo_public reads that table whole (0064).
--
-- Safe while the old API still runs: every old shop stays on 'sms_code' (the default), and the old
-- code never names the new columns.
GRANT UPDATE (cod_check) ON storefront_orders TO omnivo_shop;
