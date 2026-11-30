-- 1. Tabela Principal de Festas e Eventos
create table if not exists public.parties_events (
  id uuid default gen_random_uuid() primary key,
  name text not null, -- ex: "Cervejada 20 anos", "Integração Bixo"
  date date not null,
  location text, -- ex: "Chácara dos Médicos"
  status text check (status in ('PLANEJADO', 'VENDAS_ABERTAS', 'ENCERRADO')) default 'PLANEJADO' not null,
  target_revenue numeric(10,2) default 0, -- Meta de faturamento
  online_platform_name text, -- ex: "Byma", "Pensanoevento"
  online_revenue numeric(10,2) default 0, -- Valor vindo da plataforma externa
  notes text,
  created_at timestamptz default now() not null
);

-- 2. Tabela de Lotes de Ingressos
create table if not exists public.party_batches (
  id uuid default gen_random_uuid() primary key,
  party_id uuid references public.parties_events(id) on delete cascade not null,
  name text not null, -- ex: "Lote Promocional", "1º Lote Sócio", "1º Lote Não-Sócio"
  price numeric(10,2) not null,
  total_quantity integer not null default 100, -- Quantidade de ingressos liberados
  available_in_room boolean default true not null, -- Se vende na salinha física
  active boolean default true not null,
  created_at timestamptz default now() not null
);

-- 3. Tabela de Ingressos Vendidos na Salinha Física
create table if not exists public.party_ticket_sales (
  id uuid default gen_random_uuid() primary key,
  party_id uuid references public.parties_events(id) on delete cascade not null,
  batch_id uuid references public.party_batches(id) on delete cascade not null,
  customer_name text not null, -- Nome de quem comprou
  customer_phone text, -- WhatsApp do comprador
  quantity integer default 1 not null,
  total_amount numeric(10,2) not null,
  payment_method text check (payment_method in ('PIX', 'DINHEIRO', 'CARTAO')) not null,
  seller_name text not null, -- Atleticano que vendeu
  created_at timestamptz default now() not null
);

-- 4. Custos e Despesas Específicas da Festa
create table if not exists public.party_expenses (
  id uuid default gen_random_uuid() primary key,
  party_id uuid references public.parties_events(id) on delete cascade not null,
  category text not null, -- ex: "Bebidas", "DJ/Som", "Local", "Segurança", "Limpeza"
  description text not null,
  amount numeric(10,2) not null,
  paid boolean default false not null,
  created_at timestamptz default now() not null
);

-- Habilitar RLS
alter table public.parties_events enable row level security;
alter table public.party_batches enable row level security;
alter table public.party_ticket_sales enable row level security;
alter table public.party_expenses enable row level security;

-- Políticas de RLS
-- Presidência e Eventos gerenciam tudo
create or replace function public.is_eventos()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('presidencia', 'eventos')
  );
$$;

create policy "Presidencia e eventos gerenciam parties_events"
on public.parties_events for all to authenticated using (public.is_eventos()) with check (public.is_eventos());

create policy "Presidencia e eventos gerenciam party_batches"
on public.party_batches for all to authenticated using (public.is_eventos()) with check (public.is_eventos());

create policy "Presidencia e eventos gerenciam party_ticket_sales"
on public.party_ticket_sales for all to authenticated using (public.is_eventos()) with check (public.is_eventos());

create policy "Presidencia e eventos gerenciam party_expenses"
on public.party_expenses for all to authenticated using (public.is_eventos()) with check (public.is_eventos());

-- Vendedores autenticados podem ver os lotes e registrar vendas de ingressos na salinha
create policy "Vendedores podem ver lotes ativos"
on public.party_batches for select to authenticated using (active = true);

create policy "Vendedores podem registrar ingressos"
on public.party_ticket_sales for insert to authenticated with check (auth.role() = 'authenticated');

-- Inserir evento de teste: Cervejada 20 anos
insert into public.parties_events (name, date, location, status, target_revenue, online_platform_name, online_revenue)
values
('Cervejada 20 anos', '2026-10-10', 'Espaço Garden Tubarão', 'VENDAS_ABERTAS', 50000.00, 'Byma', 12500.00)
on conflict do nothing;

notify pgrst, 'reload schema';
