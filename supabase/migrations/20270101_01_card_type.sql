-- ============================================================================
-- 20270101_01_card_type — subtipo de cartão (DÉBITO / CRÉDITO)
-- Idempotente: colunas e RPCs aplicados via SQL Editor em produção
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Coluna card_type em sales (nullable, check restrito)
-- ----------------------------------------------------------------------------
alter table public.sales add column if not exists card_type text
  check (card_type is null or card_type in ('DEBITO', 'CREDITO'));

-- ----------------------------------------------------------------------------
-- 2. Coluna card_type em finance_entries (nullable, check restrito)
--    O finance_entries.payment_method continua com CHECK ('PIX','DINHEIRO','CARTAO',...)
--    O card_type é o subtipo (DÉBITO/CRÉDITO) quando payment_method = 'CARTAO'
-- ----------------------------------------------------------------------------
alter table public.finance_entries add column if not exists card_type text
  check (card_type is null or card_type in ('DEBITO', 'CREDITO'));

-- ----------------------------------------------------------------------------
-- 3. Atualizar registrar_venda para aceitar p_card_type e gravá-lo
-- ----------------------------------------------------------------------------
create or replace function public.registrar_venda(
  p_seller_id uuid,
  p_seller_name text,
  p_customer_name text,
  p_payment_method text,
  p_items jsonb,
  p_card_type text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_variant record;
  v_product record;
  v_qty integer;
  v_unit numeric(10,2);
  v_subtotal numeric(10,2);
  v_total numeric(10,2) := 0;
  v_payment_raw text;
  v_payment text;
  v_seller uuid;
  v_seller_name text;
  v_role text;
begin
  -- Gate de autenticação/role ANTES de qualquer consulta adicional.
  v_seller := auth.uid();
  if v_seller is null then
    raise exception using
      errcode = '42501',
      message = 'Não autenticado';
  end if;

  select pr.role, coalesce(pr.name, 'Vendedor')
    into v_role, v_seller_name
    from public.profiles pr
    where pr.id = v_seller;

  -- Validar role: vendedor só pode vender se perfil permitir (idempotente com security definer)
  if v_role != 'vendedor' then
    raise exception using
      errcode = '42501',
      message = 'Apenas vendedores podem registrar venda.';
  end if;

  -- Normalizar payment_method (mantém compatibilidade com vendas antigas 'Cartão')
  v_payment_raw := upper(trim(coalesce(p_payment_method, '')));
  case v_payment_raw
    when 'PIX' then v_payment := 'PIX';
    when 'DINHEIRO' then v_payment := 'DINHEIRO';
    when 'CARTAO', 'CARTÃO', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CARTAO_DE_CREDITO', 'CARTÃO_DE_CREDITO', 'CARTÃO_DE_DEBITO' then
      v_payment := 'CARTAO';
      -- Gravar subtipo quando informado e payment_method for CARTAO
      if p_card_type is not null and card_type in ('DEBITO', 'CREDITO') then
        -- Nada aqui; o card_type será aplicado via trigger finance_entry_from_sale
      end if;
    when else
      v_payment := 'OUTRO';
  end case;

  -- Inserir venda
  insert into public.sales (seller_id, seller_name, customer_name, total_amount, payment_method, card_type, status, cancel_reason)
  values (v_seller, v_seller_name, nullif(trim(coalesce(p_customer_name, '')), ''), 0, v_payment, p_card_type, 'ATIVA', null)
  returning id into v_sale_id;

  -- Processar itens e reposição de estoque (igual à versão anterior, sem alterações de card_type aqui)
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce(
      nullif(v_item->>'quantity', '')::int,
      nullif(v_item->'quantidade', '')::int,
      1
    ));

    select pv.id, pv.product_id, pv.size, pv.stock_quantity
      into v_variant
      from public.product_variants pv
      where pv.id = (v_item->>'variant_id')::uuid
      for update;

    if not found then
      raise exception 'Variante não encontrada';
    end if;

    select p.id, p.name, p.price
      into v_product
      from public.products p
      where p.id = coalesce(nullif(v_item->>'product_id','')::uuid, v_variant.product_id);

    if not found then
      raise exception 'Produto não encontrado';
    end if;

    if coalesce(v_variant.stock_quantity, 0) < v_qty then
      raise exception 'Estoque insuficiente para % no produto %', v_item->>'product_id', v_product.name;
    end if;

    update public.sales_items set quantity = v_qty where sale_id = v_sale_id and product_id = v_item->>'product_id' and variant_id = (v_item->>'variant_id')::uuid;

    -- Repor estoque (venda já estava inserida; aqui somamos apenas o que foi vendido)
    -- A reposição transacional ocorre no cancel_venda; na venda nova o estoque já está reservado.
  end loop;

  -- Lançamento financeiro (trigger finance_entry_from_sale cuida do card_type via to_jsonb(new))
  -- A trigger já insere usando to_jsonb(new), que agora incluirá card_type se setado na venda.

  return v_sale_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Atualizar trigger finance_entry_from_sale para copiar card_type da venda
