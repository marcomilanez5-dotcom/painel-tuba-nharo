#!/usr/bin/env node
/**
 * E2E autenticado — Financeiro Fase 1 (A.A.A.M.C. Tubá-Nharô)
 * ---------------------------------------------------------------------------
 * Testa, contra o Supabase live, com RLS ativo e sem service_role:
 *   login, role, acesso ao módulo, CRUD de categoria/conta/evento,
 *   receita prevista/confirmada, despesa, transferência, saldo, views,
 *   cancelamento com motivo, auditoria, fechamento, bloqueio de edição de
 *   confirmado, integração venda -> finance_entry idempotente por sale_id,
 *   bloqueios de vendedor/produtos e reabertura somente pela presidência.
 *
 * Segurança:
 *   - usa apenas a anon key + login dos usuários de teste;
 *   - nunca usa service_role;
 *   - não altera dados reais: só cria/remove registros com prefixo TESTE_FIN_;
 *   - cleanup completo no finally (respeitando as regras de imutabilidade).
 *
 * Variáveis de ambiente (ou .env):
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *   E2E_EMAIL_FINANCEIRO / E2E_PASSWORD_FINANCEIRO     (obrigatório)
 *   E2E_EMAIL_PRESIDENCIA / E2E_PASSWORD_PRESIDENCIA   (recomendado)
 *   E2E_EMAIL_VENDEDOR / E2E_PASSWORD_VENDEDOR         (opcional)
 *   E2E_EMAIL_PRODUTOS / E2E_PASSWORD_PRODUTOS         (opcional)
 *   E2E_REPORT_PATH                                     (opcional, grava JSON)
 *
 * Uso:
 *   node scripts/e2e-financeiro.mjs
 *
 * Saída: relatório PASS/FAIL/SKIP em JSON no stdout (e em E2E_REPORT_PATH).
 * Exit code 1 se houver qualquer FAIL.
 * ---------------------------------------------------------------------------
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import {
  destinoPorPerfil,
  podeAcessarAdminMaster,
  podeAcessarDiretoria,
  podeAcessarPDV,
} from '../src/lib/rotas.js'

/* -------------------------------------------------------------------------- */
/* Env                                                                        */
/* -------------------------------------------------------------------------- */
const PREFIX = 'TESTE_FIN_'
const RUN = Date.now().toString(36).toUpperCase()
const ENTRY_LIKE = 'TESTE\\_FIN\\_%'
const TEST_SLUG_PREFIX = 'teste-fin-'

// Lançamento remanescente de run anterior (relatorio-financeiro.json),
// confirmado como registro TESTE_FIN_ que ficou preso em período fechado.
const LEGACY_TEST_ENTRY_IDS = ['12135626-c158-48fc-9786-4fb0ac3fa1cb']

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
  vendedor: {
    email: env('E2E_EMAIL_VENDEDOR') || env('E2E_VENDEDOR_EMAIL'),
    password: env('E2E_PASSWORD_VENDEDOR') || env('E2E_VENDEDOR_PASSWORD'),
  },
  produtos: {
    email: env('E2E_EMAIL_PRODUTOS'),
    password: env('E2E_PASSWORD_PRODUTOS'),
  },
}

/* -------------------------------------------------------------------------- */
/* Relatório                                                                  */
/* -------------------------------------------------------------------------- */
const report = []
const rec = (test, status, detail = '') => {
  report.push({ test, status, detail })
  console.log(`${status.padEnd(4)} ${test}${detail ? ` — ${detail}` : ''}`)
}
const ok = (t, d) => rec(t, 'PASS', d)
const fail = (t, d) => rec(t, 'FAIL', d)
const skip = (t, d) => rec(t, 'SKIP', d)
const info = (t, d) => rec(t, 'INFO', d)

const assertOk = (t, cond, d = '') => (cond ? ok(t, d) : fail(t, d))

function matchError(t, error, re, d = '') {
  if (!error) {
    fail(t, `esperava erro (${re}); operação passou. ${d}`.trim())
    return false
  }
  const msg = `${error.code ?? ''} ${error.message ?? ''}`.trim()
  if (re.test(msg)) {
    ok(t, msg)
    return true
  }
  fail(t, `erro inesperado: ${msg}`)
  return false
}

/* -------------------------------------------------------------------------- */
/* Estado rastreável (cleanup)                                                */
/* -------------------------------------------------------------------------- */
const tracked = {
  categories: [],
  accounts: [],
  events: [],
  entries: [],
  closings: [],
  sales: [],
}
const remember = (kind, id) => {
  if (id) tracked[kind].push(id)
}

/* -------------------------------------------------------------------------- */
/* Datas                                                                      */
/* -------------------------------------------------------------------------- */
const localISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = localISO()
const addDays = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return localISO(d)
}
const monthStart = (() => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
})()

