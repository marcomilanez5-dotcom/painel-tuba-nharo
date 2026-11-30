-- ============================================================================
-- Sellers PIN + Ranking (PDV)
-- NÃO aplicar automaticamente. Revisar antes de rodar no Supabase.
--
-- Contrato esperado pelo frontend:
--   - tabela public.sellers_pin(id,name,pin,active,created_at,updated_at)
--   - RPC public.validar_vendedor_pin(p_pin text) => registro do vendedor ativo
--   - ranking calculado no frontend via public.sales (seller_name,total_amount,created_at,sale_items.quantity)
--
-- Segurança:
--   - RLS habilitada em sellers_pin
--   - presidencia/produtos podem gerenciar vendedores PIN
--   - validar_vendedor_pin é SECURITY DEFINER, search_path fixo, EXECUTE para authenticated
--   - Não usa service_role no frontend; não desativa RLS
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.sellers_pin (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pin text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sellers_pin_pin_format_chk check (pin ~ '^[0-9]{4}$')
);

-- PIN único entre vendedores ativos/inativos para evitar ambiguidade no checkout.
create unique index if not exists sellers_pin_pin_uidx on public.sellers_pin (pin);

create or replace function public.tg_sellers_pin_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_sellers_pin_updated_at on public.sellers_pin;
create trigger trg_sellers_pin_updated_at
before update on public.sellers_pin
for each row execute function public.tg_sellers_pin_updated_at();

alter table public.sellers_pin enable row level security;

-- Limpa políticas antigas com nomes conhecidos (idempotente).
do $$
begin
  if exists (select 1 from pg_policies where schemaname='public' and tablename='sellers_pin' and policyname='sellers_pin_select_presidencia_produtos') then
    execute 'drop policy "sellers_pin_select_presidencia_produtos" on public.sellers_pin';
  end if;
  if exists (select 1 from pg_policies where schemaname='public' and tablename='sellers_pin' and policyname='sellers_pin_insert_presidencia_produtos') then
    execute 'drop policy "sellers_pin_insert_presidencia_produtos" on public.sellers_pin';
  end if;
  if exists (select 1 from pg_policies where schemaname='public' and tablename='sellers_pin' and policyname='sellers_pin_update_presidencia_produtos') then
    execute 'drop policy "sellers_pin_update_presidencia_produtos" on public.sellers_pin';
  end if;
  if exists (select 1 from pg_policies where schemaname='public' and tablename='sellers_pin' and policyname='sellers_pin_delete_presidencia_produtos') then
    execute 'drop policy "sellers_pin_delete_presidencia_produtos" on public.sellers_pin';
  end if;
end $$;

create policy "sellers_pin_select_presidencia_produtos"
on public.sellers_pin
for select
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'produtos')
  )
);

create policy "sellers_pin_insert_presidencia_produtos"
on public.sellers_pin
for insert
to authenticated
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'produtos')
  )
);

create policy "sellers_pin_update_presidencia_produtos"
on public.sellers_pin
for update
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'produtos')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'produtos')
  )
);

create policy "sellers_pin_delete_presidencia_produtos"
on public.sellers_pin
for delete
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'produtos')
  )
);

-- RPC de validação do PIN para checkout PDV.
-- Retorna vazio quando inválido/inativo; retorna 1 linha quando válido.
create or replace function public.validar_vendedor_pin(p_pin text)
returns table (
  id uuid,
  name text,
  active boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pin text;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Não autenticado.';
  end if;

  v_pin := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  if length(v_pin) <> 4 then
    return;
  end if;

  return query
  select s.id, s.name, s.active
  from public.sellers_pin s
  where s.pin = v_pin
    and s.active = true
  limit 1;
end;
$$;

revoke all on function public.validar_vendedor_pin(text) from public;
revoke all on function public.validar_vendedor_pin(text) from anon;
grant execute on function public.validar_vendedor_pin(text) to authenticated;

notify pgrst, 'reload schema';