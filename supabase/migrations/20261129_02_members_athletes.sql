-- Secretaria e Sócios-Torcedores
create table if not exists public.members_athletes (
  id uuid default gen_random_uuid() primary key,
  full_name text not null,
  email text,
  phone text,
  cpf text,
  phase text,
  semester text not null default '2026.1',
  amount numeric(10,2) not null default 0,
  membership_type text not null check (membership_type in ('ASSOCIACAO','REASSOCIACAO')) default 'ASSOCIACAO',
  status text not null check (status in ('ATIVO','PENDENTE','VENCIDO')) default 'ATIVO',
  source text default 'MANUAL',
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  constraint members_athletes_email_semester_key unique (email, semester)
);

create index if not exists idx_members_athletes_full_name on public.members_athletes(full_name);
create index if not exists idx_members_athletes_cpf on public.members_athletes(cpf);
create index if not exists idx_members_athletes_semester on public.members_athletes(semester);
create index if not exists idx_members_athletes_status on public.members_athletes(status);

alter table public.members_athletes enable row level security;

create or replace function public.is_secretaria()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('presidencia', 'secretaria')
  );
$$;

drop policy if exists "Presidencia e secretaria gerenciam members_athletes" on public.members_athletes;
create policy "Presidencia e secretaria gerenciam members_athletes"
on public.members_athletes
for all
to authenticated
using (public.is_secretaria())
with check (public.is_secretaria());

notify pgrst, 'reload schema';
