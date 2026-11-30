-- Nittio ticket imports with deduplication by (party_id, ticket_code)
create table if not exists public.party_nittio_tickets (
  id uuid default gen_random_uuid() primary key,
  party_id uuid references public.parties_events(id) on delete cascade not null,
  ticket_code text not null,
  buyer_name text,
  buyer_email text,
  ticket_type text,
  amount numeric(10,2) not null default 0,
  purchased_at timestamptz,
  status text not null default 'CONFIRMADO',
  raw_payload jsonb,
  created_at timestamptz default now() not null,
  constraint party_nittio_tickets_party_code_key unique (party_id, ticket_code)
);

create index if not exists idx_party_nittio_tickets_party_id on public.party_nittio_tickets(party_id);
create index if not exists idx_party_nittio_tickets_buyer_name on public.party_nittio_tickets(buyer_name);
create index if not exists idx_party_nittio_tickets_ticket_code on public.party_nittio_tickets(ticket_code);

alter table public.party_nittio_tickets enable row level security;

-- Reuse is_eventos() from parties migration
create policy "Presidencia e eventos gerenciam party_nittio_tickets"
on public.party_nittio_tickets for all to authenticated
using (public.is_eventos())
with check (public.is_eventos());

notify pgrst, 'reload schema';
