# SECURITY-AUDIT.md — Painel Tubá-Nharô (pré-Fase 4 Relatórios)

**Data:** 2026-11-27  
**Escopo:** Auditoria somente leitura (código, SQL/migrations, configuração, scripts E2E). **Nenhum arquivo de aplicação, banco, policy, Storage ou dado real foi alterado.**  
**Validação:** `npm run build` executado ao final (somente validação).

## Metodologia

- Revisão estática de: `src/context/AuthContext.jsx`, `src/lib/rotas.js`, `src/components/Guards.jsx`, `src/App.jsx`, `src/lib/supabase.js`, `src/lib/api.js`, `src/lib/financeApi.js`, `src/context/DataContext.jsx`, páginas/componentes Financeiro/Produtos/Diretoria, scripts E2E.
- Revisão SQL: `supabase/schema.sql`, `supabase/produtos.sql`, `supabase/migrations/20260526_*`, `supabase/migrations/20261127_01_financeiro_core.sql`, `02_financeiro_views.sql`, `03_financeiro_sales.sql`, `04_financeiro_storage.sql`, `supabase/financeiro-fase1-completo.sql`.
- Buscas por: `service_role`, chaves hardcoded, nomes antigos de coluna, policies RLS, grants, SECURITY DEFINER, triggers, views, RPCs.
- Limitação: sem acesso ao banco live/Supabase Dashboard; achados de RLS/policies são baseados no **repositório**. Onde há drift conhecido, está indicado.

## Resumo Executivo

| Severidade | Qtde | Status |
|---|---:|---|
| Crítico | 0 | — |
| Alto | 2 | A1 mitigado no repo (migração pendente de aplicação); A2 drift live conhecido |
| Médio | 6 | M1/M3 mitigados no repo (migração pendente); demais recomendados |
| Baixo | 7 | Higiene/defesa em profundidade |

**Atualização 2026-11-27 (correção repo, sem aplicar no DB):** criadas/revisadas migrações `supabase/migrations/20261128_01_security_a1_m1_hardening.sql` (A1+M3 base) e `supabase/migrations/20261128_02_security_a1_registrar_venda_profiles_fix.sql` (corretiva A1 pós-E2E live: `profiles.name`, gate antes de consultas falhas, REVOKE de PUBLIC/anon/service_role). Assinatura real confirmada: `registrar_venda(uuid,text,text,text,jsonb)`. E2E negativo: `scripts/e2e-security-a1-registrar-venda.mjs`. Guia: `APPLY-SECURITY-MIGRATION.md`. **Migrações NÃO aplicadas no Supabase.**

**Principais riscos remanescentes:** drift conhecido de RLS live em `product_quotes` para role `produtos` (A2). Não foi encontrado uso de `service_role` no app/scripts cliente, nem credencial service_role hardcoded.

## Achados Detalhados

### ALTO

#### A1 — RPC `registrar_venda` sem restrição de role (bypass RBAC por chamada direta)
- **Severidade:** Alto
- **Status:** **Mitigado no repo; migração pendente de aplicação no Supabase.**
- **Evidência:**
  - `supabase/migrations/20260526_registrar_venda_rpc.sql:10-129` — função `SECURITY DEFINER`, `set search_path = public`, valida apenas `auth.uid()`; não valida `profiles.role`.
  - `supabase/migrations/20260526_registrar_venda_rpc.sql:127` — `grant execute ... to authenticated`.
  - `src/lib/api.js` usa `supabase.rpc('registrar_venda', ...)` (camada normal), mas qualquer cliente autenticado com anon key pode chamar RPC diretamente.
- **Impacto:** Usuário autenticado com role não autorizada para PDV (ex.: `financeiro`, `produtos`, outra diretoria) pode criar venda, inserir itens e decrementar estoque via RPC direta, contornando guards de UI.
- **Correção no repo:** `supabase/migrations/20261128_01_security_a1_m1_hardening.sql` (base) + `supabase/migrations/20261128_02_security_a1_registrar_venda_profiles_fix.sql` (corretiva, não aplicadas).
  - Assinatura real confirmada via `pg_proc` live: `public.registrar_venda(uuid,text,text,text,jsonb)` — `p_seller_id uuid, p_seller_name text, p_customer_name text, p_payment_method text, p_items jsonb`.
  - `CREATE OR REPLACE FUNCTION`, `REVOKE ALL` e `GRANT EXECUTE` usam exatamente essa assinatura (sem sobrecarga, sem params legados).
  - `SECURITY DEFINER`; `SET search_path = public, pg_temp`.
  - Gate `auth.uid()` + role `vendedor/presidencia` antes de consultas que possam falhar; leitura de perfil usa `profiles.name` (corrigido, sem `p.nome`).
  - Nega demais roles explicitamente com `SQLSTATE 42501` e mensagem `Sem permissão para registrar venda.`.
  - Preserva contrato PDV (`src/lib/api.js`, `scripts/e2e-produtos.mjs`), baixa atômica de estoque e comportamento.
  - `REVOKE ALL ... FROM PUBLIC, anon, service_role; GRANT EXECUTE ... TO authenticated;`.
