-- ============================================================================
-- Esportes module
-- NÃO aplicar automaticamente. Revisar antes de rodar no Supabase.
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.sports_modalities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  coach_name text,
  coach_phone text,
  coach_cost_type text not null default 'VOLUNTARIO' check (coach_cost_type in ('MENSAL','POR_TREINO','VOLUNTARIO')),
  coach_cost_amount numeric(12,2) not null default 0 check (coach_cost_amount >= 0),
  training_schedule text,
  training_location text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sports_athletes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phase text,
  whatsapp text,
  discount_type text not null default 'NENHUM' check (discount_type in ('NENHUM','ISENCAO_100','DESCONTO_RS','DESCONTO_PCT','VALOR_FINAL')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  discount_reason text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sports_athlete_modalities (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_athletes(id) on delete cascade,
  modality_id uuid not null references public.sports_modalities(id) on delete cascade,
  is_captain boolean not null default false,
  created_at timestamptz not null default now(),
  unique (athlete_id, modality_id)
);

create table if not exists public.sports_training_sessions (
  id uuid primary key default gen_random_uuid(),
  modality_id uuid not null references public.sports_modalities(id) on delete cascade,
  training_date date not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.sports_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sports_training_sessions(id) on delete cascade,
  athlete_id uuid not null references public.sports_athletes(id) on delete cascade,
  status text not null check (status in ('PRESENTE','FALTA')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, athlete_id)
);

create index if not exists idx_sports_athlete_modalities_athlete on public.sports_athlete_modalities(athlete_id);
create index if not exists idx_sports_athlete_modalities_modality on public.sports_athlete_modalities(modality_id);
create index if not exists idx_sports_training_sessions_modality on public.sports_training_sessions(modality_id, training_date desc);
create index if not exists idx_sports_attendance_session on public.sports_attendance(session_id);

-- updated_at triggers (idempotent)
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

drop trigger if exists trg_sports_modalities_updated_at on public.sports_modalities;
create trigger trg_sports_modalities_updated_at before update on public.sports_modalities for each row execute function public.tg_set_updated_at();
drop trigger if exists trg_sports_athletes_updated_at on public.sports_athletes;
create trigger trg_sports_athletes_updated_at before update on public.sports_athletes for each row execute function public.tg_set_updated_at();
drop trigger if exists trg_sports_attendance_updated_at on public.sports_attendance;
create trigger trg_sports_attendance_updated_at before update on public.sports_attendance for each row execute function public.tg_set_updated_at();

-- RLS
alter table public.sports_modalities enable row level security;
alter table public.sports_athletes enable row level security;
alter table public.sports_athlete_modalities enable row level security;
alter table public.sports_training_sessions enable row level security;
alter table public.sports_attendance enable row level security;

-- Policies: presidencia/esportes full access
do $$
declare t text;
declare p text;
begin
  foreach t in array array['sports_modalities','sports_athletes','sports_athlete_modalities','sports_training_sessions','sports_attendance'] loop
    p := t || '_select_pres_esportes';
    if exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname=p) then execute format('drop policy %I on public.%I', p, t); end if;
    execute format('create policy %I on public.%I for select to authenticated using (exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role in (''presidencia'',''esportes'')))', p, t);

    p := t || '_insert_pres_esportes';
    if exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname=p) then execute format('drop policy %I on public.%I', p, t); end if;
    execute format('create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role in (''presidencia'',''esportes'')))', p, t);

    p := t || '_update_pres_esportes';
    if exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname=p) then execute format('drop policy %I on public.%I', p, t); end if;
    execute format('create policy %I on public.%I for update to authenticated using (exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role in (''presidencia'',''esportes''))) with check (exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role in (''presidencia'',''esportes'')))', p, t);

    p := t || '_delete_pres_esportes';
    if exists (select 1 from pg_policies where schemaname='public' and tablename=t and policyname=p) then execute format('drop policy %I on public.%I', p, t); end if;
    execute format('create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role in (''presidencia'',''esportes'')))', p, t);
  end loop;
end $$;

notify pgrst, 'reload schema';