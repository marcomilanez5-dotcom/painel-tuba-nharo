-- ============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (integração com vendas)
-- Aplicar depois de 20261127_01_financeiro_core.sql.
--
-- Trigger AFTER INSERT em public.sales:
--   - cria 1 lançamento de RECEITA CONFIRMADO por venda;
--   - usa sale_id único (idempotente: ON CONFLICT (sale_id) DO NOTHING);
--   - mapeia PIX/DINHEIRO/CARTAO para as contas semeadas;
--   - nunca bloqueia a venda: falhas são registradas como WARNING.
--
-- Vendas antigas NÃO são backfilladas por esta migração. Use o script
-- opcional supabase/optional/20261127_financeiro_backfill_sales.sql após revisar.
-- ============================================================================

create or replace function public.finance_entry_from_sale()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale jsonb := to_jsonb(new);
  v_sale_id uuid := new.id;
  v_amount numeric(14,2);
  v_payment_raw text;
  v_payment text;
  v_account_slug text;
  v_account_id uuid;
  v_category_id uuid;
  v_entry_date date;
  v_created_at timestamptz;
  v_seller_id uuid;
  v_seller_name text;
  v_customer text;
begin
  v_amount := coalesce(nullif(v_sale ->> 'total_amount', '')::numeric, 0);
  if v_amount <= 0 then
    return new;
  end if;

  v_payment_raw := upper(trim(coalesce(v_sale ->> 'payment_method', '')));
  v_payment := case
    when v_payment_raw = 'PIX' then 'PIX'
    when v_payment_raw = 'DINHEIRO' then 'DINHEIRO'
    when v_payment_raw in (
      'CARTAO', 'CARTÃO', 'CARTAO_CREDITO', 'CARTAO_DEBITO',
      'CARTAO DE CREDITO', 'CARTAO DE DEBITO', 'CARTÃO DE CRÉDITO', 'CARTÃO DE DÉBITO'
    ) then 'CARTAO'
    else 'OUTRO'
  end;

  v_account_slug := case v_payment
    when 'PIX' then 'pix'
    when 'DINHEIRO' then 'caixa-fisico'
    when 'CARTAO' then 'maquininha'
    else null
  end;

  if v_account_slug is not null then
    select a.id
      into v_account_id
    from public.finance_accounts a
    where a.slug = v_account_slug
      and a.active
    limit 1;
  end if;

  if v_account_id is null then
    select a.id
      into v_account_id
    from public.finance_accounts a
    where a.active
    order by a.sort_order, a.name
    limit 1;
  end if;

  if v_account_id is null then
    raise warning 'Financeiro: nenhuma conta ativa; venda % não lançada.', v_sale_id;
    return new;
  end if;

  select c.id
    into v_category_id
  from public.finance_categories c
  where c.slug = 'vendas-pdv'
  limit 1;

  if v_category_id is null then
    insert into public.finance_categories (name, slug, kind, sort_order)
    values ('Vendas PDV', 'vendas-pdv', 'RECEITA', 10)
    on conflict (slug) do nothing;

    select c.id
      into v_category_id
    from public.finance_categories c
    where c.slug = 'vendas-pdv'
    limit 1;
  end if;

  v_created_at := coalesce(
    nullif(v_sale ->> 'created_at', '')::timestamptz,
    now()
  );
  v_entry_date := (v_created_at at time zone 'America/Sao_Paulo')::date;

  v_seller_id := nullif(v_sale ->> 'seller_id', '')::uuid;
  v_seller_name := coalesce(nullif(v_sale ->> 'seller_name', ''), 'Venda PDV');
  v_customer := nullif(v_sale ->> 'customer_name', '');

  begin
    insert into public.finance_entries (
      kind,
      status,
      amount,
      entry_date,
      competence_date,
      paid_at,
      account_id,
      category_id,
      sale_id,
      payment_method,
      description,
      counterparty,
      created_by,
      created_by_name,
      confirmed_at,
      idempotency_key,
      notes
    ) values (
      'RECEITA',
      'CONFIRMADO',
      v_amount,
      v_entry_date,
      v_entry_date,
      v_created_at,
      v_account_id,
      v_category_id,
      v_sale_id,
      v_payment,
      'Venda PDV #' || left(v_sale_id::text, 8),
      v_customer,
      v_seller_id,
      v_seller_name,
      v_created_at,
      'sale:' || v_sale_id::text,
      'Gerado automaticamente pela venda PDV'
    )
    on conflict (sale_id) do nothing;
  exception
    when others then
      -- Nunca derruba a venda por causa do financeiro (ex.: período fechado).
      raise warning 'Financeiro: falha ao lançar venda % (%): %', v_sale_id, SQLSTATE, SQLERRM;
  end;

  return new;
end;
$$;

revoke all on function public.finance_entry_from_sale() from public;

drop trigger if exists trg_sales_finance_entry on public.sales;
create trigger trg_sales_finance_entry
after insert on public.sales
for each row execute function public.finance_entry_from_sale();

notify pgrst, 'reload schema';