- **Validação prevista:** `scripts/e2e-security-a1-registrar-venda.mjs` (negativo para produtos/financeiro; positivo controlado para vendedor/presidencia sem criar venda real, usando itens vazios após check de role).

#### A2 — Drift conhecido de RLS live em `product_quotes` para role `produtos`
- **Severidade:** Alto
- **Evidência:**
  - Repositório define escrita para `presidencia,produtos`: `supabase/migrations/20260526_create_suppliers_product_quotes.sql:65-68`, `supabase/produtos.sql:71-75`.
  - Checkpoint operacional: E2E produtos reportou `42501 new row violates row-level security policy for table "product_quotes"` para role `produtos` no live (bloqueio conhecido). Não validado ao vivo nesta auditoria.
- **Impacto:** Role `produtos` pode ficar impedida de cadastrar cotações no ambiente live, quebrando fluxo esperado.
- **Recomendação:** Comparar policies live vs repo no Supabase SQL Editor; aplicar migration/policy idempotente correspondente. Reexecutar `node scripts/e2e-produtos-role.mjs` após correção.

### MÉDIO

#### M1 — Guards/RBAC apenas no cliente; confiança correta no RLS, mas cobertura de RLS de produtos/sales depende de migrations aplicadas
- **Severidade:** Médio
- **Evidência:**
  - Guards client-side: `src/components/Guards.jsx:47-132`, `src/lib/rotas.js:13-28`, `src/App.jsx:25-50`.
  - RLS repo: `supabase/schema.sql:117-155` (leitura básica); escrita produtos/variantes em `supabase/produtos.sql:77-87`; suppliers/quotes em `supabase/produtos.sql:59-75` e `20260526_create_suppliers_product_quotes.sql:45-68`. Não há policies de INSERT em `sales/sale_items` no schema.sql; inserção depende da RPC SECURITY DEFINER.
- **Impacto:** Se policies de escrita/leitura esperadas não estiverem aplicadas no live, o comportamento real pode divergir do esperado. UI impede navegação, mas não substitui RLS.
- **Recomendação:** Checklist de deploy deve incluir verificação de policies live para `products`, `product_variants`, `suppliers`, `product_quotes`, `sales`, `sale_items`, todas `finance_*` e bucket `finance-receipts`.

#### M2 — `registrar_venda` com `search_path = public` (sem `pg_temp`)
- **Severidade:** Médio
- **Evidência:** `supabase/migrations/20260526_registrar_venda_rpc.sql:24` — `set search_path = public`.
- **Impacto:** Endurecimento abaixo do padrão usado em funções financeiras (`public, pg_temp`). Risco baixo em Supabase gerenciado, mas recomendável padronizar.
- **Recomendação:** Alterar para `set search_path = public, pg_temp`.

#### M3 — Triggers de fechamento/reabertura permitem bypass lógico quando `auth.uid()` é nulo
- **Severidade:** Médio
- **Status:** **Mitigado no repo; migração pendente de aplicação no Supabase.**
- **Evidência:** `supabase/migrations/20261127_01_financeiro_core.sql:604-612` — reabertura só bloqueada se `auth.uid() is not null and not public.is_presidencia()`.
- **Impacto:** Em contexto sem `auth.uid()` (ex.: service_role, SQL privilegiado), trigger não bloqueia reabertura por falta de presidência. Hoje mitigado por não uso de service_role; defesa em profundidade fraca.
- **Correção no repo:** `supabase/migrations/20261128_01_security_a1_m1_hardening.sql` altera `public.finance_closings_before` para exigir `auth.uid()` não nulo e `public.is_presidencia()` verdadeira antes de reabrir; retorna `SQLSTATE 42501` em negação.

#### M4 — RLS de `finance_entries`/`finance_closings` UPDATE é ampla; regras críticas dependem de triggers
- **Severidade:** Médio
- **Evidência:**
  - `finance_entries: update` usando apenas `is_financeiro()` — `supabase/migrations/20261127_01_financeiro_core.sql:845-849`.
  - `finance_closings: update` usando apenas `is_financeiro()` — `...:889-893`.
  - Triggers impõem regras: `finance_entries_before` (`454-543`), `finance_closings_before` (`591-651`).
