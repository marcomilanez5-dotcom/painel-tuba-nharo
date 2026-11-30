# APPLY-SECURITY-MIGRATION.md — A1/M1 Hardening

**Status:** Pronto para aplicação manual no Supabase. **NÃO aplicado automaticamente.**  
**Data de revisão:** 2026-11-27

## Migrações (aplicar em ordem)

1. **`supabase/migrations/20261128_01_security_a1_m1_hardening.sql`** — base A1+M3 (registrar_venda assinatura live + finance_closings_before).
2. **`supabase/migrations/20261128_02_security_a1_registrar_venda_profiles_fix.sql`** — corretiva A1 pós-E2E live (profiles.name, gate antes de consultas falhas, REVOKE de PUBLIC/anon/service_role).

> A migração 02 é autocontida para `registrar_venda` e pode ser aplicada após 01. Se 01 ainda não foi aplicada, aplicar 01 e depois 02.

## 1) Assinatura real confirmada (pg_proc live)

**`public.registrar_venda(uuid, text, text, text, jsonb)`**

| # | Parâmetro | Tipo | Significado |
|---:|---|---|---|
| 1 | `p_seller_id` | `uuid` | ID vendedor enviado pelo cliente (função usa `auth.uid()`) |
| 2 | `p_seller_name` | `text` | Nome do vendedor (fallback perfil) |
| 3 | `p_customer_name` | `text` | Cliente (opcional) |
| 4 | `p_payment_method` | `text` | `pix` / `dinheiro` / `cartao` |
| 5 | `p_items` | `jsonb` | Itens da venda |

## 2) Correções na migração 02

- Substitui referência a `p.nome` por `pr.name` ao ler `public.profiles` (coluna real: `name`).
- Gate `auth.uid()` + role `vendedor/presidencia` ocorre **antes** de qualquer consulta que possa falhar.
- `REVOKE ALL ON FUNCTION public.registrar_venda(uuid, text, text, text, jsonb) FROM PUBLIC;`
- `REVOKE ALL ON FUNCTION public.registrar_venda(uuid, text, text, text, jsonb) FROM anon;`
- `REVOKE ALL ON FUNCTION public.registrar_venda(uuid, text, text, text, jsonb) FROM service_role;`
- `GRANT EXECUTE ON FUNCTION public.registrar_venda(uuid, text, text, text, jsonb) TO authenticated;`
- Preserva `SECURITY DEFINER`, `SET search_path = public, pg_temp`, assinatura, baixa atômica e idempotência.

## 3) Aplicação manual (SQL Editor Supabase) — procedimento exato

1. Abra o Supabase Dashboard do projeto.
2. Vá em **SQL Editor** > **New query**.
3. Copie **todo** o conteúdo de `supabase/migrations/20261128_01_security_a1_m1_hardening.sql`, cole e clique **Run**.
4. Crie **New query**, copie **todo** o conteúdo de `supabase/migrations/20261128_02_security_a1_registrar_venda_profiles_fix.sql`, cole e clique **Run**.

### PowerShell (Windows) — copiar SQL para área de transferência

```powershell
Get-Content -Raw "supabase/migrations/20261128_01_security_a1_m1_hardening.sql" | Set-Clipboard
# colar e executar no SQL Editor, depois:
Get-Content -Raw "supabase/migrations/20261128_02_security_a1_registrar_venda_profiles_fix.sql" | Set-Clipboard
```

## 4) Pós-aplicação recomendado

- [ ] Confirmar assinatura ativa: `registrar_venda(uuid,text,text,text,jsonb)`.
- [ ] Rodar `node scripts/e2e-security-a1-registrar-venda.mjs`.
- [ ] Smoke test PDV com vendedor/presidencia.
- [ ] Confirmar que financeiro/produtos recebem 42501.
- [ ] Confirmar reabertura de fechamento restrita à presidência.