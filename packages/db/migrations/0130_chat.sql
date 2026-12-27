CREATE TABLE "chat_channels" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"username" text NOT NULL,
	"name" text NOT NULL,
	"token_sealed" "bytea",
	"key_version" smallint,
	"webhook_secret_hash" text NOT NULL,
	"greeting" text,
	"connected_at" timestamp with time zone NOT NULL,
	"disconnected_at" timestamp with time zone,
	"last_update_at" timestamp with time zone,
	"last_checked_at" timestamp with time zone,
	"problem" text,
	CONSTRAINT "chat_channels_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "chat_channels_bot_key" UNIQUE("tenant_id","provider","external_id"),
	CONSTRAINT "chat_channels_values_check" CHECK ("chat_channels"."provider" IN ('telegram')
        AND ("chat_channels"."problem" IS NULL OR "chat_channels"."problem" IN ('rejected', 'unreachable', 'webhook_taken', 'webhook_failing'))
        AND ("chat_channels"."greeting" IS NULL OR char_length("chat_channels"."greeting") BETWEEN 1 AND 500)
        AND "chat_channels"."webhook_secret_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "chat_channels_token_check" CHECK (CASE WHEN "chat_channels"."disconnected_at" IS NULL
          THEN num_nonnulls("chat_channels"."token_sealed", "chat_channels"."key_version") = 2
            AND octet_length("chat_channels"."token_sealed") BETWEEN 29 AND 256
          ELSE num_nonnulls("chat_channels"."token_sealed", "chat_channels"."key_version") = 0
        END)
);
--> statement-breakpoint
CREATE TABLE "chat_conversations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"channel_id" uuid NOT NULL,
	"external_chat_id" text NOT NULL,
	"contact_name" text NOT NULL,
	"contact_username" text,
	"status" text DEFAULT 'open' NOT NULL,
	"needs_reply" boolean DEFAULT false NOT NULL,
	"waiting_since" timestamp with time zone,
	"assigned_to" uuid,
	"blocked_at" timestamp with time zone,
	"last_message_at" timestamp with time zone NOT NULL,
	"last_message_direction" text NOT NULL,
	"last_message_kind" text NOT NULL,
	"last_message_text" text,
	CONSTRAINT "chat_conversations_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "chat_conversations_chat_key" UNIQUE("tenant_id","channel_id","external_chat_id"),
	CONSTRAINT "chat_conversations_values_check" CHECK ("chat_conversations"."status" IN ('open', 'closed')
        AND "chat_conversations"."last_message_direction" IN ('in', 'out')
        AND "chat_conversations"."last_message_kind" IN ('text', 'photo', 'voice', 'audio', 'video', 'document', 'sticker', 'location', 'contact', 'started', 'other')),
	CONSTRAINT "chat_conversations_waiting_check" CHECK ("chat_conversations"."needs_reply" = ("chat_conversations"."waiting_since" IS NOT NULL)
        AND (NOT "chat_conversations"."needs_reply" OR "chat_conversations"."status" = 'open'))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"author" text NOT NULL,
	"author_user_id" uuid,
	"kind" text NOT NULL,
	"text" text,
	"external_id" text,
	"provider_at" timestamp with time zone,
	"external_file_id" text,
	"photo_status" text,
	"attachment_id" uuid,
	"client_key" uuid,
	"status" text NOT NULL,
	"error" text,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "chat_messages_values_check" CHECK ("chat_messages"."author" IN ('customer', 'member', 'system')
        AND "chat_messages"."kind" IN ('text', 'photo', 'voice', 'audio', 'video', 'document', 'sticker', 'location', 'contact', 'started', 'other')
        AND "chat_messages"."status" IN ('received', 'queued', 'sending', 'sent', 'failed')
        AND ("chat_messages"."photo_status" IS NULL OR "chat_messages"."photo_status" IN ('processing', 'ready', 'failed'))
        AND ("chat_messages"."error" IS NULL OR "chat_messages"."error" IN ('chat_blocked', 'chat_channel_off', 'chat_send_failed', 'chat_send_refused', 'chat_send_unsure'))),
	CONSTRAINT "chat_messages_direction_check" CHECK (CASE "chat_messages"."direction"
          WHEN 'in' THEN "chat_messages"."author" = 'customer' AND "chat_messages"."status" = 'received'
          WHEN 'out' THEN "chat_messages"."author" <> 'customer' AND "chat_messages"."status" <> 'received'
            AND "chat_messages"."kind" = 'text' AND "chat_messages"."text" IS NOT NULL
          ELSE false
        END),
	CONSTRAINT "chat_messages_error_check" CHECK (("chat_messages"."status" = 'failed') = ("chat_messages"."error" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "chat_channels" ADD CONSTRAINT "chat_channels_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_channel_fk" FOREIGN KEY ("tenant_id","channel_id") REFERENCES "public"."chat_channels"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."chat_conversations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_attachment_fk" FOREIGN KEY ("tenant_id","attachment_id") REFERENCES "public"."attachments"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_channels_connected_bot_idx" ON "chat_channels" USING btree ("provider","external_id") WHERE "chat_channels"."disconnected_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_channels_connected_idx" ON "chat_channels" USING btree ("tenant_id","provider") WHERE "chat_channels"."disconnected_at" IS NULL;--> statement-breakpoint
CREATE INDEX "chat_conversations_list_idx" ON "chat_conversations" USING btree ("tenant_id","status","last_message_at","id");--> statement-breakpoint
CREATE INDEX "chat_conversations_waiting_idx" ON "chat_conversations" USING btree ("tenant_id","waiting_since","id") WHERE "chat_conversations"."needs_reply";--> statement-breakpoint
CREATE INDEX "chat_messages_page_idx" ON "chat_messages" USING btree ("tenant_id","conversation_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_messages_external_idx" ON "chat_messages" USING btree ("tenant_id","conversation_id","external_id") WHERE "chat_messages"."external_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_messages_client_key_idx" ON "chat_messages" USING btree ("tenant_id","conversation_id","client_key") WHERE "chat_messages"."client_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "chat_messages_unsent_idx" ON "chat_messages" USING btree ("tenant_id","conversation_id","id") WHERE "chat_messages"."status" IN ('queued', 'sending');