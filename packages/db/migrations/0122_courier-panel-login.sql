-- Step 39 (P3): the Steadfast panel's sign-in on a courier account, sealed, for the phone check on a
-- shop order. Additive: the old code never names the columns, and NULL passes the new check.
ALTER TABLE "courier_accounts" ADD COLUMN "panel_sealed" "bytea";--> statement-breakpoint
ALTER TABLE "courier_accounts" ADD COLUMN "panel_key_version" smallint;--> statement-breakpoint
ALTER TABLE "courier_accounts" ADD CONSTRAINT "courier_accounts_panel_check" CHECK (num_nonnulls("courier_accounts"."panel_sealed", "courier_accounts"."panel_key_version") = 0
        OR ("courier_accounts"."provider" <> 'manual'
          AND num_nonnulls("courier_accounts"."panel_sealed", "courier_accounts"."panel_key_version") = 2
          AND octet_length("courier_accounts"."panel_sealed") BETWEEN 29 AND 540
          AND "courier_accounts"."panel_key_version" >= 1));