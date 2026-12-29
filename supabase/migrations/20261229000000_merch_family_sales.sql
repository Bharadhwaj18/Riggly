-- Family sales: merch sold to family and friends for what it cost to make.
--
-- merch_sales.sale_type says which kind of sale it was: 'normal' or 'family'. Every sale so far is 'normal'.
-- Giveaways aren't sales: they stay stock moves with the reason 'giveaway', so they never reach Finance.
--
-- No new table, so no new grants: the ones merch_sales already has cover the column.

begin;

alter table public.merch_sales add column if not exists sale_type text not null default 'normal';
alter table public.merch_sales drop constraint if exists merch_sales_sale_type_check;
alter table public.merch_sales add constraint merch_sales_sale_type_check check (sale_type in ('normal', 'family'));

commit;

notify pgrst, 'reload schema';
