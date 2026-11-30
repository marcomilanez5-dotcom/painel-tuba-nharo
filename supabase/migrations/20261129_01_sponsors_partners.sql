-- Diretoria de Patrocínios e Parcerias Comerciais
create table if not exists public.sponsors_partners (
  id uuid default gen_random_uuid() primary key,
  company_name text not null,
  contact_name text,
  phone text,
  whatsapp_url text,
  partnership_type text not null check (partnership_type in ('VALOR_LIVRE','POR_EVENTO','PERMUTA','MISTO')) default 'VALOR_LIVRE',
  contract_value numeric(10,2) not null default 0,
  amount_received numeric(10,2) not null default 0,
  member_benefit text,
  linked_event text,
  status text not null check (status in ('PROSPECTO','ATIVO','PAGO','PENDENTE','ENCERRADO')) default 'PROSPECTO',
  finance_entry_id uuid references public.finance_entries(id) on delete set null,
  notes text,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create index if not exists idx_sponsors_partners_status on public.sponsors_partners(status);
create index if not exists idx_sponsors_partners_created_at on public.sponsors_partners(created_at desc);

alter table public.sponsors_partners enable row level security;

create or replace function public.is_patrocinios()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('presidencia', 'patrocinios')
  );
$$;

drop policy if exists "Presidencia e patrocinios gerenciam sponsors_partners" on public.sponsors_partners;
create policy "Presidencia e patrocinios gerenciam sponsors_partners"
on public.sponsors_partners
for all
to authenticated
using (public.is_patrocinios())
with check (public.is_patrocinios());

notify pgrst, 'reload schema';
