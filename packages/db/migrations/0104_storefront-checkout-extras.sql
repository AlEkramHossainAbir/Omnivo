ALTER TABLE "storefront_settings" ADD COLUMN "online_channels" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "delivery_slots" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "slot_days" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "second_language_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "delivery_slot_date" date;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "delivery_slot_from" text;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "delivery_slot_to" text;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "delivery_slot_closes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "storefront_payments" ADD COLUMN "channel" text;--> statement-breakpoint
CREATE INDEX "storefront_orders_slot_idx" ON "storefront_orders" USING btree ("tenant_id","delivery_slot_date","delivery_slot_from") WHERE "storefront_orders"."delivery_slot_date" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_online_channels_check" CHECK ("storefront_settings"."online_channels" <@ ARRAY['bkash', 'nagad', 'card']::text[]);--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_slots_check" CHECK (jsonb_typeof("storefront_settings"."delivery_slots") = 'array' AND CASE WHEN jsonb_typeof("storefront_settings"."delivery_slots") = 'array' THEN jsonb_array_length("storefront_settings"."delivery_slots") END <= 8);--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_slot_days_check" CHECK ("storefront_settings"."slot_days" BETWEEN 1 AND 7);--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD CONSTRAINT "storefront_orders_slot_check" CHECK (num_nonnulls("storefront_orders"."delivery_slot_date", "storefront_orders"."delivery_slot_from", "storefront_orders"."delivery_slot_to", "storefront_orders"."delivery_slot_closes_at") IN (0, 4)
        AND ("storefront_orders"."delivery_slot_from" IS NULL OR (
          "storefront_orders"."delivery_slot_from" ~ '^([01][0-9]|2[0-3]):00$'
          AND "storefront_orders"."delivery_slot_to" ~ '^([01][0-9]|2[0-3]):00$'
          AND "storefront_orders"."delivery_slot_from" < "storefront_orders"."delivery_slot_to")));--> statement-breakpoint
ALTER TABLE "storefront_payments" ADD CONSTRAINT "storefront_payments_channel_check" CHECK ("storefront_payments"."channel" IS NULL OR "storefront_payments"."channel" IN ('bkash', 'nagad', 'card'));