-- Offline merch orders: taken in person, by message or by phone, then shipped like website orders.
--
-- They live in merch_online_orders beside the website's, with source = 'offline', so there is one list to ship from.
--   payment 'paid'      a merch sale in the new 'order' mode, waiting for approval like any other
--   payment 'unpaid'    the same sale with status 'unpaid' and no money on it: the stock is out, nothing reaches
--                       approvals or takings. pay_offline_order turns it into a normal waiting sale
--   payment 'giveaway'  no sale at all: giveaway stock moves tied to the order
-- Only owners, admins and the Merch role can add, change, ship or cancel them, and only through the functions here.
-- Safe to re-run.

begin;

-- ---- Columns ---------------------------------------------------------------------------------------------------------
alter table public.merch_online_orders add column if not exists source text not null default 'website';
alter table public.merch_online_orders drop constraint if exists merch_online_orders_source_check;
alter table public.merch_online_orders add constraint merch_online_orders_source_check check (source in ('website', 'offline'));
alter table public.merch_online_orders add column if not exists payment text not null default 'paid';
alter table public.merch_online_orders drop constraint if exists merch_online_orders_payment_check;
alter table public.merch_online_orders add constraint merch_online_orders_payment_check check (payment in ('paid', 'unpaid', 'giveaway'));
alter table public.merch_online_orders add column if not exists created_by uuid references auth.users(id) on delete set null;
-- Unpaid orders and giveaways have no payment date.
alter table public.merch_online_orders alter column paid_at drop not null;

-- Giveaway orders have no sale, so their stock moves point at the order.
alter table public.merch_stock_moves add column if not exists order_id uuid references public.merch_online_orders(id) on delete set null;
create index if not exists merch_stock_moves_order_idx on public.merch_stock_moves (order_id) where order_id is not null;

-- ---- Order sales -----------------------------------------------------------------------------------------------------
alter table public.merch_sales drop constraint if exists merch_sales_mode_check;
alter table public.merch_sales add constraint merch_sales_mode_check check (mode in ('count', 'stall', 'manual', 'online', 'order'));
alter table public.merch_sales drop constraint if exists merch_sales_status_check;
alter table public.merch_sales add constraint merch_sales_status_check check (status in ('pending', 'approved', 'unpaid'));

-- Order sales and their stock only change through the order.
drop policy if exists ms_no_order_insert on public.merch_sales;
create policy ms_no_order_insert on public.merch_sales as restrictive for insert to authenticated with check (mode <> 'order');
drop policy if exists ms_no_order_update on public.merch_sales;
create policy ms_no_order_update on public.merch_sales as restrictive for update to authenticated using (mode <> 'order') with check (mode <> 'order');
drop policy if exists ms_no_order_delete on public.merch_sales;
create policy ms_no_order_delete on public.merch_sales as restrictive for delete to authenticated using (mode <> 'order');
drop policy if exists msm_no_order_insert on public.merch_stock_moves;
create policy msm_no_order_insert on public.merch_stock_moves as restrictive for insert to authenticated with check (order_id is null);
drop policy if exists msm_no_order_update on public.merch_stock_moves;
create policy msm_no_order_update on public.merch_stock_moves as restrictive for update to authenticated using (order_id is null) with check (order_id is null);
drop policy if exists msm_no_order_delete on public.merch_stock_moves;
create policy msm_no_order_delete on public.merch_stock_moves as restrictive for delete to authenticated using (order_id is null);

