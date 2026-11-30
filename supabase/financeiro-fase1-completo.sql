-- =============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (ARQUIVO COMPLETO)
-- Gerado por concatenação, sem alteração de SQL.
-- Ordem: 01_core, 02_views, 03_sales, 04_storage
-- NÃO aplicar automaticamente. Revise antes de rodar no Supabase.
-- =============================================================================

-- >>> BEGIN: supabase/migrations/20261127_01_financeiro_core.sql

-- ============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (core)
-- Idempotente. NÃO aplicar automaticamente. Revise antes de rodar no Supabase.
--
-- Ordem de aplicação:
--   1) 20261127_01_financeiro_core.sql
--   2) 20261127_02_financeiro_views.sql
--   3) 20261127_03_financeiro_sales.sql
--   4) 20261127_04_financeiro_storage.sql
--
-- Escopo: tabelas, funções auxiliares, constraints, triggers de auditoria,
-- seeds de contas/categorias e RLS. Views ficam no arquivo 02.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 0) profiles.role: garante que aceita financeiro e as diretorias existentes.
--    Só altera se a constraint existente estiver faltando alguma role.
--    Preserva roles extras já existentes no banco.
-- ----------------------------------------------------------------------------
do $role_check$
declare
  v_name text;
  v_def text;
  v_existing text[];
  v_needed text[] := array[
    'vendedor','presidencia','produtos','financeiro','esportes',
    'eventos','social','marketing','secretaria','patrocinios'
  ];
  v_all text[];
  v_sql text;
begin
  select c.conname, pg_get_constraintdef(c.oid)
    into v_name, v_def
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'profiles'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%role%'
    and (
      pg_get_constraintdef(c.oid) ilike '%vendedor%'
      or pg_get_constraintdef(c.oid) ilike '%presidencia%'
    )
  limit 1;

  if v_name is null then
    raise notice 'profiles.role: constraint de role não encontrada; nenhuma alteração aplicada.';
  else
    select array_agg(distinct m[1])
      into v_existing
    from regexp_matches(v_def, '''([a-zA-Z0-9_]+)''', 'g') as m;

    if coalesce(v_existing, array[]::text[]) @> v_needed then
      raise notice 'profiles.role: já aceita financeiro e todas as roles conhecidas; nenhuma alteração aplicada.';
    else
      v_all := array(
        select distinct unnest(coalesce(v_existing, array[]::text[]) || v_needed)
        order by 1
      );

      execute format('alter table public.profiles drop constraint %I', v_name);

      if v_name <> 'profiles_role_check' and exists (
        select 1
        from pg_constraint c
        join pg_class t on t.oid = c.conrelid
        join pg_namespace n on n.oid = t.relnamespace
        where n.nspname = 'public'
          and t.relname = 'profiles'
          and c.conname = 'profiles_role_check'
      ) then
        execute 'alter table public.profiles drop constraint profiles_role_check';
      end if;

      v_sql := 'alter table public.profiles add constraint profiles_role_check check (role in (' ||
        array_to_string(array(select quote_literal(r) from unnest(v_all) as r), ', ') ||
        '))';
      execute v_sql;

      raise notice 'profiles.role: constraint atualizada com as roles: %', array_to_string(v_all, ', ');
    end if;
  end if;
end
$role_check$;

-- ----------------------------------------------------------------------------
-- 1) Tabelas
-- ----------------------------------------------------------------------------

create table if not exists public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  kind text not null check (kind in ('RECEITA', 'DESPESA', 'TRANSFERENCIA')),
  parent_id uuid references public.finance_categories(id) on delete set null,
  color text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  kind text not null check (kind in ('CAIXA', 'BANCO', 'PIX', 'CARTAO', 'RESERVA')),
  opening_balance numeric(14,2) not null default 0,
  opening_date date not null default current_date,
  active boolean not null default true,
  notes text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'PLANEJADO' check (status in ('PLANEJADO', 'ATIVO', 'ENCERRADO')),
  expected_revenue numeric(14,2) not null default 0 check (expected_revenue >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_events_period_check check (ends_at is null or starts_at is null or ends_at >= starts_at)
);

