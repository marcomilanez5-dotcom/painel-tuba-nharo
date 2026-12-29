-- ============================================================================
-- Bloco A - alinhamento residual de sellers_pin (detectado no E2E)
-- Produção tinha a tabela incompleta: sem updated_at, sem o índice único de PIN
-- e sem o trigger de updated_at previstos em 20261128_04_sellers_pin_ranking.sql.
-- Idempotente.
-- ============================================================================

alter table public.sellers_pin
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists sellers_pin_pin_uidx
  on public.sellers_pin (pin);

create or replace function public.tg_sellers_pin_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_sellers_pin_updated_at on public.sellers_pin;
create trigger trg_sellers_pin_updated_at
before update on public.sellers_pin
for each row execute function public.tg_sellers_pin_updated_at();

notify pgrst, 'reload schema';
