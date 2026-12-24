-- Deleting a merch order: for tests, duplicates and mistakes. It goes as if it was never added.
--   * Its stock goes back, and its sale and payment photo records go with it.
--   * Money already approved for it comes out of Finance, the same way deleting a sale works.
--   * A website order has to be cancelled first, so the customer is told and the website agrees.
--   * An order that's already cancelled has its stock back, so only the record goes. If its money was approved, the
--     Finance entry stays: someone may have taken the refund off by hand already.
-- Only owners, admins and the Merch role can do it. Safe to re-run.

begin;

create or replace function public.delete_merch_order(p_order uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  cut numeric;
  ft_amount numeric;
  money_removed boolean := false;
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source = 'website' and o.status <> 'cancelled' then
    raise exception 'Cancel this website order first, so the customer is told. Then you can delete it.';
  end if;

  if o.sale_id is not null then select * into s from public.merch_sales where id = o.sale_id for update; end if;

  if s.id is not null then
    if o.status <> 'cancelled' and s.finance_transaction_id is not null then
      -- One Finance entry can hold several sales, so only this order's part comes off.
      cut := coalesce(s.approved_amount, s.cash_amount + s.upi_amount + s.card_amount + s.online_amount);
      select amount into ft_amount from public.finance_transactions where id = s.finance_transaction_id for update;
      if ft_amount is not null and cut > 0 then
        if ft_amount - cut <= 0.004 then
          delete from public.finance_transactions where id = s.finance_transaction_id;
        else
          update public.finance_transactions set amount = round(ft_amount - cut, 2) where id = s.finance_transaction_id;
        end if;
        money_removed := true;
      end if;
    end if;
    -- Cancelling an approved website order brought its units back with moves that only name the order. They go together
    -- with the sale's own moves, so the stock doesn't change.
    if o.source = 'website' then
      delete from public.merch_stock_moves m
       where m.workspace_id = o.workspace_id and m.reason = 'return' and m.sale_id is null and m.order_id is null
         and m.note = 'Website order ' || left(o.website_order_id, 8) || ' cancelled';
    end if;
    delete from public.merch_sales where id = s.id;
  end if;

  -- Giveaway moves, and the returns from cancelling an approved offline order.
  delete from public.merch_stock_moves where order_id = o.id;
  delete from public.merch_online_orders where id = o.id;
  return jsonb_build_object('money_removed', money_removed);
end $$;
revoke all on function public.delete_merch_order(uuid) from public, anon;
grant execute on function public.delete_merch_order(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