create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('RECEITA', 'DESPESA', 'TRANSFERENCIA')),
  status text not null default 'PREVISTO' check (status in ('PREVISTO', 'CONFIRMADO', 'CANCELADO')),
  amount numeric(14,2) not null check (amount > 0),
  entry_date date not null default current_date,
  competence_date date,
  due_date date,
  paid_at timestamptz,
  account_id uuid references public.finance_accounts(id) on delete restrict,
  destination_account_id uuid references public.finance_accounts(id) on delete restrict,
  category_id uuid references public.finance_categories(id) on delete restrict,
  event_id uuid references public.finance_events(id) on delete set null,
  sale_id uuid unique references public.sales(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  payment_method text check (payment_method in ('PIX', 'DINHEIRO', 'CARTAO', 'TRANSFERENCIA', 'BOLETO', 'OUTRO')),
  description text not null,
  counterparty text,
  document_number text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_by_name text,
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  canceled_by uuid references public.profiles(id) on delete set null,
  canceled_at timestamptz,
  cancel_reason text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_entries_transfer_check check (
    kind <> 'TRANSFERENCIA'
    or (destination_account_id is not null and destination_account_id <> account_id)
  ),
  constraint finance_entries_transfer_destination_check check (
    kind = 'TRANSFERENCIA' or destination_account_id is null
  ),
  constraint finance_entries_confirmed_account_check check (
    status <> 'CONFIRMADO' or account_id is not null
  ),
  constraint finance_entries_canceled_reason_check check (
    status <> 'CANCELADO' or cancel_reason is not null
  ),
  constraint finance_entries_category_check check (
    kind = 'TRANSFERENCIA' or category_id is not null
  ),
  constraint finance_entries_sale_kind_check check (
    sale_id is null or kind = 'RECEITA'
  )
);

create table if not exists public.finance_entry_attachments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.finance_entries(id) on delete cascade,
  storage_path text not null unique,
  file_name text,
  mime_type text check (
    mime_type is null
    or mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
  ),
  size_bytes bigint check (size_bytes is null or (size_bytes > 0 and size_bytes <= 10485760)),
  uploaded_by uuid references public.profiles(id) on delete set null,
  uploaded_by_name text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.finance_closings (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.finance_accounts(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  opening_balance numeric(14,2),
  total_in numeric(14,2),
  total_out numeric(14,2),
  expected_balance numeric(14,2),
  counted_balance numeric(14,2),
  difference numeric(14,2) generated always as (counted_balance - expected_balance) stored,
  status text not null default 'ABERTO' check (status in ('ABERTO', 'FECHADO', 'REABERTO')),
  notes text,
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz,
  reopened_by uuid references public.profiles(id) on delete set null,
  reopened_at timestamptz,
  reopen_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_closings_period_check check (period_end >= period_start),
  constraint finance_closings_closed_check check (
    status <> 'FECHADO' or closed_at is not null
  ),
  constraint finance_closings_reopened_check check (
    status <> 'REABERTO' or reopen_reason is not null
  )
);

create table if not exists public.finance_audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  actor_id uuid,
  actor_name text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2) Índices
-- ----------------------------------------------------------------------------

create index if not exists finance_entries_status_date_idx
  on public.finance_entries (status, entry_date);

create index if not exists finance_entries_account_date_idx
  on public.finance_entries (account_id, entry_date);

create index if not exists finance_entries_destination_idx
  on public.finance_entries (destination_account_id)
  where destination_account_id is not null;

create index if not exists finance_entries_category_idx
  on public.finance_entries (category_id, competence_date);

create index if not exists finance_entries_event_idx
  on public.finance_entries (event_id)
  where event_id is not null;

create index if not exists finance_entries_due_idx
  on public.finance_entries (due_date)
  where status = 'PREVISTO';

create index if not exists finance_entry_attachments_entry_idx
  on public.finance_entry_attachments (entry_id)
  where deleted_at is null;

create index if not exists finance_closings_account_period_idx
  on public.finance_closings (account_id, period_start, period_end);

create unique index if not exists finance_closings_one_open_per_account_idx
  on public.finance_closings (account_id)
  where status in ('ABERTO', 'REABERTO');

create index if not exists finance_audit_log_record_idx
  on public.finance_audit_log (table_name, record_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3) Funções auxiliares de permissão
-- ----------------------------------------------------------------------------

create or replace function public.is_financeiro()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select p.role in ('presidencia', 'financeiro')
      from public.profiles p
      where p.id = auth.uid()
    ),
    false
  );
$$;

create or replace function public.is_presidencia()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select p.role = 'presidencia'
      from public.profiles p
      where p.id = auth.uid()
    ),
    false
  );
$$;

revoke all on function public.is_financeiro() from public;
revoke all on function public.is_presidencia() from public;
grant execute on function public.is_financeiro() to authenticated;
grant execute on function public.is_presidencia() to authenticated;

