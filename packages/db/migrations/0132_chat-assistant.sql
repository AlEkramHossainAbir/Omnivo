CREATE TABLE "chat_assistant_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"model" text NOT NULL,
	"outcome" text NOT NULL,
	"steps" integer NOT NULL,
	"input_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	CONSTRAINT "chat_assistant_runs_outcome_check" CHECK ("chat_assistant_runs"."outcome" IN ('answered', 'summary', 'ordered', 'handed_over', 'dropped', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "chat_order_drafts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"lines" jsonb NOT NULL,
	"name" text,
	"phone" text,
	"address" text,
	"zone_id" text,
	"slot_date" date,
	"slot_id" text,
	"coupon_code" text,
	"shown_total" numeric(19, 4),
	"shown_message_id" uuid,
	"placed_at" timestamp with time zone,
	CONSTRAINT "chat_order_drafts_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "chat_order_drafts_shown_check" CHECK (num_nonnulls("chat_order_drafts"."shown_total", "chat_order_drafts"."shown_message_id") IN (0, 2)
        AND num_nonnulls("chat_order_drafts"."slot_date", "chat_order_drafts"."slot_id") IN (0, 2)
        AND ("chat_order_drafts"."placed_at" IS NULL OR "chat_order_drafts"."shown_total" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "chat_channels" DROP CONSTRAINT "chat_channels_values_check";--> statement-breakpoint
ALTER TABLE "chat_conversations" DROP CONSTRAINT "chat_conversations_values_check";--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_values_check";--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD COLUMN "chat_draft_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_channels" ADD COLUMN "assistant_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_channels" ADD COLUMN "assistant_notes" text;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "assistant_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "assistant_run_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "assistant_claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "handover" text;--> statement-breakpoint
ALTER TABLE "chat_assistant_runs" ADD CONSTRAINT "chat_assistant_runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_assistant_runs" ADD CONSTRAINT "chat_assistant_runs_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."chat_conversations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_order_drafts" ADD CONSTRAINT "chat_order_drafts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_order_drafts" ADD CONSTRAINT "chat_order_drafts_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."chat_conversations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_assistant_runs_day_idx" ON "chat_assistant_runs" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "chat_order_drafts_chat_idx" ON "chat_order_drafts" USING btree ("tenant_id","conversation_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_order_drafts_open_idx" ON "chat_order_drafts" USING btree ("tenant_id","conversation_id") WHERE "chat_order_drafts"."placed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "storefront_orders" ADD CONSTRAINT "storefront_orders_chat_draft_fk" FOREIGN KEY ("tenant_id","chat_draft_id") REFERENCES "public"."chat_order_drafts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "storefront_orders_chat_draft_idx" ON "storefront_orders" USING btree ("tenant_id","chat_draft_id") WHERE "storefront_orders"."chat_draft_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_channels" ADD CONSTRAINT "chat_channels_values_check" CHECK ("chat_channels"."provider" IN ('telegram')
        AND ("chat_channels"."problem" IS NULL OR "chat_channels"."problem" IN ('rejected', 'unreachable', 'webhook_taken', 'webhook_failing'))
        AND ("chat_channels"."greeting" IS NULL OR char_length("chat_channels"."greeting") BETWEEN 1 AND 500)
        AND ("chat_channels"."assistant_notes" IS NULL OR char_length("chat_channels"."assistant_notes") BETWEEN 1 AND 3000)
        AND "chat_channels"."webhook_secret_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_assistant_check" CHECK (("chat_conversations"."assistant_due_at" IS NULL OR ("chat_conversations"."status" = 'open' AND NOT "chat_conversations"."needs_reply"))
        AND num_nonnulls("chat_conversations"."assistant_run_id", "chat_conversations"."assistant_claimed_at") IN (0, 2));--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_values_check" CHECK ("chat_conversations"."status" IN ('open', 'closed')
        AND "chat_conversations"."last_message_direction" IN ('in', 'out')
        AND "chat_conversations"."last_message_kind" IN ('text', 'photo', 'voice', 'audio', 'video', 'document', 'sticker', 'location', 'contact', 'started', 'other')
        AND ("chat_conversations"."handover" IS NULL OR "chat_conversations"."handover" IN ('asked', 'unsure', 'order_problem', 'not_text', 'limit', 'off', 'failed')));--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_values_check" CHECK ("chat_messages"."author" IN ('customer', 'member', 'system', 'assistant')
        AND "chat_messages"."kind" IN ('text', 'photo', 'voice', 'audio', 'video', 'document', 'sticker', 'location', 'contact', 'started', 'other')
        AND "chat_messages"."status" IN ('received', 'queued', 'sending', 'sent', 'failed')
        AND ("chat_messages"."photo_status" IS NULL OR "chat_messages"."photo_status" IN ('processing', 'ready', 'failed'))
        AND ("chat_messages"."error" IS NULL OR "chat_messages"."error" IN ('chat_blocked', 'chat_channel_off', 'chat_send_failed', 'chat_send_refused', 'chat_send_unsure')));