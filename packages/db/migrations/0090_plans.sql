CREATE TABLE "platform_audit_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"payload" jsonb,
	"request_id" text,
	"ip_address" "inet",
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_staff" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "platform_staff_role_check" CHECK ("platform_staff"."role" IN ('super_admin', 'catalog_manager', 'support', 'finance'))
);
--> statement-breakpoint
CREATE TABLE "plan_entitlements" (
	"product_id" uuid NOT NULL,
	"feature_key" text NOT NULL,
	"limit_value" integer,
	CONSTRAINT "plan_entitlements_pkey" PRIMARY KEY("product_id","feature_key"),
	CONSTRAINT "plan_entitlements_key_check" CHECK ("plan_entitlements"."feature_key" ~ '^(feature|limit)\.[a-z][a-z0-9_]*$'),
	CONSTRAINT "plan_entitlements_limit_check" CHECK (("plan_entitlements"."feature_key" LIKE 'feature.%' AND "plan_entitlements"."limit_value" IS NULL) OR ("plan_entitlements"."feature_key" LIKE 'limit.%' AND ("plan_entitlements"."limit_value" IS NULL OR "plan_entitlements"."limit_value" BETWEEN 0 AND 1000000)))
);
--> statement-breakpoint
CREATE TABLE "plan_preview_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "plan_preview_tokens_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "plan_preview_tokens_expires_check" CHECK ("plan_preview_tokens"."expires_at" > "plan_preview_tokens"."created_at")
);
--> statement-breakpoint
CREATE TABLE "plan_prices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"interval" text NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "plan_prices_product_id_key" UNIQUE("product_id","id"),
	CONSTRAINT "plan_prices_interval_check" CHECK ("plan_prices"."interval" IN ('month', 'year')),
	CONSTRAINT "plan_prices_currency_check" CHECK ("plan_prices"."currency" IN ('BDT')),
	CONSTRAINT "plan_prices_amount_check" CHECK ("plan_prices"."amount" >= 0 AND "plan_prices"."amount" < 1000000000000 AND "plan_prices"."amount" = round("plan_prices"."amount", 2))
);
--> statement-breakpoint
CREATE TABLE "plan_products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"type" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text,
	"audience_en" text NOT NULL,
	"audience_bn" text,
	"bullets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"badge_en" text,
	"badge_bn" text,
	"highlight" boolean DEFAULT false NOT NULL,
	"show_on_website" boolean DEFAULT true NOT NULL,
	"contact_sales" boolean DEFAULT false NOT NULL,
	"month_price_id" uuid,
	"year_price_id" uuid,
	"sort_order" integer,
	"released_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plan_products_code_key" UNIQUE("code"),
	CONSTRAINT "plan_products_type_check" CHECK ("plan_products"."type" IN ('plan', 'module', 'addon')),
	CONSTRAINT "plan_products_code_check" CHECK ("plan_products"."code" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "plan_products_name_en_check" CHECK (char_length("plan_products"."name_en") BETWEEN 1 AND 40),
	CONSTRAINT "plan_products_name_bn_check" CHECK ("plan_products"."name_bn" IS NULL OR char_length("plan_products"."name_bn") BETWEEN 1 AND 40),
	CONSTRAINT "plan_products_audience_en_check" CHECK (char_length("plan_products"."audience_en") BETWEEN 1 AND 120),
	CONSTRAINT "plan_products_audience_bn_check" CHECK ("plan_products"."audience_bn" IS NULL OR char_length("plan_products"."audience_bn") BETWEEN 1 AND 120),
	CONSTRAINT "plan_products_badge_en_check" CHECK ("plan_products"."badge_en" IS NULL OR char_length("plan_products"."badge_en") BETWEEN 1 AND 24),
	CONSTRAINT "plan_products_badge_bn_check" CHECK (("plan_products"."badge_bn" IS NULL OR char_length("plan_products"."badge_bn") BETWEEN 1 AND 24) AND ("plan_products"."badge_en" IS NOT NULL OR "plan_products"."badge_bn" IS NULL)),
	CONSTRAINT "plan_products_bullets_check" CHECK (jsonb_typeof("plan_products"."bullets") = 'array' AND jsonb_array_length("plan_products"."bullets") <= 12),
	CONSTRAINT "plan_products_contact_sales_check" CHECK (NOT "plan_products"."contact_sales" OR ("plan_products"."month_price_id" IS NULL AND "plan_products"."year_price_id" IS NULL)),
	CONSTRAINT "plan_products_sort_order_check" CHECK (("plan_products"."archived_at" IS NULL AND "plan_products"."sort_order" IS NOT NULL AND "plan_products"."sort_order" >= 1) OR ("plan_products"."archived_at" IS NOT NULL AND "plan_products"."sort_order" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "plan_releases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"note" text,
	"restored_from" integer,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by" uuid,
	CONSTRAINT "plan_releases_number_key" UNIQUE("number"),
	CONSTRAINT "plan_releases_number_check" CHECK ("plan_releases"."number" >= 1),
	CONSTRAINT "plan_releases_restored_from_check" CHECK ("plan_releases"."restored_from" < "plan_releases"."number"),
	CONSTRAINT "plan_releases_note_check" CHECK ("plan_releases"."note" IS NULL OR char_length("plan_releases"."note") BETWEEN 1 AND 200),
	CONSTRAINT "plan_releases_snapshot_check" CHECK (coalesce("plan_releases"."snapshot" ->> 'format', '') = '1' AND coalesce(jsonb_typeof("plan_releases"."snapshot" -> 'products'), '') = 'array')
);
--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_entitlements" ADD CONSTRAINT "plan_entitlements_product_id_plan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_product_id_plan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_products" ADD CONSTRAINT "plan_products_month_price_fk" FOREIGN KEY ("id","month_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_products" ADD CONSTRAINT "plan_products_year_price_fk" FOREIGN KEY ("id","year_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_releases" ADD CONSTRAINT "plan_releases_restored_from_fk" FOREIGN KEY ("restored_from") REFERENCES "public"."plan_releases"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_audit_logs_created_id_idx" ON "platform_audit_logs" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "platform_audit_logs_entity_idx" ON "platform_audit_logs" USING btree ("entity_type","entity_id","created_at","id");--> statement-breakpoint
CREATE INDEX "plan_prices_product_created_idx" ON "plan_prices" USING btree ("product_id","created_at","id");