-- ----------------------------------------------------------------------------
-- 4) Totais de fechamento (usado pelo trigger e pela UI/E2E)
-- ----------------------------------------------------------------------------

create or replace function public.finance_closing_totals(
  p_account_id uuid,
  p_start date,
  p_end date
)
returns table (
  opening_balance numeric(14,2),
  total_in numeric(14,2),
  total_out numeric(14,2),
  expected_balance numeric(14,2)
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with acc as (
    select case
             when a.opening_date <= p_start then a.opening_balance
             else 0
           end as opening_balance
    from public.finance_accounts a
    where a.id = p_account_id
  ),
  before as (
    select coalesce(sum(delta), 0) as delta
    from (
      select case kind
               when 'RECEITA' then amount
               when 'DESPESA' then -amount
               else -amount
             end as delta
      from public.finance_entries
      where status = 'CONFIRMADO'
        and account_id = p_account_id
        and entry_date < p_start
      union all
      select amount
      from public.finance_entries
      where status = 'CONFIRMADO'
        and kind = 'TRANSFERENCIA'
        and destination_account_id = p_account_id
        and entry_date < p_start
    ) b
  ),
  period as (
    select
      coalesce(sum(delta) filter (where delta > 0), 0) as total_in,
      coalesce(-(sum(delta) filter (where delta < 0)), 0) as total_out
    from (
      select case kind
               when 'RECEITA' then amount
               when 'DESPESA' then -amount
               else -amount
             end as delta
      from public.finance_entries
      where status = 'CONFIRMADO'
        and account_id = p_account_id
        and entry_date between p_start and p_end
      union all
      select amount
      from public.finance_entries
      where status = 'CONFIRMADO'
        and kind = 'TRANSFERENCIA'
        and destination_account_id = p_account_id
        and entry_date between p_start and p_end
    ) p
  )
  select
    coalesce(acc.opening_balance, 0) + coalesce(before.delta, 0) as opening_balance,
    coalesce(period.total_in, 0) as total_in,
    coalesce(period.total_out, 0) as total_out,
    coalesce(acc.opening_balance, 0) + coalesce(before.delta, 0)
      + coalesce(period.total_in, 0) - coalesce(period.total_out, 0) as expected_balance
  from acc
  cross join before
  cross join period;
$$;

revoke all on function public.finance_closing_totals(uuid, date, date) from public;
grant execute on function public.finance_closing_totals(uuid, date, date) to authenticated;

-- ----------------------------------------------------------------------------
-- 5) Trigger updated_at
-- ----------------------------------------------------------------------------

create or replace function public.finance_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_finance_categories_updated_at on public.finance_categories;
create trigger trg_finance_categories_updated_at
before update on public.finance_categories
for each row execute function public.finance_set_updated_at();

drop trigger if exists trg_finance_accounts_updated_at on public.finance_accounts;
create trigger trg_finance_accounts_updated_at
before update on public.finance_accounts
for each row execute function public.finance_set_updated_at();

drop trigger if exists trg_finance_events_updated_at on public.finance_events;
create trigger trg_finance_events_updated_at
before update on public.finance_events
for each row execute function public.finance_set_updated_at();

drop trigger if exists trg_finance_entries_updated_at on public.finance_entries;
create trigger trg_finance_entries_updated_at
before update on public.finance_entries
for each row execute function public.finance_set_updated_at();

drop trigger if exists trg_finance_closings_updated_at on public.finance_closings;
create trigger trg_finance_closings_updated_at
before update on public.finance_closings
for each row execute function public.finance_set_updated_at();

-- ----------------------------------------------------------------------------
-- 6) Regras de lançamento (defaults, bloqueios e período fechado)
-- ----------------------------------------------------------------------------

