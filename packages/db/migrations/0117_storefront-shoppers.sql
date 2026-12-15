CREATE TABLE "storefront_shopper_addresses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"shopper_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"address" text NOT NULL,
	"zone_id" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "storefront_shopper_addresses_phone_check" CHECK ("storefront_shopper_addresses"."phone" ~ '^01[3-9][0-9]{8}$'),
	CONSTRAINT "storefront_shopper_addresses_text_check" CHECK (char_length("storefront_shopper_addresses"."name") BETWEEN 1 AND 80
        AND char_length("storefront_shopper_addresses"."address") BETWEEN 10 AND 300
        AND char_length("storefront_shopper_addresses"."zone_id") BETWEEN 1 AND 32)
);
--> statement-breakpoint
CREATE TABLE "storefront_shopper_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"tries_left" smallint DEFAULT 5 NOT NULL,
	CONSTRAINT "storefront_shopper_codes_check" CHECK ("storefront_shopper_codes"."token_hash" ~ '^[0-9a-f]{64}$' AND "storefront_shopper_codes"."code_hash" ~ '^[0-9a-f]{64}$'
        AND "storefront_shopper_codes"."tries_left" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "storefront_shopper_saved" (
	"tenant_id" uuid NOT NULL,
	"shopper_id" uuid NOT NULL,
	"listing_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "storefront_shopper_saved_pkey" PRIMARY KEY("tenant_id","shopper_id","listing_id")
);
--> statement-breakpoint
CREATE TABLE "storefront_shopper_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"shopper_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "storefront_shopper_sessions_hash_check" CHECK ("storefront_shopper_sessions"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "storefront_shoppers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"phone" text,
	"marketing_consent_at" timestamp with time zone,
	"last_signed_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "storefront_shoppers_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "storefront_shoppers_text_check" CHECK ("storefront_shoppers"."email" = lower("storefront_shoppers"."email") AND char_length("storefront_shoppers"."email") BETWEEN 3 AND 254
        AND char_length("storefront_shoppers"."name") BETWEEN 1 AND 80),
	CONSTRAINT "storefront_shoppers_phone_check" CHECK ("storefront_shoppers"."phone" ~ '^01[3-9][0-9]{8}$')
);
--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "accounts_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "shopper_id" uuid;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "shopper_added" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_shopper_addresses" ADD CONSTRAINT "storefront_shopper_addresses_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_addresses" ADD CONSTRAINT "storefront_shopper_addresses_shopper_fk" FOREIGN KEY ("tenant_id","shopper_id") REFERENCES "public"."storefront_shoppers"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_codes" ADD CONSTRAINT "storefront_shopper_codes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_saved" ADD CONSTRAINT "storefront_shopper_saved_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_saved" ADD CONSTRAINT "storefront_shopper_saved_shopper_fk" FOREIGN KEY ("tenant_id","shopper_id") REFERENCES "public"."storefront_shoppers"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_saved" ADD CONSTRAINT "storefront_shopper_saved_listing_fk" FOREIGN KEY ("tenant_id","listing_id") REFERENCES "public"."storefront_listings"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_sessions" ADD CONSTRAINT "storefront_shopper_sessions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shopper_sessions" ADD CONSTRAINT "storefront_shopper_sessions_shopper_fk" FOREIGN KEY ("tenant_id","shopper_id") REFERENCES "public"."storefront_shoppers"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_shoppers" ADD CONSTRAINT "storefront_shoppers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "storefront_shopper_addresses_shopper_idx" ON "storefront_shopper_addresses" USING btree ("tenant_id","shopper_id");--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_shopper_addresses_default_idx" ON "storefront_shopper_addresses" USING btree ("tenant_id","shopper_id") WHERE "storefront_shopper_addresses"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_shopper_codes_token_idx" ON "storefront_shopper_codes" USING btree ("tenant_id","token_hash");--> statement-breakpoint
CREATE INDEX "storefront_shopper_codes_expiry_idx" ON "storefront_shopper_codes" USING btree ("tenant_id","expires_at");--> statement-breakpoint
CREATE INDEX "storefront_shopper_saved_listing_idx" ON "storefront_shopper_saved" USING btree ("tenant_id","listing_id");--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_shopper_sessions_token_idx" ON "storefront_shopper_sessions" USING btree ("tenant_id","token_hash");--> statement-breakpoint
CREATE INDEX "storefront_shopper_sessions_shopper_idx" ON "storefront_shopper_sessions" USING btree ("tenant_id","shopper_id");--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_shoppers_email_idx" ON "storefront_shoppers" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "storefront_orders_shopper_idx" ON "storefront_orders" USING btree ("tenant_id","shopper_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "storefront_orders"."shopper_id" IS NOT NULL;