-- Order stages, and editing any order or sale from the All orders table.
--
-- An order now goes: pending ('paid', as before, so the website and the phone app keep working) -> packed -> shipped ->
-- delivered. Shipping for the first time still goes through set_online_order_status / set_offline_order_status, which
-- is where the customer gets their email.
--   move_merch_order(order, from, to)            the other steps, forwards or back
--   update_merch_order(order, details)           contact, address, courier, tracking and notes
--   update_merch_sale_details(sale, ...)         who bought it and notes, for sales that aren't orders
--   set_merch_giveaway_note(moves, note)         who a giveaway was for
-- Only owners, admins and the Merch role can use them. Items and amounts can't be changed here: they set the stock and
-- the money in Finance.
--
-- No new tables, so no new table grants. Safe to re-run.

begin;

alter table public.merch_online_orders drop constraint if exists merch_online_orders_status_check;
alter table public.merch_online_orders add constraint merch_online_orders_status_check check (status in ('paid', 'packed', 'shipped', 'delivered', 'cancelled'));
alter table public.merch_online_orders add column if not exists packed_at timestamptz;
alter table public.merch_online_orders add column if not exists delivered_at timestamptz;
alter table public.merch_online_orders add column if not exists carrier text;
alter table public.merch_online_orders drop constraint if exists merch_online_orders_carrier_check;
alter table public.merch_online_orders add constraint merch_online_orders_carrier_check check (carrier is null or char_length(carrier) <= 60);
alter table public.merch_online_orders add column if not exists notes text;
alter table public.merch_online_orders drop constraint if exists merch_online_orders_notes_check;
alter table public.merch_online_orders add constraint merch_online_orders_notes_check check (notes is null or char_length(notes) <= 2000);

alter table public.merch_sales add column if not exists customer_name text;
alter table public.merch_sales drop constraint if exists merch_sales_customer_name_check;
alter table public.merch_sales add constraint merch_sales_customer_name_check check (customer_name is null or char_length(customer_name) <= 200);

-- ---- Moving an order along, or back -------------------------------------------------------------------------------------
-- p_from is the stage the person saw, so two people tapping at once can't move it two stages.
create or replace function public.move_merch_order(p_order uuid, p_from text, p_to text)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.merch_online_orders%rowtype;
begin
  if p_to is null or p_to not in ('paid', 'packed', 'shipped', 'delivered') then raise exception 'Unknown order stage.'; end if;
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled.'; end if;
  if o.status is distinct from p_from then raise exception 'Someone already moved this order. Reload to see it.'; end if;
  if p_to = 'shipped' and o.shipped_at is null then raise exception 'Mark it shipped with its courier first.'; end if;
  if p_to = 'delivered' and o.status <> 'shipped' then raise exception 'Only a shipped order can be marked delivered.'; end if;

  -- shipped_at and the tracking number stay when an order goes back: the customer has already been told.
  update public.merch_online_orders
     set status = p_to,
         packed_at = case when p_to = 'paid' then null when p_to = 'packed' then coalesce(packed_at, now()) else packed_at end,
         delivered_at = case when p_to = 'delivered' then now() end,
         updated_at = now()
   where id = o.id;
end $$;
revoke all on function public.move_merch_order(uuid, text, text) from public, anon;
grant execute on function public.move_merch_order(uuid, text, text) to authenticated;

