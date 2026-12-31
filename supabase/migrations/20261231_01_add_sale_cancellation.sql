-- ============================================================================
-- 20261231_01_add_sale_cancellation — Cancelamento de vendas
-- Idempotente: usa IF NOT EXISTS / add column if not exists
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
-- 2. Função RPC para cancelar venda (atômica: reveste estoque + cancela financeiro)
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
  v_item public.sale_items%rowtype;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_stock_atual numeric;
  v_nova_quantidade numeric;
  v_affected integer := 0;
begin
  -- Validations
  if p_sale_id is null then
    return query select false::boolean as success,
                   null::uuid as sale_id,
                   null::text as sale_status,
                   null::text as finance_status,
                   null::uuid as finance_id,
                   'ID da venda inválido.'::text as message;
  end if;

  -- Verificar se venda existe e não está já cancelada (idempotente)
  select * into v_sale
  from public.sales
  where id = p_sale_id;

  if v_sale is null then
    return query select false::boolean as success,
                   null::uuid as sale_id,
                   null::text as sale_status,
                   null::text as finance_status,
                   null::uuid as finance_id,
                   'Venda não encontrada.'::text as message;
  end if;

  if v_sale.status = 'CANCELADO' then
    -- Já cancelada: retornar status atual para UI não fazer duplicated request
    return query select true::boolean as success,
                   v_sale.id as sale_id,
                   v_sale.status as sale_status,
                   null::text as finance_status,
                   null::uuid as finance_id,
                   'Esta venda já está cancelada.'::text as message;
  end if;

  -- 1. Atualizar status da venda
  update public.sales
     set status = 'CANCELADO',
         cancel_reason = p_cancel_reason,
         -- Mantém cancelado por quem e quando (pode vir do app ou do RPC)
         updated_at := now()
   where id = p_sale_id;

  -- 2. Cancelar lançamento financeiro vinculado (se existir)
  -- A trigger finance_entries_before já bloqueia update de CONFIRMADO para não-CANCELADO,
  -- então só atualizamos se houver finance_entry vinculada.
  update public.finance_entries
     set status = 'CANCELADO',
         cancel_reason = p_cancel_reason,
         cancelled_at := now(),
         cancelled_by := p_canceled_by,
         updated_at := now()
   where sale_id = p_sale_id
     and status = 'CONFIRMADO';

  -- 3. Reveter estoque: para cada item da venda, aumentar o stock_quantity do variant
  -- O loop processa cada item sale_items
  for v_item in select * from public.sale_items where sale_id = p_sale_id loop
    -- Obtain product info
    select * into v_product
    from public.products
    where id = v_item.product_id;

    if v_product is null then
      continue; -- produto removido, ignore
    end if;

    -- Obtain variant info (tamanho/estoque)
    select * into v_variant
    from public.product_variants
    where product_id = v_item.product_id
      and size = coalesce(v_item.variant_size, 'Único')
    limit 1;

    if v_variant is null then
      -- Se não tem variante específica, tenta atualizar o produto geral ou cria variante
      update public.products
         set estoque = coalesce(estoque, 0) + v_item.quantidade
       where id = v_item.product_id;
      v_affected := v_affected + 1;
      continue;
    end if;

    v_stock_atual := greatest(coalesce(v_variant.stock_quantity, 0), 0);
    v_nova_quantidade := v_stock_atual + v_item.quantidade;

    update public.product_variants
       set stock_quantity = v_nova_quantidade,
           updated_at := now()
     where id = v_variant.id;

    v_affected := v_affected + 1;
  end loop;

  -- 4. Retornar resumo
  return query select true::boolean as success,
                   v_sale.id as sale_id,
                   v_sale.status as sale_status,
                   case when finance_entries.id is not null then 'CANCELADO'::text else null end as finance_status,
                   finance_entries.id as finance_id,
                   concat('Venda cancelada Estoque restituído: ', v_affected, ' itens')::text as message;

end;
$$;

notify pgrst, 'reload schema';

commit;
