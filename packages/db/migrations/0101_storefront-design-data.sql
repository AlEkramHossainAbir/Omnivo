CREATE TABLE "storefront_design_settings" (
	"tenant_id" uuid NOT NULL,
	"design" text NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "storefront_design_settings_pkey" PRIMARY KEY("tenant_id","design"),
	CONSTRAINT "storefront_design_settings_design_check" CHECK ("storefront_design_settings"."design" ~ '^[a-z][a-z0-9-]{1,30}$'),
	CONSTRAINT "storefront_design_settings_settings_check" CHECK (jsonb_typeof("storefront_design_settings"."settings") = 'object')
);
--> statement-breakpoint
ALTER TABLE "storefront_banners" DROP CONSTRAINT "storefront_banners_hero_check";--> statement-breakpoint
ALTER TABLE "storefront_banners" DROP CONSTRAINT "storefront_banners_images_check";--> statement-breakpoint
ALTER TABLE "storefront_banners" DROP CONSTRAINT "storefront_banners_colors_check";--> statement-breakpoint
ALTER TABLE "storefront_banners" ALTER COLUMN "desktop_image" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_banners" ALTER COLUMN "phone_image" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "text_color" text;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "tile_image" jsonb;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "headline_highlight" text;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "highlight_color" text;--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD COLUMN "alt_name" text;--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD COLUMN "tint" text;--> statement-breakpoint
ALTER TABLE "storefront_collections" ADD COLUMN "subtitle" text;--> statement-breakpoint
ALTER TABLE "storefront_listings" ADD COLUMN "alt_name" text;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "spotlight_listing_id" uuid;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "spotlight_eyebrow" text;--> statement-breakpoint
ALTER TABLE "storefront_design_settings" ADD CONSTRAINT "storefront_design_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_tile_image_check" CHECK ("storefront_banners"."tile_image" IS NULL OR jsonb_typeof("storefront_banners"."tile_image") = 'object');--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_kind_check" CHECK (("storefront_banners"."kind" = 'hero'
            AND num_nonnulls("storefront_banners"."headline", "storefront_banners"."button_label", "storefront_banners"."background_color", "storefront_banners"."panel_color", "storefront_banners"."button_color", "storefront_banners"."button_text_color") = 6
            AND "storefront_banners"."text_color" IS NULL
            AND ("storefront_banners"."headline_highlight" IS NULL) = ("storefront_banners"."highlight_color" IS NULL))
        OR ("storefront_banners"."kind" = 'image'
            AND num_nonnulls("storefront_banners"."headline", "storefront_banners"."line", "storefront_banners"."eyebrow", "storefront_banners"."button_label", "storefront_banners"."background_color", "storefront_banners"."panel_color", "storefront_banners"."button_color", "storefront_banners"."button_text_color", "storefront_banners"."text_color", "storefront_banners"."tile_image", "storefront_banners"."headline_highlight", "storefront_banners"."highlight_color") = 0)
        OR ("storefront_banners"."kind" = 'tile'
            AND num_nonnulls("storefront_banners"."headline", "storefront_banners"."background_color", "storefront_banners"."text_color") = 3
            AND num_nonnulls("storefront_banners"."line", "storefront_banners"."button_label", "storefront_banners"."panel_color", "storefront_banners"."button_color", "storefront_banners"."button_text_color", "storefront_banners"."headline_highlight", "storefront_banners"."highlight_color") = 0));--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_images_check" CHECK (("storefront_banners"."kind" = 'tile' AND "storefront_banners"."desktop_image" IS NULL AND "storefront_banners"."phone_image" IS NULL)
        OR ("storefront_banners"."kind" <> 'tile' AND "storefront_banners"."desktop_image" IS NOT NULL AND "storefront_banners"."phone_image" IS NOT NULL
          AND jsonb_typeof("storefront_banners"."desktop_image") = 'object' AND jsonb_typeof("storefront_banners"."phone_image") = 'object'));--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_colors_check" CHECK ("storefront_banners"."background_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."panel_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."button_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."button_text_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."text_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."highlight_color" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD CONSTRAINT "storefront_categories_alt_name_check" CHECK (char_length("storefront_categories"."alt_name") BETWEEN 1 AND 80);--> statement-breakpoint
ALTER TABLE "storefront_collections" ADD CONSTRAINT "storefront_collections_subtitle_check" CHECK (char_length("storefront_collections"."subtitle") BETWEEN 1 AND 60);--> statement-breakpoint
ALTER TABLE "storefront_listings" ADD CONSTRAINT "storefront_listings_alt_name_check" CHECK (char_length("storefront_listings"."alt_name") BETWEEN 1 AND 80);--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_spotlight_eyebrow_check" CHECK (char_length("storefront_settings"."spotlight_eyebrow") BETWEEN 1 AND 30);