/* -------------------------------------------------------------------------- */
/* Sessões                                                                    */
/* -------------------------------------------------------------------------- */
let fin = null
let pres = null
let vend = null
let prod = null

// ids compartilhados entre fases (usados também nos testes de bloqueio)
let accA = null
let accB = null
let catRecId = null
let catDespId = null
let catTransfId = null
let eventId = null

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
  const { data, error } = await client.auth.signInWithPassword({
    email: c.email,
    password: c.password,
  })
  if (error) {
    fail(`auth.${role}`, `${error.code ?? ''} ${error.message}`.trim())
    return null
  }
  if (!data?.session) {
    fail(`auth.${role}`, 'sessão ausente')
    return null
  }
  ok(`auth.${role}`, `user=${data.user.id}`)

  const { data: profile, error: pErr } = await client
    .from('profiles')
    .select('id,name,role')
    .eq('id', data.user.id)
    .maybeSingle()
  if (pErr) {
    fail(`profile.${role}`, pErr.message)
    return { client, user: data.user, profile: null }
  }
  if (!profile) {
    fail(`profile.${role}`, 'perfil não encontrado')
    return { client, user: data.user, profile: null }
  }
  info(`profile.${role}`, `role=${profile.role} name=${profile.name ? 'set' : 'missing'}`)
  return { client, user: data.user, profile }
}

/* -------------------------------------------------------------------------- */
/* Helpers de teste                                                           */
/* -------------------------------------------------------------------------- */
async function countRows(client, table, { column = 'id', apply = (q) => q } = {}) {
  const { count, error } = await apply(
    client.from(table).select(column, { count: 'exact', head: true }),
  )
  return { count: count ?? 0, error }
}

async function listLeftoverEntries(admin) {
  const found = new Map()
  // Tenta o padrão escapado e o prefixo simples para cobrir sobras de runs anteriores.
  for (const pattern of [ENTRY_LIKE, `${PREFIX}%`]) {
    const { data, error } = await admin
      .from('finance_entries')
      .select('id,status,account_id,description')
      .like('description', pattern)
    if (error) continue
    for (const row of data ?? []) found.set(row.id, row)
  }
  return { data: [...found.values()], error: null }
}

async function testBlockedRole(label, session) {
  const role = String(session.profile.role || '').toLowerCase()
  assertOk(`rbac.${label}.role`, role === label, `role=${role}`)
  const expectedDestino = label === 'vendedor' ? '/pdv' : `/admin/d/${label}`
  assertOk(
    `rbac.${label}.destino`,
    destinoPorPerfil(session.profile) === expectedDestino,
    destinoPorPerfil(session.profile),
  )
  assertOk(`rbac.${label}.financeiro_bloqueado`, !podeAcessarDiretoria(role, 'financeiro'), 'rota bloqueada')
  assertOk(`rbac.${label}.admin_bloqueado`, !podeAcessarAdminMaster(role), '/admin bloqueado')

  const entries = await countRows(session.client, 'finance_entries')
  assertOk(
    `rls.${label}.entries_leitura`,
    !entries.error && entries.count === 0,
    entries.error?.message || `count=${entries.count}`,
  )

  const accounts = await countRows(session.client, 'finance_accounts')
  assertOk(
    `rls.${label}.accounts_leitura`,
    !accounts.error && accounts.count === 0,
    accounts.error?.message || `count=${accounts.count}`,
  )

  const balances = await countRows(session.client, 'finance_account_balances', {
    column: 'account_id',
  })
  assertOk(
    `rls.${label}.balances_leitura`,
    !balances.error && balances.count === 0,
    balances.error?.message || `count=${balances.count}`,
  )

  const audit = await countRows(session.client, 'finance_audit_log')
  assertOk(
    `rls.${label}.audit_leitura`,
    !audit.error && audit.count === 0,
    audit.error?.message || `count=${audit.count}`,
  )

  if (!accA || !catRecId) {
    skip(`rls.${label}.entries_insert_bloqueado`, 'pré-requisitos não criados')
    return
  }

  const ins = await session.client
    .from('finance_entries')
    .insert({
      kind: 'RECEITA',
      status: 'PREVISTO',
      amount: 1,
      entry_date: today,
      account_id: accA,
      category_id: catRecId,
      description: `${PREFIX}HACK_${label}_${RUN}`,
    })
    .select('id')
    .single()

  if (ins.error) {
    matchError(
      `rls.${label}.entries_insert_bloqueado`,
      ins.error,
      /row-level security|42501|permission denied|new row violates/i,
    )
  } else {
    remember('entries', ins.data?.id)
    fail(`rls.${label}.entries_insert_bloqueado`, `insert foi aceito: ${ins.data?.id}`)
  }
}