- **Impacto:** RLS não expressa sozinha a regra de negócio (ex.: reabrir só presidência, confirmado imutável). Se trigger for removido/alterado incorretamente, a RLS permitiria mais do que o desejado.
- **Recomendação:** Manter triggers como fonte de verdade e adicionar testes SQL de regressão. Considerar políticas WITH CHECK adicionais para estados sensíveis (ex.: fechamento FECHADO->REABERTO somente presidência) se compatível com fluxo.

#### M5 — `AuthContext` tem fallback de demo por e-mail quando Supabase não configurado
- **Severidade:** Médio
- **Evidência:** `src/context/AuthContext.jsx:12-16,64-76`. `src/lib/supabase.js:11` define `DEMO_MODE` quando config ausente.
- **Impacto:** Misconfiguração de ambiente (URL/anon ausentes) pode habilitar perfil demo local em memória. Não dá acesso ao Supabase real sem chaves, mas pode confundir testes/operadores e expor UI admin em ambiente mal configurado.
- **Recomendação:** Restringir demo a `import.meta.env.DEV` explícito ou flag `VITE_DEMO_MODE=true`. Em produção build, falhar fechado com tela de configuração.

#### M6 — Fallback de URL Supabase hardcoded no código
- **Severidade:** Médio (baixo operacional, mas evita portabilidade/configuração acidental)
- **Evidência:** `src/lib/supabase.js:3` — `supabaseUrl` default para projeto real.
- **Impacto:** Build sem `VITE_SUPABASE_URL` pode apontar para projeto inesperado se anon key for fornecida; dificulta isolamento de ambientes. Também vaza identificador do projeto no source.
- **Recomendação:** Remover default hardcoded; exigir env explícita. Falhar com erro claro em `isSupabaseConfigured`.

### BAIXO

#### B1 — `.env` local contém anon key real (gitignored)
- **Severidade:** Baixo
- **Evidência:** `.env:1-2` contém URL e `VITE_SUPABASE_ANON_KEY` real; `.gitignore:5-8` ignora `.env` e `.env.*` com exceção `.env.example`.
- **Impacto:** Anon key é pública por design; risco real é baixo. Porém pode ser copiada/colada acidentalmente em logs/issues.
- **Recomendação:** Manter gitignore; evitar compartilhar `.env`. Considerar rotacionar anon key apenas se houver abuso de RLS, não por exposição normal.

#### B2 — `schema.sql` desatualizado/drift em relação a migrations
- **Severidade:** Baixo
- **Evidência:** `supabase/schema.sql:52-115` define `registrar_venda` antiga com `quantidade`/`price`; policies e colunas não refletem Fase 1 Financeiro e ajustes posteriores. Migrations mais recentes existem em `supabase/migrations/*`.
- **Impacto:** Risco operacional: alguém aplicar schema antigo ou tomar decisões erradas.
- **Recomendação:** Marcar `schema.sql` como legado ou atualizar/gerar snapshot alinhado às migrations. Documentar ordem canônica.

#### B3 — Mapeamentos defensivos para nomes antigos de coluna
- **Severidade:** Baixo
- **Evidência:** `src/lib/api.js:25,67,76,81,91-94,126,131-133,201-205,214,331,340,345,367-368,428,481` mapeia `nome/name`, `preco/price/preco_venda`, `estoque/stock_quantity/stock/quantity`, `tamanho/size`.
- **Impacto:** Aumenta tolerância a drift, mas pode mascarar inconsistências de schema. Não foram encontradas queries SQL diretas usando nomes antigos como coluna primária; selects usam `*`.
- **Recomendação:** Após estabilização do schema, reduzir fallbacks e registrar contrato de colunas. Adicionar testes de contrato.

#### B4 — Console logs diagnósticos em produção
- **Severidade:** Baixo
- **Evidência:** `src/context/DataContext.jsx:45,49,59,65`; `src/lib/api.js:37,42,45`; `src/context/AuthContext.jsx:53,57,84`.
- **Impacto:** Exposição de metadados operacionais no console do navegador (quantidades, erros Supabase). Sem segredos, mas ruído e leve vazamento de informação.
- **Recomendação:** Gate por `import.meta.env.DEV` ou logger com níveis.

#### B5 — Ausência de tratamento de loading/erro em páginas placeholder simples
- **Severidade:** Baixo
- **Evidência:** `src/pages/Diretoria.jsx` não possui estado loading/erro próprio (é placeholder estático/roteador para Produtos/Financeiro). `src/pages/Financeiro.jsx` delega para `FinanceiroDashboard`, que possui loading/erro.
- **Impacto:** Baixo; páginas não fazem fetch próprio. 
- **Recomendação:** Manter padrão: toda página com fetch deve ter loading, erro e retry.

