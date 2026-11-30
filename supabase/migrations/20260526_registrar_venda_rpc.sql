-- RPC registrar_venda: atômica, idempotente na definição, compatível com frontend.
-- Usa colunas reais: sales(seller_id,seller_name,customer_name,total_amount,payment_method)
-- sale_items(product_id,variant_id,product_name,size,quantity,unit_price,subtotal)
-- product_variants.stock_quantity

drop function if exists public.registrar_venda(jsonb, text);
drop function if exists public.registrar_venda(text, jsonb);
drop function if exists public.registrar_venda(jsonb, text, text, text);

create or replace function public.registrar_venda(
  p_payment_method text default null,
  p_items jsonb default '[]'::jsonb,
  p_seller_name text default null,
  p_customer_name text default null,
  -- compatibilidade legada
  p_forma_pagamento text default null,
  p_quantidade integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public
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
begin
  v_seller := auth.uid();
  if v_seller is null then
    raise exception 'Não autenticado';
  end if;

  v_payment := coalesce(nullif(p_payment_method, ''), nullif(p_forma_pagamento, ''));
  if v_payment not in ('pix', 'dinheiro', 'cartao') then
    raise exception 'Forma de pagamento inválida';
  end if;

  select coalesce(p.name, p.nome, 'Vendedor') into v_seller_name
  from public.profiles p where p.id = v_seller;
  v_seller_name := coalesce(nullif(p_seller_name, ''), v_seller_name, 'Vendedor');

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Itens da venda são obrigatórios';
  end if;

  insert into public.sales (seller_id, seller_name, customer_name, total_amount, payment_method)
  values (v_seller, v_seller_name, nullif(p_customer_name, ''), 0, v_payment)
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce(
      nullif(v_item->>'quantity', '')::int,
      nullif(v_item->>'quantidade', '')::int,
      p_quantidade,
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

revoke all on function public.registrar_venda(text, jsonb, text, text, text, integer) from public;
grant execute on function public.registrar_venda(text, jsonb, text, text, text, integer) to authenticated;

notify pgrst, 'reload schema';