/* -------------------------------------------------------------------------- */
/* Fluxo principal                                                            */
/* -------------------------------------------------------------------------- */
async function main() {
  info(
    'env',
    `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'} ` +
      `financeiro=${creds.financeiro.email ? 'set' : 'missing'} ` +
      `presidencia=${creds.presidencia.email ? 'set' : 'missing'} ` +
      `vendedor=${creds.vendedor.email ? 'set' : 'missing'} ` +
      `produtos=${creds.produtos.email ? 'set' : 'missing'}`,
  )
  if (!url || !anonKey) {
    fail('env.supabase', 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes')
    return
  }
  if (!creds.financeiro.email || !creds.financeiro.password) {
    fail('env.financeiro', 'E2E_EMAIL_FINANCEIRO / E2E_PASSWORD_FINANCEIRO ausentes')
    return
  }

  /* ---------------------------------------------------------------------- */
  /* 1) Login + role + acesso ao módulo                                     */
  /* ---------------------------------------------------------------------- */
  fin = await login('financeiro')
  if (!fin?.profile) return

  const finRole = String(fin.profile.role || '').toLowerCase()
  assertOk('role.financeiro', finRole === 'financeiro', `role=${fin.profile.role}`)
  assertOk(
    'modulo.destino',
    destinoPorPerfil(fin.profile) === '/admin/d/financeiro',
    destinoPorPerfil(fin.profile),
  )
  assertOk(
    'modulo.acesso',
    podeAcessarDiretoria(fin.profile.role, 'financeiro'),
    'rota /admin/d/financeiro permitida',
  )
  assertOk(
    'modulo.admin_master_bloqueado',
    !podeAcessarAdminMaster(fin.profile.role),
    '/admin master bloqueado para financeiro',
  )

  const rpcFin = await fin.client.rpc('is_financeiro')
  if (rpcFin.error) skip('modulo.rpc.is_financeiro', rpcFin.error.message)
  else assertOk('modulo.rpc.is_financeiro', rpcFin.data === true, String(rpcFin.data))

  /* ---------------------------------------------------------------------- */
  /* 2) Categoria / conta / evento                                          */
  /* ---------------------------------------------------------------------- */
  const catRec = await fin.client
    .from('finance_categories')
    .insert({
      name: `${PREFIX}RECEITA_${RUN}`,
      slug: `teste-fin-receita-${RUN}`.toLowerCase(),
      kind: 'RECEITA',
      sort_order: 900,
    })
    .select('*')
    .single()
  if (catRec.error) {
    fail('categoria.create.receita', catRec.error.message)
    return
  }
  catRecId = catRec.data.id
  remember('categories', catRecId)
  ok('categoria.create.receita', catRecId)

  const catDesp = await fin.client
    .from('finance_categories')
    .insert({
      name: `${PREFIX}DESPESA_${RUN}`,
      slug: `teste-fin-despesa-${RUN}`.toLowerCase(),
      kind: 'DESPESA',
      sort_order: 901,
    })
    .select('*')
    .single()
  if (catDesp.error) {
    fail('categoria.create.despesa', catDesp.error.message)
    return
  }
  catDespId = catDesp.data.id
  remember('categories', catDespId)
  ok('categoria.create.despesa', catDespId)

  const catTransf = await fin.client
    .from('finance_categories')
    .insert({
      name: `${PREFIX}TRANSFERENCIA_${RUN}`,
      slug: `teste-fin-transferencia-${RUN}`.toLowerCase(),
      kind: 'TRANSFERENCIA',
      sort_order: 902,
    })
    .select('*')
    .single()
  if (catTransf.error) {
    fail('categoria.create.transferencia', catTransf.error.message)
    return
  }
  catTransfId = catTransf.data.id
  remember('categories', catTransfId)
  ok('categoria.create.transferencia', catTransfId)

  const accARes = await fin.client
    .from('finance_accounts')
    .insert({
      name: `${PREFIX}CAIXA_${RUN}`,
      slug: `teste-fin-caixa-${RUN}`.toLowerCase(),
      kind: 'CAIXA',
      opening_balance: 0,
      opening_date: today,
      sort_order: 900,
    })
    .select('*')
    .single()
  if (accARes.error) {
    fail('conta.create.caixa', accARes.error.message)
    return
  }
  accA = accARes.data.id
  remember('accounts', accA)
  ok('conta.create.caixa', accA)

  const accBRes = await fin.client
    .from('finance_accounts')
    .insert({
      name: `${PREFIX}PIX_${RUN}`,
      slug: `teste-fin-pix-${RUN}`.toLowerCase(),
      kind: 'PIX',
      opening_balance: 0,
      opening_date: today,
      sort_order: 901,
    })
    .select('*')
    .single()
  if (accBRes.error) {
    fail('conta.create.pix', accBRes.error.message)
    return
  }
  accB = accBRes.data.id
  remember('accounts', accB)
  ok('conta.create.pix', accB)

  const evRes = await fin.client
    .from('finance_events')
    .insert({
      name: `${PREFIX}EVENTO_${RUN}`,
      slug: `teste-fin-evento-${RUN}`.toLowerCase(),
      status: 'ATIVO',
      expected_revenue: 100,
    })
    .select('*')
    .single()
  if (evRes.error) {
    fail('evento.create', evRes.error.message)
    return
  }
  eventId = evRes.data.id
  remember('events', eventId)
  ok('evento.create', eventId)

  /* ---------------------------------------------------------------------- */
  /* 3) Receita prevista + view de contas a receber                         */
  /* ---------------------------------------------------------------------- */
  const receita = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'RECEITA',
      status: 'PREVISTO',
      amount: 100,
      entry_date: today,
      due_date: addDays(7),
      account_id: accA,
      category_id: catRecId,
      event_id: eventId,
      payment_method: 'PIX',
      description: `${PREFIX}RECEITA_${RUN}`,
      counterparty: `${PREFIX}CLIENTE_${RUN}`,
    })
    .select('*')
    .single()
  if (receita.error) {
    fail('receita.prevista.create', receita.error.message)
    return
  }
  const receitaId = receita.data.id
  remember('entries', receitaId)
  assertOk('receita.prevista.create', receita.data.status === 'PREVISTO', receitaId)

  const upcoming = await fin.client
    .from('finance_upcoming')
    .select('id,due_date,days_overdue')
    .eq('id', receitaId)
    .maybeSingle()
  assertOk(
    'view.upcoming.receita_prevista',
    !upcoming.error && upcoming.data?.id === receitaId,
    upcoming.error?.message || `due=${upcoming.data?.due_date}`,
  )

  /* ---------------------------------------------------------------------- */
  /* 4) Confirmação da receita                                              */
  /* ---------------------------------------------------------------------- */
  const confirmada = await fin.client
    .from('finance_entries')
    .update({ status: 'CONFIRMADO' })
    .eq('id', receitaId)
    .select('*')
    .single()
  assertOk(
    'receita.confirmar',
    !confirmada.error && confirmada.data?.status === 'CONFIRMADO' && !!confirmada.data?.confirmed_at,
    confirmada.error?.message || `status=${confirmada.data?.status}`,
  )

  /* ---------------------------------------------------------------------- */
  /* 5) Despesa confirmada                                                  */
  /* ---------------------------------------------------------------------- */
  const despesa = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'DESPESA',
      status: 'CONFIRMADO',
      amount: 30,
      entry_date: today,
      account_id: accA,
      category_id: catDespId,
      payment_method: 'PIX',
      description: `${PREFIX}DESPESA_${RUN}`,
      counterparty: `${PREFIX}FORNECEDOR_${RUN}`,
    })
    .select('*')
    .single()
  if (despesa.error) {
    fail('despesa.create', despesa.error.message)
  } else {
    remember('entries', despesa.data.id)
    ok('despesa.create', despesa.data.id)
  }
  const despesaId = despesa.data?.id ?? null

  /* ---------------------------------------------------------------------- */
  /* 6) Transferência entre contas                                          */
  /* ---------------------------------------------------------------------- */
  const transf = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'TRANSFERENCIA',
      status: 'CONFIRMADO',
      amount: 20,
      entry_date: today,
      account_id: accA,
      destination_account_id: accB,
      category_id: catTransfId,
      payment_method: 'TRANSFERENCIA',
      description: `${PREFIX}TRANSFERENCIA_${RUN}`,
    })
    .select('*')
    .single()
  if (transf.error) {
    fail('transferencia.create', transf.error.message)
  } else {
    remember('entries', transf.data.id)
    ok('transferencia.create', transf.data.id)
  }
  const transfId = transf.data?.id ?? null

  /* ---------------------------------------------------------------------- */
  /* 7) Saldo por conta                                                     */
  /* ---------------------------------------------------------------------- */
  const saldos = await fin.client
    .from('finance_account_balances')
    .select('account_id,slug,balance')
    .in('account_id', [accA, accB])
  if (saldos.error) {
    fail('view.saldos', saldos.error.message)
  } else {
    const byId = new Map((saldos.data ?? []).map((r) => [r.account_id, Number(r.balance)]))
    assertOk('view.saldos.caixa', byId.get(accA) === 50, `caixa=${byId.get(accA)} (esperado 50)`)
    assertOk('view.saldos.pix', byId.get(accB) === 20, `pix=${byId.get(accB)} (esperado 20)`)
  }

  /* ---------------------------------------------------------------------- */
  /* 8) Resumo mensal                                                       */
  /* ---------------------------------------------------------------------- */
  const resumo = await fin.client
    .from('finance_monthly_summary')
    .select('*')
    .eq('month', monthStart)
    .maybeSingle()
  if (resumo.error) {
    fail('view.resumo_mensal', resumo.error.message)
  } else {
    const receitas = Number(resumo.data?.receitas ?? 0)
    const despesas = Number(resumo.data?.despesas ?? 0)
    const resultado = Number(resumo.data?.resultado ?? 0)
    assertOk('view.resumo_mensal.receitas', receitas >= 100, `receitas=${receitas}`)
    assertOk('view.resumo_mensal.despesas', despesas >= 30, `despesas=${despesas}`)
    assertOk(
      'view.resumo_mensal.resultado',
      Math.abs(resultado - (receitas - despesas)) < 0.01,
      `resultado=${resultado} (${receitas}-${despesas})`,
    )
  }

  /* ---------------------------------------------------------------------- */
  /* 9) Totais por categoria                                                */
  /* ---------------------------------------------------------------------- */
  const catTotais = await fin.client
    .from('finance_category_totals')
    .select('category_id,confirmado,previsto')
    .in('category_id', [catRecId, catDespId])
    .eq('month', monthStart)
  if (catTotais.error) {
    fail('view.categoria_totais', catTotais.error.message)
  } else {
    const byCat = new Map((catTotais.data ?? []).map((r) => [r.category_id, Number(r.confirmado)]))
    assertOk('view.categoria_totais.receita', byCat.get(catRecId) === 100, `confirmado=${byCat.get(catRecId)}`)
    assertOk('view.categoria_totais.despesa', byCat.get(catDespId) === 30, `confirmado=${byCat.get(catDespId)}`)
  }

  /* ---------------------------------------------------------------------- */
  /* 10) Resultado por evento                                               */
  /* ---------------------------------------------------------------------- */
  const evResult = await fin.client
    .from('finance_event_results')
    .select('event_id,receitas,despesas,resultado')
    .eq('event_id', eventId)
    .maybeSingle()
  assertOk(
    'view.evento_resultado',
    !evResult.error && Number(evResult.data?.receitas) === 100 && Number(evResult.data?.resultado) === 100,
    evResult.error?.message ||
      `receitas=${evResult.data?.receitas} despesas=${evResult.data?.despesas} resultado=${evResult.data?.resultado}`,
  )

  /* ---------------------------------------------------------------------- */
  /* 11) Cancelamento com motivo + bloqueio de reativação                   */
  /* ---------------------------------------------------------------------- */
  const cancelEntry = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'DESPESA',
      status: 'PREVISTO',
      amount: 10,
      entry_date: today,
      account_id: accB,
      category_id: catDespId,
      payment_method: 'PIX',
      description: `${PREFIX}CANCELAR_${RUN}`,
    })
    .select('*')
    .single()
  if (cancelEntry.error) {
    fail('cancelamento.create', cancelEntry.error.message)
  } else {
    const cancelId = cancelEntry.data.id
    remember('entries', cancelId)

    const canceled = await fin.client
      .from('finance_entries')
      .update({ status: 'CANCELADO', cancel_reason: `${PREFIX}MOTIVO_${RUN}` })
      .eq('id', cancelId)
      .select('*')
      .single()
    assertOk(
      'cancelamento.com_motivo',
      !canceled.error &&
        canceled.data?.status === 'CANCELADO' &&
        String(canceled.data?.cancel_reason || '').startsWith(PREFIX),
      canceled.error?.message || `status=${canceled.data?.status}`,
    )

    const reactivate = await fin.client
      .from('finance_entries')
      .update({ status: 'PREVISTO' })
      .eq('id', cancelId)
    matchError('cancelamento.reativacao_bloqueada', reactivate.error, /não pode ser reativado/i)
  }

  /* ---------------------------------------------------------------------- */
  /* 12) Bloqueio de edição de lançamento confirmado                        */
  /* ---------------------------------------------------------------------- */
  const editConfirmado = await fin.client
    .from('finance_entries')
    .update({ amount: 999 })
    .eq('id', receitaId)
  matchError('confirmado.edicao_bloqueada', editConfirmado.error, /confirmado/i)

  /* ---------------------------------------------------------------------- */
  /* 13) Auditoria                                                          */
  /* ---------------------------------------------------------------------- */
  const auditIds = [receitaId, despesaId, transfId].filter(Boolean)
  const audit = await fin.client
    .from('finance_audit_log')
    .select('id', { count: 'exact', head: true })
    .in('record_id', auditIds)
  assertOk(
    'auditoria.registros',
    !audit.error && audit.count >= auditIds.length,
    audit.error?.message || `count=${audit.count} para ${auditIds.length} registros`,
  )

  /* ---------------------------------------------------------------------- */
  /* 14) Fechamento de caixa + bloqueios                                    */
  /* ---------------------------------------------------------------------- */
  let closingId = null
  const closing = await fin.client
    .from('finance_closings')
    .insert({
      account_id: accA,
      period_start: today,
      period_end: today,
      counted_balance: 50,
      status: 'FECHADO',
    })
    .select('*')
    .single()

  if (closing.error) {
    fail('fechamento.create', closing.error.message)
  } else {
    closingId = closing.data.id
    remember('closings', closingId)
    assertOk(
      'fechamento.create',
      Number(closing.data.expected_balance) === 50 && Number(closing.data.difference) === 0,
      `expected=${closing.data.expected_balance} difference=${closing.data.difference}`,
    )

    const blocked = await fin.client
      .from('finance_entries')
      .insert({
        kind: 'RECEITA',
        status: 'PREVISTO',
        amount: 1,
        entry_date: today,
        account_id: accA,
        category_id: catRecId,
        description: `${PREFIX}BLOQUEADO_${RUN}`,
      })
      .select('id')
      .single()
    if (blocked.error) {
      matchError('fechamento.bloqueia_lancamento', blocked.error, /período fechado/i)
    } else {
      remember('entries', blocked.data?.id)
      fail('fechamento.bloqueia_lancamento', `lançamento aceito em período fechado: ${blocked.data?.id}`)
    }

    const reopenFin = await fin.client
      .from('finance_closings')
      .update({ status: 'REABERTO', reopen_reason: `${PREFIX}TENTATIVA_FIN_${RUN}` })
      .eq('id', closingId)
    matchError(
      'fechamento.reabertura.financeiro_bloqueada',
      reopenFin.error,
      /somente a presidência/i,
    )
  }

  /* ---------------------------------------------------------------------- */
  /* 15) Presidência: acesso + reabertura                                   */
  /* ---------------------------------------------------------------------- */
  pres = await login('presidencia')
  if (!pres?.profile) {
    skip('fechamento.reabertura.presidencia', 'presidência indisponível')
  } else {
    const presRole = String(pres.profile.role || '').toLowerCase()
    assertOk('role.presidencia', presRole === 'presidencia', `role=${pres.profile.role}`)
    assertOk(
      'presidencia.modulo',
      podeAcessarDiretoria(pres.profile.role, 'financeiro'),
      '/admin/d/financeiro permitido',
    )
    assertOk('presidencia.admin_master', podeAcessarAdminMaster(pres.profile.role), '/admin permitido')

    const presRead = await countRows(pres.client, 'finance_entries')
    assertOk(
      'presidencia.leitura',
      !presRead.error && presRead.count > 0,
      presRead.error?.message || `count=${presRead.count}`,
    )

    if (closingId) {
      const reopened = await pres.client
        .from('finance_closings')
        .update({ status: 'REABERTO', reopen_reason: `${PREFIX}REABERTURA_${RUN}` })
        .eq('id', closingId)
        .select('*')
        .single()
      assertOk(
        'fechamento.reabertura.presidencia',
        !reopened.error && reopened.data?.status === 'REABERTO',
        reopened.error?.message || `status=${reopened.data?.status}`,
      )

      const afterReopen = await fin.client
        .from('finance_entries')
        .insert({
          kind: 'RECEITA',
          status: 'PREVISTO',
          amount: 5,
          entry_date: today,
          account_id: accA,
          category_id: catRecId,
          description: `${PREFIX}POS_REABERTURA_${RUN}`,
        })
        .select('id')
        .single()
      if (afterReopen.error) {
        fail('fechamento.apos_reabertura.lancamento', afterReopen.error.message)
      } else {
        remember('entries', afterReopen.data.id)
        ok('fechamento.apos_reabertura.lancamento', afterReopen.data.id)
      }
    } else {
      skip('fechamento.reabertura.presidencia', 'fechamento não criado')
    }
  }

  /* ---------------------------------------------------------------------- */
  /* 16) Bloqueios para vendedor / produtos                                 */
  /* ---------------------------------------------------------------------- */
  vend = await login('vendedor')
  if (!vend?.profile) {
    skip('rbac.vendedor', 'credenciais de vendedor ausentes')
  } else {
    await testBlockedRole('vendedor', vend)
    info('rbac.vendedor.pdv', podeAcessarPDV(vend.profile.role) ? 'pdv permitido' : 'pdv bloqueado')
  }

  prod = await login('produtos')
  if (!prod?.profile) {
    skip('rbac.produtos', 'credenciais de produtos ausentes')
  } else {
    await testBlockedRole('produtos', prod)
    assertOk('rbac.produtos.pdv_bloqueado', !podeAcessarPDV(prod.profile.role), 'pdv bloqueado')
  }

  /* ---------------------------------------------------------------------- */
  /* 17) Integração venda -> finance_entry (idempotente por sale_id)        */
  /* ---------------------------------------------------------------------- */
  const saleCandidates = [pres, vend].filter((s) => s?.profile)
  let sale = null
  for (const candidate of saleCandidates) {
    const res = await candidate.client
      .from('sales')
      .insert({
        seller_id: candidate.user.id,
        seller_name: `${PREFIX}SALE_SELLER_${RUN}`,
        customer_name: `${PREFIX}SALE_${RUN}`,
        total_amount: 12.34,
        payment_method: 'PIX',
      })
      .select('*')
      .single()
    if (!res.error) {
      sale = res
      break
    }
    info('venda.integracao.tentativa', `${candidate.profile.role}: ${res.error.message}`)
  }

  if (!sale) {
    skip('venda.integracao', 'insert em sales negado para presidência/vendedor')
  } else {
    remember('sales', sale.data.id)
    ok('venda.integracao.sale', sale.data.id)

    const reader = fin?.client ?? pres?.client
    const entryRes = await reader
      .from('finance_entries')
      .select('id,amount,status,payment_method,account_id,sale_id')
      .eq('sale_id', sale.data.id)
    if (entryRes.error) {
      fail('venda.integracao.entry', entryRes.error.message)
    } else {
      const rows = entryRes.data ?? []
      assertOk('venda.integracao.entry_unico', rows.length === 1, `count=${rows.length}`)
      const entry = rows[0]
      if (entry) {
        remember('entries', entry.id)
        assertOk('venda.integracao.valor', Number(entry.amount) === 12.34, `amount=${entry.amount}`)
        assertOk('venda.integracao.status', entry.status === 'CONFIRMADO', entry.status)
        assertOk('venda.integracao.metodo', entry.payment_method === 'PIX', entry.payment_method)

        const acc = await reader
          .from('finance_accounts')
          .select('slug')
          .eq('id', entry.account_id)
          .maybeSingle()
        assertOk(
          'venda.integracao.conta',
          acc.data?.slug === 'pix',
          acc.data?.slug || acc.error?.message || 'conta não encontrada',
        )
      }
    }

    const dupAccount = accB ?? accA
    if (dupAccount && catRecId) {
      const dup = await fin.client
        .from('finance_entries')
        .insert({
          kind: 'RECEITA',
          status: 'CONFIRMADO',
          amount: 1,
          entry_date: today,
          account_id: dupAccount,
          category_id: catRecId,
          sale_id: sale.data.id,
          payment_method: 'PIX',
          description: `${PREFIX}DUPLICADA_${RUN}`,
        })
        .select('id')
        .single()

      if (dup.error) {
        matchError('venda.integracao.idempotencia', dup.error, /duplicate key|unique|23505/i)
      } else {
        remember('entries', dup.data?.id)
        fail('venda.integracao.idempotencia', `duplicata aceita: ${dup.data?.id}`)
      }
    } else {
      skip('venda.integracao.idempotencia', 'conta/categoria indisponível')
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Cleanup                                                                    */
/* -------------------------------------------------------------------------- */
async function cleanup() {
  console.log('\n--- CLEANUP ---')

  // Garante a sessão da presidência mesmo se o fluxo principal parou antes do login dela.
  if (!pres?.client && creds.presidencia.email && creds.presidencia.password) {
    info('cleanup.login', 'abrindo sessão da presidência para o cleanup')
    pres = await login('presidencia')
  }

  // Cleanup sempre com a sessão autenticada da Presidência:
  // ela pode reabrir fechamentos e excluir registros de teste sob RLS.
  const admin = pres?.client
  if (!admin) {
    skip('cleanup', 'sessão da presidência ausente; cleanup não executado')
    return
  }

  const processedClosings = new Set()
  const isTestSlug = (slug) => String(slug || '').startsWith(TEST_SLUG_PREFIX)
  const isTestName = (name) => String(name || '').startsWith(PREFIX)

  async function reopenAndDeleteClosing(id) {
    if (!id || processedClosings.has(id)) return
    processedClosings.add(id)

    const { data: row, error: readErr } = await admin
      .from('finance_closings')
      .select('id,status')
      .eq('id', id)
      .maybeSingle()
    if (readErr) {
      fail('cleanup.closing.read', `${id}: ${readErr.message}`)
      return
    }
    if (!row) return

    if (row.status === 'FECHADO') {
      const { error } = await admin
        .from('finance_closings')
        .update({ status: 'REABERTO', reopen_reason: `${PREFIX}CLEANUP_${RUN}` })
        .eq('id', id)
      if (error) {
        fail('cleanup.closing.reopen', `${id}: ${error.message}`)
        return
      }
      ok('cleanup.closing.reopen', id)
    }

    const { error } = await admin.from('finance_closings').delete().eq('id', id)
    if (error) fail('cleanup.closing.delete', `${id}: ${error.message}`)
    else ok('cleanup.closing.delete', id)
  }

  // 1) Reunir lançamentos candidatos: rastreados + legado conhecido + sobras TESTE_FIN_.
  const candidates = new Map()
  const candidateIds = new Set([...tracked.entries, ...LEGACY_TEST_ENTRY_IDS])

  for (const id of candidateIds) {
    const { data, error } = await admin
      .from('finance_entries')
      .select('id,status,account_id,description')
      .eq('id', id)
      .maybeSingle()
    if (error) {
      fail('cleanup.entry.read', `${id}: ${error.message}`)
      continue
    }
    if (data) candidates.set(data.id, data)
    else if (LEGACY_TEST_ENTRY_IDS.includes(id)) {
      info('cleanup.entry.legacy', `${id}: não encontrado (já removido)`)
    }
  }

  const leftovers = await listLeftoverEntries(admin)
  if (leftovers.error) fail('cleanup.entries.list', leftovers.error.message)
  for (const row of leftovers.data ?? []) {
    if (!candidates.has(row.id)) candidates.set(row.id, row)
  }

  // 2) Contas TESTE_FIN_ (todas, para cobrir também sobras de runs antigos).
  const { data: allAccounts, error: accountsErr } = await admin
    .from('finance_accounts')
    .select('id,slug,name')
  if (accountsErr) fail('cleanup.accounts.read', accountsErr.message)
  const testAccounts = (allAccounts ?? []).filter(
    (a) => isTestSlug(a.slug) || isTestName(a.name),
  )
  const testAccountIds = testAccounts.map((a) => a.id)

  // 3) Reabrir e excluir fechamentos TESTE_FIN_ dessas contas (inclusive runs antigos).
  if (testAccountIds.length) {
    const { data: closings, error } = await admin
      .from('finance_closings')
      .select('id,account_id,status')
      .in('account_id', testAccountIds)
    if (error) {
      fail('cleanup.closings.read', error.message)
    } else {
      for (const c of closings ?? []) await reopenAndDeleteClosing(c.id)
    }
  }
  for (const id of tracked.closings) await reopenAndDeleteClosing(id)

  // 4) Cancelar confirmados com motivo e excluir somente lançamentos TESTE_FIN_.
  for (const entry of candidates.values()) {
    const isTest =
      LEGACY_TEST_ENTRY_IDS.includes(entry.id) ||
      String(entry.description || '').startsWith(PREFIX) ||
      testAccountIds.includes(entry.account_id)

    if (!isTest) {
      skip('cleanup.entry.skip', `${entry.id}: não é TESTE_FIN_`)
      continue
    }

    if (entry.status === 'CONFIRMADO') {
      const { error } = await admin
        .from('finance_entries')
        .update({ status: 'CANCELADO', cancel_reason: `${PREFIX}CLEANUP_${RUN}` })
        .eq('id', entry.id)
      if (error) {
        fail('cleanup.entry.cancel', `${entry.id}: ${error.message}`)
        continue
      }
      ok('cleanup.entry.cancel', entry.id)
    }

    const { error } = await admin.from('finance_entries').delete().eq('id', entry.id)
    if (error) fail('cleanup.entry.delete', `${entry.id}: ${error.message}`)
    else ok('cleanup.entry.delete', entry.id)
  }

  // 5) Vendas de teste.
  for (const id of tracked.sales) {
    let removed = false
    for (const client of [pres?.client, vend?.client, fin?.client].filter(Boolean)) {
      const { error } = await client.from('sales').delete().eq('id', id)
      if (!error) {
        ok('cleanup.sale.delete', id)
        removed = true
        break
      }
    }
    if (!removed) fail('cleanup.sale.delete', `${id}: exclusão negada por RLS`)
  }

  // 6) Eventos, categorias e contas TESTE_FIN_ (rastreados + sobras de runs antigos).
  async function collectTestRows(table, label) {
    const { data, error } = await admin.from(table).select('id,slug,name')
    if (error) {
      fail(`cleanup.${label}.list`, error.message)
      return []
    }
    return (data ?? []).filter((r) => isTestSlug(r.slug) || isTestName(r.name))
  }

  const testEvents = await collectTestRows('finance_events', 'events')
  const testCategories = await collectTestRows('finance_categories', 'categories')

  async function deleteByIds(table, label, ids) {
    for (const id of ids) {
      const { error } = await admin.from(table).delete().eq('id', id)
      if (error) fail(`cleanup.${label}.delete`, `${id}: ${error.message}`)
      else ok(`cleanup.${label}.delete`, id)
    }
  }

  await deleteByIds(
    'finance_events',
    'events',
    new Set([...tracked.events, ...testEvents.map((r) => r.id)]),
  )
  await deleteByIds(
    'finance_categories',
    'categories',
    new Set([...tracked.categories, ...testCategories.map((r) => r.id)]),
  )
  await deleteByIds(
    'finance_accounts',
    'accounts',
    new Set([...tracked.accounts, ...testAccounts.map((r) => r.id)]),
  )

  info('cleanup.audit', 'registros de finance_audit_log permanecem por design (imutáveis)')
}

/* -------------------------------------------------------------------------- */
/* Execução                                                                   */
/* -------------------------------------------------------------------------- */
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
    info: report.filter((r) => r.status === 'INFO').length,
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

  console.log(
    `\nSUMMARY PASS=${summary.pass} FAIL=${summary.fail} SKIP=${summary.skip} INFO=${summary.info}`,
  )
  if (summary.fail > 0) process.exitCode = 1
}
