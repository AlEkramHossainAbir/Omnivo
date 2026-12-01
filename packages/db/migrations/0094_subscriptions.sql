CREATE TABLE "tenant_subscriptions" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"period_kind" text NOT NULL,
	"plan_product_id" uuid,
	"plan_price_id" uuid,
	"release_number" integer,
	"plan_code" text,
	"plan_name_en" text,
	"plan_name_bn" text,
	"entitlements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"period_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"access_ends_at" timestamp with time zone,
	"grace_ends_at" timestamp with time zone,
	"chosen_plan_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "tenant_subscriptions_period_kind_check" CHECK ("tenant_subscriptions"."period_kind" IN ('trial', 'paid', 'free')),
	CONSTRAINT "tenant_subscriptions_dates_check" CHECK (("tenant_subscriptions"."access_ends_at" IS NULL) = ("tenant_subscriptions"."grace_ends_at" IS NULL)
        AND ("tenant_subscriptions"."grace_ends_at" IS NULL OR "tenant_subscriptions"."grace_ends_at" >= "tenant_subscriptions"."access_ends_at")),
	CONSTRAINT "tenant_subscriptions_plan_copy_check" CHECK (("tenant_subscriptions"."plan_product_id" IS NULL) = ("tenant_subscriptions"."plan_code" IS NULL)
        AND ("tenant_subscriptions"."plan_product_id" IS NULL) = ("tenant_subscriptions"."plan_name_en" IS NULL)
        AND ("tenant_subscriptions"."plan_product_id" IS NULL) = ("tenant_subscriptions"."release_number" IS NULL)
        AND ("tenant_subscriptions"."plan_product_id" IS NOT NULL OR "tenant_subscriptions"."plan_name_bn" IS NULL)
        AND ("tenant_subscriptions"."plan_product_id" IS NOT NULL OR "tenant_subscriptions"."plan_price_id" IS NULL)),
	CONSTRAINT "tenant_subscriptions_period_check" CHECK (("tenant_subscriptions"."period_kind" = 'trial' AND "tenant_subscriptions"."plan_product_id" IS NULL
          AND "tenant_subscriptions"."access_ends_at" IS NOT NULL AND "tenant_subscriptions"."entitlements" = '[]'::jsonb)
        OR ("tenant_subscriptions"."period_kind" = 'paid' AND "tenant_subscriptions"."plan_product_id" IS NOT NULL
          AND "tenant_subscriptions"."plan_price_id" IS NOT NULL AND "tenant_subscriptions"."access_ends_at" IS NOT NULL)
        OR ("tenant_subscriptions"."period_kind" = 'free' AND "tenant_subscriptions"."plan_product_id" IS NOT NULL
          AND "tenant_subscriptions"."access_ends_at" IS NULL)),
	CONSTRAINT "tenant_subscriptions_plan_code_check" CHECK ("tenant_subscriptions"."plan_code" IS NULL OR "tenant_subscriptions"."plan_code" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "tenant_subscriptions_chosen_plan_code_check" CHECK ("tenant_subscriptions"."chosen_plan_code" IS NULL OR "tenant_subscriptions"."chosen_plan_code" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "tenant_subscriptions_plan_name_check" CHECK (("tenant_subscriptions"."plan_name_en" IS NULL OR char_length("tenant_subscriptions"."plan_name_en") BETWEEN 1 AND 40)
        AND ("tenant_subscriptions"."plan_name_bn" IS NULL OR char_length("tenant_subscriptions"."plan_name_bn") BETWEEN 1 AND 40)),
	CONSTRAINT "tenant_subscriptions_entitlements_check" CHECK (jsonb_typeof("tenant_subscriptions"."entitlements") = 'array')
);
--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_plan_product_id_plan_products_id_fk" FOREIGN KEY ("plan_product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_plan_price_fk" FOREIGN KEY ("plan_product_id","plan_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_release_fk" FOREIGN KEY ("release_number") REFERENCES "public"."plan_releases"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_subscriptions_access_ends_idx" ON "tenant_subscriptions" USING btree ("access_ends_at") WHERE "tenant_subscriptions"."access_ends_at" IS NOT NULL;