create or replace function public.finance_entries_before()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_creator_name text;
begin
  if tg_op = 'INSERT' then
    new.entry_date := coalesce(new.entry_date, current_date);
    new.competence_date := coalesce(new.competence_date, new.entry_date);
    new.created_by := coalesce(new.created_by, auth.uid());

    if new.created_by_name is null and new.created_by is not null then
      select p.name into v_creator_name
      from public.profiles p
      where p.id = new.created_by;
      new.created_by_name := v_creator_name;
    end if;
  else
    new.entry_date := coalesce(new.entry_date, old.entry_date, current_date);
    new.competence_date := coalesce(new.competence_date, new.entry_date, old.competence_date);
  end if;

  if new.status = 'CONFIRMADO' then
    new.paid_at := coalesce(new.paid_at, now());
    new.confirmed_at := coalesce(new.confirmed_at, now());
    new.confirmed_by := coalesce(new.confirmed_by, auth.uid());
  elsif new.status = 'CANCELADO' then
    new.canceled_at := coalesce(new.canceled_at, now());
    new.canceled_by := coalesce(new.canceled_by, auth.uid());
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'CANCELADO' and new.status <> 'CANCELADO' then
      raise exception 'Lançamento cancelado não pode ser reativado.';
    end if;

    if old.status = 'CONFIRMADO' and new.status not in ('CONFIRMADO', 'CANCELADO') then
      raise exception 'Lançamento confirmado só pode ser cancelado.';
    end if;

    if old.status = 'CONFIRMADO' and (
      new.amount is distinct from old.amount
      or new.kind is distinct from old.kind
      or new.account_id is distinct from old.account_id
      or new.destination_account_id is distinct from old.destination_account_id
      or new.category_id is distinct from old.category_id
      or new.entry_date is distinct from old.entry_date
      or new.competence_date is distinct from old.competence_date
      or new.due_date is distinct from old.due_date
      or new.paid_at is distinct from old.paid_at
      or new.sale_id is distinct from old.sale_id
      or new.payment_method is distinct from old.payment_method
      or new.event_id is distinct from old.event_id
      or new.supplier_id is distinct from old.supplier_id
    ) then
      raise exception 'Lançamento confirmado não pode ter valor/conta/data alterados; cancele e recrie.';
    end if;
  end if;

  if new.account_id is not null and exists (
    select 1
    from public.finance_closings c
    where c.account_id = new.account_id
      and c.status = 'FECHADO'
      and new.entry_date between c.period_start and c.period_end
  ) then
    raise exception 'Período fechado para a conta %; reabra o fechamento antes de lançar.', new.account_id;
  end if;

  if new.kind = 'TRANSFERENCIA'
     and new.destination_account_id is not null
     and exists (
       select 1
       from public.finance_closings c
       where c.account_id = new.destination_account_id
         and c.status = 'FECHADO'
         and new.entry_date between c.period_start and c.period_end
     ) then
    raise exception 'Período fechado para a conta de destino %; reabra o fechamento antes de transferir.', new.destination_account_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_finance_entries_before on public.finance_entries;
create trigger trg_finance_entries_before
before insert or update on public.finance_entries
for each row execute function public.finance_entries_before();

create or replace function public.finance_entries_before_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.status = 'CONFIRMADO' then
    raise exception 'Lançamento confirmado não pode ser excluído; cancele com motivo.';
  end if;

  if old.account_id is not null and exists (
    select 1
    from public.finance_closings c
    where c.account_id = old.account_id
      and c.status = 'FECHADO'
      and old.entry_date between c.period_start and c.period_end
  ) then
    raise exception 'Período fechado para a conta %; reabra o fechamento antes de excluir.', old.account_id;
  end if;

  if old.kind = 'TRANSFERENCIA'
     and old.destination_account_id is not null
     and exists (
       select 1
       from public.finance_closings c
       where c.account_id = old.destination_account_id
         and c.status = 'FECHADO'
         and old.entry_date between c.period_start and c.period_end
     ) then
    raise exception 'Período fechado para a conta de destino %; reabra o fechamento antes de excluir.', old.destination_account_id;
  end if;

  return old;
end;
$$;

drop trigger if exists trg_finance_entries_before_delete on public.finance_entries;
create trigger trg_finance_entries_before_delete
before delete on public.finance_entries
for each row execute function public.finance_entries_before_delete();

-- ----------------------------------------------------------------------------
-- 7) Regras de fechamento (cálculo e reabertura só presidência)
-- ----------------------------------------------------------------------------

create or replace function public.finance_closings_before()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_tot record;
begin
  if new.period_end < new.period_start then
    raise exception 'period_end não pode ser menor que period_start.';
  end if;

  if new.status = 'REABERTO' then
    if auth.uid() is not null and not public.is_presidencia() then
      raise exception 'Somente a presidência pode reabrir um fechamento.';
    end if;

    new.reopen_reason := nullif(trim(coalesce(new.reopen_reason, '')), '');
    if new.reopen_reason is null then
      raise exception 'Informe o motivo da reabertura.';
    end if;

    new.reopened_at := coalesce(new.reopened_at, now());
    new.reopened_by := coalesce(new.reopened_by, auth.uid());
  end if;

  if new.status = 'FECHADO' then
    new.closed_at := coalesce(new.closed_at, now());
    new.closed_by := coalesce(new.closed_by, auth.uid());
  end if;

  if tg_op = 'INSERT'
     or (new.status = 'FECHADO' and old.status is distinct from 'FECHADO') then
    select *
      into v_tot
    from public.finance_closing_totals(new.account_id, new.period_start, new.period_end);

    if not found then
      raise exception 'Conta % não encontrada para o fechamento.', new.account_id;
    end if;

    new.opening_balance := coalesce(new.opening_balance, v_tot.opening_balance);
    new.total_in := v_tot.total_in;
    new.total_out := v_tot.total_out;
  end if;

  new.expected_balance :=
    coalesce(new.opening_balance, 0)
    + coalesce(new.total_in, 0)
    - coalesce(new.total_out, 0);

  return new;
