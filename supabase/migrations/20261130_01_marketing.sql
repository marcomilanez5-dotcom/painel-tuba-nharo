-- Diretoria de Marketing
create table if not exists public.marketing_posts (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  caption text,
  format text not null check (format in ('REELS','CARROSSEL','FEED','STORIES')) default 'FEED',
  status text not null check (status in ('IDEIA','EM_PRODUCAO','APROVACAO','AGENDADO','POSTADO')) default 'IDEIA',
  publish_date date,
  publish_time time,
  responsible text,
  asset_url text,
  event_id uuid references public.parties_events(id) on delete set null,
  sport_modality_id uuid references public.sports_modalities(id) on delete set null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create index if not exists idx_marketing_posts_status on public.marketing_posts(status);
create index if not exists idx_marketing_posts_publish_date on public.marketing_posts(publish_date desc);
create index if not exists idx_marketing_posts_format on public.marketing_posts(format);

create table if not exists public.marketing_media_links (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  category text not null check (category in ('DRIVE_FOTOS','LOGOS_VETOR','DOCUMENTOS','OUTRO')) default 'OUTRO',
  url text not null,
  description text,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create index if not exists idx_marketing_media_links_category on public.marketing_media_links(category);

alter table public.marketing_posts enable row level security;
alter table public.marketing_media_links enable row level security;

create or replace function public.is_marketing()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where profiles.id = auth.uid()
      and profiles.role in ('presidencia', 'marketing')
  );
$$;

drop policy if exists "Presidencia e marketing gerenciam marketing_posts" on public.marketing_posts;
create policy "Presidencia e marketing gerenciam marketing_posts"
on public.marketing_posts
for all
to authenticated
using (public.is_marketing())
with check (public.is_marketing());

drop policy if exists "Presidencia e marketing gerenciam marketing_media_links" on public.marketing_media_links;
create policy "Presidencia e marketing gerenciam marketing_media_links"
on public.marketing_media_links
for all
to authenticated
using (public.is_marketing())
with check (public.is_marketing());

notify pgrst, 'reload schema';
