-- Custom SQL migration file, put your code below! --
-- Step 29d: the rules for 0104's columns that a CHECK cannot write, because they compare a row
-- before and after an UPDATE. No grant is needed: omnivo_public reads storefront_settings whole
-- (0064), and omnivo_shop inserts and reads storefront_orders and storefront_payments whole
-- (0071, 0076), so the new columns are open to them already. omnivo_shop's UPDATE grants are
-- lists of columns, and the new ones are in none of them: the shop's server can write a slot and
-- a channel only when it makes the row.

-- 1) A try's channel never changes, like its amount: it is what the gateway's page was asked to
--    open, and "Try again" copies it from this try. 0076's guard again, with channel added to the
--    fixed columns (storefront_payments_fixed); the rest of the function is unchanged. CREATE OR
--    REPLACE keeps the trigger that calls it. The old API never writes channel, so it runs under
--    this function as it did under 0076's
CREATE OR REPLACE FUNCTION storefront_payments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'paid' THEN
      RAISE EXCEPTION 'payment % was paid, so it is kept', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_payments_paid_kept';
    END IF;
    RETURN OLD;
  END IF;
  IF (NEW.tenant_id, NEW.id, NEW.order_id, NEW.try_no, NEW.tran_id, NEW.provider, NEW.mode,
      NEW.amount, NEW.started_at, NEW.channel)
     IS DISTINCT FROM (OLD.tenant_id, OLD.id, OLD.order_id, OLD.try_no, OLD.tran_id, OLD.provider,
      OLD.mode, OLD.amount, OLD.started_at, OLD.channel) THEN
    RAISE EXCEPTION 'payment % keeps its order, number, id, gateway, amount and channel', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_payments_fixed';
  END IF;
  IF OLD.status = 'paid'
     AND (NEW.status, NEW.settled_at, NEW.val_id, NEW.card_type, NEW.bank_tran_id, NEW.store_amount)
       IS DISTINCT FROM (OLD.status, OLD.settled_at, OLD.val_id, OLD.card_type, OLD.bank_tran_id,
         OLD.store_amount) THEN
    RAISE EXCEPTION 'payment % was paid, so it is kept', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_payments_paid_kept';
  END IF;
  IF OLD.receipt_id IS NOT NULL AND NEW.receipt_id IS DISTINCT FROM OLD.receipt_id THEN
    RAISE EXCEPTION 'payment % keeps its receipt', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_payments_receipt_kept';
  END IF;
  IF NEW.status = 'started' AND OLD.status <> 'started' THEN
    RAISE EXCEPTION 'payment % was answered, so it cannot start again', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_payments_not_restarted';
  END IF;
  RETURN NEW;
END;
$$;

-- 2) An order keeps the slot it was placed for (decision E6). The shopper was told this day and
--    these hours by the confirmation page, and the capacity count of that slot already holds
--    the order: a slot moved later would leave one slot over its limit and the other short of a
--    place. A late payment keeps the slot too, and the ERP shows it as late instead. omnivo_shop
--    has no UPDATE grant on these columns, but omnivo_app may write every column, so the rule is
--    the database's, as with the payment method in 0076 (storefront_orders_slot_kept).
--    "UPDATE OF" these columns only, so the trigger does not run on every status change. A later
--    "change the delivery time" feature replaces this trigger with its own rule
CREATE FUNCTION storefront_orders_slot_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.delivery_slot_date, NEW.delivery_slot_from, NEW.delivery_slot_to,
      NEW.delivery_slot_closes_at)
     IS DISTINCT FROM (OLD.delivery_slot_date, OLD.delivery_slot_from, OLD.delivery_slot_to,
      OLD.delivery_slot_closes_at) THEN
    RAISE EXCEPTION 'order % keeps its delivery slot', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'storefront_orders_slot_kept';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER storefront_orders_slot_guard
  BEFORE UPDATE OF delivery_slot_date, delivery_slot_from, delivery_slot_to,
    delivery_slot_closes_at ON storefront_orders
  FOR EACH ROW EXECUTE FUNCTION storefront_orders_slot_guard();
