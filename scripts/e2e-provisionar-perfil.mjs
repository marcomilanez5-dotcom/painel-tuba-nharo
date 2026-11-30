#!/usr/bin/env node
/**
 * E2E — provisionar_perfil (RPC SECURITY DEFINER)
 * ---------------------------------------------------------------------------
 * Valida:
 *   - presidencia consegue chamar public.provisionar_perfil (gate passa)
 *   - financeiro e produtos recebem SQLSTATE 42501
 *
 * Segurança/dados:
 *   - sem service_role, sem desativar RLS
 *   - usa dados de teste com prefixo TESTE_USER_
 *   - usa UUID aleatório para p_user_id; se o FK auth.users impedir insert,
 *     23503 é tratado como "gate de presidência passou, sem mutação real"
 *   - cleanup em finally (somente prefixo TESTE_USER_)
 *
 * Env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *   E2E_EMAIL_PRESIDENCIA / E2E_PASSWORD_PRESIDENCIA
 *   E2E_EMAIL_FINANCEIRO / E2E_PASSWORD_FINANCEIRO
 *   E2E_EMAIL_PRODUTOS / E2E_PASSWORD_PRODUTOS
 *   E2E_REPORT_PATH (opcional, default relatorio-provisionar-perfil.json)
 * ---------------------------------------------------------------------------
 */
import fs from 'node:fs'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const PREFIX = 'TESTE_USER_'
const RUN = Date.now().toString(36).toUpperCase()

const envFile = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : ''
const fromFile = (k) => envFile.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? ''
const env = (k) => String(process.env[k] ?? fromFile(k) ?? '').trim()

const url = env('VITE_SUPABASE_URL').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
const anonKey = env('VITE_SUPABASE_ANON_KEY')
const reportPath = env('E2E_REPORT_PATH') || 'relatorio-provisionar-perfil.json'

const creds = {
  presidencia: { email: env('E2E_EMAIL_PRESIDENCIA'), password: env('E2E_PASSWORD_PRESIDENCIA') },
  financeiro: { email: env('E2E_EMAIL_FINANCEIRO'), password: env('E2E_PASSWORD_FINANCEIRO') },
  produtos: { email: env('E2E_EMAIL_PRODUTOS'), password: env('E2E_PASSWORD_PRODUTOS') },
}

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

