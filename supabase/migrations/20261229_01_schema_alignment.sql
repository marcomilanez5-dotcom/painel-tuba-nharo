-- ============================================================================
-- Alinhamento de schema produção x código (Bloco A) — 29/12/2026
-- Idempotente. Somente aditivo/backfill: preserva colunas e dados legados.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Fornecedores: colunas usadas pelo app (contato/telefone) + backfill
-- ----------------------------------------------------------------------------
alter table public.suppliers add column if not exists contato text;
alter table public.suppliers add column if not exists telefone text;

update public.suppliers
   set contato = coalesce(contato, contact_name),
       telefone = coalesce(telefone, phone)
 where contato is null
    or telefone is null;

-- ----------------------------------------------------------------------------
-- 2. Produtos: vínculo com fornecedor (usado no formulário de produto)
-- ----------------------------------------------------------------------------
alter table public.products add column if not exists fornecedor_id uuid;

alter table public.products drop constraint if exists products_fornecedor_id_fkey;
alter table public.products
  add constraint products_fornecedor_id_fkey
  foreign key (fornecedor_id) references public.suppliers(id) on delete set null;

create index if not exists idx_products_fornecedor_id on public.products(fornecedor_id);

-- ----------------------------------------------------------------------------
-- 3. Cotações: quantidade mínima opcional (app envia null quando em branco)
-- ----------------------------------------------------------------------------
alter table public.product_quotes alter column minimum_quantity drop not null;

-- ----------------------------------------------------------------------------
-- 4. Variantes: permitir exclusão para presidência/produtos
--    (save de variantes remove tamanhos que saíram do formulário)
-- ----------------------------------------------------------------------------
drop policy if exists "Presidencia e produtos podem excluir variantes" on public.product_variants;
create policy "Presidencia e produtos podem excluir variantes"
  on public.product_variants
  for delete
  to authenticated
  using (public.usuario_pode_gerenciar_produtos());

-- ----------------------------------------------------------------------------
-- 5. Marketing: posts
--    App usa responsible/asset_url/event_id/sport_modality_id/updated_at,
--    publish_date opcional e format FEED (além dos legados FEED_FOTO etc.).
-- ----------------------------------------------------------------------------
alter table public.marketing_posts add column if not exists responsible text;
alter table public.marketing_posts add column if not exists asset_url text;
alter table public.marketing_posts add column if not exists event_id uuid;
alter table public.marketing_posts add column if not exists sport_modality_id uuid;
alter table public.marketing_posts add column if not exists updated_at timestamptz;

update public.marketing_posts
   set responsible = coalesce(responsible, responsible_name),
       asset_url = coalesce(asset_url, drive_link),
       event_id = coalesce(event_id, linked_event_id),
       sport_modality_id = coalesce(sport_modality_id, linked_modality_id),
       updated_at = coalesce(updated_at, created_at, now())
 where (responsible is null and responsible_name is not null)
    or (asset_url is null and drive_link is not null)
    or (event_id is null and linked_event_id is not null)
    or (sport_modality_id is null and linked_modality_id is not null)
    or updated_at is null;

alter table public.marketing_posts alter column publish_date drop not null;
alter table public.marketing_posts alter column updated_at set default now();
alter table public.marketing_posts alter column updated_at set not null;
alter table public.marketing_posts alter column format set default 'FEED';

alter table public.marketing_posts drop constraint if exists marketing_posts_format_check;
alter table public.marketing_posts
  add constraint marketing_posts_format_check
  check (format in ('REELS', 'CARROSSEL', 'FEED_FOTO', 'FEED', 'STORIES'));

alter table public.marketing_posts drop constraint if exists marketing_posts_event_id_fkey;
alter table public.marketing_posts
  add constraint marketing_posts_event_id_fkey
  foreign key (event_id) references public.parties_events(id) on delete set null;

alter table public.marketing_posts drop constraint if exists marketing_posts_sport_modality_id_fkey;
alter table public.marketing_posts
  add constraint marketing_posts_sport_modality_id_fkey
  foreign key (sport_modality_id) references public.sports_modalities(id) on delete set null;

