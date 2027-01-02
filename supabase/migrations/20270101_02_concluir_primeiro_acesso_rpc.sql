-- ============================================================================
-- RPC concluir_primeiro_acesso — 01/01/2027
-- SECURITY DEFINER: atualiza SOMENTE a linha de auth.uid() e retorna a linha.
-- Motivo: update direto .from('profiles') podia ser bloqueado silenciosamente
-- por RLS (0 linhas, sem erro), mantendo primeiro_acesso=true no banco.
-- Idempotente: create or replace + add column if not exists.
-- ============================================================================

begin;

-- Colunas usadas pelo fluxo de primeiro acesso (no-op se já existirem).
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists primeiro_acesso boolean;

create or replace function public.concluir_primeiro_acesso(p_name text, p_email text)
returns public.profiles
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid;
  v_row  public.profiles;
begin
  v_uid := auth.uid();

  if v_uid is null then
    raise exception 'Sessão inválida: usuário não autenticado.' using errcode = 'P0001';
  end if;

  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Informe seu nome completo.' using errcode = 'P0001';
  end if;

  if p_email is null or length(btrim(p_email)) = 0 then
    raise exception 'Informe seu e-mail pessoal.' using errcode = 'P0001';
  end if;

  update public.profiles
     set name            = btrim(p_name),
         email           = lower(btrim(p_email)),
         primeiro_acesso = false
   where id = v_uid
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Perfil não encontrado para o usuário autenticado.' using errcode = 'P0001';
  end if;

  return v_row;
end;
$$;

revoke execute on function public.concluir_primeiro_acesso(text, text) from anon, public;
grant execute on function public.concluir_primeiro_acesso(text, text) to authenticated;

notify pgrst, 'reload schema';

commit;
