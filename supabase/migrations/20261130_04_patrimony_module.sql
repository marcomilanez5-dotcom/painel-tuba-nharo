-- Módulo de Patrimônio AAAMCTN
-- MIGRAÇÃO PROPOSTA - NÃO APLICAR AUTOMATICAMENTE.
-- Revisar riscos, dependências de role/perfis e compatibilidade antes de executar.

begin;

-- Extensão para UUID (geralmente já habilitada no Supabase)
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers de autorização
-- ---------------------------------------------------------------------------
create or replace function public.is_patrimony_manager()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'patrimonio')
  );
$$;

-- ---------------------------------------------------------------------------
-- Categorias
-- ---------------------------------------------------------------------------
create table if not exists public.patrimony_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint patrimony_categories_name_check check (length(btrim(name)) > 0),
  constraint patrimony_categories_slug_check check (length(btrim(slug)) > 0)
);

create unique index if not exists patrimony_categories_slug_uidx
  on public.patrimony_categories (lower(btrim(slug)));
create index if not exists patrimony_categories_active_idx
  on public.patrimony_categories (active);
create index if not exists patrimony_categories_name_idx
  on public.patrimony_categories (name);

-- ---------------------------------------------------------------------------
-- Sequência/código patrimonial seguro (AAAMCTN-0001)
-- ---------------------------------------------------------------------------
create sequence if not exists public.patrimony_item_code_seq
  as bigint
  increment by 1
  minvalue 1
  start with 1
  owned by none;

create or replace function public.next_patrimony_item_code()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seq bigint;
  v_code text;
begin
  loop
    v_seq := nextval('public.patrimony_item_code_seq');
    v_code := 'AAAMCTN-' || lpad(v_seq::text, 4, '0');
    exit when not exists (
      select 1 from public.patrimony_items i where i.code = v_code
    );
  end loop;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Itens patrimoniais
-- ---------------------------------------------------------------------------
create table if not exists public.patrimony_items (
  id uuid primary key default gen_random_uuid(),
  code text not null default public.next_patrimony_item_code(),
  name text not null,
  category_id uuid references public.patrimony_categories(id) on delete restrict,
  description text,
  control_type text not null,
  quantity_total numeric(12,2) not null default 1,
  quantity_available numeric(12,2) not null default 1,
  location text,
  condition_state text not null default 'BOM',
  estimated_value numeric(12,2),
  acquisition_date date,
  supplier text,
  photo_url text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint patrimony_items_code_check check (length(btrim(code)) > 0),
  constraint patrimony_items_name_check check (length(btrim(name)) > 0),
  constraint patrimony_items_control_type_check check (control_type in ('QUANTIDADE', 'INDIVIDUAL')),
  constraint patrimony_items_condition_state_check check (condition_state in ('BOM', 'ATENCAO', 'MANUTENCAO', 'BAIXADO')),
  constraint patrimony_items_quantity_total_non_negative check (quantity_total >= 0),
  constraint patrimony_items_quantity_available_non_negative check (quantity_available >= 0),
  constraint patrimony_items_quantity_available_lte_total check (quantity_available <= quantity_total),
  constraint patrimony_items_individual_integer_total check (
    control_type <> 'INDIVIDUAL' or quantity_total = trunc(quantity_total)
  ),
  constraint patrimony_items_individual_integer_available check (
    control_type <> 'INDIVIDUAL' or quantity_available = trunc(quantity_available)
  ),
  constraint patrimony_items_estimated_value_non_negative check (estimated_value is null or estimated_value >= 0)
);

create unique index if not exists patrimony_items_code_uidx
  on public.patrimony_items (upper(btrim(code)));
create index if not exists patrimony_items_category_idx
  on public.patrimony_items (category_id);
create index if not exists patrimony_items_active_idx
  on public.patrimony_items (active);
create index if not exists patrimony_items_condition_idx
  on public.patrimony_items (condition_state);
create index if not exists patrimony_items_name_idx
  on public.patrimony_items (name);
create index if not exists patrimony_items_created_at_idx
  on public.patrimony_items (created_at desc);

-- Ajusta sequência para não colidir com códigos já existentes (idempotente).
-- Sem itens existentes: próximo nextval() => 1 (AAAMCTN-0001).
-- Com itens existentes: próximo nextval() => max+1.
select setval(
  'public.patrimony_item_code_seq',
  coalesce((
    select max((regexp_match(upper(code), '^AAAMCTN-([0-9]+)$'))[1]::bigint)
    from public.patrimony_items
  ), 1),
  exists (
    select 1
    from public.patrimony_items
    where (regexp_match(upper(code), '^AAAMCTN-([0-9]+)$'))[1] is not null
  )
);