create index if not exists idx_marketing_posts_status on public.marketing_posts(status);
create index if not exists idx_marketing_posts_publish_date on public.marketing_posts(publish_date desc);
create index if not exists idx_marketing_posts_format on public.marketing_posts(format);

-- ----------------------------------------------------------------------------
-- 6. Marketing: links de mídia
--    App usa name/description/updated_at; title/notes ficam como legado.
-- ----------------------------------------------------------------------------
alter table public.marketing_media_links add column if not exists name text;
alter table public.marketing_media_links add column if not exists description text;
alter table public.marketing_media_links add column if not exists updated_at timestamptz;

update public.marketing_media_links
   set name = coalesce(name, title, 'Link'),
       description = coalesce(description, notes),
       updated_at = coalesce(updated_at, created_at, now())
 where name is null
    or updated_at is null
    or (description is null and notes is not null);

alter table public.marketing_media_links alter column title drop not null;
alter table public.marketing_media_links alter column name set not null;
alter table public.marketing_media_links alter column updated_at set default now();
alter table public.marketing_media_links alter column updated_at set not null;
alter table public.marketing_media_links alter column category set default 'OUTRO';

alter table public.marketing_media_links drop constraint if exists marketing_media_links_category_check;
alter table public.marketing_media_links
  add constraint marketing_media_links_category_check
  check (category in ('DRIVE_FOTOS', 'LOGOS_ARTES', 'LOGOS_VETOR', 'DOCUMENTOS', 'OUTROS', 'OUTRO'));

create index if not exists idx_marketing_media_links_category on public.marketing_media_links(category);

-- ----------------------------------------------------------------------------
-- 7. Patrocínios: campos do novo módulo + backfill dos campos legados
-- ----------------------------------------------------------------------------
alter table public.sponsors_partners add column if not exists contact_name text;
alter table public.sponsors_partners add column if not exists whatsapp_url text;
alter table public.sponsors_partners add column if not exists partnership_type text;
alter table public.sponsors_partners add column if not exists amount_received numeric(10,2);
alter table public.sponsors_partners add column if not exists member_benefit text;
alter table public.sponsors_partners add column if not exists linked_event text;
alter table public.sponsors_partners add column if not exists finance_entry_id uuid;
alter table public.sponsors_partners add column if not exists updated_at timestamptz;

update public.sponsors_partners
   set contact_name = coalesce(contact_name, contact_person),
       whatsapp_url = coalesce(
         whatsapp_url,
         case
           when regexp_replace(coalesce(phone, ''), '\D', '', 'g') <> '' then
             'https://wa.me/' || case
               when regexp_replace(phone, '\D', '', 'g') like '55%' then regexp_replace(phone, '\D', '', 'g')
               else '55' || regexp_replace(phone, '\D', '', 'g')
             end
           else null
         end
       ),
       partnership_type = coalesce(
         partnership_type,
         case sponsorship_type
           when 'FINANCEIRO_VISTA' then 'VALOR_LIVRE'
           when 'POR_EVENTO' then 'POR_EVENTO'
           when 'PERMUTA_BENEFICIO' then 'PERMUTA'
           when 'MISTO' then 'MISTO'
           else 'VALOR_LIVRE'
         end
       ),
       amount_received = coalesce(amount_received, 0),
       member_benefit = coalesce(member_benefit, partner_benefit),
       contract_value = coalesce(contract_value, 0),
       updated_at = coalesce(updated_at, created_at, now());

update public.sponsors_partners sp
   set linked_event = pe.name
  from public.parties_events pe
 where sp.linked_event_id = pe.id
   and sp.linked_event is null;

alter table public.sponsors_partners
  alter column contract_value type numeric(10,2) using contract_value::numeric(10,2),
  alter column contract_value set default 0,
  alter column contract_value set not null,
  alter column partnership_type set default 'VALOR_LIVRE',
  alter column partnership_type set not null,
  alter column amount_received set default 0,
  alter column amount_received set not null,
  alter column status set default 'PROSPECTO',
  alter column updated_at set default now(),
  alter column updated_at set not null,
  alter column sponsorship_type drop not null;

