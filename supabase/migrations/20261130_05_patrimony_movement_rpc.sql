-- Correção de integridade (Gatekeeper #1): movimentação de patrimônio atômica.
-- MIGRAÇÃO PROPOSTA - NÃO APLICAR AUTOMATICAMENTE.
-- Revisar antes de executar. Depende de 20261130_04_patrimony_module.sql.

begin;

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

notify pgrst, 'reload schema';

commit;
