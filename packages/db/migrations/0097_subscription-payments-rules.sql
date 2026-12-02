-- Custom SQL migration file, put your code below! --
-- Step 24b: who may read and write the payments, the add-ons, the coupons and the receipt numbers.
-- 0096 made the four tables and the subscription's three new columns; this file adds row-level
-- security to the two that belong to a workspace, lets the ERP only read them, lets the platform's
-- role write all four, and adds the rules a CHECK cannot hold.
--
-- Safe while the old API still runs: the old code never reads the new tables, and the three new
-- columns of tenant_subscriptions are NULL on every row it writes (it writes only trial and free
-- periods, which tenant_subscriptions_paid_check wants without them).

-- 1) Row-level security on the two tables with a tenant_id, like every tenant table
--    (rls-coverage.tenant-leak.int.spec.ts). Both are new and empty, so FORCE needs no backfill
--    first (0095's order)
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscription_payments
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE tenant_subscription_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscription_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_subscription_items
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 2) The ERP may only read its own payments (the Plan and billing page) and its own add-ons (the
--    guard's entitlements), as 0095 did for the subscription. The init script's default
--    privileges gave omnivo_app every right on these four tables; a bug in a workspace's route
--    could otherwise mark its own payment paid. The coupons and the receipt counter are closed to
--    it, like every plan_* table (0091): a workspace never sees another's coupon or the number
--    of receipts Omnivo gave
REVOKE ALL ON subscription_payments, tenant_subscription_items, plan_coupons,
  subscription_receipt_counters FROM omnivo_app;
GRANT SELECT ON subscription_payments, tenant_subscription_items TO omnivo_app;

-- 3) The platform's role writes them: the checkout and the settle (as omnivo_platform inside the
--    member's transaction), the gateway's return and notice (no workspace known yet), the
--    worker's sweeps and receipt, and the console (24d).
--
--    A payment is made and then only answered: its status, the gateway's answer, the days (moved
--    only until it is applied, step 5), and the receipt. What it buys and costs is not in the
--    list, so the grant already stops a change of it; step 5's guard stops everyone else. No
--    DELETE: a try is kept for ever
GRANT SELECT, INSERT ON subscription_payments TO omnivo_platform;
GRANT UPDATE (status, starts_at, ends_at, paid_at, applied_at, val_id, card_type, bank_tran_id,
  store_amount, receipt_no, receipt_file_key, updated_at) ON subscription_payments TO omnivo_platform;

--    The add-ons are replaced whole when a period's payment starts its days (DELETE, then
--    INSERT), and raised by an add-ons payment (UPDATE of the quantity)
GRANT SELECT, INSERT, DELETE ON tenant_subscription_items TO omnivo_platform;
GRANT UPDATE (name_en, name_bn, quantity, entitlements, updated_at)
  ON tenant_subscription_items TO omnivo_platform;

--    The return and the notice know only the tran_id, and the sweeps look across every
--    workspace, so the role sees every row, as on tenant_subscriptions (0095). It still has no
--    right on any other workspace table: it can see who paid what, never their books
CREATE POLICY platform_read ON subscription_payments
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON subscription_payments
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_update ON subscription_payments
  FOR UPDATE TO omnivo_platform USING (true) WITH CHECK (true);

CREATE POLICY platform_read ON tenant_subscription_items
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON tenant_subscription_items
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_update ON tenant_subscription_items
  FOR UPDATE TO omnivo_platform USING (true) WITH CHECK (true);
CREATE POLICY platform_delete ON tenant_subscription_items
  FOR DELETE TO omnivo_platform USING (true);

--    The coupons: made and changed by the console (24d), never deleted (a payment names one).
--    Every column may change but the id and who made it; step 8 fixes what a used one may not
GRANT SELECT, INSERT ON plan_coupons TO omnivo_platform;
GRANT UPDATE (code, kind, value, duration, months, plan_codes, starts_at, ends_at, max_uses, uses,
  archived_at, updated_at, updated_by, version) ON plan_coupons TO omnivo_platform;

--    The receipt counter: a year's row is made by its first receipt and then counted up
GRANT SELECT, INSERT, UPDATE (last_number) ON subscription_receipt_counters TO omnivo_platform;

