-- ============================================================================
-- Security hardening — A1/M1 (SECURITY-AUDIT.md)
-- NÃO aplicar automaticamente. Revisar antes de rodar no Supabase.
--
-- Assinatura REAL confirmada no Supabase live (pg_proc):
--   public.registrar_venda(uuid, text, text, text, jsonb)
-- Parâmetros:
--   1) p_seller_id      uuid
--   2) p_seller_name    text
--   3) p_customer_name  text
--   4) p_payment_method text
--   5) p_items          jsonb
--
-- A1: registrar_venda
--   - SECURITY DEFINER
--   - SET search_path = public, pg_temp
--   - exige auth.uid() não nulo
--   - exige profiles.role in ('vendedor','presidencia')
--   - nega explicitamente demais roles com SQLSTATE 42501
--   - preserva assinatura/contrato do PDV, baixa atômica de estoque
--
-- M3: finance_closings_before
--   - reabertura exige auth.uid() não nulo e role presidencia
-- ============================================================================

create or replace function public.registrar_venda(
  p_seller_id uuid,
  p_seller_name text,
  p_customer_name text,
  p_payment_method text,
  p_items jsonb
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
  v_payment text;
  v_seller uuid;
  v_seller_name text;
  v_role text;
begin
  v_seller := auth.uid();
  if v_seller is null then
    raise exception 'Não autenticado';
  end if;

  select p.role, coalesce(p.name, p.nome, 'Vendedor')
    into v_role, v_seller_name
  from public.profiles p
  where p.id = v_seller;

  if v_role not in ('vendedor', 'presidencia') then
    raise exception using
      errcode = '42501',
      message = 'Sem permissão para registrar venda.';
  end if;

  v_payment := lower(trim(coalesce(p_payment_method, '')));
  if v_payment not in ('pix', 'dinheiro', 'cartao') then
    raise exception 'Forma de pagamento inválida';
  end if;

  v_seller_name := coalesce(nullif(trim(p_seller_name), ''), v_seller_name, 'Vendedor');

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Itens da venda são obrigatórios';
  end if;

  insert into public.sales (seller_id, seller_name, customer_name, total_amount, payment_method)
  values (v_seller, v_seller_name, nullif(trim(coalesce(p_customer_name, '')), ''), 0, v_payment)
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce(
      nullif(v_item->>'quantity', '')::int,
      nullif(v_item->>'quantidade', '')::int,
      1
    ));

    select pv.id, pv.product_id, pv.size, pv.stock_quantity, pv.tamanho, pv.estoque
      into v_variant
      from public.product_variants pv
     where pv.id = (v_item->>'variant_id')::uuid
     for update;

    if not found then
      raise exception 'Variante não encontrada';
    end if;

    select p.id, p.name, p.nome, p.price, p.preco, p.preco_venda
      into v_product
      from public.products p
     where p.id = coalesce(nullif(v_item->>'product_id','')::uuid, v_variant.product_id);

    if not found then
      raise exception 'Produto não encontrado';
    end if;

    if coalesce(v_variant.stock_quantity, v_variant.estoque, 0) < v_qty then
      raise exception 'Estoque insuficiente';
    end if;

    v_unit := coalesce(
      nullif(v_item->>'unit_price','')::numeric,
      nullif(v_item->>'preco_unitario','')::numeric,
      v_product.price,
      v_product.preco_venda,
      v_product.preco,
      0
    );
    v_subtotal := v_unit * v_qty;

    update public.product_variants
       set stock_quantity = coalesce(stock_quantity, estoque, 0) - v_qty
     where id = v_variant.id;

    insert into public.sale_items (
      sale_id, product_id, variant_id, product_name, size, quantity, unit_price, subtotal
    ) values (
      v_sale_id,
      v_product.id,
      v_variant.id,
      coalesce(nullif(v_item->>'product_name',''), v_product.name, v_product.nome, 'Produto'),
      coalesce(nullif(v_item->>'size',''), v_variant.size, v_variant.tamanho, 'Único'),
      v_qty,
      v_unit,
      v_subtotal
    );

    v_total := v_total + v_subtotal;
  end loop;

  update public.sales set total_amount = v_total where id = v_sale_id;
  return v_sale_id;
end;
$$;

revoke all on function public.registrar_venda(uuid, text, text, text, jsonb) from public;
grant execute on function public.registrar_venda(uuid, text, text, text, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- M3: reabertura de fechamento exige sessão autenticada e presidência
-- ----------------------------------------------------------------------------

create or replace function public.finance_closings_before()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_tot record;
begin
  if new.period_end < new.period_start then
    raise exception 'period_end não pode ser menor que period_start.';
  end if;

  if new.status = 'REABERTO' then
    if auth.uid() is null then
      raise exception using
        errcode = '42501',
        message = 'Autenticação obrigatória para reabrir fechamento.';
    end if;

    if not public.is_presidencia() then
      raise exception using
        errcode = '42501',
        message = 'Somente a presidência pode reabrir um fechamento.';
    end if;

    new.reopen_reason := nullif(trim(coalesce(new.reopen_reason, '')), '');
    if new.reopen_reason is null then
      raise exception 'Informe o motivo da reabertura.';
    end if;

    new.reopened_at := coalesce(new.reopened_at, now());
    new.reopened_by := coalesce(new.reopened_by, auth.uid());
  end if;

  if new.status = 'FECHADO' then
    new.closed_at := coalesce(new.closed_at, now());
    new.closed_by := coalesce(new.closed_by, auth.uid());
  end if;

  if tg_op = 'INSERT'
     or (new.status = 'FECHADO' and old.status is distinct from 'FECHADO') then
    select *
      into v_tot
    from public.finance_closing_totals(new.account_id, new.period_start, new.period_end);

    if not found then
      raise exception 'Conta % não encontrada para o fechamento.', new.account_id;
    end if;

    new.opening_balance := coalesce(new.opening_balance, v_tot.opening_balance);
    new.total_in := v_tot.total_in;
    new.total_out := v_tot.total_out;
  end if;

  new.expected_balance :=
    coalesce(new.opening_balance, 0)
    + coalesce(new.total_in, 0)
    - coalesce(new.total_out, 0);

  return new;
end;
$$;

notify pgrst, 'reload schema';
