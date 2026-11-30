CREATE TABLE "platform_staff_challenges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"kind" text NOT NULL,
	"secret_sealed" "bytea",
	"secret_key_version" smallint,
	"tries" smallint DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_challenges_token_hash_check" CHECK ("platform_staff_challenges"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "platform_staff_challenges_kind_check" CHECK ("platform_staff_challenges"."kind" IN ('code', 'setup')
        AND ("platform_staff_challenges"."secret_sealed" IS NULL) = ("platform_staff_challenges"."kind" = 'code')
        AND ("platform_staff_challenges"."secret_sealed" IS NULL) = ("platform_staff_challenges"."secret_key_version" IS NULL)
        AND ("platform_staff_challenges"."secret_sealed" IS NULL
          OR (octet_length("platform_staff_challenges"."secret_sealed") BETWEEN 29 AND 92
            AND "platform_staff_challenges"."secret_key_version" >= 1))),
	CONSTRAINT "platform_staff_challenges_tries_check" CHECK ("platform_staff_challenges"."tries" BETWEEN 0 AND 5),
	CONSTRAINT "platform_staff_challenges_expiry_check" CHECK ("platform_staff_challenges"."expires_at" > "platform_staff_challenges"."created_at"
        AND "platform_staff_challenges"."expires_at" <= "platform_staff_challenges"."created_at" + interval '5 minutes')
);
--> statement-breakpoint
CREATE TABLE "platform_staff_recovery_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_recovery_codes_hash_check" CHECK ("platform_staff_recovery_codes"."code_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "platform_staff_refresh_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_refresh_tokens_token_hash_check" CHECK ("platform_staff_refresh_tokens"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "platform_staff_refresh_tokens_expiry_check" CHECK ("platform_staff_refresh_tokens"."expires_at" <= "platform_staff_refresh_tokens"."created_at" + interval '12 hours')
);
--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_sealed" "bytea";--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_key_version" smallint;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_enabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_last_step" integer;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "last_signed_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_staff_challenges" ADD CONSTRAINT "platform_staff_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_challenges" ADD CONSTRAINT "platform_staff_challenges_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_recovery_codes" ADD CONSTRAINT "platform_staff_recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_refresh_tokens" ADD CONSTRAINT "platform_staff_refresh_tokens_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_refresh_tokens" ADD CONSTRAINT "platform_staff_refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_challenges_token_hash_idx" ON "platform_staff_challenges" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_challenges_session_idx" ON "platform_staff_challenges" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "platform_staff_challenges_user_idx" ON "platform_staff_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_recovery_codes_user_hash_idx" ON "platform_staff_recovery_codes" USING btree ("user_id","code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_refresh_tokens_token_hash_idx" ON "platform_staff_refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "platform_staff_refresh_tokens_session_idx" ON "platform_staff_refresh_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "platform_staff_refresh_tokens_user_idx" ON "platform_staff_refresh_tokens" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_two_step_check" CHECK (("platform_staff"."totp_sealed" IS NULL) = ("platform_staff"."totp_key_version" IS NULL)
        AND ("platform_staff"."totp_sealed" IS NULL) = ("platform_staff"."totp_enabled_at" IS NULL)
        AND ("platform_staff"."totp_sealed" IS NULL) = ("platform_staff"."totp_last_step" IS NULL));--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_totp_sealed_check" CHECK ("platform_staff"."totp_sealed" IS NULL
        OR (octet_length("platform_staff"."totp_sealed") BETWEEN 29 AND 92
          AND "platform_staff"."totp_key_version" >= 1
          AND "platform_staff"."totp_last_step" >= 0));