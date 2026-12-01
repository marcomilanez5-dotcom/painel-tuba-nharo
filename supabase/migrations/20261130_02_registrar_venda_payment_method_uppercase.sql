-- ============================================================================
-- Security/compat corrective — registrar_venda payment_method uppercase
-- NÃO aplicar automaticamente. Revisar antes de rodar no Supabase.
--
-- Problema:
--   RPC inseria payment_method em minúsculas (pix/dinheiro/cartao), mas
--   sales.payment_method CHECK aceita apenas PIX, DINHEIRO, CARTAO.
--
-- Correção:
--   - Normaliza p_payment_method com upper(trim(...)).
--   - Mapeia PIX -> PIX, DINHEIRO -> DINHEIRO, CARTAO/CREDITO/DEBITO e
--     variantes de cartão -> CARTAO.
--   - Insere payment_method canônico em maiúsculas em public.sales.
--
-- Compatibilidade live (colunas confirmadas):
--   - products: id, name, price
--   - product_variants: id, product_id, size, stock_quantity
--
-- Preserva:
--   - assinatura live: public.registrar_venda(uuid,text,text,text,jsonb)
--   - SECURITY DEFINER, SET search_path = public, pg_temp
--   - auth.uid() como seller_id efetivo e gate de role vendedor/presidencia
--   - uso de p_items, baixa atômica de estoque e idempotência da definição
--   - REVOKE/GRANT restritivos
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

  if v_role is null or v_role not in ('vendedor', 'presidencia') then
    raise exception using
      errcode = '42501',
      message = 'Sem permissão para registrar venda.';
  end if;

  v_payment_raw := upper(trim(coalesce(p_payment_method, '')));
  v_payment := case
    when v_payment_raw = 'PIX' then 'PIX'
    when v_payment_raw = 'DINHEIRO' then 'DINHEIRO'
    when v_payment_raw in ('CARTAO', 'CARTÃO', 'CREDITO', 'CRÉDITO', 'DEBITO', 'DÉBITO',
                           'CARTAO_CREDITO', 'CARTAO_DEBITO', 'CARTAO DE CREDITO', 'CARTAO DE DEBITO',
                           'CARTÃO DE CRÉDITO', 'CARTÃO DE DÉBITO')
      then 'CARTAO'
    when position('CART' in v_payment_raw) > 0 then 'CARTAO'
    when position('CRED' in v_payment_raw) > 0 then 'CARTAO'
    when position('DEB' in v_payment_raw) > 0 then 'CARTAO'
    else null
  end;

  if v_payment is null then
    raise exception 'Forma de pagamento inválida. Use PIX, DINHEIRO ou CARTAO.';
  end if;

  v_seller_name := coalesce(nullif(trim(coalesce(p_seller_name, '')), ''), v_seller_name, 'Vendedor');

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
      raise exception 'Estoque insuficiente';
    end if;

    v_unit := coalesce(
      nullif(v_item->>'unit_price','')::numeric,
      nullif(v_item->>'preco_unitario','')::numeric,
      v_product.price,
      0
    );
    v_subtotal := round((v_unit * v_qty)::numeric, 2);

    update public.product_variants
       set stock_quantity = coalesce(v_variant.stock_quantity, 0) - v_qty
     where id = v_variant.id;

    insert into public.sale_items (
      sale_id, product_id, variant_id, product_name, size, quantity, unit_price, subtotal
    ) values (
      v_sale_id,
      v_product.id,
      v_variant.id,
      coalesce(nullif(v_item->>'product_name',''), v_product.name, 'Produto'),
      coalesce(nullif(v_item->>'size',''), v_variant.size, 'Único'),
      v_qty,
      v_unit,
      v_subtotal
    );

    v_total := v_total + v_subtotal;
  end loop;

  v_total := round(v_total::numeric, 2);
  if v_total <= 0 then
    raise exception 'Total da venda inválido';
  end if;

  update public.sales set total_amount = v_total where id = v_sale_id;
  return v_sale_id;
end;
$$;

revoke all on function public.registrar_venda(uuid, text, text, text, jsonb) from public;
revoke all on function public.registrar_venda(uuid, text, text, text, jsonb) from anon;
revoke all on function public.registrar_venda(uuid, text, text, text, jsonb) from service_role;
grant execute on function public.registrar_venda(uuid, text, text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
