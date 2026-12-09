-- Custom SQL migration file, put your code below! --
-- Step 29d.3: how many orders each delivery slot has taken, for the slot's capacity (decision E5).
-- The checkout's answer marks a full slot, and it is read as omnivo_public, which may not read
-- storefront_orders (a shopper's name and phone are in it). So the database counts, in a
-- SECURITY DEFINER function like 0076's storefront_online_ready(), and answers numbers only:
-- the day, the hours and a count, never an order.
--
-- The order's transaction asks the same function (as omnivo_shop, through omnivo_public) after
-- its advisory lock, so the checkout and the order count in one way.
--
-- - Every status but cancelled counts. A pending order (waiting for its phone code or its
--   payment) holds its stock, so it holds its place too: else two shoppers could pass the check,
--   and both confirm into the last place. A pending order that never confirms is deleted after
--   60 minutes, and its place comes back with it. A returned order went out in its slot, so it
--   took the place.
-- - By the day and both hours, not by a slot id (an order keeps no id, only its hours). Two slots
--   with the same hours are one window for the rider, so they share the count.
-- - Only the current workspace's (app.tenant_id), like storefront_online_ready(): the function
--   runs as its owner, which RLS does not stop, so the tenant is in the WHERE.
-- - STABLE: the same answer within one statement. storefront_orders_slot_idx (0104) serves it.
CREATE FUNCTION storefront_slot_taken(p_first date, p_last date)
  RETURNS TABLE (slot_date date, slot_from text, slot_to text, taken integer)
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT o.delivery_slot_date, o.delivery_slot_from, o.delivery_slot_to, count(*)::integer
  FROM storefront_orders o
  WHERE o.tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    AND o.delivery_slot_date BETWEEN p_first AND p_last
    AND o.status <> 'cancelled'
  GROUP BY o.delivery_slot_date, o.delivery_slot_from, o.delivery_slot_to
$$;

-- The shop's pages and the order routes (omnivo_public, and omnivo_shop through it). Not
-- omnivo_app: the ERP reads the orders themselves. Every role may run a new function (PUBLIC), so
-- that right goes first
REVOKE EXECUTE ON FUNCTION storefront_slot_taken(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION storefront_slot_taken(date, date) TO omnivo_public;