-- ---- Payment photos for an order's UPI money (used by the two functions below) ------------------------------------------
create or replace function public.add_order_proofs(p_ws uuid, p_sale uuid, p_method text, p_proofs jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  n integer := case when jsonb_typeof(p_proofs) = 'array' then jsonb_array_length(p_proofs) else 0 end;
begin
  if p_method <> 'upi' then return; end if;
  if n = 0 then raise exception 'Add a photo of the UPI payment.'; end if;
  if n > 20 then raise exception 'That’s too many photos for one order.'; end if;
  if exists (select 1 from jsonb_array_elements_text(p_proofs) f
              where f not like p_ws::text || '/' || auth.uid()::text || '/%' or f like '%..%') then
    raise exception 'A payment photo didn’t upload properly. Add it again.';
  end if;
  insert into public.merch_payment_proofs (workspace_id, sale_id, file_path, created_by)
  select p_ws, p_sale, f, auth.uid() from jsonb_array_elements_text(p_proofs) f;
end $$;
revoke all on function public.add_order_proofs(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- ---- Adding an offline order -------------------------------------------------------------------------------------------
-- p_order: { key, customer_name, email, phone, address, city, state, pincode, total, payment, method, held_by,
--            proofs: [path], lines: [{ variant_id, qty }] }
-- key is made by the form, so pressing Save twice adds one order. Prices come from the items, not from the caller.
-- More than is available can be ordered (it may be waiting for a restock): the order is flagged stock_short.
create or replace function public.record_offline_order(p_ws uuid, p_order jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  ext_id text := (p_order ->> 'key')::uuid::text;
  pay text := p_order ->> 'payment';
  method text := coalesce(p_order ->> 'method', '');
  who text := btrim(coalesce(p_order ->> 'customer_name', ''));
  total numeric := round(coalesce((p_order ->> 'total')::numeric, 0), 2);
  holder uuid := coalesce(nullif(p_order ->> 'held_by', '')::uuid, me);
  today date := (now() at time zone 'Asia/Kolkata')::date;
  existing public.merch_online_orders%rowtype;
  order_lines jsonb;
  sale uuid;
  oid uuid;
  short boolean;
  ref text;
begin
  if not public.merch_approver(p_ws) then raise exception 'Only an admin or someone with the Merch role can add orders.'; end if;
  if ext_id is null then raise exception 'Reload and try again.'; end if;
  if pay is null or pay not in ('paid', 'unpaid', 'giveaway') then raise exception 'Say whether it’s paid, not paid yet or a giveaway.'; end if;
  if who = '' then raise exception 'Add the customer’s name.'; end if;
  if pay = 'paid' and method not in ('cash', 'upi', 'card') then raise exception 'Pick how they paid.'; end if;
  if pay = 'giveaway' then total := 0;
  elsif total <= 0 then raise exception 'Add the amount, or make it a giveaway.'; end if;

  perform pg_advisory_xact_lock(hashtext('merch_online_order:' || p_ws::text || ':' || ext_id));
  select * into existing from public.merch_online_orders where workspace_id = p_ws and website_order_id = ext_id;
  if existing.id is not null then
    return jsonb_build_object('order_id', existing.id, 'created', false, 'stock_short', existing.stock_short);
  end if;

  if jsonb_typeof(p_order -> 'lines') is distinct from 'array' or jsonb_array_length(p_order -> 'lines') = 0 then
    raise exception 'Add what they’re getting.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_order -> 'lines') l where coalesce((l ->> 'qty')::integer, 0) not between 1 and 1000) then
    raise exception 'Every item needs a quantity.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_order -> 'lines') l
              where not exists (select 1 from public.merch_variants v join public.merch_items i on i.id = v.item_id
                                 where v.id = (l ->> 'variant_id')::uuid and v.workspace_id = p_ws and v.archived_at is null and i.archived_at is null)) then
    raise exception 'Some of those items are no longer there. Reload and try again.';
  end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = holder) then holder := me; end if;

  select jsonb_agg(jsonb_build_object('variant_id', v.id, 'item', i.name, 'label', v.label, 'qty', w.qty,
                                      'price', case when pay = 'giveaway' then 0 else coalesce(v.price, i.price, 0) end)
                   order by i.position, i.name, v.position)
    into order_lines
    from (select (l ->> 'variant_id')::uuid as variant_id, sum((l ->> 'qty')::integer)::integer as qty
            from jsonb_array_elements(p_order -> 'lines') l group by 1) w
    join public.merch_variants v on v.id = w.variant_id
    join public.merch_items i on i.id = v.item_id;

  select coalesce(bool_or((l ->> 'qty')::integer > coalesce(s.available, 0)), false) into short
    from jsonb_array_elements(order_lines) l
    left join public.merch_online_stock(p_ws) s on s.variant_id = (l ->> 'variant_id')::uuid;

  ref := left(ext_id, 8);
  if pay <> 'giveaway' then
    insert into public.merch_sales (workspace_id, show_id, date, mode, status, cash_amount, upi_amount, card_amount, held_by, notes, created_by)
    values (p_ws, null, today, 'order', case when pay = 'paid' then 'pending' else 'unpaid' end,
            case when pay = 'paid' and method = 'cash' then total else 0 end,
            case when pay = 'paid' and method = 'upi' then total else 0 end,
            case when pay = 'paid' and method = 'card' then total else 0 end,
            case when pay = 'paid' then holder end, left('Order ' || ref || ' · ' || who, 2000), me)
    returning id into sale;
    if pay = 'paid' then perform public.add_order_proofs(p_ws, sale, method, p_order -> 'proofs'); end if;
  end if;

  insert into public.merch_online_orders (workspace_id, website_order_id, source, payment, created_by, sale_id, status, customer_name,
                                          email, phone, address, city, state, pincode, lines, total, paid_at, stock_short)
  values (p_ws, ext_id, 'offline', pay, me, sale, 'paid', left(who, 200),
          left(nullif(btrim(p_order ->> 'email'), ''), 320), left(nullif(btrim(p_order ->> 'phone'), ''), 40),
          left(nullif(btrim(p_order ->> 'address'), ''), 1000), left(nullif(btrim(p_order ->> 'city'), ''), 120),
          left(nullif(btrim(p_order ->> 'state'), ''), 120), left(nullif(btrim(p_order ->> 'pincode'), ''), 20),
          order_lines, total, case when pay = 'paid' then now() end, short)
  returning id into oid;

  -- The price goes on once it's paid, so takings never count money that hasn't come in.
  insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, unit_price, sale_id, order_id, note, date, created_by)
  select p_ws, (l ->> 'variant_id')::uuid, -((l ->> 'qty')::integer), case when pay = 'giveaway' then 'giveaway' else 'sale' end,
         case when pay = 'paid' then (l ->> 'price')::numeric end, sale, oid, left('Order ' || ref || ' · ' || who, 500), today, me
    from jsonb_array_elements(order_lines) l;

  return jsonb_build_object('order_id', oid, 'created', true, 'stock_short', short);