--    The subscription's three new columns, next to 0095's list
GRANT UPDATE (interval, plan_rank, next_payment_id) ON tenant_subscriptions TO omnivo_platform;

-- 4) The plan a payment names is a plan, and plan_code is its code: 0095's guard for the
--    subscription, here for the payment, because applying the payment copies both onto the
--    subscription. Only on INSERT: step 5 fixes both once made
CREATE FUNCTION subscription_payments_plan_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plan_products p
    WHERE p.id = NEW.plan_product_id AND p.type = 'plan' AND p.code = NEW.plan_code
  ) THEN
    RAISE EXCEPTION 'payment % names product % as its plan %, which it is not',
      NEW.id, NEW.plan_product_id, NEW.plan_code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_plan_kind';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER subscription_payments_plan_guard
  BEFORE INSERT ON subscription_payments
  FOR EACH ROW EXECUTE FUNCTION subscription_payments_plan_guard();

-- 5) A payment is the record of what a workspace was charged (B9: no refunds; a mistake is put
--    right by Finance in 24d). So, for everyone, the migrator and a hand-run fix too:
--    - it is never deleted
--    - what it buys and costs never changes once made
--    - paid is final: its day, the gateway's answer and its receipt number stay. A try that did
--      not pay may still become paid (SSLCommerz sometimes says failed first, and money that
--      arrived after the 30 minutes is still money), but nothing else: only a started try moves
--      to failed, cancelled, expired or not_opened
--    - once applied, its days are fixed (until then the API may move them)
CREATE FUNCTION subscription_payments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'subscription payment % is kept for ever', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_kept';
  END IF;

  IF (NEW.id, NEW.tenant_id, NEW.kind, NEW.method, NEW.tran_id, NEW.release_number,
      NEW.plan_product_id, NEW.plan_price_id, NEW.plan_code, NEW.plan_name_en, NEW.plan_name_bn,
      NEW.interval, NEW.plan_rank, NEW.lines, NEW.subtotal, NEW.discount, NEW.credit, NEW.total,
      NEW.coupon_id, NEW.coupon_code, NEW.coupon_months, NEW.created_at, NEW.created_by)
    IS DISTINCT FROM
     (OLD.id, OLD.tenant_id, OLD.kind, OLD.method, OLD.tran_id, OLD.release_number,
      OLD.plan_product_id, OLD.plan_price_id, OLD.plan_code, OLD.plan_name_en, OLD.plan_name_bn,
      OLD.interval, OLD.plan_rank, OLD.lines, OLD.subtotal, OLD.discount, OLD.credit, OLD.total,
      OLD.coupon_id, OLD.coupon_code, OLD.coupon_months, OLD.created_at, OLD.created_by) THEN
    RAISE EXCEPTION 'subscription payment % cannot change what it buys or costs', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_fixed';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       OLD.status = 'started'
    OR (OLD.status IN ('not_opened', 'failed', 'cancelled', 'expired') AND NEW.status = 'paid')
  ) THEN
    RAISE EXCEPTION 'subscription payment % cannot move from % to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_status_move';
  END IF;

  IF OLD.status = 'paid' AND (NEW.paid_at, NEW.val_id, NEW.card_type, NEW.bank_tran_id,
      NEW.store_amount, NEW.receipt_no)
    IS DISTINCT FROM (OLD.paid_at, OLD.val_id, OLD.card_type, OLD.bank_tran_id,
      OLD.store_amount, OLD.receipt_no) THEN
    RAISE EXCEPTION 'subscription payment % was paid, so its answer and receipt stay', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_paid_fixed';
  END IF;

  IF OLD.applied_at IS NOT NULL AND (NEW.applied_at, NEW.starts_at, NEW.ends_at)
    IS DISTINCT FROM (OLD.applied_at, OLD.starts_at, OLD.ends_at) THEN
    RAISE EXCEPTION 'subscription payment % was applied, so its days stay', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_applied_fixed';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER subscription_payments_guard
  BEFORE UPDATE OR DELETE ON subscription_payments
  FOR EACH ROW EXECUTE FUNCTION subscription_payments_guard();

