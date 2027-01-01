-- ============================================================================
-- 20261231_01_add_sale_cancellation — Cancelamento de vendas
-- Idempotente: colunas e RPC aplicados via SQL Editor em produção
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Colunas de status no sales table (para rastreamento de cancelamento)
-- ----------------------------------------------------------------------------
-- 'ATIVA' = venda normal, 'CANCELADO' = venda cancelada
alter table public.sales add column if not exists status text
  check (status in ('ATIVA', 'CANCELADO')) default 'ATIVA';

alter table public.sales add column if not exists cancel_reason text;

-- Backfill: vendas existentes ficam ATIVA (padrão)
update public.sales set status = 'ATIVA' where status is null;

-- ----------------------------------------------------------------------------
-- 2. Função RPC para cancelar venda (versão aplicada em produção)
-- Reposição transacional de estoque via sale_items -> product_variants,
-- sem updated_at no sales, retornos com 'return' que encerram a função
-- imediatamente em PL/pgSQL
-- ----------------------------------------------------------------------------
create or replace function public.cancel_venda(
  p_sale_id uuid,
  p_cancel_reason text,
  p_canceled_by uuid
)
returns table (
  success boolean,
  sale_id uuid,
  sale_status text,
  finance_status text,
  finance_id uuid,
  message text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale public.sales%rowtype;
  v_finance public.finance_entries%rowtype;
begin

  -- Venda inexistente
  if p_sale_id is null then
    return query select false::boolean as success,
                   null::uuid as sale_id,
                   null::text as sale_status,
                   null::text as finance_status,
                   null::uuid as finance_id,
                   'ID da venda inválido.'::text as message;
    return;
  end if;

  select * into v_sale from public.sales where id = p_sale_id;
  if v_sale is null then
    return query select false::boolean as success,
                   null::uuid as sale_id,
                   null::text as sale_status,
                   null::text as finance_status,
                   null::uuid as finance_id,
                   'Venda não encontrada.'::text as message;
    return;
  end if;

  -- Já cancelada: idempotente, sem efeito colateral
  if v_sale.status = 'CANCELADO' then
    return query select true::boolean as success,
                   v_sale.id as sale_id,
                   'CANCELADO'::text as sale_status,
                   null::text as finance_status,
                   null::uuid as finance_id,
                   'Esta venda já está cancelada.'::text as message;
    return;
  end if;

  -- 1. Atualizar status da venda (CDT: apenas status, sem updated_at)
  update public.sales set status = 'CANCELADO', cancel_reason = p_cancel_reason where id = p_sale_id;

  -- 2. Cancelar lançamento financeiro vinculado (se existir)
  select f.* into v_finance from public.finance_entries f
    where f.sale_id = p_sale_id and f.status = 'CONFIRMADO' limit 1;

  if found then
    update public.finance_entries set status = 'CANCELADO', cancel_reason = p_cancel_reason where id = v_finance.id;
  end if;

  -- 3. Reposição transacional de estoque (sale_items -> product_variants)
  -- Casamento por product_id + size (coalesce 'Único'), somando as
  -- quantidades dos itens da venda; roda na mesma transação da RPC.
  update public.product_variants pv
     set stock_quantity = coalesce(pv.stock_quantity, 0) + si.qty
    from (
      select i.product_id,
             coalesce(i.size, 'Único') as size,
             sum(i.quantity) as qty
        from public.sale_items i
       where i.sale_id = p_sale_id
       group by i.product_id, coalesce(i.size, 'Único')
    ) si
   where pv.product_id = si.product_id
     and coalesce(pv.size, 'Único') = si.size;

  -- 4. Retornar resumo
  return query select true::boolean as success,
                   v_sale.id as sale_id,
                   'CANCELADO'::text as sale_status,
                   case when v_finance.id is not null then 'CANCELADO'::text else null end as finance_status,
                   v_finance.id as finance_id,
                   'Venda cancelada.'::text as message;

end;
$$;

notify pgrst, 'reload schema';

commit;