function randomUuid() {
  return crypto.randomUUID()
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

function isDenied(error) {
  const msg = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase()
  return error?.code === '42501' || msg.includes('42501') || msg.includes('somente a presidência')
}

function isFkOrSafeSchemaError(error) {
  // 23503 = foreign_key_violation (auth.users não tem o UUID aleatório) — gate passou.
  const code = String(error?.code ?? '')
  const msg = `${error?.message ?? ''}`.toLowerCase()
  return code === '23503' || msg.includes('foreign key') || msg.includes('auth.users')
}

const createdProfileIds = []
let pres = null

async function cleanup() {
  console.log('\n--- CLEANUP ---')
  if (!pres?.client) { skip('cleanup', 'sem sessão de presidência'); return }

  // Limpar perfis de teste criados por id (somente se prefixo TESTE_USER_)
  for (const id of createdProfileIds) {
    try {
      const { data: row, error: readErr } = await pres.client
        .from('profiles')
        .select('id,name,email')
        .eq('id', id)
        .maybeSingle()
      if (readErr) { info('cleanup.read', `${id}: ${readErr.message}`); continue }
      if (!row) continue
      const name = String(row.name || '')
      const email = String(row.email || '')
      if (!name.startsWith(PREFIX) && !email.toLowerCase().startsWith(PREFIX.toLowerCase())) {
        skip('cleanup.skip', `${id}: não é TESTE_USER_`)
        continue
      }
      const { error } = await pres.client.from('profiles').delete().eq('id', id)
      if (error) fail('cleanup.delete', `${id}: ${error.message}`)
      else ok('cleanup.delete', id)
    } catch (e) {
      fail('cleanup.exception', `${id}: ${e?.message || String(e)}`)
    }
  }

  // Varredura defensiva por prefixo TESTE_USER_ (nome/email)
  try {
    const { data: leftovers, error } = await pres.client
      .from('profiles')
      .select('id,name,email')
      .or(`name.ilike.${PREFIX}%,email.ilike.${PREFIX.toLowerCase()}%`)
    if (error) {
      info('cleanup.leftovers.scan', error.message)
      return
    }
    for (const row of leftovers ?? []) {
      if (createdProfileIds.includes(row.id)) continue
      const name = String(row.name || '')
      const email = String(row.email || '')
      if (!name.startsWith(PREFIX) && !email.toLowerCase().startsWith(PREFIX.toLowerCase())) continue
      const { error: delErr } = await pres.client.from('profiles').delete().eq('id', row.id)
      if (delErr) info('cleanup.leftover.delete', `${row.id}: ${delErr.message}`)
      else ok('cleanup.leftover.delete', row.id)
    }
  } catch (e) {
    info('cleanup.leftovers', e?.message || String(e))
  }
}

function writeReport() {
  const payload = {
    timestamp: new Date().toISOString(),
    prefix: PREFIX,
    summary: {
      pass: report.filter((r) => r.status === 'PASS').length,
      fail: report.filter((r) => r.status === 'FAIL').length,
      skip: report.filter((r) => r.status === 'SKIP').length,
      info: report.filter((r) => r.status === 'INFO').length,
    },
    checks: report,
    notes: [
      'Presidência pode passar pelo gate; se FK auth.users bloquear UUID aleatório, 23503 é tratado como PASS de autorização sem mutação.',
      'Somente dados TESTE_USER_ são alvo de cleanup.',
    ],
  }
  fs.writeFileSync(reportPath, JSON.stringify(payload, null, 2), 'utf8')
  console.log(`\nRelatório salvo: ${reportPath}`)
  return payload
}

async function main() {
  info('env', `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'}`)
  if (!url || !anonKey) { fail('env.supabase', 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes'); return }

  pres = await login('presidencia')
  const fin = await login('financeiro')
  const prod = await login('produtos')

  // Presidência deve conseguir chamar (gate passa)
  if (!pres) {
    skip('rbac.provisionar_perfil.presidencia', 'sem sessão presidência')
  } else {
    const testId = randomUuid()
    const payload = {
      p_user_id: testId,
      p_email: `${PREFIX.toLowerCase()}${RUN.toLowerCase()}@example.test`,
      p_name: `${PREFIX}Perfil ${RUN}`,
      p_role: 'vendedor',
    }
    const { data, error } = await pres.client.rpc('provisionar_perfil', payload)
    if (error) {
      if (isDenied(error)) {
        fail('rbac.provisionar_perfil.presidencia', `negado indevidamente: ${error.code ?? ''} ${error.message}`.trim())
      } else if (isFkOrSafeSchemaError(error)) {
        ok('rbac.provisionar_perfil.presidencia', `gate de presidência passou; FK/schema bloqueou mutação segura: ${error.code ?? ''} ${error.message}`.trim())
      } else {
        fail('rbac.provisionar_perfil.presidencia', `erro inesperado: ${error.code ?? ''} ${error.message}`.trim())
      }
    } else {
      const row = Array.isArray(data) ? data[0] : data
      if (row?.id) createdProfileIds.push(row.id)
      ok('rbac.provisionar_perfil.presidencia', `RPC executada id=${row?.id ?? 'n/a'}`)
    }
  }

  // Financeiro deve ser negado
  if (!fin) {
    skip('rbac.provisionar_perfil.financeiro', 'sem sessão financeiro')
  } else {
    const { error } = await fin.client.rpc('provisionar_perfil', {
      p_user_id: randomUuid(),
      p_email: `${PREFIX.toLowerCase()}fin-${RUN.toLowerCase()}@example.test`,
      p_name: `${PREFIX}Fin ${RUN}`,
      p_role: 'vendedor',
    })
    if (!error) fail('rbac.provisionar_perfil.financeiro', 'RPC retornou sucesso; esperado 42501')
    else if (isDenied(error)) ok('rbac.provisionar_perfil.financeiro', `${error.code ?? ''} ${error.message}`.trim())
    else fail('rbac.provisionar_perfil.financeiro', `erro inesperado: ${error.code ?? ''} ${error.message}`.trim())
  }

  // Produtos deve ser negado
  if (!prod) {
    skip('rbac.provisionar_perfil.produtos', 'sem sessão produtos')
  } else {
    const { error } = await prod.client.rpc('provisionar_perfil', {
      p_user_id: randomUuid(),
      p_email: `${PREFIX.toLowerCase()}prod-${RUN.toLowerCase()}@example.test`,
      p_name: `${PREFIX}Prod ${RUN}`,
      p_role: 'vendedor',
    })
    if (!error) fail('rbac.provisionar_perfil.produtos', 'RPC retornou sucesso; esperado 42501')
    else if (isDenied(error)) ok('rbac.provisionar_perfil.produtos', `${error.code ?? ''} ${error.message}`.trim())
    else fail('rbac.provisionar_perfil.produtos', `erro inesperado: ${error.code ?? ''} ${error.message}`.trim())
  }
}

(async () => {
  try {
    await main()
  } catch (e) {
    fail('fatal', e?.stack || e?.message || String(e))
  } finally {
    try { await cleanup() } catch (e) { fail('cleanup.fatal', e?.message || String(e)) }
    const payload = writeReport()
    process.exit(payload.summary.fail > 0 ? 1 : 0)
  }
})()
