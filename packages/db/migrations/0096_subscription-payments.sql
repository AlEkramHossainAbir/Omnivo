CREATE TABLE "plan_coupons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"value" numeric(19, 4) NOT NULL,
	"duration" text NOT NULL,
	"months" smallint,
	"plan_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"max_uses" integer,
	"uses" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plan_coupons_code_key" UNIQUE("code"),
	CONSTRAINT "plan_coupons_code_check" CHECK ("plan_coupons"."code" ~ '^[A-Z0-9][A-Z0-9-]{2,19}$'),
	CONSTRAINT "plan_coupons_values_check" CHECK ("plan_coupons"."kind" IN ('percent', 'amount')
        AND "plan_coupons"."duration" IN ('first_payment', 'first_months')),
	CONSTRAINT "plan_coupons_value_check" CHECK (("plan_coupons"."kind" = 'percent' AND "plan_coupons"."value" BETWEEN 1 AND 100
          AND "plan_coupons"."value" = round("plan_coupons"."value"))
        OR ("plan_coupons"."kind" = 'amount' AND "plan_coupons"."value" > 0 AND "plan_coupons"."value" < 1000000000000
          AND "plan_coupons"."value" = round("plan_coupons"."value", 2))),
	CONSTRAINT "plan_coupons_months_check" CHECK (("plan_coupons"."duration" = 'first_months') = ("plan_coupons"."months" IS NOT NULL)
        AND ("plan_coupons"."months" IS NULL OR "plan_coupons"."months" BETWEEN 1 AND 36)),
	CONSTRAINT "plan_coupons_plan_codes_check" CHECK (cardinality("plan_coupons"."plan_codes") <= 20
        AND array_position("plan_coupons"."plan_codes", NULL) IS NULL
        AND (cardinality("plan_coupons"."plan_codes") = 0
          OR array_to_string("plan_coupons"."plan_codes", ',') ~ '^[a-z][a-z0-9_]{1,39}(,[a-z][a-z0-9_]{1,39})*$')),
	CONSTRAINT "plan_coupons_dates_check" CHECK ("plan_coupons"."starts_at" IS NULL OR "plan_coupons"."ends_at" IS NULL OR "plan_coupons"."ends_at" > "plan_coupons"."starts_at"),
	CONSTRAINT "plan_coupons_uses_check" CHECK ("plan_coupons"."uses" >= 0 AND ("plan_coupons"."max_uses" IS NULL OR "plan_coupons"."max_uses" >= 1))
);
--> statement-breakpoint
CREATE TABLE "subscription_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"kind" text NOT NULL,
	"method" text NOT NULL,
	"tran_id" text,
	"release_number" integer NOT NULL,
	"plan_product_id" uuid NOT NULL,
	"plan_price_id" uuid NOT NULL,
	"plan_code" text NOT NULL,
	"plan_name_en" text NOT NULL,
	"plan_name_bn" text,
	"interval" text NOT NULL,
	"plan_rank" numeric(19, 4) NOT NULL,
	"lines" jsonb NOT NULL,
	"subtotal" numeric(19, 4) NOT NULL,
	"discount" numeric(19, 4) DEFAULT '0' NOT NULL,
	"credit" numeric(19, 4) DEFAULT '0' NOT NULL,
	"total" numeric(19, 4) NOT NULL,
	"coupon_id" uuid,
	"coupon_code" text,
	"coupon_months" smallint DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"applied_at" timestamp with time zone,
	"val_id" text,
	"card_type" text,
	"bank_tran_id" text,
	"store_amount" numeric(19, 4),
	"receipt_no" text,
	"receipt_file_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_payments_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "subscription_payments_receipt_no_key" UNIQUE("receipt_no"),
	CONSTRAINT "subscription_payments_values_check" CHECK ("subscription_payments"."status" IN ('started', 'not_opened', 'paid', 'failed', 'cancelled', 'expired')
        AND "subscription_payments"."kind" IN ('start', 'renew', 'upgrade', 'downgrade', 'addons')
        AND "subscription_payments"."method" IN ('sslcommerz', 'none', 'bank_transfer')
        AND "subscription_payments"."interval" IN ('month', 'year')),
	CONSTRAINT "subscription_payments_plan_check" CHECK ("subscription_payments"."plan_code" ~ '^[a-z][a-z0-9_]{1,39}$'
        AND char_length("subscription_payments"."plan_name_en") BETWEEN 1 AND 40
        AND ("subscription_payments"."plan_name_bn" IS NULL OR char_length("subscription_payments"."plan_name_bn") BETWEEN 1 AND 40)),
	CONSTRAINT "subscription_payments_lines_check" CHECK (jsonb_typeof("subscription_payments"."lines") = 'array'
        AND jsonb_array_length("subscription_payments"."lines") BETWEEN 1 AND 11),
	CONSTRAINT "subscription_payments_money_check" CHECK ("subscription_payments"."subtotal" >= 0 AND "subscription_payments"."subtotal" < 1000000000000
        AND "subscription_payments"."subtotal" = round("subscription_payments"."subtotal", 2)
        AND "subscription_payments"."discount" >= 0 AND "subscription_payments"."discount" = round("subscription_payments"."discount", 2)
        AND "subscription_payments"."credit" >= 0 AND "subscription_payments"."credit" = round("subscription_payments"."credit", 2)
        AND "subscription_payments"."discount" + "subscription_payments"."credit" <= "subscription_payments"."subtotal"
        AND "subscription_payments"."plan_rank" >= 0 AND "subscription_payments"."plan_rank" < 1000000000000
        AND ("subscription_payments"."total" = "subscription_payments"."subtotal" - "subscription_payments"."discount" - "subscription_payments"."credit"
          OR ("subscription_payments"."total" = 10.0000
            AND "subscription_payments"."subtotal" - "subscription_payments"."discount" - "subscription_payments"."credit" > 0
            AND "subscription_payments"."subtotal" - "subscription_payments"."discount" - "subscription_payments"."credit" < 10.0000))),
	CONSTRAINT "subscription_payments_method_check" CHECK (("subscription_payments"."method" = 'none') = ("subscription_payments"."total" = 0)
        AND ("subscription_payments"."method" = 'sslcommerz') = ("subscription_payments"."tran_id" IS NOT NULL)
        AND ("subscription_payments"."method" = 'sslcommerz' OR "subscription_payments"."status" = 'paid')
        AND ("subscription_payments"."tran_id" IS NULL OR "subscription_payments"."tran_id" ~ '^[A-Z0-9]{20}$')),
	CONSTRAINT "subscription_payments_coupon_check" CHECK (("subscription_payments"."kind" = 'upgrade' OR "subscription_payments"."credit" = 0)
        AND ("subscription_payments"."coupon_id" IS NULL) = ("subscription_payments"."coupon_code" IS NULL)
        AND ("subscription_payments"."coupon_id" IS NOT NULL OR ("subscription_payments"."discount" = 0 AND "subscription_payments"."coupon_months" = 0))
        AND ("subscription_payments"."kind" <> 'addons' OR "subscription_payments"."coupon_id" IS NULL)
        AND "subscription_payments"."coupon_months" BETWEEN 0 AND 12),
	CONSTRAINT "subscription_payments_dates_check" CHECK ("subscription_payments"."ends_at" > "subscription_payments"."starts_at"),
	CONSTRAINT "subscription_payments_status_check" CHECK (("subscription_payments"."status" = 'paid') = ("subscription_payments"."paid_at" IS NOT NULL)
        AND ("subscription_payments"."status" = 'paid') = ("subscription_payments"."receipt_no" IS NOT NULL)
        AND ("subscription_payments"."applied_at" IS NULL OR "subscription_payments"."status" = 'paid')
        AND ("subscription_payments"."receipt_file_key" IS NULL OR "subscription_payments"."receipt_no" IS NOT NULL)
        AND (("subscription_payments"."status" = 'paid' AND "subscription_payments"."method" = 'sslcommerz')
          = ("subscription_payments"."val_id" IS NOT NULL AND "subscription_payments"."store_amount" IS NOT NULL))
        AND ("subscription_payments"."val_id" IS NOT NULL
          OR num_nonnulls("subscription_payments"."store_amount", "subscription_payments"."card_type", "subscription_payments"."bank_tran_id") = 0)),
	CONSTRAINT "subscription_payments_gateway_check" CHECK (("subscription_payments"."store_amount" IS NULL OR ("subscription_payments"."store_amount" >= 0
          AND "subscription_payments"."store_amount" <= "subscription_payments"."total"
          AND "subscription_payments"."store_amount" = round("subscription_payments"."store_amount", 2)))
        AND ("subscription_payments"."val_id" IS NULL OR char_length("subscription_payments"."val_id") BETWEEN 1 AND 64)
        AND ("subscription_payments"."card_type" IS NULL OR char_length("subscription_payments"."card_type") BETWEEN 1 AND 100)
        AND ("subscription_payments"."bank_tran_id" IS NULL OR char_length("subscription_payments"."bank_tran_id") BETWEEN 1 AND 100)),
	CONSTRAINT "subscription_payments_receipt_check" CHECK (("subscription_payments"."receipt_no" IS NULL OR "subscription_payments"."receipt_no" ~ '^OMN-[0-9]{4}-[0-9]{2}-[0-9]{5,}$')
        AND ("subscription_payments"."receipt_file_key" IS NULL OR char_length("subscription_payments"."receipt_file_key") BETWEEN 1 AND 300))
);
--> statement-breakpoint
CREATE TABLE "subscription_receipt_counters" (
	"fiscal_year" text PRIMARY KEY NOT NULL,
	"last_number" integer NOT NULL,
	CONSTRAINT "subscription_receipt_counters_year_check" CHECK ("subscription_receipt_counters"."fiscal_year" ~ '^[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "subscription_receipt_counters_number_check" CHECK ("subscription_receipt_counters"."last_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "tenant_subscription_items" (
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"code" text NOT NULL,
	"type" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text,
	"quantity" integer NOT NULL,
	"entitlements" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_subscription_items_pkey" PRIMARY KEY("tenant_id","product_id"),
	CONSTRAINT "tenant_subscription_items_type_check" CHECK ("tenant_subscription_items"."type" IN ('addon', 'module')),
	CONSTRAINT "tenant_subscription_items_code_check" CHECK ("tenant_subscription_items"."code" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "tenant_subscription_items_name_check" CHECK (char_length("tenant_subscription_items"."name_en") BETWEEN 1 AND 40
        AND ("tenant_subscription_items"."name_bn" IS NULL OR char_length("tenant_subscription_items"."name_bn") BETWEEN 1 AND 40)),
	CONSTRAINT "tenant_subscription_items_quantity_check" CHECK ("tenant_subscription_items"."quantity" BETWEEN 1 AND 100),
	CONSTRAINT "tenant_subscription_items_entitlements_check" CHECK (jsonb_typeof("tenant_subscription_items"."entitlements") = 'array')
);
--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "interval" text;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "plan_rank" numeric(19, 4);--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "next_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_coupon_id_plan_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."plan_coupons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_plan_product_fk" FOREIGN KEY ("plan_product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_plan_price_fk" FOREIGN KEY ("plan_product_id","plan_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_release_fk" FOREIGN KEY ("release_number") REFERENCES "public"."plan_releases"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscription_items" ADD CONSTRAINT "tenant_subscription_items_tenant_id_tenant_subscriptions_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant_subscriptions"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscription_items" ADD CONSTRAINT "tenant_subscription_items_product_id_plan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_payments_tenant_created_idx" ON "subscription_payments" USING btree ("tenant_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_payments_tran_id_idx" ON "subscription_payments" USING btree ("tran_id") WHERE "subscription_payments"."tran_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_payments_val_id_idx" ON "subscription_payments" USING btree ("val_id") WHERE "subscription_payments"."val_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "subscription_payments_started_idx" ON "subscription_payments" USING btree ("created_at") WHERE "subscription_payments"."status" = 'started';--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_next_payment_fk" FOREIGN KEY ("tenant_id","next_payment_id") REFERENCES "public"."subscription_payments"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_subscriptions_next_payment_idx" ON "tenant_subscriptions" USING btree ("next_payment_id") WHERE "tenant_subscriptions"."next_payment_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_paid_check" CHECK (("tenant_subscriptions"."period_kind" = 'paid') = ("tenant_subscriptions"."interval" IS NOT NULL)
        AND ("tenant_subscriptions"."period_kind" = 'paid') = ("tenant_subscriptions"."plan_rank" IS NOT NULL)
        AND ("tenant_subscriptions"."interval" IS NULL OR "tenant_subscriptions"."interval" IN ('month', 'year'))
        AND ("tenant_subscriptions"."plan_rank" IS NULL OR ("tenant_subscriptions"."plan_rank" >= 0 AND "tenant_subscriptions"."plan_rank" < 1000000000000))
        AND ("tenant_subscriptions"."next_payment_id" IS NULL OR "tenant_subscriptions"."period_kind" <> 'free'));