end $$;
revoke all on function public.record_offline_order(uuid, jsonb) from public, anon;
grant execute on function public.record_offline_order(uuid, jsonb) to authenticated;

-- ---- The money came in ---------------------------------------------------------------------------------------------------
create or replace function public.pay_offline_order(p_order uuid, p_method text, p_holder uuid default null, p_proofs jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.merch_online_orders%rowtype;
  holder uuid := coalesce(p_holder, auth.uid());
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders are already paid.'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled.'; end if;
  if o.payment <> 'unpaid' then raise exception 'This order is already sorted. Reload to see it.'; end if;
  if p_method is null or p_method not in ('cash', 'upi', 'card') then raise exception 'Pick how they paid.'; end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = o.workspace_id and m.user_id = holder) then holder := auth.uid(); end if;

  update public.merch_sales
     set status = 'pending', held_by = holder, date = (now() at time zone 'Asia/Kolkata')::date,
         cash_amount = case when p_method = 'cash' then o.total else 0 end,
         upi_amount = case when p_method = 'upi' then o.total else 0 end,
         card_amount = case when p_method = 'card' then o.total else 0 end
   where id = o.sale_id and status = 'unpaid';
  if not found then raise exception 'This order’s sale is missing. Cancel it and add it again.'; end if;
  perform public.add_order_proofs(o.workspace_id, o.sale_id, p_method, p_proofs);
  update public.merch_stock_moves m set unit_price = (l ->> 'price')::numeric
    from jsonb_array_elements(o.lines) l
   where m.order_id = o.id and m.reason = 'sale' and m.variant_id = (l ->> 'variant_id')::uuid;
  update public.merch_online_orders set payment = 'paid', paid_at = now(), updated_at = now() where id = o.id;
