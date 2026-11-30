#!/usr/bin/env node
/**
 * E2E negativo — A1 registrar_venda RBAC (SECURITY-AUDIT.md)
 * ---------------------------------------------------------------------------
 * Valida que public.registrar_venda:
 *   - NEGA produtos/financeiro com SQLSTATE 42501
 *   - PERMITE vendedor/presidencia passar pelo gate de role
 *
 * Segurança/dados:
 *   - sem service_role, sem desativar RLS
 *   - NÃO cria vendas reais: chama RPC com p_items=[] e pagamento válido.
 *     Após o gate de role, a função deve falhar com "Itens da venda são
 *     obrigatórios" ANTES de inserir sale/sale_items ou baixar estoque.
 *   - não altera dados reais
 *
 * Observação:
 *   - Antes da migração 20261128_01_security_a1_m1_hardening.sql, os casos
 *     produtos/financeiro devem FALHAR (vulnerabilidade ainda presente).
 *   - Após aplicar a migração, devem PASSAR.
 *
 * Env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *   E2E_EMAIL_FINANCEIRO / E2E_PASSWORD_FINANCEIRO
 *   E2E_EMAIL_PRODUTOS / E2E_PASSWORD_PRODUTOS
 *   E2E_EMAIL_VENDEDOR / E2E_PASSWORD_VENDEDOR
 *   E2E_EMAIL_PRESIDENCIA / E2E_PASSWORD_PRESIDENCIA
 *   E2E_REPORT_PATH (opcional, default relatorio-security-a1-registrar-venda.json)
 * ---------------------------------------------------------------------------
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const envFile = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : ''
const fromFile = (k) => envFile.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? ''
const env = (k) => String(process.env[k] ?? fromFile(k) ?? '').trim()

const url = env('VITE_SUPABASE_URL').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
const anonKey = env('VITE_SUPABASE_ANON_KEY')
const reportPath = env('E2E_REPORT_PATH') || 'relatorio-security-a1-registrar-venda.json'

const roles = ['financeiro', 'produtos', 'vendedor', 'presidencia']
const creds = Object.fromEntries(roles.map((r) => [r, {
  email: env(`E2E_EMAIL_${r.toUpperCase()}`) || (r === 'vendedor' ? env('E2E_VENDEDOR_EMAIL') : ''),
  password: env(`E2E_PASSWORD_${r.toUpperCase()}`) || (r === 'vendedor' ? env('E2E_VENDEDOR_PASSWORD') : ''),
}]))

const report = []
const rec = (test, status, detail = '') => {
  report.push({ test, status, detail })
  console.log(`${status.padEnd(4)} ${test}${detail ? ` — ${detail}` : ''}`)
}
const ok = (t, d) => rec(t, 'PASS', d)
const fail = (t, d) => rec(t, 'FAIL', d)
const skip = (t, d) => rec(t, 'SKIP', d)
const info = (t, d) => rec(t, 'INFO', d)

function makeClient() {
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

async function login(role) {
  const c = creds[role]
  if (!c?.email || !c?.password) {
    skip(`auth.${role}`, 'credenciais não definidas')
    return null
  }
  const client = makeClient()
  const { data, error } = await client.auth.signInWithPassword({ email: c.email, password: c.password })
  if (error) {
    fail(`auth.${role}`, `${error.code ?? ''} ${error.message}`.trim())
    return null
  }
  const { data: profile, error: pErr } = await client
    .from('profiles')
    .select('id,name,role')
    .eq('id', data.user.id)
    .maybeSingle()
  if (pErr || !profile) {
    fail(`profile.${role}`, pErr?.message || 'perfil não encontrado')
    return null
  }
  ok(`auth.${role}`, `role=${profile.role} id=${data.user.id}`)
  return { client, user: data.user, profile }
}

function isPermissionDenied(error) {
  const msg = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase()
  return (
    error?.code === '42501' ||
    msg.includes('42501') ||
    msg.includes('sem permissão') ||
    msg.includes('permission denied') ||
    msg.includes('not authorized')
  )
}

function isExpectedAllowedGateError(error) {
  const msg = `${error?.message ?? ''}`.toLowerCase()
  // Passou pelo gate de role e falhou antes de mutar dados.
  return (
    msg.includes('itens da venda são obrigatórios') ||
    msg.includes('itens da venda sao obrigatorios')
  )
}

async function testDenied(role, session) {
  const label = `rbac.registrar_venda.${role}`
  if (!session) { skip(label, 'sem sessão'); return }
  const { data, error } = await session.client.rpc('registrar_venda', {
    p_seller_id: session.user.id,
    p_seller_name: 'TESTE_SEGURANCA',
    p_customer_name: 'TESTE_SEGURANCA',
    p_payment_method: 'pix',
    p_items: [],
  })

  if (!error) {
    fail(label, `RPC retornou sucesso (${String(data)}) — esperado 42501; possível vulnerabilidade ou migração ausente`)
    return
  }
  if (isPermissionDenied(error)) {
    ok(label, `${error.code ?? ''} ${error.message}`.trim())
    return
  }
  fail(label, `erro inesperado: ${error.code ?? ''} ${error.message}`.trim())
}

async function testAllowed(role, session) {
  const label = `rbac.registrar_venda.${role}`
  if (!session) { skip(label, 'sem sessão'); return }
  const { data, error } = await session.client.rpc('registrar_venda', {
    p_seller_id: session.user.id,
    p_seller_name: 'TESTE_SEGURANCA',
    p_customer_name: 'TESTE_SEGURANCA',
    p_payment_method: 'pix',
    p_items: [],
  })

  if (!error) {
    // Não deveria acontecer com itens vazios; se acontecer, é inesperado.
    fail(label, `RPC retornou sucesso (${String(data)}) com itens vazios — comportamento inesperado; verificar se criou venda real`)
    return
  }
  if (isExpectedAllowedGateError(error)) {
    ok(label, `passou gate de role; falhou com validação segura: ${error.message}`)
    return
  }
  if (isPermissionDenied(error)) {
    fail(label, `role autorizada foi negada: ${error.code ?? ''} ${error.message}`.trim())
    return
  }
  fail(label, `erro inesperado: ${error.code ?? ''} ${error.message}`.trim())
}

function writeReport() {
  const payload = {
    timestamp: new Date().toISOString(),
    summary: {
      pass: report.filter((r) => r.status === 'PASS').length,
      fail: report.filter((r) => r.status === 'FAIL').length,
      skip: report.filter((r) => r.status === 'SKIP').length,
      info: report.filter((r) => r.status === 'INFO').length,
    },
    checks: report,
    notes: [
      'Teste não cria vendas reais: usa p_items=[] para falhar após gate de role.',
      'Antes da migração 20261128_01_security_a1_m1_hardening.sql, produtos/financeiro podem FALHAR neste teste.',
    ],
  }
  fs.writeFileSync(reportPath, JSON.stringify(payload, null, 2), 'utf8')
  console.log(`\nRelatório salvo: ${reportPath}`)
  return payload
}

async function main() {
  info('env', `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'}`)
  if (!url || !anonKey) {
    fail('env.supabase', 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes')
    return
  }

  const sessions = {}
  for (const role of roles) {
    sessions[role] = await login(role)
  }

  // Negativos: devem ser negados com 42501
  await testDenied('produtos', sessions.produtos)
  await testDenied('financeiro', sessions.financeiro)

  // Positivos: devem passar gate de role e falhar com validação segura (sem mutação)
  await testAllowed('vendedor', sessions.vendedor)
  await testAllowed('presidencia', sessions.presidencia)
}

(async () => {
  try {
    await main()
  } catch (e) {
    fail('fatal', e?.stack || e?.message || String(e))
  } finally {
    const payload = writeReport()
    process.exit(payload.summary.fail > 0 ? 1 : 0)
  }
})()