end;
$$;

drop trigger if exists trg_finance_closings_before on public.finance_closings;
create trigger trg_finance_closings_before
before insert or update on public.finance_closings
for each row execute function public.finance_closings_before();

-- ----------------------------------------------------------------------------
-- 8) Auditoria
-- ----------------------------------------------------------------------------

create or replace function public.finance_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_name text;
  v_row jsonb;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_before := to_jsonb(old);
  elsif tg_op = 'UPDATE' then
    v_row := to_jsonb(new);
    v_before := to_jsonb(old);
    v_after := to_jsonb(new);
  else
    v_row := to_jsonb(new);
    v_after := to_jsonb(new);
  end if;

  v_id := nullif(v_row ->> 'id', '')::uuid;

  select p.name into v_actor_name
  from public.profiles p
  where p.id = v_actor;

  insert into public.finance_audit_log (
    table_name, record_id, action, actor_id, actor_name, before_data, after_data
  ) values (
    tg_table_name, v_id, tg_op, v_actor, v_actor_name, v_before, v_after
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_finance_categories_audit on public.finance_categories;
create trigger trg_finance_categories_audit
after insert or update or delete on public.finance_categories
for each row execute function public.finance_audit_trigger();

drop trigger if exists trg_finance_accounts_audit on public.finance_accounts;
create trigger trg_finance_accounts_audit
after insert or update or delete on public.finance_accounts
for each row execute function public.finance_audit_trigger();

drop trigger if exists trg_finance_events_audit on public.finance_events;
create trigger trg_finance_events_audit
after insert or update or delete on public.finance_events
for each row execute function public.finance_audit_trigger();

drop trigger if exists trg_finance_entries_audit on public.finance_entries;
create trigger trg_finance_entries_audit
after insert or update or delete on public.finance_entries
for each row execute function public.finance_audit_trigger();

drop trigger if exists trg_finance_closings_audit on public.finance_closings;
create trigger trg_finance_closings_audit
after insert or update or delete on public.finance_closings
for each row execute function public.finance_audit_trigger();

-- ----------------------------------------------------------------------------
-- 9) Seeds mínimos (idempotentes)
-- ----------------------------------------------------------------------------

insert into public.finance_accounts (name, slug, kind, opening_balance, opening_date, sort_order)
values
  ('Caixa físico', 'caixa-fisico', 'CAIXA', 0, current_date, 10),
  ('PIX', 'pix', 'PIX', 0, current_date, 20),
  ('Maquininha', 'maquininha', 'CARTAO', 0, current_date, 30)
on conflict (slug) do nothing;

insert into public.finance_categories (name, slug, kind, sort_order)
values
  ('Vendas PDV', 'vendas-pdv', 'RECEITA', 10),
  ('Patrocínio', 'patrocinio', 'RECEITA', 20),
  ('Rifas e ações', 'rifas-acoes', 'RECEITA', 30),
  ('Repasses', 'repasses', 'RECEITA', 40),
  ('Outras receitas', 'outras-receitas', 'RECEITA', 90),
  ('Uniformes', 'uniformes', 'DESPESA', 10),
  ('Arbitragem', 'arbitragem', 'DESPESA', 20),
  ('Transporte', 'transporte', 'DESPESA', 30),
  ('Inscrições', 'inscricoes', 'DESPESA', 40),
  ('Eventos', 'eventos', 'DESPESA', 50),
  ('Materiais', 'materiais', 'DESPESA', 60),
  ('Marketing', 'marketing', 'DESPESA', 70),
  ('Taxas e impostos', 'taxas-impostos', 'DESPESA', 80),
  ('Outras despesas', 'outras-despesas', 'DESPESA', 90),
  ('Transferência entre contas', 'transferencia-contas', 'TRANSFERENCIA', 10)
on conflict (slug) do nothing;

