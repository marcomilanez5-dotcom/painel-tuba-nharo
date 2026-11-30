-- ============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (views)
-- Aplicar depois de 20261127_01_financeiro_core.sql.
-- Views com security_invoker=true: a RLS das tabelas base continua valendo.
-- ============================================================================

-- Saldo por conta (inclui transferências de entrada e saída).
create or replace view public.finance_account_balances
with (security_invoker = true) as
with movements as (
  select account_id, sum(delta) as delta
  from (
    select
      account_id,
      case kind
        when 'RECEITA' then amount
        when 'DESPESA' then -amount
        else -amount
      end as delta
    from public.finance_entries
    where status = 'CONFIRMADO'
      and account_id is not null
    union all
    select
      destination_account_id as account_id,
      amount as delta
    from public.finance_entries
    where status = 'CONFIRMADO'
      and kind = 'TRANSFERENCIA'
      and destination_account_id is not null
  ) m
  group by account_id
)
select
  a.id as account_id,
  a.name,
  a.slug,
  a.kind,
  a.active,
  a.opening_balance,
  coalesce(m.delta, 0) as movement,
  a.opening_balance + coalesce(m.delta, 0) as balance
from public.finance_accounts a
left join movements m on m.account_id = a.id;

-- Resumo mensal (previsto vs realizado).
create or replace view public.finance_monthly_summary
with (security_invoker = true) as
with base as (
  select
    date_trunc('month', coalesce(competence_date, entry_date))::date as month,
    kind,
    status,
    amount
  from public.finance_entries
  where status in ('PREVISTO', 'CONFIRMADO')
)
select
  month,
  coalesce(sum(amount) filter (where kind = 'RECEITA' and status = 'CONFIRMADO'), 0) as receitas,
  coalesce(sum(amount) filter (where kind = 'DESPESA' and status = 'CONFIRMADO'), 0) as despesas,
  coalesce(sum(amount) filter (where kind = 'RECEITA' and status = 'CONFIRMADO'), 0)
    - coalesce(sum(amount) filter (where kind = 'DESPESA' and status = 'CONFIRMADO'), 0) as resultado,
  coalesce(sum(amount) filter (where kind = 'RECEITA' and status = 'PREVISTO'), 0) as receitas_previstas,
  coalesce(sum(amount) filter (where kind = 'DESPESA' and status = 'PREVISTO'), 0) as despesas_previstas
from base
group by month
order by month desc;

-- Totais por categoria/competência.
create or replace view public.finance_category_totals
with (security_invoker = true) as
select
  date_trunc('month', coalesce(e.competence_date, e.entry_date))::date as month,
  c.id as category_id,
  c.name as category_name,
  c.kind,
  coalesce(sum(e.amount) filter (where e.status = 'CONFIRMADO'), 0) as confirmado,
  coalesce(sum(e.amount) filter (where e.status = 'PREVISTO'), 0) as previsto
from public.finance_entries e
join public.finance_categories c on c.id = e.category_id
where e.status in ('PREVISTO', 'CONFIRMADO')
group by 1, 2, 3, 4;

-- Resultado por evento.
create or replace view public.finance_event_results
with (security_invoker = true) as
select
  ev.id as event_id,
  ev.name,
  ev.status,
  coalesce(sum(e.amount) filter (where e.kind = 'RECEITA' and e.status = 'CONFIRMADO'), 0) as receitas,
  coalesce(sum(e.amount) filter (where e.kind = 'DESPESA' and e.status = 'CONFIRMADO'), 0) as despesas,
  coalesce(
    sum(
      case
        when e.kind = 'RECEITA' then e.amount
        when e.kind = 'DESPESA' then -e.amount
        else 0
      end
    ) filter (where e.status = 'CONFIRMADO'),
    0
  ) as resultado
from public.finance_events ev
left join public.finance_entries e on e.event_id = ev.id
group by ev.id, ev.name, ev.status;

-- Contas a pagar/receber (previstos com vencimento).
create or replace view public.finance_upcoming
with (security_invoker = true) as
select
  e.id,
  e.kind,
  e.status,
  e.amount,
  e.entry_date,
  e.due_date,
  (current_date - e.due_date) as days_overdue,
  e.description,
  e.counterparty,
  e.payment_method,
  e.category_id,
  c.name as category_name,
  e.account_id,
  e.event_id,
  e.supplier_id
from public.finance_entries e
left join public.finance_categories c on c.id = e.category_id
where e.status = 'PREVISTO'
  and e.due_date is not null
order by e.due_date;

grant select on public.finance_account_balances to authenticated;
grant select on public.finance_monthly_summary to authenticated;
grant select on public.finance_category_totals to authenticated;
grant select on public.finance_event_results to authenticated;
grant select on public.finance_upcoming to authenticated;

notify pgrst, 'reload schema';
