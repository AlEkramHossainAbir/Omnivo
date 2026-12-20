-- Step 37 (M2): each member's own choice of an email for every new shop order, on by default.
-- No table rewrite on Postgres 11+ (a constant default), and the old code never names the column.
ALTER TABLE "memberships" ADD COLUMN "shop_order_emails" boolean DEFAULT true NOT NULL;