-- ----------------------------------------------------------------------------
-- 10) RLS
-- ----------------------------------------------------------------------------

alter table public.finance_categories enable row level security;
alter table public.finance_accounts enable row level security;
alter table public.finance_events enable row level security;
alter table public.finance_entries enable row level security;
alter table public.finance_entry_attachments enable row level security;
alter table public.finance_closings enable row level security;
alter table public.finance_audit_log enable row level security;

-- categories
drop policy if exists "finance_categories: leitura" on public.finance_categories;
create policy "finance_categories: leitura"
on public.finance_categories for select to authenticated
using (public.is_financeiro());

drop policy if exists "finance_categories: insert" on public.finance_categories;
create policy "finance_categories: insert"
on public.finance_categories for insert to authenticated
with check (public.is_financeiro());

drop policy if exists "finance_categories: update" on public.finance_categories;
create policy "finance_categories: update"
on public.finance_categories for update to authenticated
using (public.is_financeiro())
with check (public.is_financeiro());

drop policy if exists "finance_categories: delete presidencia" on public.finance_categories;
create policy "finance_categories: delete presidencia"
on public.finance_categories for delete to authenticated
using (public.is_presidencia());

-- accounts
drop policy if exists "finance_accounts: leitura" on public.finance_accounts;
create policy "finance_accounts: leitura"
on public.finance_accounts for select to authenticated
using (public.is_financeiro());

drop policy if exists "finance_accounts: insert" on public.finance_accounts;
create policy "finance_accounts: insert"
on public.finance_accounts for insert to authenticated
with check (public.is_financeiro());

drop policy if exists "finance_accounts: update" on public.finance_accounts;
create policy "finance_accounts: update"
on public.finance_accounts for update to authenticated
using (public.is_financeiro())
with check (public.is_financeiro());

drop policy if exists "finance_accounts: delete presidencia" on public.finance_accounts;
create policy "finance_accounts: delete presidencia"
on public.finance_accounts for delete to authenticated
using (public.is_presidencia());

-- events
drop policy if exists "finance_events: leitura" on public.finance_events;
create policy "finance_events: leitura"
on public.finance_events for select to authenticated
using (public.is_financeiro());

drop policy if exists "finance_events: insert" on public.finance_events;
create policy "finance_events: insert"
on public.finance_events for insert to authenticated
with check (public.is_financeiro());

drop policy if exists "finance_events: update" on public.finance_events;
create policy "finance_events: update"
on public.finance_events for update to authenticated
using (public.is_financeiro())
with check (public.is_financeiro());

drop policy if exists "finance_events: delete presidencia" on public.finance_events;
create policy "finance_events: delete presidencia"
on public.finance_events for delete to authenticated
using (public.is_presidencia());

-- entries
drop policy if exists "finance_entries: leitura" on public.finance_entries;
create policy "finance_entries: leitura"
on public.finance_entries for select to authenticated
using (public.is_financeiro());

drop policy if exists "finance_entries: insert" on public.finance_entries;
create policy "finance_entries: insert"
on public.finance_entries for insert to authenticated
with check (public.is_financeiro());

drop policy if exists "finance_entries: update" on public.finance_entries;
create policy "finance_entries: update"
on public.finance_entries for update to authenticated
using (public.is_financeiro())
with check (public.is_financeiro());

drop policy if exists "finance_entries: delete presidencia" on public.finance_entries;
create policy "finance_entries: delete presidencia"
on public.finance_entries for delete to authenticated
using (public.is_presidencia() and status <> 'CONFIRMADO');

-- attachments
drop policy if exists "finance_entry_attachments: leitura" on public.finance_entry_attachments;
create policy "finance_entry_attachments: leitura"
on public.finance_entry_attachments for select to authenticated
using (public.is_financeiro());

drop policy if exists "finance_entry_attachments: insert" on public.finance_entry_attachments;
create policy "finance_entry_attachments: insert"
on public.finance_entry_attachments for insert to authenticated
with check (public.is_financeiro());

drop policy if exists "finance_entry_attachments: update" on public.finance_entry_attachments;
create policy "finance_entry_attachments: update"
on public.finance_entry_attachments for update to authenticated
using (public.is_financeiro())
with check (public.is_financeiro());

drop policy if exists "finance_entry_attachments: delete" on public.finance_entry_attachments;
create policy "finance_entry_attachments: delete"
on public.finance_entry_attachments for delete to authenticated
using (public.is_financeiro());

