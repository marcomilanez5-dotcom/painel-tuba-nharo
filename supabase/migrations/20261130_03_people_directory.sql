-- Base central de pessoas da AAAMCTN (Secretaria/Atas)
-- Não aplicar automaticamente. Revisar antes de executar no Supabase.

create table if not exists public.people_directory (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  person_type text not null check (person_type in ('DIRETORIA', 'ATLETICANO')),
  position text,
  email text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_people_directory_person_type on public.people_directory(person_type);
create index if not exists idx_people_directory_active on public.people_directory(active);
create index if not exists idx_people_directory_full_name on public.people_directory(full_name);

alter table public.people_directory enable row level security;

-- Função helper idempotente para papéis de Secretaria/Presidência
create or replace function public.is_secretaria_or_presidencia()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('presidencia', 'secretaria')
  );
$$;

-- Presidência e Secretaria gerenciam (CRUD completo)
drop policy if exists "people_directory_manage_secretaria_presidencia" on public.people_directory;
create policy "people_directory_manage_secretaria_presidencia"
on public.people_directory
for all
to authenticated
using (public.is_secretaria_or_presidencia())
with check (public.is_secretaria_or_presidencia());

-- Demais usuários autenticados podem consultar quando necessário (somente leitura)
drop policy if exists "people_directory_select_authenticated" on public.people_directory;
create policy "people_directory_select_authenticated"
on public.people_directory
for select
to authenticated
using (auth.uid() is not null);

-- updated_at automático
create or replace function public.set_people_directory_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_people_directory_updated_at on public.people_directory;
create trigger trg_people_directory_updated_at
before update on public.people_directory
for each row
execute function public.set_people_directory_updated_at();

notify pgrst, 'reload schema';