-- 6) An add-on row is the add-on or module it says, with that code: combineEntitlements() starts
--    every limit from the plan, so a plan in this table would be counted twice. Like step 4, for a
--    bug that copies the wrong product
CREATE FUNCTION tenant_subscription_items_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plan_products p
    WHERE p.id = NEW.product_id AND p.type = NEW.type AND p.code = NEW.code
  ) THEN
    RAISE EXCEPTION 'workspace % names product % as its % %, which it is not',
      NEW.tenant_id, NEW.product_id, NEW.type, NEW.code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tenant_subscription_items_product';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tenant_subscription_items_guard
  BEFORE INSERT OR UPDATE ON tenant_subscription_items
  FOR EACH ROW EXECUTE FUNCTION tenant_subscription_items_guard();

-- 7) The period that waits (B3) is a whole period that was paid and has not started: never an
--    add-ons payment (it belongs to the days running now), never a try that did not pay, never one
--    already applied. The foreign key (0096) already makes it this workspace's own. Checked only
--    when the column is set to a new payment; clearing it is always allowed
CREATE FUNCTION tenant_subscriptions_next_payment_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.next_payment_id IS NOT NULL
     AND NEW.next_payment_id IS DISTINCT FROM OLD.next_payment_id
     AND NOT EXISTS (
       SELECT 1 FROM subscription_payments p
       WHERE p.tenant_id = NEW.tenant_id AND p.id = NEW.next_payment_id
         AND p.status = 'paid' AND p.applied_at IS NULL AND p.kind <> 'addons'
     ) THEN
    RAISE EXCEPTION 'workspace % cannot wait for payment %: it is not a paid period still to start',
      NEW.tenant_id, NEW.next_payment_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tenant_subscriptions_next_payment';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tenant_subscriptions_next_payment_guard
  BEFORE UPDATE OF next_payment_id ON tenant_subscriptions
  FOR EACH ROW EXECUTE FUNCTION tenant_subscriptions_next_payment_guard();

-- 8) A coupon's uses only go up (they are counted when a payment is paid, B6), and once a payment
--    has taken it, what it gives is fixed: the payments and their receipts show its code, and a
--    coupon whose 10% became 50% would make the console's numbers lie about the earlier ones.
--    The days, the plans, the most uses and archiving may still change (the console ends a
--    coupon early, or gives it more uses)
CREATE FUNCTION plan_coupons_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'plan coupon % is kept: payments name it', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_kept';
  END IF;
  IF NEW.uses < OLD.uses THEN
    RAISE EXCEPTION 'plan coupon % cannot count fewer uses', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_uses_down';
  END IF;
  IF OLD.uses > 0 AND (NEW.code, NEW.kind, NEW.value, NEW.duration, NEW.months)
    IS DISTINCT FROM (OLD.code, OLD.kind, OLD.value, OLD.duration, OLD.months) THEN
    RAISE EXCEPTION 'plan coupon % was used, so what it gives stays', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_used_fixed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_coupons_guard
  BEFORE UPDATE OR DELETE ON plan_coupons
  FOR EACH ROW EXECUTE FUNCTION plan_coupons_guard();

-- 9) The receipt numbers have no gap and never repeat (B7): a year's row starts at 1 and each
--    receipt adds exactly 1. The settle's INSERT … ON CONFLICT DO UPDATE SET last_number =
--    last_number + 1 does just that; a hand-run "fix" that set it back would give a number twice
--    (the unique key on receipt_no would then refuse a payment, not the fix). Never deleted
CREATE FUNCTION subscription_receipt_counters_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'receipt counter % is kept', OLD.fiscal_year
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_receipt_counters_kept';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.last_number <> 1 THEN
    RAISE EXCEPTION 'receipt counter % starts at 1, not %', NEW.fiscal_year, NEW.last_number
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_receipt_counters_next';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.fiscal_year <> OLD.fiscal_year
      OR NEW.last_number <> OLD.last_number + 1) THEN
    RAISE EXCEPTION 'receipt counter % goes from % to % only', OLD.fiscal_year, OLD.last_number,
      OLD.last_number + 1
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_receipt_counters_next';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER subscription_receipt_counters_guard
  BEFORE INSERT OR UPDATE OR DELETE ON subscription_receipt_counters
  FOR EACH ROW EXECUTE FUNCTION subscription_receipt_counters_guard();