-- closings
drop policy if exists "finance_closings: leitura" on public.finance_closings;
create policy "finance_closings: leitura"
on public.finance_closings for select to authenticated
using (public.is_financeiro());

drop policy if exists "finance_closings: insert" on public.finance_closings;
create policy "finance_closings: insert"
on public.finance_closings for insert to authenticated
with check (public.is_financeiro());

drop policy if exists "finance_closings: update" on public.finance_closings;
create policy "finance_closings: update"
on public.finance_closings for update to authenticated
using (public.is_financeiro())
with check (public.is_financeiro());

drop policy if exists "finance_closings: delete presidencia" on public.finance_closings;
create policy "finance_closings: delete presidencia"
on public.finance_closings for delete to authenticated
using (public.is_presidencia() and status <> 'FECHADO');

-- audit log (somente leitura; escrita via trigger security definer)
drop policy if exists "finance_audit_log: leitura" on public.finance_audit_log;
create policy "finance_audit_log: leitura"
on public.finance_audit_log for select to authenticated
using (public.is_financeiro());

-- ----------------------------------------------------------------------------
-- 11) Grants explícitos (RLS continua sendo a barreira principal)
-- ----------------------------------------------------------------------------

revoke all on public.finance_categories from anon;
revoke all on public.finance_accounts from anon;
revoke all on public.finance_events from anon;
revoke all on public.finance_entries from anon;
revoke all on public.finance_entry_attachments from anon;
revoke all on public.finance_closings from anon;
revoke all on public.finance_audit_log from anon;

grant select, insert, update, delete on public.finance_categories to authenticated;
grant select, insert, update, delete on public.finance_accounts to authenticated;
grant select, insert, update, delete on public.finance_events to authenticated;
grant select, insert, update, delete on public.finance_entries to authenticated;
grant select, insert, update, delete on public.finance_entry_attachments to authenticated;
grant select, insert, update, delete on public.finance_closings to authenticated;
grant select on public.finance_audit_log to authenticated;

notify pgrst, 'reload schema';

-- <<< END: supabase/migrations/20261127_01_financeiro_core.sql

-- >>> BEGIN: supabase/migrations/20261127_02_financeiro_views.sql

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

-- <<< END: supabase/migrations/20261127_02_financeiro_views.sql

-- >>> BEGIN: supabase/migrations/20261127_03_financeiro_sales.sql

-- ============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (integração com vendas)
-- Aplicar depois de 20261127_01_financeiro_core.sql.
--
-- Trigger AFTER INSERT em public.sales:
--   - cria 1 lançamento de RECEITA CONFIRMADO por venda;
--   - usa sale_id único (idempotente: ON CONFLICT (sale_id) DO NOTHING);
--   - mapeia PIX/DINHEIRO/CARTAO para as contas semeadas;
--   - nunca bloqueia a venda: falhas são registradas como WARNING.
--
-- Vendas antigas NÃO são backfilladas por esta migração. Use o script
-- opcional supabase/optional/20261127_financeiro_backfill_sales.sql após revisar.
-- ============================================================================

create or replace function public.finance_entry_from_sale()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale jsonb := to_jsonb(new);
  v_sale_id uuid := new.id;
  v_amount numeric(14,2);
  v_payment_raw text;
  v_payment text;
  v_account_slug text;
  v_account_id uuid;
  v_category_id uuid;
  v_entry_date date;
  v_created_at timestamptz;
  v_seller_id uuid;
  v_seller_name text;
  v_customer text;
