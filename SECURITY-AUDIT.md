# Auditoria de Segurança — Painel AAAMCTN

**Data:** 2026-11-30  
**Escopo:** `src/`, `supabase/`, configuração de deploy (`vercel.json`, `.env.example`, `index.html`)  
**Método:** revisão estática source-first do código do repositório, rotas/guards, integração Supabase, tratamento de inputs e configuração. Não houve teste intrusivo contra infraestrutura externa, nem uso de `service_role`.

## Resumo executivo

Não foram identificadas credenciais `service_role` no frontend, nem uso de `dangerouslySetInnerHTML`/`eval`. As rotas sensíveis estão protegidas por guards de autenticação e papel no cliente, e as chamadas ao Supabase usam o cliente anon com RLS/RPC como fronteira real de autorização. Foram aplicadas correções defensivas de configuração e higiene.

## Achados e tratamento

### Corrigido nesta auditoria

| ID | Severidade | Achado | Evidência | Correção aplicada |
|---|---|---|---|---|
| S1 | Média | Fallback hardcoded de URL Supabase e criação de cliente mesmo sem configuração completa | `src/lib/supabase.js` tinha URL padrão do projeto e criava `createClient` sem `storageKey` explícito | Removido fallback hardcoded; URL/chave lidas apenas de env; cliente só é criado quando configurado; adicionado `auth.storageKey: 'tuba-nharo-auth'`; em ausência de env, app entra em `DEMO_MODE` com `supabase=null`. |
| S2 | Baixa | Ausência de headers de segurança HTTP no deploy | `vercel.json` tinha apenas rewrite SPA | Adicionados headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. |
| S3 | Baixa | Emoji decorativo em labels/ações (ruído de UI) | `PDV.jsx`, `Secretaria.jsx`, `Eventos.jsx`, `Esportes.jsx`, `Patrocinios.jsx` | Emojis removidos de labels, mantendo ícones lucide e texto claro. |

### Observações (sem exploração confirmada)

| ID | Severidade | Observação | Estado | Recomendação |
|---|---|---|---|---|
| O1 | Alta (dependente do backend) | Guards de rota são controle de UX, não fronteira de segurança. Autorização real depende de RLS/policies/RPCs no Supabase. | Mitigado no cliente; confirmação depende do banco | Manter RLS ativo em todas as tabelas sensíveis; revisar policies para cada role; garantir `SECURITY DEFINER` com `search_path` fixo e validação de `auth.uid()`/role nas RPCs. |
| O2 | Média | RPCs chamáveis pelo cliente anon autenticado (`registrar_venda`, `validar_vendedor_pin`, `provisionar_perfil`, `finance_closing_totals`) dependem de validação server-side. | Já há migrações de hardening no repo; aplicação no Supabase não foi verificada por este agente | Aplicar/revisar migrações de segurança pendentes no Supabase e validar com testes E2E negativos. Não usar `service_role` no frontend. |
| O3 | Média | Validação de inputs é majoritariamente client-side/UX; Supabase parametriza queries, mas regras de negócio devem ser reforçadas no banco. | Sem evidência de SQL injection via cliente Supabase | Adicionar constraints/checks no banco para valores, status, enums, tamanhos e referências; validar payloads em RPCs. |
| O4 | Baixa | Uploads/arquivos dependem de validação de bucket, MIME, tamanho e policies no Supabase Storage. | Não validado por acesso ao projeto live | Restringir buckets por role, validar MIME/tamanho no cliente e no backend/policy, usar nomes de arquivo seguros. |
| O5 | Informativa | `.env` local está gitignored; `.env.example` contém apenas placeholders. | OK | Manter segredos fora do git; rotacionar chaves apenas em caso de exposição real. |

## Verificações realizadas

- Busca por `service_role`, chaves hardcoded, `dangerouslySetInnerHTML`, `eval`, `new Function`, `document.write`: sem ocorrências perigosas no código de app.
- Busca por `target="_blank"` sem `rel`: nenhuma ocorrência.
- Revisão de `Guards.jsx`, `rotas.js`, `App.jsx`: rotas sensíveis cobertas por autenticação e checagem de role; `SoDiretoria` limita acesso por slug/role.
- Revisão de `supabase.js` e `AuthContext.jsx`: cliente anon, persistência de sessão, sem `service_role`; modo demo isolado quando env ausente.
- Revisão de `vercel.json`/`index.html`: adicionados headers defensivos no deploy.

## Limitações

- Não foi possível validar RLS/policies/triggers/RPCs efetivamente aplicados no Supabase live.
- Não houve pentest ativo, fuzzing, ou validação de storage buckets/configuração de Auth no projeto Supabase.
- A segurança final depende da configuração do Supabase (RLS, RPCs, Storage, Auth, rate limits) e do ambiente Vercel.