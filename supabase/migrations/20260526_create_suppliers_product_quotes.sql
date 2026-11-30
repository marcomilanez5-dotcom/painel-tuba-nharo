-- Migração idempotente: fornecedores e cotações de produtos
-- Corrige: "Could not find the table public.suppliers in the schema cache"

create extension if not exists pgcrypto;

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contato text,
  telefone text,
  email text,
  observacoes text,
  created_at timestamptz not null default now()
);

create table if not exists public.product_quotes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  unit_cost numeric(10,2) not null check (unit_cost >= 0),
  shipping_cost numeric(10,2) not null default 0 check (shipping_cost >= 0),
  minimum_quantity integer check (minimum_quantity is null or minimum_quantity >= 0),
  delivery_days integer check (delivery_days is null or delivery_days >= 0),
  source_url text,
  notes text,
  quoted_at timestamptz not null default now()
);

-- Coluna opcional de vínculo no produto (idempotente)
alter table public.products
  add column if not exists fornecedor_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_fornecedor_id_fkey'
  ) then
    alter table public.products
      add constraint products_fornecedor_id_fkey
      foreign key (fornecedor_id) references public.suppliers(id) on delete set null;
  end if;
end $$;

-- RLS
alter table public.suppliers enable row level security;
alter table public.product_quotes enable row level security;

-- suppliers: leitura para autenticados; escrita para presidência
drop policy if exists "suppliers: leitura autenticada" on public.suppliers;
create policy "suppliers: leitura autenticada" on public.suppliers
for select to authenticated using (true);

drop policy if exists "suppliers: escrita presidencia" on public.suppliers;
create policy "suppliers: escrita presidencia" on public.suppliers
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')));

-- product_quotes: leitura para autenticados; escrita para presidência
drop policy if exists "quotes: leitura autenticada" on public.product_quotes;
create policy "quotes: leitura autenticada" on public.product_quotes
for select to authenticated using (true);

drop policy if exists "quotes: escrita presidencia" on public.product_quotes;
create policy "quotes: escrita presidencia" on public.product_quotes
for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')));

-- Recarregar cache do PostgREST/Supabase (quando executado via SQL Editor)
notify pgrst, 'reload schema';
