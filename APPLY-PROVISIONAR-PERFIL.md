# APPLY-PROVISIONAR-PERFIL.md — Provisionamento de perfis (somente presidência)

**Status:** Pronto para aplicação manual no Supabase. **NÃO executar automaticamente.**  
**Migração:** `supabase/migrations/20261128_03_provisionar_perfil_presidencia.sql`

## Aviso

- **Não aplicar automaticamente.** Revisar e executar manualmente no Supabase SQL Editor.
- Sem `service_role` no frontend. Sem desativar RLS.
- A função permite criar/atualizar perfis apenas para usuário autenticado com role `presidencia`.

## SQL final completo

```sql
-- ============================================================================
-- Provisionamento de perfis — somente presidência
-- NÃO aplicar automaticamente. Revisar antes de rodar no Supabase.
--
-- Regras:
--   - SECURITY DEFINER, SET search_path = public, pg_temp
--   - valida auth.uid() autenticado
--   - somente role presidencia pode criar/atualizar perfis
--   - insere/atualiza public.profiles (id, email, name, role)
--   - não usa service_role no frontend; não desativa RLS
-- ============================================================================

alter table public.profiles
  add column if not exists email text;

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
declare
  v_actor uuid;
  v_actor_role text;
  v_email text;
  v_name text;
  v_role text;
  v_allowed_roles text[] := array[
    'vendedor','presidencia','produtos','financeiro','esportes',
    'eventos','social','marketing','secretaria','patrocinios'
  ];
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception using
      errcode = '42501',
      message = 'Não autenticado.';
  end if;

  select pr.role into v_actor_role
  from public.profiles pr
  where pr.id = v_actor;

  if v_actor_role is distinct from 'presidencia' then
    raise exception using
      errcode = '42501',
      message = 'Somente a presidência pode criar ou atualizar perfis.';
  end if;

  if p_user_id is null then
    raise exception using
      errcode = '22023',
      message = 'p_user_id é obrigatório.';
  end if;

  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_name := nullif(trim(coalesce(p_name, '')), '');
  v_role := nullif(lower(trim(coalesce(p_role, ''))), '');

  if v_name is null then
    raise exception using
      errcode = '22023',
      message = 'Nome é obrigatório.';
  end if;

  if v_role is null or not (v_role = any(v_allowed_roles)) then
    raise exception using
      errcode = '22023',
      message = 'Role inválida ou não permitida.';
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
```

## Instruções de aplicação manual (SQL Editor Supabase)

1. Abra o Supabase Dashboard do projeto.
2. Vá em **SQL Editor** > **New query**.
3. Copie **todo** o SQL acima (ou o conteúdo de `supabase/migrations/20261128_03_provisionar_perfil_presidencia.sql`).
4. Cole no SQL Editor e clique **Run**.
5. Confirme ausência de erros.

### PowerShell (Windows) — copiar SQL para área de transferência

```powershell
Get-Content -Raw "supabase/migrations/20261128_03_provisionar_perfil_presidencia.sql" | Set-Clipboard
```

## Consultas de verificação (assinatura e grants)

### 1) Assinatura da função

```sql
select
  n.nspname as schema,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as args,
  pg_get_function_result(p.oid) as returns,
  p.prosecdef as security_definer,
  p.proconfig as config
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'provisionar_perfil';
```

**Esperado:** `args = uuid, text, text, text`, `security_definer = true`, config contendo `search_path=public, pg_temp`.

### 2) Grants/EXECUTE

```sql
select
  grantee,
  privilege_type
from information_schema.role_routine_grants
where routine_schema = 'public'
  and routine_name = 'provisionar_perfil'
order by grantee, privilege_type;
```

**Esperado:** `authenticated` com `EXECUTE`. Não deve haver `PUBLIC`, `anon` ou `service_role` com EXECUTE.

### 3) Coluna email em profiles

```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'profiles'
  and column_name = 'email';
```

**Esperado:** coluna `email` existente.

## Pós-aplicação

- [ ] Rodar `node scripts/e2e-provisionar-perfil.mjs` com credenciais E2E.
- [ ] Confirmar que presidência consegue chamar RPC e financeiro/produtos recebem 42501.