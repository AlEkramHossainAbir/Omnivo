ALTER TABLE "storefront_banners" ADD COLUMN "layout" text DEFAULT 'panel' NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_layout_check" CHECK ("storefront_banners"."layout" IN ('panel', 'picture')
        AND ("storefront_banners"."kind" = 'hero' OR "storefront_banners"."layout" = 'panel'));