begin
  v_amount := coalesce(nullif(v_sale ->> 'total_amount', '')::numeric, 0);
  if v_amount <= 0 then
    return new;
  end if;

  v_payment_raw := upper(trim(coalesce(v_sale ->> 'payment_method', '')));
  v_payment := case
    when v_payment_raw = 'PIX' then 'PIX'
    when v_payment_raw = 'DINHEIRO' then 'DINHEIRO'
    when v_payment_raw in (
      'CARTAO', 'CARTÃO', 'CARTAO_CREDITO', 'CARTAO_DEBITO',
      'CARTAO DE CREDITO', 'CARTAO DE DEBITO', 'CARTÃO DE CRÉDITO', 'CARTÃO DE DÉBITO'
    ) then 'CARTAO'
    else 'OUTRO'
  end;

  v_account_slug := case v_payment
    when 'PIX' then 'pix'
    when 'DINHEIRO' then 'caixa-fisico'
    when 'CARTAO' then 'maquininha'
    else null
  end;

  if v_account_slug is not null then
    select a.id
      into v_account_id
    from public.finance_accounts a
    where a.slug = v_account_slug
      and a.active
    limit 1;
  end if;

  if v_account_id is null then
    select a.id
      into v_account_id
    from public.finance_accounts a
    where a.active
    order by a.sort_order, a.name
    limit 1;
  end if;

  if v_account_id is null then
    raise warning 'Financeiro: nenhuma conta ativa; venda % não lançada.', v_sale_id;
    return new;
  end if;

  select c.id
    into v_category_id
  from public.finance_categories c
  where c.slug = 'vendas-pdv'
  limit 1;

  if v_category_id is null then
    insert into public.finance_categories (name, slug, kind, sort_order)
    values ('Vendas PDV', 'vendas-pdv', 'RECEITA', 10)
    on conflict (slug) do nothing;

    select c.id
      into v_category_id
    from public.finance_categories c
    where c.slug = 'vendas-pdv'
    limit 1;
  end if;

  v_created_at := coalesce(
    nullif(v_sale ->> 'created_at', '')::timestamptz,
    now()
  );
  v_entry_date := (v_created_at at time zone 'America/Sao_Paulo')::date;

  v_seller_id := nullif(v_sale ->> 'seller_id', '')::uuid;
  v_seller_name := coalesce(nullif(v_sale ->> 'seller_name', ''), 'Venda PDV');
  v_customer := nullif(v_sale ->> 'customer_name', '');

  begin
    insert into public.finance_entries (
      kind,
      status,
      amount,
      entry_date,
      competence_date,
      paid_at,
      account_id,
      category_id,
      sale_id,
      payment_method,
      description,
      counterparty,
      created_by,
      created_by_name,
      confirmed_at,
      idempotency_key,
      notes
    ) values (
      'RECEITA',
      'CONFIRMADO',
      v_amount,
      v_entry_date,
      v_entry_date,
      v_created_at,
      v_account_id,
      v_category_id,
      v_sale_id,
      v_payment,
      'Venda PDV #' || left(v_sale_id::text, 8),
      v_customer,
      v_seller_id,
      v_seller_name,
      v_created_at,
      'sale:' || v_sale_id::text,
      'Gerado automaticamente pela venda PDV'
    )
    on conflict (sale_id) do nothing;
  exception
    when others then
      -- Nunca derruba a venda por causa do financeiro (ex.: período fechado).
      raise warning 'Financeiro: falha ao lançar venda % (%): %', v_sale_id, SQLSTATE, SQLERRM;
  end;

  return new;
end;
$$;

revoke all on function public.finance_entry_from_sale() from public;

drop trigger if exists trg_sales_finance_entry on public.sales;
create trigger trg_sales_finance_entry
after insert on public.sales
for each row execute function public.finance_entry_from_sale();

notify pgrst, 'reload schema';

-- <<< END: supabase/migrations/20261127_03_financeiro_sales.sql

-- >>> BEGIN: supabase/migrations/20261127_04_financeiro_storage.sql

-- ============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (anexos/comprovantes)
-- Aplicar depois de 20261127_01_financeiro_core.sql.
--
-- Bucket privado: finance-receipts
-- Limite: 10 MB por arquivo
-- Tipos: PDF, JPG, PNG, WebP
-- Convenção de path: {entry_id}/{uuid}.{ext}
-- ============================================================================

do $bucket$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets ausente; bucket finance-receipts não criado.';
    return;
  end if;

  insert into storage.buckets (
    id, name, public, file_size_limit, allowed_mime_types
  ) values (
    'finance-receipts',
    'finance-receipts',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  )
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  raise notice 'Bucket finance-receipts garantido (privado, 10 MB, PDF/JPG/PNG/WebP).';
end
$bucket$;

do $policies$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage.objects ausente; policies de storage não criadas.';
    return;
  end if;

  execute $pol$drop policy if exists "finance-receipts: leitura" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: leitura"
    on storage.objects for select to authenticated
    using (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  execute $pol$drop policy if exists "finance-receipts: insert" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: insert"
    on storage.objects for insert to authenticated
    with check (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  execute $pol$drop policy if exists "finance-receipts: update" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: update"
    on storage.objects for update to authenticated
    using (bucket_id = 'finance-receipts' and public.is_financeiro())
    with check (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  execute $pol$drop policy if exists "finance-receipts: delete" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: delete"
    on storage.objects for delete to authenticated
    using (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  raise notice 'Policies do bucket finance-receipts garantidas.';
end
$policies$;

notify pgrst, 'reload schema';

-- <<< END: supabase/migrations/20261127_04_financeiro_storage.sql
