# APRENDIZADOS_SISTEMA — AAAMCTN

> Registro contínuo de ciclos erro/correção (Guardião + Consertador).
> Destino primário (Obsidian/HP 2000): `Z:\cerebro-atletica\seguranca\APRENDIZADOS_SISTEMA.md`
> Status deste ambiente: **Z: não montado / inacessível nesta sessão** (fallback local em `docs/seguranca/`).

## 2026-12-05 — Auditoria inicial (Gatekeeper) — módulo Patrimônio (não commitado)

- **Contexto:** Auditoria pré-publicação das alterações locais (módulo `Patrimônio` + ajustes de auth/rotas/guards).
- **Erro/Risco encontrado:**
  - **[ALTO][Integridade]** `src/lib/patrimonyApi.js::registrarMovimentacao` calcula estoque/estado no cliente e executa **duas escritas não atômicas** (`insert` em `patrimony_movements` + `update` em `patrimony_items`). Permite inconsistência em falha parcial e race condition; viola regra de integridade no banco/RPC.
  - **[MÉDIO][Controle de acesso]** `supabase/migrations/20261130_04_patrimony_module.sql` cria view `public.patrimony_items_public` com `security_invoker=false` e `GRANT SELECT` para `authenticated`. Qualquer usuário autenticado (não só presidência/patrimônio) pode ler itens ativos via API/view, enquanto a UI restringe. Frente deve ser fechada no banco (ou view/grant ajustados ao modelo desejado).
  - **[MÉDIO][Dependência de schema]** Migração inclui etapa manual para aceitar role `patrimonio` em `profiles.role` (constraint). Sem aplicar/validar, provisão/login de perfil patrimônio pode falhar.
  - **[MÉDIO][Verificação pendente]** `src/context/AuthContext.jsx::concluirPrimeiroAcesso` atualiza `profiles` direto do cliente (`name/email/primeiro_acesso`). Exige confirmação de RLS no banco: update somente na própria linha e bloqueio de alteração de `role`/campos sensíveis.
  - **[BAIXO][Hardening]** `grant usage, select on sequence public.patrimony_item_code_seq to authenticated` permite consumo de sequência por qualquer autenticado (gap de código). Avaliar reduzir privilégio.
  - **[INFO][Dev]** `vite.config.js` define `server.allowedHosts = true` (ok para dev; não usar como configuração de produção).
- **Como resolver (regra):**
  - Mover `registrarMovimentacao` para RPC SECURITY DEFINER atômica no banco (validar item, papel, quantidade, transição de estado, inserir movimento e atualizar item na mesma transação). Cliente apenas chama RPC.
  - Restringir leitura pública de patrimônio ao papel autorizado (ou manter view só para autenticados autorizados via RPC/guard DB) e alinhar grants.
  - Validar/aplicar etapa de constraint `profiles.role` para incluir `patrimonio` antes de deploy.
  - Confirmar políticas RLS de `profiles` (self-update limitado; role imutável pelo usuário).
- **Status:** **REPROVADO** (bloqueado para deploy até correção da atomicidade/integridade do patrimônio).
- **Links:** [[Patrimônio]] [[RLS]] [[RPC]] [[Integridade]] [[Gatekeeper]] [[AAAMCTN]]

## 2026-12-05 — Correção aplicada (Consertador) + Revalidação (Guardião)

- **Contexto:** Correção autorizada pelo usuário para bloqueadores #1 e #2 do módulo Patrimônio.
- **Correções aplicadas (mínimas):**
  - **#1 Integridade atômica:** criada RPC `public.registrar_movimentacao_patrimonio(...)` em `supabase/migrations/20261130_05_patrimony_movement_rpc.sql` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, validação de auth/role via `is_patrimony_manager()`, `FOR UPDATE` no item, validação de quantidade/transição, `INSERT` em `patrimony_movements` + `UPDATE` em `patrimony_items` na mesma transação, `created_by = auth.uid()`, `REVOKE` public/anon + `GRANT EXECUTE` authenticated).
  - **#1 Cliente:** `src/lib/patrimonyApi.js` removida lógica client-side de cálculo/duas escritas; passou a chamar a RPC e recarregar o item do banco (fonte de verdade).
  - **#2 View/permissão:** `supabase/migrations/20261130_04_patrimony_module.sql` ajustada para `patrimony_items_public` com `security_invoker=true` + filtro `public.is_patrimony_manager()` e revokes explícitos (sem exposição a anon; sem depender de front-end).
- **Validação:** `npm run build` **PASSOU** (Vite build ok).
- **Veredito Guardião:** **APROVADO NO CÓDIGO (com pré-condições de banco)**.
- **Pré-condições antes de deploy/uso real:**
  - Aplicar migrations `20261130_04_patrimony_module.sql` e `20261130_05_patrimony_movement_rpc.sql` no Supabase (revisadas, não automáticas).
  - Confirmar/aplicar constraint de `profiles.role` para aceitar `patrimonio` (etapa manual comentada na 04).
  - Confirmar RLS de `profiles`: self-update apenas da própria linha; `role` imutável pelo usuário.
- **Lição/Regra:** movimentação de estoque/estado **nunca** pode ser calculada no cliente nem persistida em duas escritas separadas; usar RPC atômica com lock (`FOR UPDATE`), validação de permissão e escrita única transacional. Views "públicas" internas devem respeitar papel no banco (RLS/security_invoker/filtro), não só na UI.
- **Links:** [[Patrimônio]] [[RPC]] [[RLS]] [[Integridade]] [[FOR UPDATE]] [[Consertador]] [[Gatekeeper]] [[AAAMCTN]]

## 2026-12-05 — Integração Escritório HP 2000 (Obsidian + Telegram)

- **Obsidian (HP 2000):** cofre detectado na raiz de `Z:\` (montagem Tailscale). Log sincronizado com sucesso em `Z:\seguranca\APRENDIZADOS_SISTEMA.md` e `\\100.109.159.106\cerebro\seguranca\APRENDIZADOS_SISTEMA.md` (fallback local mantido em `docs/seguranca/APRENDIZADOS_SISTEMA.md`).
- **Telegram:** criado script `scripts/notify-telegram.mjs` (lê `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` do ambiente ou `.env` sem expor segredos; envia via `https://api.telegram.org/bot<TOKEN>/sendMessage`). Nesta sessão as credenciais não estavam presentes no ambiente, portanto envio real não executado; script pronto para uso no escritório/HP 2000.
- **Regra operacional:** em erro crítico não resolvido após 3 tentativas, executar `node scripts/notify-telegram.mjs "🚨 ALERTA CRÍTICO DE ERRO: O Consertador não conseguiu corrigir [arquivo/função]. Causa: [erro]. Ação necessária."`.
- **Links:** [[Segurança]] [[Patrimônio]] [[Auditoria]] [[Obsidian]] [[Telegram]] [[AAAMCTN]]
