CREATE TABLE "subscription_payment_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "subscription_payment_notes_text_check" CHECK (char_length("subscription_payment_notes"."text") BETWEEN 1 AND 500
        AND "subscription_payment_notes"."text" = btrim("subscription_payment_notes"."text"))
);
--> statement-breakpoint
CREATE TABLE "subscription_reminders" (
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"day" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_reminders_pkey" PRIMARY KEY("tenant_id","kind","ends_at","day"),
	CONSTRAINT "subscription_reminders_day_check" CHECK ((kind = 'before_end' AND day IN (7, 3, 1)) OR (kind = 'grace' AND day IN (7, 4, 1)))
);
--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" DROP CONSTRAINT "tenant_subscriptions_period_check";--> statement-breakpoint
ALTER TABLE "subscription_payments" ALTER COLUMN "plan_price_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "received_on" date;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "bank_reference" text;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD COLUMN "recorded_by" uuid;--> statement-breakpoint
ALTER TABLE "subscription_payment_notes" ADD CONSTRAINT "subscription_payment_notes_payment_fk" FOREIGN KEY ("tenant_id","payment_id") REFERENCES "public"."subscription_payments"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_reminders" ADD CONSTRAINT "subscription_reminders_subscription_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant_subscriptions"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_payment_notes_payment_idx" ON "subscription_payment_notes" USING btree ("tenant_id","payment_id","created_at","id");--> statement-breakpoint
CREATE INDEX "platform_audit_logs_workspace_idx" ON "platform_audit_logs" USING btree ("workspace_id","created_at","id") WHERE "platform_audit_logs"."workspace_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "subscription_payments_created_idx" ON "subscription_payments" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "subscription_payments_coupon_idx" ON "subscription_payments" USING btree ("coupon_id") WHERE "subscription_payments"."coupon_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_bank_transfer_check" CHECK (("subscription_payments"."method" = 'bank_transfer') = ("subscription_payments"."received_on" IS NOT NULL)
        AND ("subscription_payments"."method" = 'bank_transfer') = ("subscription_payments"."bank_reference" IS NOT NULL)
        AND ("subscription_payments"."method" = 'bank_transfer') = ("subscription_payments"."recorded_by" IS NOT NULL)
        AND ("subscription_payments"."received_on" IS NULL OR "subscription_payments"."received_on" BETWEEN
          ("subscription_payments"."created_at" AT TIME ZONE 'Asia/Dhaka')::date - 90
          AND ("subscription_payments"."created_at" AT TIME ZONE 'Asia/Dhaka')::date)
        AND ("subscription_payments"."bank_reference" IS NULL
          OR (char_length("subscription_payments"."bank_reference") BETWEEN 1 AND 64
            AND "subscription_payments"."bank_reference" = btrim("subscription_payments"."bank_reference"))));--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_price_check" CHECK ("subscription_payments"."plan_price_id" IS NOT NULL OR "subscription_payments"."method" = 'bank_transfer');--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_period_check" CHECK (("tenant_subscriptions"."period_kind" = 'trial' AND "tenant_subscriptions"."plan_product_id" IS NULL
          AND "tenant_subscriptions"."access_ends_at" IS NOT NULL AND "tenant_subscriptions"."entitlements" = '[]'::jsonb)
        OR ("tenant_subscriptions"."period_kind" = 'paid' AND "tenant_subscriptions"."plan_product_id" IS NOT NULL
          AND "tenant_subscriptions"."access_ends_at" IS NOT NULL)
        OR ("tenant_subscriptions"."period_kind" = 'free' AND "tenant_subscriptions"."plan_product_id" IS NOT NULL
          AND "tenant_subscriptions"."access_ends_at" IS NULL));