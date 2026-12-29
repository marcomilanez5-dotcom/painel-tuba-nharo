-- ============================================================================
-- Alinhamento de funções/RPC produção x código (Bloco A) — 29/12/2026
-- Idempotente. Aplicar após 20261229_01_schema_alignment.sql.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Patrimônio: RPC atômica de movimentação com 12 argumentos
--    (inclui p_new_quantity_total / p_new_quantity_available no ajuste).
--    Remove a sobrecarga legada de 9 argumentos para evitar ambiguidade.
-- ----------------------------------------------------------------------------
drop function if exists public.registrar_movimentacao_patrimonio(
  uuid, text, numeric, text, text, text, text, text, text
);

create or replace function public.registrar_movimentacao_patrimonio(
  p_item_id uuid,
  p_type text,
  p_qty numeric default 1,
  p_origin text default null,
  p_dest text default null,
  p_resp text default null,
  p_auth text default null,
  p_reason text default null,
  p_notes text default null,
  p_movement_date timestamptz default now(),
  p_new_quantity_total numeric default null,
  p_new_quantity_available numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item public.patrimony_items%rowtype;
  v_type text;
  v_qty numeric(12,2);
  v_new_total numeric(12,2);
  v_new_available numeric(12,2);
  v_new_location text;
  v_new_condition text;
  v_new_active boolean;
  v_dest text;
  v_origin text;
  v_resp text;
  v_auth text;
  v_reason text;
  v_notes text;
  v_movement_date timestamptz;
  v_movement_qty numeric(12,2);
  v_movement_id uuid;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Autenticação obrigatória.';
  end if;

  if not public.is_patrimony_manager() then
    raise exception using errcode = '42501', message = 'Sem permissão para movimentar patrimônio.';
  end if;

  if p_item_id is null then
    raise exception 'Item inválido.';
  end if;

  v_type := upper(btrim(coalesce(p_type, '')));
  if v_type not in ('EMPRESTIMO', 'DEVOLUCAO', 'TRANSFERENCIA', 'MANUTENCAO', 'BAIXA', 'AJUSTE') then
    raise exception 'Tipo de movimentação inválido.';
  end if;

  select *
    into v_item
  from public.patrimony_items
  where id = p_item_id
  for update;

  if not found then
    raise exception 'Item não encontrado.';
  end if;

  v_qty := coalesce(p_qty, 0);
  v_new_total := coalesce(v_item.quantity_total, 0);
  v_new_available := coalesce(v_item.quantity_available, 0);
  v_new_location := v_item.location;
  v_new_condition := coalesce(v_item.condition_state, 'BOM');
  v_new_active := coalesce(v_item.active, true);
  v_dest := nullif(btrim(coalesce(p_dest, '')), '');
  v_origin := nullif(btrim(coalesce(p_origin, v_item.location, '')), '');
  v_resp := nullif(btrim(coalesce(p_resp, '')), '');
  v_auth := nullif(btrim(coalesce(p_auth, '')), '');
  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  v_notes := nullif(btrim(coalesce(p_notes, '')), '');
  v_movement_date := coalesce(p_movement_date, now());

  if v_type = 'EMPRESTIMO' then
    if v_qty <= 0 then
      raise exception 'Quantidade de empréstimo deve ser maior que zero.';
    end if;
    if v_qty > v_new_available then
      raise exception 'Quantidade indisponível para empréstimo.';
    end if;
    v_new_available := v_new_available - v_qty;
    v_movement_qty := v_qty;

  elsif v_type = 'DEVOLUCAO' then
    if v_qty <= 0 then
      raise exception 'Quantidade de devolução deve ser maior que zero.';
    end if;
    v_new_available := least(v_new_total, v_new_available + v_qty);
    v_movement_qty := v_qty;

  elsif v_type = 'TRANSFERENCIA' then
    if v_dest is null then
      raise exception 'Destino é obrigatório na transferência.';
    end if;
    v_new_location := v_dest;
    v_movement_qty := greatest(coalesce(v_qty, 0), 1);

  elsif v_type = 'MANUTENCAO' then
    v_new_condition := 'MANUTENCAO';
    v_movement_qty := greatest(coalesce(v_qty, 0), 1);

  elsif v_type = 'BAIXA' then
    if v_qty <= 0 then
      raise exception 'Quantidade de baixa deve ser maior que zero.';
    end if;
    if v_qty > v_new_total then
      raise exception 'Quantidade de baixa maior que o total do item.';
    end if;
    v_new_total := v_new_total - v_qty;
    v_new_available := least(v_new_available, v_new_total);
    if v_new_total = 0 then
      v_new_condition := 'BAIXADO';
      v_new_active := false;
    end if;
    v_movement_qty := v_qty;

  elsif v_type = 'AJUSTE' then
    v_new_total := greatest(0, coalesce(p_new_quantity_total, v_new_total));
    v_new_available := greatest(0, coalesce(p_new_quantity_available, v_new_available));
    if v_new_available > v_new_total then
      raise exception 'Disponível não pode ser maior que total no ajuste.';
    end if;
    v_movement_qty := greatest(abs(v_new_total - coalesce(v_item.quantity_total, 0)), 1);
  end if;

  if v_new_available < 0 or v_new_total < 0 or v_new_available > v_new_total then
    raise exception 'Estado de quantidade inválido.';
  end if;

  insert into public.patrimony_movements (
    item_id,
    movement_type,
    quantity,
    origin_location,
    destination_location,
    responsible_name,
    authorized_by,
    reason,
    movement_date,
    notes,
    created_by
  ) values (
    v_item.id,
    v_type,
    v_movement_qty,
    v_origin,
    v_dest,
    v_resp,
    v_auth,
    v_reason,
    v_movement_date,
    v_notes,
    auth.uid()
  )
  returning id into v_movement_id;

  update public.patrimony_items
     set quantity_total = v_new_total,
         quantity_available = v_new_available,
         location = v_new_location,
         condition_state = v_new_condition,
         active = v_new_active,
         updated_at = now()
   where id = v_item.id;

  return v_movement_id;
end;
$$;

revoke all on function public.registrar_movimentacao_patrimonio(uuid, text, numeric, text, text, text, text, text, text, timestamptz, numeric, numeric) from public;
revoke all on function public.registrar_movimentacao_patrimonio(uuid, text, numeric, text, text, text, text, text, text, timestamptz, numeric, numeric) from anon;
grant execute on function public.registrar_movimentacao_patrimonio(uuid, text, numeric, text, text, text, text, text, text, timestamptz, numeric, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Vendas: definição canônica de registrar_venda
--    (normaliza forma de pagamento e aceita fallbacks de quantidade/preço)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 3. Provisionamento de perfis: inclui role 'patrimonio' na lista permitida
-- ----------------------------------------------------------------------------
create or replace function public.provisionar_perfil(
  p_user_id uuid,
  p_email text,
  p_name text,
  p_role text
)
returns table (
  id uuid,
  email text,
  name text,
  role text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_actor uuid;
  v_actor_role text;
  v_email text;
  v_name text;
  v_role text;
  v_allowed_roles text[] := array[
    'vendedor','presidencia','produtos','financeiro','esportes',
    'eventos','social','marketing','secretaria','patrocinios','patrimonio'
  ];
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception using errcode = '42501', message = 'Não autenticado.';
  end if;

  select pr.role into v_actor_role
  from public.profiles pr
  where pr.id = v_actor;

  if v_actor_role is distinct from 'presidencia' then
    raise exception using errcode = '42501', message = 'Somente a presidência pode criar ou atualizar perfis.';
  end if;

  if p_user_id is null then
    raise exception using errcode = '22023', message = 'p_user_id é obrigatório.';
  end if;

  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_name := nullif(trim(coalesce(p_name, '')), '');
  v_role := nullif(lower(trim(coalesce(p_role, ''))), '');

  if v_email is null then
    raise exception using errcode = '22023', message = 'E-mail é obrigatório.';
  end if;

  if v_name is null then
    raise exception using errcode = '22023', message = 'Nome é obrigatório.';
  end if;

  if v_role is null or not (v_role = any(v_allowed_roles)) then
    raise exception using errcode = '22023', message = 'Role inválida ou não permitida.';
  end if;

  return query
  insert into public.profiles as p (id, email, name, role)
  values (p_user_id, v_email, v_name, v_role)
  on conflict (id) do update
    set email = excluded.email,
        name = excluded.name,
        role = excluded.role
  returning p.id, p.email, p.name, p.role;
end;
$$;

revoke all on function public.provisionar_perfil(uuid, text, text, text) from public;
revoke all on function public.provisionar_perfil(uuid, text, text, text) from anon;
revoke all on function public.provisionar_perfil(uuid, text, text, text) from service_role;
grant execute on function public.provisionar_perfil(uuid, text, text, text) to authenticated;

notify pgrst, 'reload schema';

commit;
