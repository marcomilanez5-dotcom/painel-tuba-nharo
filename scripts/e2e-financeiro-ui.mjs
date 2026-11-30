#!/usr/bin/env node
/**
 * E2E UI-flow (módulo Financeiro) — A.A.A.M.C. Tubá-Nharô
 * ---------------------------------------------------------------------------
 * Exercita o fluxo do módulo Financeiro pela API autenticada (mesma camada
 * usada pela interface), validando os valores que o dashboard exibe.
 *
 * Fluxo:
 *   - autentica como role financeiro
 *   - cria receita CONFIRMADA de R$ 123,45 na conta PIX (TESTE_UI_FIN_)
 *   - cria despesa CONFIRMADA de R$ 23,45 na conta Caixa físico (TESTE_UI_FIN_)
 *   - valida cards de saldo, receitas, despesas e resultado no dashboard
 *   - testa filtro por período/status/tipo
 *   - cancela lançamentos com motivo e confirma retorno ao estado anterior
 *   - cleanup completo em finally (somente TESTE_UI_FIN_)
 *
 * Segurança:
 *   - sem service_role, sem desativar RLS
 *   - não altera dados reais
 *   - cleanup completo em finally
 *
 * Env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *   E2E_EMAIL_FINANCEIRO / E2E_PASSWORD_FINANCEIRO (obrigatório)
 *   E2E_EMAIL_PRESIDENCIA / E2E_PASSWORD_PRESIDENCIA (recomendado para cleanup)
 * ---------------------------------------------------------------------------
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const PREFIX = 'TESTE_UI_FIN_'
const RUN = Date.now().toString(36).toUpperCase()

const envFile = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : ''
const fromFile = (k) => envFile.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? ''
const env = (k) => String(process.env[k] ?? fromFile(k) ?? '').trim()

const url = env('VITE_SUPABASE_URL').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
const anonKey = env('VITE_SUPABASE_ANON_KEY')

const creds = {
  financeiro: {
    email: env('E2E_EMAIL_FINANCEIRO'),
    password: env('E2E_PASSWORD_FINANCEIRO'),
  },
  presidencia: {
    email: env('E2E_EMAIL_PRESIDENCIA'),
    password: env('E2E_PASSWORD_PRESIDENCIA'),
  },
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
const assert = (t, cond, d = '') => (cond ? ok(t, d) : fail(t, d))

const today = new Date().toISOString().slice(0, 10)
const monthStart = `${today.slice(0, 7)}-01`
const monthEnd = (() => {
  const d = new Date()
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return end.toISOString().slice(0, 10)
})()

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
  ok(`auth.${role}`, `user=${data.user.id} role=${profile.role}`)
  return { client, user: data.user, profile }
}

function num(v) { return Number(v ?? 0) }
function close(a, b, eps = 0.01) { return Math.abs(num(a) - num(b)) < eps }

let fin = null
let pres = null
const created = { entries: [], categoryId: null, catDespId: null }

async function getDashboardSnapshot(client) {
  const [saldosRes, resumoRes] = await Promise.all([
    client.from('finance_account_balances').select('account_id,name,slug,balance'),
    client.from('finance_monthly_summary').select('month,receitas,despesas,resultado').eq('month', monthStart).maybeSingle(),
  ])
  if (saldosRes.error) throw saldosRes.error
  if (resumoRes.error) throw resumoRes.error

  const saldos = saldosRes.data ?? []
  const bySlug = new Map(saldos.map((s) => [s.slug, num(s.balance)]))
  const resumo = resumoRes.data || { month: monthStart, receitas: 0, despesas: 0, resultado: 0 }
  return {
    saldoGeral: saldos.reduce((acc, s) => acc + num(s.balance), 0),
    pix: bySlug.get('pix') ?? 0,
    caixa: bySlug.get('caixa-fisico') ?? 0,
    receitas: num(resumo.receitas),
    despesas: num(resumo.despesas),
    resultado: num(resumo.resultado),
  }
}

async function cleanup() {
  console.log('\n--- CLEANUP ---')
  const admin = pres?.client ?? fin?.client
  if (!admin) {
    skip('cleanup', 'sem cliente autenticado')
    return
  }

  for (const id of created.entries) {
    const { data: row, error: readErr } = await admin
      .from('finance_entries')
      .select('id,status,description')
      .eq('id', id)
      .maybeSingle()
    if (readErr) { fail('cleanup.entry.read', `${id}: ${readErr.message}`); continue }
    if (!row) continue
    if (!String(row.description || '').startsWith(PREFIX)) {
      skip('cleanup.entry.skip', `${id}: não é ${PREFIX}`)
      continue
    }
    if (row.status === 'CONFIRMADO') {
      const { error } = await admin
        .from('finance_entries')
        .update({ status: 'CANCELADO', cancel_reason: `${PREFIX}CLEANUP_${RUN}` })
        .eq('id', id)
      if (error) { fail('cleanup.entry.cancel', `${id}: ${error.message}`); continue }
    }
    const { error } = await admin.from('finance_entries').delete().eq('id', id)
    if (error) fail('cleanup.entry.delete', `${id}: ${error.message}`)
    else ok('cleanup.entry.delete', id)
  }

  // sobra defensiva: qualquer lançamento TESTE_UI_FIN_ visível
  const { data: leftovers } = await admin
    .from('finance_entries')
    .select('id,status,description')
    .like('description', `${PREFIX}%`)
  for (const row of leftovers ?? []) {
    if (created.entries.includes(row.id)) continue
    if (row.status === 'CONFIRMADO') {
      const { error: cErr } = await admin
        .from('finance_entries')
        .update({ status: 'CANCELADO', cancel_reason: `${PREFIX}CLEANUP_${RUN}` })
        .eq('id', row.id)
      if (cErr) { fail('cleanup.leftover.cancel', `${row.id}: ${cErr.message}`); continue }
    }
    const { error } = await admin.from('finance_entries').delete().eq('id', row.id)
    if (error) fail('cleanup.leftover.delete', `${row.id}: ${error.message}`)
    else ok('cleanup.leftover.delete', row.id)
  }

  for (const [label, id] of [['cleanup.category.delete', created.categoryId], ['cleanup.category_despesa.delete', created.catDespId]]) {
    if (!id) continue
    const { error } = await admin.from('finance_categories').delete().eq('id', id)
    if (error) fail(label, `${id}: ${error.message}`)
    else ok(label, id)
  }

  // defesa: remover categorias TESTE_UI_FIN_ remanescentes (somente prefixo de teste)
  const { data: leftoverCats, error: catListErr } = await admin
    .from('finance_categories')
    .select('id,slug,name')
    .or(`slug.like.teste-ui-fin-%,name.like.${PREFIX}%`)
  if (catListErr) {
    fail('cleanup.categories.list', catListErr.message)
  } else {
    for (const c of leftoverCats ?? []) {
      if ([created.categoryId, created.catDespId].includes(c.id)) continue
      const { error } = await admin.from('finance_categories').delete().eq('id', c.id)
      if (error) fail('cleanup.category.leftover', `${c.id}: ${error.message}`)
      else ok('cleanup.category.leftover', c.id)
    }
  }
}

async function main() {
  info('env', `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'} financeiro=${creds.financeiro.email ? 'set' : 'missing'} presidencia=${creds.presidencia.email ? 'set' : 'missing'}`)
  if (!url || !anonKey) { fail('env.supabase', 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes'); return }
  if (!creds.financeiro.email || !creds.financeiro.password) { fail('env.financeiro', 'credenciais financeiras ausentes'); return }

  fin = await login('financeiro')
  if (!fin) return
  pres = await login('presidencia') // opcional, ajuda no cleanup

  assert('role.financeiro', String(fin.profile.role).toLowerCase() === 'financeiro', fin.profile.role)

  // Baseline
  const before = await getDashboardSnapshot(fin.client)
  ok('baseline.snapshot', `geral=${before.saldoGeral} pix=${before.pix} caixa=${before.caixa} receitas=${before.receitas} despesas=${before.despesas} resultado=${before.resultado}`)

  // Resolver contas
  const { data: contas, error: contasErr } = await fin.client
    .from('finance_accounts')
    .select('id,slug,name')
    .in('slug', ['pix', 'caixa-fisico'])
  if (contasErr) { fail('contas.read', contasErr.message); return }
  const contasList = Array.isArray(contas) ? contas : []
  const pix = contasList.find((c) => c?.slug === 'pix') ?? null
  const caixa = contasList.find((c) => c?.slug === 'caixa-fisico') ?? null
  if (!pix?.id) { fail('contas.pix', 'Conta PIX não encontrada ou sem id; abortando sem criar lançamentos.'); return }
  ok('contas.pix', pix.id)
  if (!caixa?.id) { fail('contas.caixa', 'Conta Caixa físico não encontrada ou sem id; abortando sem criar lançamentos.'); return }
  ok('contas.caixa', caixa.id)

  // Categorias de teste idempotentes (localiza ou cria)
  async function ensureTestCategory(kind, slug, name) {
    const label = kind === 'RECEITA' ? 'categoria.receita' : 'categoria.despesa'
    const { data: found, error: findErr } = await fin.client
      .from('finance_categories')
      .select('id,slug,name,kind')
      .eq('slug', slug)
      .maybeSingle()
    if (findErr) {
      fail(`${label}.lookup`, `${findErr.code ?? ''} ${findErr.message}`.trim())
      return null
    }
    if (found?.id) {
      ok(`${label}.lookup`, `existente ${found.id}`)
      return { id: found.id, created: false }
    }

    const { data: inserted, error: insErr } = await fin.client
      .from('finance_categories')
      .insert({ name, slug, kind, sort_order: 999 })
      .select('id,slug,name,kind')
      .single()
    if (insErr) {
      fail(`${label}.create`, `${insErr.code ?? ''} ${insErr.message}`.trim())
      return null
    }
    if (!inserted?.id) {
      fail(`${label}.create`, 'insert retornou sem id; abortando para não usar undefined.')
      return null
    }
    ok(`${label}.create`, inserted.id)
    return { id: inserted.id, created: true }
  }

  const receitaCat = await ensureTestCategory('RECEITA', 'teste-ui-fin-receita', `${PREFIX}RECEITA`)
  if (!receitaCat?.id) { fail('categoria.receita.id', 'Categoria de receita ausente/sem id; abortando antes de criar lançamentos.'); return }
  if (receitaCat.created) created.categoryId = receitaCat.id

  const despesaCat = await ensureTestCategory('DESPESA', 'teste-ui-fin-despesa', `${PREFIX}DESPESA`)
  if (!despesaCat?.id) { fail('categoria.despesa.id', 'Categoria de despesa ausente/sem id; abortando antes de criar lançamentos.'); return }
  if (despesaCat.created) created.catDespId = despesaCat.id

  // Criar receita confirmada R$ 123,45 na PIX
  const receitaRes = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'RECEITA',
      status: 'CONFIRMADO',
      amount: 123.45,
      entry_date: today,
      competence_date: today,
      account_id: pix.id,
      category_id: receitaCat.id,
      payment_method: 'PIX',
      description: `${PREFIX}RECEITA_${RUN}`,
    })
    .select('id,status,amount')
    .single()
  if (receitaRes.error) { fail('receita.create', `${receitaRes.error.code ?? ''} ${receitaRes.error.message}`.trim()); return }
  if (!receitaRes.data?.id) { fail('receita.create', 'resposta sem id; abortando.'); return }
  created.entries.push(receitaRes.data.id)
  assert('receita.create', receitaRes.data.status === 'CONFIRMADO' && close(receitaRes.data.amount, 123.45), receitaRes.data.id)

  // Criar despesa confirmada R$ 23,45 na Caixa físico
  const despesaRes = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'DESPESA',
      status: 'CONFIRMADO',
      amount: 23.45,
      entry_date: today,
      competence_date: today,
      account_id: caixa.id,
      category_id: despesaCat.id,
      payment_method: 'DINHEIRO',
      description: `${PREFIX}DESPESA_${RUN}`,
    })
    .select('id,status,amount')
    .single()
  if (despesaRes.error) { fail('despesa.create', `${despesaRes.error.code ?? ''} ${despesaRes.error.message}`.trim()); return }
  if (!despesaRes.data?.id) { fail('despesa.create', 'resposta sem id; abortando.'); return }
  created.entries.push(despesaRes.data.id)
  assert('despesa.create', despesaRes.data.status === 'CONFIRMADO' && close(despesaRes.data.amount, 23.45), despesaRes.data.id)

  // Validar dashboard após criação
  const after = await getDashboardSnapshot(fin.client)
  assert('dashboard.saldo_geral', close(after.saldoGeral, before.saldoGeral + 100), `antes=${before.saldoGeral} depois=${after.saldoGeral}`)
  assert('dashboard.saldo_pix', close(after.pix, before.pix + 123.45), `antes=${before.pix} depois=${after.pix}`)
  assert('dashboard.saldo_caixa', close(after.caixa, before.caixa - 23.45), `antes=${before.caixa} depois=${after.caixa}`)
  assert('dashboard.receitas_mes', close(after.receitas, before.receitas + 123.45), `antes=${before.receitas} depois=${after.receitas}`)
  assert('dashboard.despesas_mes', close(after.despesas, before.despesas + 23.45), `antes=${before.despesas} depois=${after.despesas}`)
  assert('dashboard.resultado_mes', close(after.resultado, before.resultado + 100), `antes=${before.resultado} depois=${after.resultado}`)

  // Filtros por período/status/tipo
  const filtroPeriodo = await fin.client
    .from('finance_entries')
    .select('id')
    .gte('entry_date', today)
    .lte('entry_date', today)
    .like('description', `${PREFIX}%`)
  assert('filtro.periodo', !filtroPeriodo.error && (filtroPeriodo.data?.length ?? 0) >= 2, filtroPeriodo.error?.message || `count=${filtroPeriodo.data?.length}`)

  const filtroStatus = await fin.client
    .from('finance_entries')
    .select('id')
    .eq('status', 'CONFIRMADO')
    .like('description', `${PREFIX}%`)
  assert('filtro.status', !filtroStatus.error && (filtroStatus.data?.length ?? 0) >= 2, filtroStatus.error?.message || `count=${filtroStatus.data?.length}`)

  const filtroTipo = await fin.client
    .from('finance_entries')
    .select('id,kind')
    .eq('kind', 'RECEITA')
    .like('description', `${PREFIX}%`)
  assert(
    'filtro.tipo',
    !filtroTipo.error && (filtroTipo.data?.length ?? 0) === 1 && filtroTipo.data[0].kind === 'RECEITA',
    filtroTipo.error?.message || `count=${filtroTipo.data?.length}`,
  )

  // Cancelar com motivo
  for (const id of created.entries) {
    const { error } = await fin.client
      .from('finance_entries')
      .update({ status: 'CANCELADO', cancel_reason: `${PREFIX}CANCELAMENTO_TESTE_${RUN}` })
      .eq('id', id)
      .in('status', ['PREVISTO', 'CONFIRMADO'])
    if (error) fail('cancelamento', `${id}: ${error.message}`)
    else ok('cancelamento', id)
  }

  // Validar retorno ao estado anterior
  const afterCancel = await getDashboardSnapshot(fin.client)
  assert('pos_cancel.saldo_geral', close(afterCancel.saldoGeral, before.saldoGeral), `antes=${before.saldoGeral} depois=${afterCancel.saldoGeral}`)
  assert('pos_cancel.saldo_pix', close(afterCancel.pix, before.pix), `antes=${before.pix} depois=${afterCancel.pix}`)
  assert('pos_cancel.saldo_caixa', close(afterCancel.caixa, before.caixa), `antes=${before.caixa} depois=${afterCancel.caixa}`)
  assert('pos_cancel.receitas_mes', close(afterCancel.receitas, before.receitas), `antes=${before.receitas} depois=${afterCancel.receitas}`)
  assert('pos_cancel.despesas_mes', close(afterCancel.despesas, before.despesas), `antes=${before.despesas} depois=${afterCancel.despesas}`)
  assert('pos_cancel.resultado_mes', close(afterCancel.resultado, before.resultado), `antes=${before.resultado} depois=${afterCancel.resultado}`)

  // categorias de teste são limpas no finally via cleanup()
}

try {
  await main()
} catch (e) {
  fail('script.exception', e?.message || String(e))
} finally {
  try {
    await cleanup()
  } catch (e) {
    fail('cleanup.exception', e?.message || String(e))
  }

  const summary = {
    pass: report.filter((r) => r.status === 'PASS').length,
    fail: report.filter((r) => r.status === 'FAIL').length,
    skip: report.filter((r) => r.status === 'SKIP').length,
  }
  const payload = { run: RUN, prefix: PREFIX, summary, results: report }
  console.log('\n--- REPORT JSON ---')
  console.log(JSON.stringify(payload, null, 2))
  const outPath = env('E2E_REPORT_PATH')
  if (outPath) {
    try {
      fs.writeFileSync(outPath, JSON.stringify(payload, null, 2))
      console.log(`\nRelatório gravado em ${outPath}`)
    } catch (e) {
      console.error(`Falha ao gravar relatório: ${e.message}`)
    }
  }
  console.log(`\nSUMMARY PASS=${summary.pass} FAIL=${summary.fail} SKIP=${summary.skip}`)
  if (summary.fail > 0) process.exitCode = 1
}
