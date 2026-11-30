-- ============================================================================
-- OPCIONAL — Backfill de vendas antigas para finance_entries
-- NÃO é uma migração e NÃO é executado automaticamente.
-- Rode SOMENTE depois de revisar a contagem e com autorização.
--
-- Idempotente: ON CONFLICT (sale_id) DO NOTHING.
-- Requer que 20261127_01..03 já estejam aplicados.
-- ============================================================================

-- 1) Prévia: quantas vendas ainda não têm lançamento financeiro?
select
  count(*) as vendas_sem_lancamento,
  coalesce(sum(s.total_amount), 0) as total_a_lancar
from public.sales s
where not exists (
  select 1
  from public.finance_entries e
  where e.sale_id = s.id
);

-- 2) Backfill (descomente o bloco abaixo após conferir a prévia).
/*
with accounts as (
  select a.id, a.slug
  from public.finance_accounts a
  where a.active
),
fallback_account as (
  select a.id
  from public.finance_accounts a
  where a.active
  order by a.sort_order, a.name
  limit 1
),
category as (
  select c.id
  from public.finance_categories c
  where c.slug = 'vendas-pdv'
  limit 1
),
base as (
  select
    s.*,
    case
      when upper(trim(s.payment_method)) = 'PIX' then 'PIX'
      when upper(trim(s.payment_method)) = 'DINHEIRO' then 'DINHEIRO'
      when upper(trim(s.payment_method)) in (
        'CARTAO', 'CARTÃO', 'CARTAO_CREDITO', 'CARTAO_DEBITO',
        'CARTAO DE CREDITO', 'CARTAO DE DEBITO', 'CARTÃO DE CRÉDITO', 'CARTÃO DE DÉBITO'
      ) then 'CARTAO'
      else 'OUTRO'
    end as payment_norm
  from public.sales s
  where s.total_amount > 0
    and not exists (
      select 1 from public.finance_entries e where e.sale_id = s.id
    )
)
insert into public.finance_entries (
  kind, status, amount, entry_date, competence_date, paid_at,
  account_id, category_id, sale_id, payment_method, description,
  counterparty, created_by, created_by_name, confirmed_at,
  idempotency_key, notes
)
select
  'RECEITA',
  'CONFIRMADO',
  b.total_amount,
  (coalesce(b.created_at, now()) at time zone 'America/Sao_Paulo')::date,
  (coalesce(b.created_at, now()) at time zone 'America/Sao_Paulo')::date,
  coalesce(b.created_at, now()),
  coalesce(
    (select a.id from accounts a where a.slug = case b.payment_norm
      when 'PIX' then 'pix'
      when 'DINHEIRO' then 'caixa-fisico'
      when 'CARTAO' then 'maquininha'
      else null
    end limit 1),
    (select id from fallback_account)
  ),
  (select id from category),
  b.id,
  b.payment_norm,
  'Venda PDV #' || left(b.id::text, 8),
  nullif(b.customer_name, ''),
  b.seller_id,
  coalesce(nullif(b.seller_name, ''), 'Venda PDV'),
  coalesce(b.created_at, now()),
  'sale:' || b.id::text,
  'Backfill manual de venda PDV'
from base b
on conflict (sale_id) do nothing;
*/

notify pgrst, 'reload schema';