alter table public.sponsors_partners drop constraint if exists sponsors_partners_sponsorship_type_check;
alter table public.sponsors_partners
  add constraint sponsors_partners_sponsorship_type_check
  check (sponsorship_type in ('FINANCEIRO_VISTA', 'POR_EVENTO', 'PERMUTA_BENEFICIO', 'MISTO', 'VALOR_LIVRE', 'PERMUTA'));

alter table public.sponsors_partners drop constraint if exists sponsors_partners_partnership_type_check;
alter table public.sponsors_partners
  add constraint sponsors_partners_partnership_type_check
  check (partnership_type in ('VALOR_LIVRE', 'POR_EVENTO', 'PERMUTA', 'MISTO'));

alter table public.sponsors_partners drop constraint if exists sponsors_partners_status_check;
alter table public.sponsors_partners
  add constraint sponsors_partners_status_check
  check (status in ('NEGOCIANDO', 'PROSPECTO', 'ATIVO', 'PAGO', 'PENDENTE', 'ENCERRADO'));

alter table public.sponsors_partners drop constraint if exists sponsors_partners_finance_entry_id_fkey;
alter table public.sponsors_partners
  add constraint sponsors_partners_finance_entry_id_fkey
  foreign key (finance_entry_id) references public.finance_entries(id) on delete set null;

create index if not exists idx_sponsors_partners_status on public.sponsors_partners(status);
create index if not exists idx_sponsors_partners_created_at on public.sponsors_partners(created_at desc);

-- ----------------------------------------------------------------------------
-- 8. Secretaria: sócios/atletas (amount/source/updated_at)
-- ----------------------------------------------------------------------------
alter table public.members_athletes add column if not exists amount numeric(10,2);
alter table public.members_athletes add column if not exists source text;
alter table public.members_athletes add column if not exists updated_at timestamptz;

update public.members_athletes
   set amount = coalesce(amount, amount_paid, 0),
       source = coalesce(source, 'MANUAL'),
       updated_at = coalesce(updated_at, created_at, now());

alter table public.members_athletes
  alter column amount set default 0,
  alter column amount set not null,
  alter column source set default 'MANUAL',
  alter column source set not null,
  alter column updated_at set default now(),
  alter column updated_at set not null;

create index if not exists idx_members_athletes_full_name on public.members_athletes(full_name);
create index if not exists idx_members_athletes_cpf on public.members_athletes(cpf);
create index if not exists idx_members_athletes_semester on public.members_athletes(semester);
create index if not exists idx_members_athletes_status on public.members_athletes(status);

-- ----------------------------------------------------------------------------
-- 9. Nittio: purchased_at/raw_payload e buyer_name opcional
-- ----------------------------------------------------------------------------
alter table public.party_nittio_tickets add column if not exists purchased_at timestamptz;
alter table public.party_nittio_tickets add column if not exists raw_payload jsonb;

update public.party_nittio_tickets
   set purchased_at = coalesce(purchased_at, purchase_date);

alter table public.party_nittio_tickets alter column buyer_name drop not null;

create index if not exists idx_party_nittio_tickets_party_id on public.party_nittio_tickets(party_id);
create index if not exists idx_party_nittio_tickets_buyer_name on public.party_nittio_tickets(buyer_name);
create index if not exists idx_party_nittio_tickets_ticket_code on public.party_nittio_tickets(ticket_code);

-- ----------------------------------------------------------------------------
-- 10. Esportes: fase opcional e tipos de desconto usados pelo app
-- ----------------------------------------------------------------------------
alter table public.sports_athletes alter column phase drop not null;

alter table public.sports_athletes drop constraint if exists sports_athletes_discount_type_check;
alter table public.sports_athletes
  add constraint sports_athletes_discount_type_check
  check (discount_type in (
    'NENHUM', 'FIXO_VALOR', 'PERCENTUAL', 'INTEGRAL_100', 'VALOR_FINAL',
    'ISENCAO_100', 'DESCONTO_RS', 'DESCONTO_PCT'
  ));

notify pgrst, 'reload schema';

commit;