#### B6 — Grants amplos a `authenticated` em tabelas financeiras (RLS compensa)
- **Severidade:** Baixo
- **Evidência:** `supabase/migrations/20261127_01_financeiro_core.sql:912-920` concede `select,insert,update,delete` em tabelas financeiras; `finance_audit_log` só `select`.
- **Impacto:** Sem RLS, seria crítico; com RLS ativo e policies corretas, risco residual baixo. Auditoria depende de RLS+triggers.
- **Recomendação:** Manter RLS como pré-requisito de deploy. Considerar grants mínimos por papel se o modelo evoluir.

#### B7 — E2E scripts dependem de disciplina de prefixos; cleanup pode ser parcial sob RLS
- **Severidade:** Baixo
- **Evidência:** `scripts/e2e-financeiro-anexos.mjs`, `e2e-financeiro-ui.mjs`, `e2e-financeiro.mjs` usam prefixos `TESTE_*`, não usam service_role e possuem cleanup/finally. Cleanup de sobras pode ser limitado pelo papel autenticado.
- **Impacto:** Resíduo de dados de teste se execução falhar em meio a restrições. Sem impacto em dados reais.
- **Recomendação:** Rodar E2E com credenciais de presidência quando necessário para cleanup. Manter verificação final de sobras (já adicionada no anexos).

## Observações Positivas

- **Sem `service_role` no app cliente.** Buscas não encontraram `service_role` em `src` ou `.env.example`; scripts E2E declaram explicitamente não usar.
- **RLS habilitado** nas tabelas financeiras no repo (`20261127_01_financeiro_core.sql:759-765`) e no Storage (`20261127_04_financeiro_storage.sql` com policies `is_financeiro()`).
- **Views financeiras com `security_invoker = true`** (`20261127_02_financeiro_views.sql`), preservando RLS das tabelas base.
- **Triggers financeiras** reforçam regras críticas: imutabilidade de confirmado, cancelamento com motivo, período fechado, reabertura por presidência, auditoria.
- **`finance_entry_from_sale`** é idempotente por `sale_id` e usa `ON CONFLICT (sale_id) DO NOTHING`; falhas não bloqueiam venda (`WARNING`).
- **Storage privado** `finance-receipts`: bucket privado, 10MB, MIME limitado, policies por `is_financeiro()`.

## Checklist de Correções

- [x] **A1 (repo)**: Migrações `20261128_01_security_a1_m1_hardening.sql` (base) e `20261128_02_security_a1_registrar_venda_profiles_fix.sql` (corretiva: `profiles.name`, gate antes de consultas falhas, REVOKE de PUBLIC/anon/service_role) com assinatura real `registrar_venda(uuid,text,text,text,jsonb)`, `auth.uid()` obrigatório, role `vendedor/presidencia`, `SQLSTATE 42501` e `search_path = public, pg_temp`. **Pendente aplicar no Supabase.**
- [ ] **A2**: Aplicar/validar policy live de `product_quotes` para `produtos`; reexecutar `scripts/e2e-produtos-role.mjs`.
- [ ] **M1**: Verificar policies live para products/product_variants/suppliers/product_quotes/sales/sale_items e todas finance_*. (A1 reduz risco de bypass via RPC; verificação live ainda necessária.)
- [ ] **M2**: Ajustar `search_path` da RPC `registrar_venda`. (Coberto pela migração A1; pendente aplicar.)
- [x] **M3 (repo)**: Trigger `finance_closings_before` endurecido na mesma migração para exigir `auth.uid()` e presidência na reabertura. **Pendente aplicar no Supabase.**
- [ ] **M4**: Adicionar testes SQL/regressão para regras de trigger+RLS (confirmado imutável, fechamento/reabertura).
- [ ] **M5**: Restringir demo mode a DEV/flag explícita; produção deve falhar fechado.
- [ ] **M6**: Remover fallback hardcoded de `VITE_SUPABASE_URL` em `src/lib/supabase.js`.
- [ ] **B1**: Confirmar `.env` nunca versionado; manter higiene de segredos.
- [ ] **B2**: Atualizar/marcar `schema.sql` como legado.
- [ ] **B3**: Planejar redução de fallbacks de colunas antigas após estabilidade.
- [ ] **B4**: Gate de logs diagnósticos para DEV.
- [ ] **B5**: Manter padrão loading/erro/retry em novas páginas com fetch.
- [ ] **B6**: Revisar grants mínimos se modelo de papéis mudar.
- [ ] **B7**: Manter cleanup E2E com verificação final de sobras.

## Validação de Build

- `npm run build`: **PASS** (Vite build concluído; aviso pré-existente de chunk > 500 kB).

## Fora de Escopo / Limitações

- Não foi feita validação live no Supabase (RLS efetiva, policies aplicadas, Storage, RPCs em produção) por ser auditoria somente leitura sem credenciais operacionais de admin.
- `schema.sql` e algumas migrations podem não refletir estado live exato; checklist de deploy deve incluir diff live.
- Não houve teste de penetração ativo; achados são por revisão estática.