end $$;
revoke all on function public.pay_offline_order(uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.pay_offline_order(uuid, text, uuid, jsonb) to authenticated;

-- ---- Fixing the name, contact or address ----------------------------------------------------------------------------------
create or replace function public.update_offline_order(p_order uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.merch_online_orders%rowtype;
  who text := btrim(coalesce(p_details ->> 'customer_name', ''));
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders are changed on the website.'; end if;
  if o.status <> 'paid' then raise exception 'Only orders that haven’t shipped can be changed.'; end if;
  if who = '' then raise exception 'Add the customer’s name.'; end if;
  update public.merch_online_orders
     set customer_name = left(who, 200), email = left(nullif(btrim(p_details ->> 'email'), ''), 320),
         phone = left(nullif(btrim(p_details ->> 'phone'), ''), 40), address = left(nullif(btrim(p_details ->> 'address'), ''), 1000),
         city = left(nullif(btrim(p_details ->> 'city'), ''), 120), state = left(nullif(btrim(p_details ->> 'state'), ''), 120),
         pincode = left(nullif(btrim(p_details ->> 'pincode'), ''), 20), updated_at = now()
   where id = o.id;
end $$;
revoke all on function public.update_offline_order(uuid, jsonb) from public, anon;
grant execute on function public.update_offline_order(uuid, jsonb) to authenticated;

-- ---- Shipping and cancelling -----------------------------------------------------------------------------------------------
-- changed is false when someone else got there first, so the customer is only emailed once.
create or replace function public.set_offline_order_status(p_order uuid, p_status text, p_tracking text default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  refund boolean := false;
begin
  if p_status is null or p_status not in ('shipped', 'cancelled') then raise exception 'Unknown order status.'; end if;
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders ship and cancel through the website.'; end if;
  if o.status = 'cancelled' or o.status = p_status then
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
    -- The money's already in Finance: the units come back, the refund is taken off in Finance by hand.
    insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, order_id, note, date, created_by)
    select o.workspace_id, m.variant_id, -m.qty, 'return', o.id, left('Order ' || left(o.website_order_id, 8) || ' cancelled', 500),
           (now() at time zone 'Asia/Kolkata')::date, auth.uid()
      from public.merch_stock_moves m where m.sale_id = s.id and m.reason = 'sale';
    refund := true;
  elsif s.id is not null then
    -- Not approved yet: the sale and its stock moves go, as if it never happened.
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
revoke all on function public.set_offline_order_status(uuid, text, text, text) from public, anon;
grant execute on function public.set_offline_order_status(uuid, text, text, text) to authenticated;

-- ---- Deleting a sale by hand: not for orders --------------------------------------------------------------------------------
create or replace function public.delete_merch_sale(p_sale uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.merch_sales%rowtype;
  k public.merch_kits%rowtype;
  taken numeric;
  cut numeric;
  ft_amount numeric;
  split timestamptz;
begin
  select * into s from public.merch_sales where id = p_sale for update;
  if s.id is null then raise exception 'That sale is already gone.'; end if;
  if s.mode in ('online', 'order') then raise exception 'This belongs to an order. Cancel it from Orders instead.'; end if;
  if s.kit_id is not null then select * into k from public.merch_kits where id = s.kit_id for update; end if;

  if not public.merch_approver(s.workspace_id) then
    if s.status <> 'pending' or s.created_by is distinct from auth.uid() or (k.id is not null and k.status <> 'open') then
      raise exception 'Only an admin or someone with the Merch role can delete this sale.';
    end if;
  end if;

  select split_at into split from public.shows where id = coalesce(s.show_id, k.show_id);
  if split is not null and (s.status = 'approved' or k.status = 'approved') then
    raise exception 'This show’s money has already been split. Undo the split before deleting its sales.';
  end if;

  taken := s.cash_amount + s.upi_amount + s.card_amount;

  if k.id is not null and k.status <> 'open' then
    update public.merch_kits set
      cash_in = greatest(coalesce(cash_in, 0) - s.cash_amount, 0),
      upi_in = greatest(coalesce(upi_in, 0) - s.upi_amount, 0),
      card_in = greatest(coalesce(card_in, 0) - s.card_amount, 0)
    where id = k.id;
  end if;

  if s.finance_transaction_id is not null then
    cut := case when s.kit_id is null then coalesce(s.approved_amount, taken) else taken end;
    select amount into ft_amount from public.finance_transactions where id = s.finance_transaction_id for update;
    if ft_amount is not null then
      if ft_amount - cut <= 0.004 then
        delete from public.finance_transactions where id = s.finance_transaction_id;
      else
        update public.finance_transactions set amount = round(ft_amount - cut, 2) where id = s.finance_transaction_id;
      end if;
    end if;
    if k.id is not null then
      update public.merch_kits set approved_amount = greatest(coalesce(approved_amount, 0) - cut, 0) where id = k.id;
    end if;
  end if;

  delete from public.merch_sales where id = s.id;
end;
$$;
revoke all on function public.delete_merch_sale(uuid) from public, anon;
grant execute on function public.delete_merch_sale(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
