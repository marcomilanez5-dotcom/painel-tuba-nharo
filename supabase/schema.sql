-- Schema base para o Painel Tubá-Nharô (Supabase / Postgres)
-- Execute no SQL Editor do projeto. Ajuste políticas conforme sua operação.

create extension if not exists pgcrypto;

-- Perfis vinculados ao auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role in ('vendedor', 'presidencia')),
  created_at timestamptz not null default now()
);

-- Catálogo
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  price numeric(10,2) not null check (price >= 0),
  cost_price numeric(10,2) not null default 0 check (cost_price >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size text not null,
  stock integer not null default 0 check (stock >= 0),
  unique (product_id, size)
);

-- Vendas
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  total_amount numeric(10,2) not null check (total_amount >= 0),
  payment_method text not null check (payment_method in ('pix', 'dinheiro', 'cartao')),
  created_at timestamptz not null default now()
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  variant_id uuid not null references public.product_variants(id),
  quantity integer not null check (quantity > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0)
);

-- Registro atômico: cria venda, cria itens e baixa estoque.
create or replace function public.registrar_venda(
  p_items jsonb,
  p_forma_pagamento text
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_variant record;
  v_total numeric(10,2) := 0;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;

  if p_forma_pagamento not in ('pix', 'dinheiro', 'cartao') then
    raise exception 'Forma de pagamento inválida';
  end if;

  insert into public.sales (seller_id, total_amount, payment_method)
  values (auth.uid(), 0, p_forma_pagamento)
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    select pv.id, pv.stock, p.id as product_id, p.price
      into v_variant
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.id = (v_item->>'variant_id')::uuid
       for update;

    if not found then
      raise exception 'Variante não encontrada';
    end if;

    if v_variant.stock < (v_item->>'quantidade')::int then
      raise exception 'Estoque insuficiente';
    end if;

    update public.product_variants
       set stock = stock - (v_item->>'quantidade')::int
     where id = v_variant.id;

    insert into public.sale_items (sale_id, product_id, variant_id, quantity, unit_price)
    values (
      v_sale_id,
      v_variant.product_id,
      v_variant.id,
      (v_item->>'quantidade')::int,
      v_variant.price
    );

    v_total := v_total + v_variant.price * (v_item->>'quantidade')::int;
  end loop;

  update public.sales set total_amount = v_total where id = v_sale_id;
  return v_sale_id;
end;
$$;

-- RLS (ajuste fino conforme necessário)
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

create policy "profiles: ler próprio ou presidencia" on public.profiles
for select using (auth.uid() = id or exists (
  select 1 from public.profiles p where p.id = auth.uid() and p.role = 'presidencia'
));

create policy "products: leitura autenticada" on public.products
for select to authenticated using (true);

create policy "variants: leitura autenticada" on public.product_variants
for select to authenticated using (true);

create policy "sales: vendedor vê as próprias; presidencia vê todas" on public.sales
for select to authenticated using (
  seller_id = auth.uid() or exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'presidencia'
  )
);

create policy "sale_items: leitura por acesso à venda" on public.sale_items
for select to authenticated using (
  exists (
    select 1 from public.sales s
    where s.id = sale_id and (
      s.seller_id = auth.uid() or exists (
        select 1 from public.profiles p where p.id = auth.uid() and p.role = 'presidencia'
      )
    )
  )
);

-- Cadastro de perfil após signup (opcional; adapte ao seu fluxo):
-- insert into public.profiles (id, name, role) values ('<auth.users.id>', 'Nome', 'vendedor');

-- Fornecedores e cotações (módulo Produtos)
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

alter table public.products add column if not exists fornecedor_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_fornecedor_id_fkey') then
    alter table public.products add constraint products_fornecedor_id_fkey
      foreign key (fornecedor_id) references public.suppliers(id) on delete set null;
  end if;
end $$;

alter table public.suppliers enable row level security;
alter table public.product_quotes enable row level security;

drop policy if exists "suppliers: leitura autenticada" on public.suppliers;
create policy "suppliers: leitura autenticada" on public.suppliers for select to authenticated using (true);
drop policy if exists "suppliers: escrita presidencia" on public.suppliers;
create policy "suppliers: escrita presidencia" on public.suppliers for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')));

drop policy if exists "quotes: leitura autenticada" on public.product_quotes;
create policy "quotes: leitura autenticada" on public.product_quotes for select to authenticated using (true);
drop policy if exists "quotes: escrita presidencia" on public.product_quotes;
create policy "quotes: escrita presidencia" on public.product_quotes for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('presidencia','produtos')));

notify pgrst, 'reload schema';