-- ---------------------------------------------------------------------------
-- Movimentações
-- ---------------------------------------------------------------------------
create table if not exists public.patrimony_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.patrimony_items(id) on delete restrict,
  movement_type text not null,
  quantity numeric(12,2) not null default 1,
  origin_location text,
  destination_location text,
  responsible_name text,
  authorized_by text,
  reason text,
  movement_date timestamptz not null default now(),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint patrimony_movements_type_check check (
    movement_type in ('EMPRESTIMO', 'DEVOLUCAO', 'TRANSFERENCIA', 'MANUTENCAO', 'BAIXA', 'AJUSTE')
  ),
  constraint patrimony_movements_quantity_positive check (quantity > 0)
);

create index if not exists patrimony_movements_item_idx
  on public.patrimony_movements (item_id);
create index if not exists patrimony_movements_type_idx
  on public.patrimony_movements (movement_type);
create index if not exists patrimony_movements_date_idx
  on public.patrimony_movements (movement_date desc);
create index if not exists patrimony_movements_created_by_idx
  on public.patrimony_movements (created_by);

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.set_patrimony_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_patrimony_categories_updated_at on public.patrimony_categories;
create trigger trg_patrimony_categories_updated_at
before update on public.patrimony_categories
for each row execute function public.set_patrimony_updated_at();

drop trigger if exists trg_patrimony_items_updated_at on public.patrimony_items;
create trigger trg_patrimony_items_updated_at
before update on public.patrimony_items
for each row execute function public.set_patrimony_updated_at();

-- ---------------------------------------------------------------------------
-- Garante código em insert (segurança extra além do default)
-- ---------------------------------------------------------------------------
create or replace function public.ensure_patrimony_item_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.code is null or length(btrim(new.code)) = 0 then
    new.code := public.next_patrimony_item_code();
  else
    new.code := upper(btrim(new.code));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_patrimony_items_code on public.patrimony_items;
create trigger trg_patrimony_items_code
before insert on public.patrimony_items
for each row execute function public.ensure_patrimony_item_code();

-- ---------------------------------------------------------------------------
-- Bloqueio de exclusão física (defesa em profundidade)
-- ---------------------------------------------------------------------------
create or replace function public.prevent_patrimony_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Exclusão física não permitida em patrimônio. Use baixa/arquivamento (active=false, condition_state=BAIXADO).'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_patrimony_categories_no_delete on public.patrimony_categories;
create trigger trg_patrimony_categories_no_delete
before delete on public.patrimony_categories
for each row execute function public.prevent_patrimony_delete();

drop trigger if exists trg_patrimony_items_no_delete on public.patrimony_items;
create trigger trg_patrimony_items_no_delete
before delete on public.patrimony_items
for each row execute function public.prevent_patrimony_delete();

drop trigger if exists trg_patrimony_movements_no_delete on public.patrimony_movements;
create trigger trg_patrimony_movements_no_delete
before delete on public.patrimony_movements
for each row execute function public.prevent_patrimony_delete();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.patrimony_categories enable row level security;
alter table public.patrimony_items enable row level security;
alter table public.patrimony_movements enable row level security;

-- Categories: gestores gerenciam (sem DELETE físico); autenticados consultam.
drop policy if exists patrimony_categories_manager_all on public.patrimony_categories;
drop policy if exists patrimony_categories_manager_select on public.patrimony_categories;
drop policy if exists patrimony_categories_manager_insert on public.patrimony_categories;
drop policy if exists patrimony_categories_manager_update on public.patrimony_categories;
create policy patrimony_categories_manager_select
  on public.patrimony_categories
  for select
  to authenticated
  using (public.is_patrimony_manager());
create policy patrimony_categories_manager_insert
  on public.patrimony_categories
  for insert
  to authenticated
  with check (public.is_patrimony_manager());
create policy patrimony_categories_manager_update
  on public.patrimony_categories
  for update
  to authenticated
  using (public.is_patrimony_manager())
  with check (public.is_patrimony_manager());

drop policy if exists patrimony_categories_read_authenticated on public.patrimony_categories;
create policy patrimony_categories_read_authenticated
  on public.patrimony_categories
  for select
  to authenticated
  using (auth.uid() is not null);

-- Items: somente gestores na tabela base (protege colunas sensíveis). Sem DELETE físico.
drop policy if exists patrimony_items_manager_all on public.patrimony_items;
drop policy if exists patrimony_items_manager_select on public.patrimony_items;
drop policy if exists patrimony_items_manager_insert on public.patrimony_items;
drop policy if exists patrimony_items_manager_update on public.patrimony_items;
create policy patrimony_items_manager_select
  on public.patrimony_items
  for select
  to authenticated
  using (public.is_patrimony_manager());