-- ---- Editing an order's details -----------------------------------------------------------------------------------------
-- Only the details that are sent change. For a website order this changes Riggly's copy, not the website's.
create or replace function public.update_merch_order(p_order uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.merch_online_orders%rowtype;
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if p_details ? 'customer_name' and btrim(coalesce(p_details ->> 'customer_name', '')) = '' then raise exception 'Add the customer’s name.'; end if;

  update public.merch_online_orders set
    customer_name   = case when p_details ? 'customer_name' then left(btrim(p_details ->> 'customer_name'), 200) else customer_name end,
    email           = case when p_details ? 'email' then left(nullif(btrim(p_details ->> 'email'), ''), 320) else email end,
    phone           = case when p_details ? 'phone' then left(nullif(btrim(p_details ->> 'phone'), ''), 40) else phone end,
    address         = case when p_details ? 'address' then left(nullif(btrim(p_details ->> 'address'), ''), 1000) else address end,
    city            = case when p_details ? 'city' then left(nullif(btrim(p_details ->> 'city'), ''), 120) else city end,
    state           = case when p_details ? 'state' then left(nullif(btrim(p_details ->> 'state'), ''), 120) else state end,
    pincode         = case when p_details ? 'pincode' then left(nullif(btrim(p_details ->> 'pincode'), ''), 20) else pincode end,
    carrier         = case when p_details ? 'carrier' then left(nullif(btrim(p_details ->> 'carrier'), ''), 60) else carrier end,
    tracking_number = case when p_details ? 'tracking_number' then left(nullif(btrim(p_details ->> 'tracking_number'), ''), 200) else tracking_number end,
    notes           = case when p_details ? 'notes' then left(nullif(btrim(p_details ->> 'notes'), ''), 2000) else notes end,
    updated_at = now()
  where id = o.id;
end $$;
revoke all on function public.update_merch_order(uuid, jsonb) from public, anon;
grant execute on function public.update_merch_order(uuid, jsonb) to authenticated;

-- ---- Editing a sale or giveaway that isn't an order -----------------------------------------------------------------------
-- Works on approved sales too: neither detail touches stock or money.
create or replace function public.update_merch_sale_details(p_sale uuid, p_customer text, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.merch_sales%rowtype;
begin
  select * into s from public.merch_sales where id = p_sale for update;
  if s.id is null or not public.merch_approver(s.workspace_id) then raise exception 'That sale is no longer there.'; end if;
  if s.mode in ('online', 'order') then raise exception 'This belongs to an order. Change the order instead.'; end if;
  update public.merch_sales
     set customer_name = left(nullif(btrim(p_customer), ''), 200), notes = left(nullif(btrim(p_notes), ''), 2000)
   where id = s.id;
end $$;
revoke all on function public.update_merch_sale_details(uuid, text, text) from public, anon;
grant execute on function public.update_merch_sale_details(uuid, text, text) to authenticated;

create or replace function public.set_merch_giveaway_note(p_moves uuid[], p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  select count(*) into n from public.merch_stock_moves m
   where m.id = any(p_moves) and m.reason = 'giveaway' and m.order_id is null and public.merch_approver(m.workspace_id);
  if n = 0 or n <> cardinality(p_moves) then raise exception 'That giveaway is no longer there.'; end if;
  update public.merch_stock_moves set note = left(nullif(btrim(p_note), ''), 500) where id = any(p_moves);
end $$;
revoke all on function public.set_merch_giveaway_note(uuid[], text) from public, anon;
grant execute on function public.set_merch_giveaway_note(uuid[], text) to authenticated;

-- ---- The two functions that ship and cancel, now that an order can be delivered -------------------------------------------
create or replace function public.set_online_order_status(p_ws uuid, p_website_order_id text, p_status text, p_tracking text DEFAULT NULL::text, p_reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  refund boolean := false;
begin
  if p_status not in ('shipped', 'cancelled') then raise exception 'Unknown order status.'; end if;
  select * into o from public.merch_online_orders where workspace_id = p_ws and website_order_id = p_website_order_id for update;
  if o.id is null then raise exception 'That order isn’t in Riggly.'; end if;

  if o.status = 'cancelled' then
    return jsonb_build_object('status', o.status, 'refund_in_finance', o.refund_in_finance, 'changed', false);
  end if;

  if p_status = 'shipped' then
    update public.merch_online_orders
       -- A late or repeated "shipped" doesn't pull an order back from delivered.
       set status = case when o.status = 'delivered' then 'delivered' else 'shipped' end, tracking_number = left(nullif(btrim(p_tracking), ''), 200),
           shipped_at = coalesce(shipped_at, now()), updated_at = now()
     where id = o.id;
    return jsonb_build_object('status', 'shipped', 'refund_in_finance', false, 'changed', true);
  end if;

  if o.sale_id is not null then
    select * into s from public.merch_sales where id = o.sale_id for update;
  end if;
  if s.id is not null and s.status = 'pending' then
    -- Not approved yet: the sale and its stock moves go, so stock and pending money are as if it never happened.
    update public.merch_online_orders set sale_id = null where id = o.id;
    delete from public.merch_sales where id = s.id;
  elsif s.id is not null then
    -- Money's already in Finance: the units come back, the refund is taken off in Finance by hand.
    insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, note, date, created_by)
    select p_ws, m.variant_id, -m.qty, 'return', left('Website order ' || left(o.website_order_id, 8) || ' cancelled', 500),
           (now() at time zone 'Asia/Kolkata')::date, s.created_by
      from public.merch_stock_moves m where m.sale_id = s.id and m.reason = 'sale';
    refund := true;
  end if;

  update public.merch_online_orders
     set status = 'cancelled', cancelled_at = now(), cancel_reason = left(nullif(btrim(p_reason), ''), 1000),
         refund_in_finance = refund, updated_at = now()
   where id = o.id;
  return jsonb_build_object('status', 'cancelled', 'refund_in_finance', refund, 'changed', true);
end $$;

create or replace function public.set_offline_order_status(p_order uuid, p_status text, p_tracking text DEFAULT NULL::text, p_reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  refund boolean := false;
begin
  if p_status is null or p_status not in ('shipped', 'cancelled') then raise exception 'Unknown order status.'; end if;
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders ship and cancel through the website.'; end if;
  if o.status = 'cancelled' or o.status = p_status or (p_status = 'shipped' and o.status = 'delivered') then
    return jsonb_build_object('status', o.status, 'refund_in_finance', o.refund_in_finance, 'changed', false);
  end if;

  if p_status = 'shipped' then
    update public.merch_online_orders
       set status = 'shipped', tracking_number = left(nullif(btrim(p_tracking), ''), 200), shipped_at = now(), updated_at = now()
     where id = o.id;
    return jsonb_build_object('status', 'shipped', 'refund_in_finance', false, 'changed', true);
  end if;

  if nullif(btrim(p_reason), '') is null then raise exception 'Say why it’s being cancelled.'; end if;
  if o.sale_id is not null then select * into s from public.merch_sales where id = o.sale_id for update; end if;
  if s.id is not null and s.status = 'approved' then
    insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, order_id, note, date, created_by)
    select o.workspace_id, m.variant_id, -m.qty, 'return', o.id, left('Order ' || left(o.website_order_id, 8) || ' cancelled', 500),
           (now() at time zone 'Asia/Kolkata')::date, auth.uid()
      from public.merch_stock_moves m where m.sale_id = s.id and m.reason = 'sale';
    refund := true;
  elsif s.id is not null then
    update public.merch_online_orders set sale_id = null where id = o.id;
    delete from public.merch_sales where id = s.id;
  else
    delete from public.merch_stock_moves where order_id = o.id and reason = 'giveaway';
  end if;

  update public.merch_online_orders
     set status = 'cancelled', cancelled_at = now(), cancel_reason = left(btrim(p_reason), 1000), refund_in_finance = refund, updated_at = now()
   where id = o.id;
  return jsonb_build_object('status', 'cancelled', 'refund_in_finance', refund, 'changed', true);
end $$;

commit;

notify pgrst, 'reload schema';