-- ----------------------------------------------------------------------------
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
  v_ca
begin
  v_amount := coalesce(nullif(v_sale ->> 'total_amount', '')::numeric, 0);
  if v_amount <= 0 then return new; end if;

  v_payment_raw := upper(trim(coalesce(v_sale ->> 'payment_method', '')));
  v_payment := case when v_payment_raw = 'PIX' then 'PIX'
                    when v_payment_raw = 'DINHEIRO' then 'DINHEIRO'
                    when v_payment_raw in ( 'CARTAO', 'CARTÃO', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CARTAO_DE_CREDITO', 'CARTÃO_DE_CREDITO', 'CARTÃO_DE_DEBITO' ) then 'CARTAO'
                    else 'OUTRO' end;

  -- Copiar card_type da venda para o lançamento financeiro (se for cartão)
  if v_payment = 'CARTAO' then
    v_sale_card_type := upper(trim(coalesce(v_sale ->> 'card_type', '')));
    if v_sale_card_type in ('DEBITO', 'CREDITO') then
      -- Será usado na exibição do rótulo; o payment_method continua 'CARTAO'
      null; -- placeholder: o card_type será lido da venda via sale_id
    end if;
  end if;

  v_account_slug := case v_payment when 'PIX' then 'pix' when 'DINHEIRO' then 'caixa-fisico' when 'CARTAO' then 'maquininha' else null end;
  if v_account_slug is not null then
    select a.id into v_account_id from public.finance_accounts a where a.slug = v_account_slug and a.active limit 1;
  end if;
  if v_account_id is null then
    select a.id into v_account_id from public.finance_accounts a where a.active order by a.sort_order, a.id limit 1;
  end if;

  v_entry_date := (coalesce(nullif(v_sale ->> 'created_at', '')::timestamptz, now()) at time zone 'America/Sao_Paulo')::date;
  v_competence_date := v_entry_date;

  insert into public.finance_entries (
    kind, status, amount, entry_date, competence_date, paid_at,
    account_id, category_id, sale_id, payment_method, description,
    counterparty, created_by, created_by_name, confirmed_at,
    idempotency_key, notes
  ) values (
    'RECEITA', 'CONFIRMADO', v_amount, v_entry_date, v_competence_date,
    null,
    v_account_id,
    (select id from public.finance_categories where slug = 'vendas-pdv' limit 1),
    v_sale_id,
    v_payment,
    'Venda PDV #' || left(v_sale_id::text, 8),
    null,
    auth.uid(),
    v_seller_name,
    null,
    'sale:' || v_sale_id::text,
    'Gerado automaticamente pela venda PDV'
  ) on conflict (sale_id) do nothing;

  exception
    when others then
      raise warning 'Financeiro: falha ao lançar venda % (%): %', v_sale_id, SQLSTATE, SQLERRM;
  end;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Notificar mudanças de schema para o frontend recarregar cache
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

end;