create policy patrimony_items_manager_insert
  on public.patrimony_items
  for insert
  to authenticated
  with check (public.is_patrimony_manager());
create policy patrimony_items_manager_update
  on public.patrimony_items
  for update
  to authenticated
  using (public.is_patrimony_manager())
  with check (public.is_patrimony_manager());

-- Movements: somente gestores. Sem DELETE físico (histórico imutável por padrão).
drop policy if exists patrimony_movements_manager_all on public.patrimony_movements;
drop policy if exists patrimony_movements_manager_select on public.patrimony_movements;
drop policy if exists patrimony_movements_manager_insert on public.patrimony_movements;
drop policy if exists patrimony_movements_manager_update on public.patrimony_movements;
create policy patrimony_movements_manager_select
  on public.patrimony_movements
  for select
  to authenticated
  using (public.is_patrimony_manager());
create policy patrimony_movements_manager_insert
  on public.patrimony_movements
  for insert
  to authenticated
  with check (public.is_patrimony_manager());
create policy patrimony_movements_manager_update
  on public.patrimony_movements
  for update
  to authenticated
  using (public.is_patrimony_manager())
  with check (public.is_patrimony_manager());

-- ---------------------------------------------------------------------------
-- View de consulta (somente campos não sensíveis, itens ativos)
-- security_invoker=true: respeita RLS/grants do chamador na tabela base
-- (somente gestores de patrimônio/presidência). Sem exposição a anon.
-- ---------------------------------------------------------------------------
create or replace view public.patrimony_items_public
with (security_invoker = true)
as
select
  i.id,
  i.code,
  i.name,
  i.category_id,
  c.name as category_name,
  c.slug as category_slug,
  i.description,
  i.control_type,
  i.quantity_total,
  i.quantity_available,
  i.location,
  i.condition_state,
  i.photo_url,
  i.active,
  i.created_at,
  i.updated_at
from public.patrimony_items i
left join public.patrimony_categories c on c.id = i.category_id
where i.active = true
  and public.is_patrimony_manager();

revoke all on public.patrimony_items_public from anon, public;
revoke all on public.patrimony_items_public from authenticated;
grant select on public.patrimony_items_public to authenticated;

-- ---------------------------------------------------------------------------
-- Grants (mínimo necessário)
-- ---------------------------------------------------------------------------
revoke all on public.patrimony_categories from anon, public;
revoke all on public.patrimony_items from anon, public;
revoke all on public.patrimony_movements from anon, public;

-- Sem DELETE: patrimônio/movimentações não são apagados fisicamente.
grant select, insert, update on public.patrimony_categories to authenticated;
grant select, insert, update on public.patrimony_items to authenticated;
grant select, insert, update on public.patrimony_movements to authenticated;
grant usage, select on sequence public.patrimony_item_code_seq to authenticated;

notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- ETAPA SEPARADA (MANUAL / OPCIONAL) - NÃO EXECUTAR AUTOMATICAMENTE
-- ---------------------------------------------------------------------------
-- Objetivo: garantir que a role 'patrimonio' seja aceita em public.profiles.role.
-- Este projeto NÃO altera tabelas existentes automaticamente. Execute SOMENTE se
-- a constraint/check de profiles.role não aceitar 'patrimonio', após revisão.
--
-- DO $role_check$
-- declare
--   v_name text;
--   v_def  text;
--   v_roles text[];
--   v_all text[];
--   r record;
-- begin
--   if exists (
--     select 1 from information_schema.columns
--     where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'
--   ) then
--     select conname, pg_get_constraintdef(c.oid)
--       into v_name, v_def
--     from pg_constraint c
--     join pg_class t on t.oid = c.conrelid
--     join pg_namespace n on n.oid = t.relnamespace
--     where n.nspname = 'public'
--       and t.relname = 'profiles'
--       and c.contype = 'c'
--       and pg_get_constraintdef(c.oid) ilike '%role%in%(%'
--     order by (conname = 'profiles_role_check') desc, conname
--     limit 1;
--
--     if v_name is not null then
--       v_roles := array(
--         select (m)[1]
--         from regexp_matches(v_def, '''([a-zA-Z0-9_-]+)''', 'g') as m
--       );
--       v_all := array(select distinct x from unnest(v_roles || array['patrimonio']) as x order by 1);
--
--       if not ('patrimonio' = any(v_roles)) then
--         execute format('alter table public.profiles drop constraint %I', v_name);
--         execute 'alter table public.profiles add constraint profiles_role_check check (role in (' ||
--           array_to_string(array(select quote_literal(x) from unnest(v_all) as x), ', ') || '))';
--       end if;
--     end if;
--   end if;
-- end
-- $role_check$;
