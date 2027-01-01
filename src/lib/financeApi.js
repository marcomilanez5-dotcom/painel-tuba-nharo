import { supabase, isSupabaseConfigured } from './supabase'
import { friendlyError } from './errors'
import { normalizarTexto } from '../lib/format'

/* ------------------------------------------------------------------ */
/* Utilitários                                                         */
/* ------------------------------------------------------------------ */

function garantirSupabase() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}

function msgErro(error, fallback = 'Erro ao acessar o financeiro.') {
  // Mensagens de negócio de triggers/RPCs (ex.: "Período fechado...",
  // "Lançamento confirmado...") são preservadas pelo friendlyError.
  return friendlyError(error, {
    fallback,
    permission: 'Você não tem permissão para esta ação no financeiro.',
    context: 'financeApi',
  })
}

export function emitirAtualizacaoFinanceira() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('finance:updated'))
}

function normalizarEntry(row) {
  if (!row) return null
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    amount: Number(row.amount ?? 0),
    entry_date: row.entry_date,
    competence_date: row.competence_date,
    due_date: row.due_date,
    paid_at: row.paid_at,
    account_id: row.account_id,
    destination_account_id: row.destination_account_id,
    category_id: row.category_id,
    event_id: row.event_id,
    sale_id: row.sale_id,
    supplier_id: row.supplier_id,
    payment_method: row.payment_method,
    card_type: row.card_type,
    description: row.description ?? '',
    counterparty: row.counterparty ?? '',
    document_number: row.document_number ?? '',
    notes: row.notes ?? '',
    created_by: row.created_by,
    created_by_name: row.created_by_name ?? '',
    confirmed_by: row.confirmed_by,
    confirmed_at: row.confirmed_at,
    canceled_by: row.canceled_by,
    canceled_at: row.canceled_at,
    cancel_reason: row.cancel_reason ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
    // joins opcionais
    account: row.finance_accounts
      ? { id: row.finance_accounts.id, name: row.finance_accounts.name, slug: row.finance_accounts.slug }
      : row.account
        ? row.account
        : null,
    destination_account: row.destination_account
      ? row.destination_account
      : row.finance_accounts_destination
        ? {
            id: row.finance_accounts_destination.id,
            name: row.finance_accounts_destination.name,
            slug: row.finance_accounts_destination.slug,
          }
        : null,
    category: row.finance_categories
      ? { id: row.finance_categories.id, name: row.finance_categories.name, kind: row.finance_categories.kind }
      : row.category
        ? row.category
        : null,
    event: row.finance_events
      ? { id: row.finance_events.id, name: row.finance_events.name }
      : row.event
        ? row.event
        : null,
  }
}

/* ------------------------------------------------------------------ */
/* Contas / saldos                                                     */
/* ------------------------------------------------------------------ */

export async function listarContas() {
  garantirSupabase()
  const { data, error } = await supabase
    .from('finance_accounts')
    .select('id,name,slug,kind,opening_balance,opening_date,active,notes,sort_order')
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  if (error) throw msgErro(error, 'Erro ao carregar contas.')
  return (data ?? []).map((a) => ({
    ...a,
    opening_balance: Number(a.opening_balance ?? 0),
  }))
}

export async function listarSaldosContas() {
  garantirSupabase()
  const { data, error } = await supabase
    .from('finance_account_balances')
    .select('account_id,name,slug,kind,active,opening_balance,movement,balance')
    .order('name', { ascending: true })
  if (error) throw msgErro(error, 'Erro ao carregar saldos das contas.')
  return (data ?? []).map((r) => ({
    account_id: r.account_id,
    name: r.name,
    slug: r.slug,
    kind: r.kind,
    active: r.active !== false,
    opening_balance: Number(r.opening_balance ?? 0),
    movement: Number(r.movement ?? 0),
    balance: Number(r.balance ?? 0),
  }))
}

/* ------------------------------------------------------------------ */
/* Categorias / eventos                                                */
/* ------------------------------------------------------------------ */

export async function listarCategorias({ activeOnly = true } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_categories')
    .select('id,name,slug,kind,parent_id,color,active,sort_order')
    .order('kind', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  if (activeOnly) query = query.eq('active', true)
  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar categorias.')
  return data ?? []
}

export async function listarEventos({ activeOnly = false } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_events')
    .select('id,name,slug,starts_at,ends_at,status,expected_revenue,notes')
    .order('starts_at', { ascending: false, nullsFirst: false })
    .order('name', { ascending: true })
  if (activeOnly) query = query.in('status', ['PLANEJADO', 'ATIVO'])
  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar eventos.')
  return (data ?? []).map((e) => ({
    ...e,
    expected_revenue: Number(e.expected_revenue ?? 0),
  }))
}

/* ------------------------------------------------------------------ */
/* Lançamentos                                                         */
/* ------------------------------------------------------------------ */

export async function listarLancamentos(filtros = {}) {
  garantirSupabase()
  const {
    inicio,
    fim,
    status,
    kind,
    categoryId,
    accountId,
    eventId,
    busca,
    limit = 200,
  } = filtros

  let query = supabase
    .from('finance_entries')
    .select(
      `id,kind,status,amount,entry_date,competence_date,due_date,paid_at,
       account_id,destination_account_id,category_id,event_id,sale_id,
       payment_method,card_type,description,counterparty,document_number,notes,
       created_by,created_by_name,confirmed_at,canceled_at,cancel_reason,created_at,
       finance_accounts:account_id(id,name,slug),
       destination_account:destination_account_id(id,name,slug),
       finance_categories:category_id(id,name,kind),
       finance_events:event_id(id,name)`,
    )
    .order('entry_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (inicio) query = query.gte('entry_date', inicio)
  if (fim) query = query.lte('entry_date', fim)
  if (status) query = query.eq('status', status)
  if (kind) query = query.eq('kind', kind)
  if (categoryId) query = query.eq('category_id', categoryId)
  if (eventId) query = query.eq('event_id', eventId)
  let todos = []
  if (busca?.trim()) {
    // Busca SEM enviar ilike pro banco: trazer todos do periodo e filtrar no cliente
    const query = supabase
      .from('finance_entries')
      .select(`id,kind,status,amount,entry_date,competence_date,due_date,paid_at,
        account_id,destination_account_id,category_id,event_id,sale_id,
        payment_method,card_type,description,counterparty,document_number,notes,
        created_by,created_by_name,confirmed_at,canceled_at,cancel_reason,created_at,
        finance_accounts:account_id(id,name,slug),
        destination_account:destination_account_id(id,name,slug),
        finance_categories:category_id(id,name,kind),
        finance_events:event_id(id,name)`)
      .order('entry_date', { ascending: false })
      .limit(200)
    
    const { data, error } = await query
    if (error) throw msgErro(error, 'Erro ao carregar lancamentos.')
    
    // Todos os lancamentos do periodo (sem filtro de termo no SQL)
    todos = (data ?? []).map(normalizarEntry)
    
    // Filtrar client-side: normalizarTexto(description + ' ' + counterparty + ' ' + categoria)
    const termoNormalizado = normalizarTexto(busca.trim())
    const descricaoCompleta = (l) => {
      const partes = []
      if (l.description) partes.push(normalizarTexto(l.description))
      if (l.counterparty) partes.push(normalizarTexto(l.counterparty))
      if (l.finance_categories && l.finance_categories.name) partes.push(normalizarTexto(l.finance_categories.name))
      return partes.join(' ')
    }
    
    todos = todos.filter((l) => descricaoCompleta(l).includes(termoNormalizado))
  }
  
  // Se nao houver busca, trazer todos os lancamentos mantendo original
  if (!busca) {
    const query = supabase
      .from('finance_entries')
      .select(`id,kind,status,amount,entry_date,competence_date,due_date,paid_at,
        account_id,destination_account_id,category_id,event_id,sale_id,
        payment_method,card_type,description,counterparty,document_number,notes,
        created_by,created_by_name,confirmed_at,canceled_at,cancel_reason,created_at,
        finance_accounts:account_id(id,name,slug),
        destination_account:destination_account_id(id,name,slug),
        finance_categories:category_id(id,name,kind),
        finance_events:event_id(id:name)`)
      .order('entry_date', { ascending: false })
      .limit(200)
    
    const { data, error } = await query
    if (error) throw msgErro(error, 'Erro ao carregar lancamentos.')
    todos = (data ?? []).map(normalizarEntry)
  }
  
  return todos
}

export async function criarLancamento(payload) {
  garantirSupabase()

  const kind = String(payload.kind || '').toUpperCase()
  const status = String(payload.status || 'PREVISTO').toUpperCase()
  const amount = Number(payload.amount)
  if (!['RECEITA', 'DESPESA', 'TRANSFERENCIA'].includes(kind)) {
    throw new Error('Tipo de lançamento inválido.')
  }
  if (!['PREVISTO', 'CONFIRMADO'].includes(status)) {
    throw new Error('Status inicial inválido.')
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Informe um valor maior que zero.')
  }
  if (!payload.description?.trim()) {
    throw new Error('A descrição é obrigatória.')
  }
  if (!payload.account_id) {
    throw new Error('Selecione a conta.')
  }

  const body = {
    kind,
    status,
    amount,
    entry_date: payload.entry_date || new Date().toISOString().slice(0, 10),
    competence_date: payload.competence_date || payload.entry_date || new Date().toISOString().slice(0, 10),
    due_date: payload.due_date || null,
    account_id: payload.account_id,
    destination_account_id: kind === 'TRANSFERENCIA' ? payload.destination_account_id || null : null,
    category_id: payload.category_id || null,
    event_id: payload.event_id || null,
    payment_method: payload.payment_method || null,
    card_type: payload.card_type || null,
    description: payload.description.trim(),
    counterparty: payload.counterparty?.trim() || null,
    document_number: payload.document_number?.trim() || null,
    notes: payload.notes?.trim() || null,
  }

  if (kind === 'TRANSFERENCIA' && !body.destination_account_id) {
    throw new Error('Selecione a conta de destino da transferência.')
  }
  if (kind === 'TRANSFERENCIA' && body.destination_account_id === body.account_id) {
    throw new Error('A conta de destino deve ser diferente da conta de origem.')
  }
  if (kind !== 'TRANSFERENCIA' && !body.category_id) {
    throw new Error('Selecione a categoria.')
  }

  const { data, error } = await supabase
    .from('finance_entries')
    .insert(body)
    .select('id,kind,status,amount,entry_date,description')
    .single()

  if (error) throw msgErro(error, 'Erro ao criar lançamento.')
  emitirAtualizacaoFinanceira()
  return normalizarEntry(data)
}

export async function criarTransferencia(payload) {
  return criarLancamento({
    ...payload,
    kind: 'TRANSFERENCIA',
    status: payload.status || 'CONFIRMADO',
  })
}

export async function confirmarLancamento(id) {
  garantirSupabase()
  if (!id) throw new Error('Lançamento inválido.')

  const { data, error } = await supabase
    .from('finance_entries')
    .update({ status: 'CONFIRMADO' })
    .eq('id', id)
    .eq('status', 'PREVISTO')
    .select('id,status,confirmed_at')
    .single()

  if (error) throw msgErro(error, 'Erro ao confirmar lançamento.')
  emitirAtualizacaoFinanceira()
  return normalizarEntry(data)
}

export async function cancelarLancamento(id, motivo) {
  garantirSupabase()
  if (!id) throw new Error('Lançamento inválido.')
  const reason = String(motivo || '').trim()
  if (!reason) throw new Error('Informe o motivo do cancelamento.')

  const { data, error } = await supabase
    .from('finance_entries')
    .update({ status: 'CANCELADO', cancel_reason: reason })
    .eq('id', id)
    .in('status', ['PREVISTO', 'CONFIRMADO'])
    .select('id,status,canceled_at,cancel_reason')
    .single()

  if (error) throw msgErro(error, 'Erro ao cancelar lançamento.')
  emitirAtualizacaoFinanceira()
  return normalizarEntry(data)
}

/* ------------------------------------------------------------------ */
/* Views / relatórios                                                  */
/* ------------------------------------------------------------------ */

export async function listarUpcoming({ limit = 50 } = {}) {
  garantirSupabase()
  const { data, error } = await supabase
    .from('finance_upcoming')
    .select(
      'id,kind,status,amount,entry_date,due_date,days_overdue,description,counterparty,payment_method,category_id,category_name,account_id,event_id,supplier_id',
    )
    .order('due_date', { ascending: true })
    .limit(limit)
  if (error) throw msgErro(error, 'Erro ao carregar contas a pagar/receber.')
  return (data ?? []).map((r) => ({
    ...r,
    amount: Number(r.amount ?? 0),
    days_overdue: Number(r.days_overdue ?? 0),
  }))
}

export async function listarResumoMensal({ inicio, fim } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_monthly_summary')
    .select('month,receitas,despesas,resultado,receitas_previstas,despesas_previstas')
    .order('month', { ascending: false })

  if (inicio) query = query.gte('month', inicio)
  if (fim) query = query.lte('month', fim)

  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar resumo mensal.')
  return (data ?? []).map((r) => ({
    month: r.month,
    receitas: Number(r.receitas ?? 0),
    despesas: Number(r.despesas ?? 0),
    resultado: Number(r.resultado ?? 0),
    receitas_previstas: Number(r.receitas_previstas ?? 0),
    despesas_previstas: Number(r.despesas_previstas ?? 0),
  }))
}

export async function listarTotaisPorCategoria({ month } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_category_totals')
    .select('month,category_id,category_name,kind,confirmado,previsto')
    .order('kind', { ascending: true })
    .order('confirmado', { ascending: false })

  if (month) query = query.eq('month', month)

  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar totais por categoria.')
  return (data ?? []).map((r) => ({
    ...r,
    confirmado: Number(r.confirmado ?? 0),
    previsto: Number(r.previsto ?? 0),
  }))
}

export async function listarResultadoPorEvento({ eventId } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_event_results')
    .select('event_id,name,status,receitas,despesas,resultado')
    .order('name', { ascending: true })
  if (eventId) query = query.eq('event_id', eventId)
  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar resultado por evento.')
  return (data ?? []).map((r) => ({
    ...r,
    receitas: Number(r.receitas ?? 0),
    despesas: Number(r.despesas ?? 0),
    resultado: Number(r.resultado ?? 0),
  }))
}

export async function listarFestasFinanceiro() {
  garantirSupabase()
  const [evRes, salesRes, expRes, nitRes] = await Promise.all([
    supabase.from('parties_events').select('id,name,date,location,status,online_revenue').order('date', { ascending: false }),
    supabase.from('party_ticket_sales').select('party_id,total_amount'),
    supabase.from('party_expenses').select('party_id,amount'),
    supabase.from('party_nittio_tickets').select('party_id,amount,status'),
  ])
  if (evRes.error) throw msgErro(evRes.error, 'Erro ao carregar festas.')
  if (salesRes.error) throw msgErro(salesRes.error, 'Erro ao carregar vendas das festas.')
  if (expRes.error) throw msgErro(expRes.error, 'Erro ao carregar despesas das festas.')
  // nittio pode falhar em ambientes sem tabela; degradar com segurança
  const nittioRows = nitRes.error ? [] : (nitRes.data ?? [])

  const salinhaPorFesta = new Map()
  for (const s of salesRes.data ?? []) {
    const k = s.party_id
    salinhaPorFesta.set(k, (salinhaPorFesta.get(k) ?? 0) + Number(s.total_amount ?? 0))
  }
  const custosPorFesta = new Map()
  for (const e of expRes.data ?? []) {
    const k = e.party_id
    custosPorFesta.set(k, (custosPorFesta.get(k) ?? 0) + Number(e.amount ?? 0))
  }
  const nittioPorFesta = new Map()
  for (const t of nittioRows) {
    const status = String(t.status || '').toUpperCase()
    if (status === 'CANCELADO') continue
    const k = t.party_id
    nittioPorFesta.set(k, (nittioPorFesta.get(k) ?? 0) + Number(t.amount ?? 0))
  }

  return (evRes.data ?? []).map((ev) => {
    const salinha = salinhaPorFesta.get(ev.id) ?? 0
    const nittioTickets = nittioPorFesta.get(ev.id) ?? 0
    // online_revenue é mantido sincronizado pela importação Nittio; usar o maior como fonte confiável
    const nittio = Math.max(Number(ev.online_revenue ?? 0), nittioTickets)
    const faturamento = nittio + salinha
    const custos = custosPorFesta.get(ev.id) ?? 0
    return {
      id: ev.id,
      name: ev.name || '',
      date: ev.date || null,
      location: ev.location || '',
      status: ev.status || 'PLANEJADO',
      nittio,
      salinha,
      faturamento,
      custos,
      resultado: faturamento - custos,
    }
  })
}

/* ------------------------------------------------------------------ */
/* Auditoria                                                           */
/* ------------------------------------------------------------------ */

export async function listarAuditoria({ tableName, recordId, limit = 80 } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_audit_log')
    .select('id,table_name,record_id,action,actor_id,actor_name,before_data,after_data,created_at')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (tableName) query = query.eq('table_name', tableName)
  if (recordId) query = query.eq('record_id', recordId)

  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar auditoria.')
  return data ?? []
}

/* ------------------------------------------------------------------ */
/* Helpers CRUD                                                        */
/* ------------------------------------------------------------------ */

function slugify(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60)
}

async function garantirSemLancamentos({ accountId, categoryId } = {}) {
  garantirSupabase()
  let query = supabase.from('finance_entries').select('id', { count: 'exact', head: true })
  if (accountId) query = query.or(`account_id.eq.${accountId},destination_account_id.eq.${accountId}`)
  if (categoryId) query = query.eq('category_id', categoryId)
  const { count, error } = await query
  if (error) throw msgErro(error, 'Erro ao validar lançamentos vinculados.')
  return (count ?? 0) === 0
}

/* ------------------------------------------------------------------ */
/* Contas (CRUD)                                                       */
/* ------------------------------------------------------------------ */

export async function salvarConta(payload) {
  garantirSupabase()
  const name = String(payload.name || '').trim()
  if (!name) throw new Error('Nome da conta é obrigatório.')
  const kind = String(payload.kind || '').toUpperCase()
  if (!['CAIXA', 'BANCO', 'PIX', 'CARTAO', 'RESERVA'].includes(kind)) {
    throw new Error('Tipo de conta inválido.')
  }

  const body = {
    name,
    slug: payload.slug?.trim() || slugify(name),
    kind,
    opening_balance: Number(payload.opening_balance ?? 0),
    opening_date: payload.opening_date || new Date().toISOString().slice(0, 10),
    active: payload.active !== false,
    notes: payload.notes?.trim() || null,
    sort_order: Number.isFinite(Number(payload.sort_order)) ? Number(payload.sort_order) : 0,
  }

  const query = payload.id
    ? supabase.from('finance_accounts').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('finance_accounts').insert(body).select('*').single()

  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao salvar conta.')
  return { ...data, opening_balance: Number(data.opening_balance ?? 0) }
}

export async function arquivarConta(id) {
  garantirSupabase()
  if (!id) throw new Error('Conta inválida.')
  const livre = await garantirSemLancamentos({ accountId: id })
  // Nunca excluir conta com lançamentos; arquivar sempre.
  const { data, error } = await supabase
    .from('finance_accounts')
    .update({ active: false })
    .eq('id', id)
    .select('id,active')
    .single()
  if (error) throw msgErro(error, 'Erro ao arquivar conta.')
  return { ...data, hadEntries: !livre }
}

export async function reativarConta(id) {
  garantirSupabase()
  if (!id) throw new Error('Conta inválida.')
  const { data, error } = await supabase
    .from('finance_accounts')
    .update({ active: true })
    .eq('id', id)
    .select('id,active')
    .single()
  if (error) throw msgErro(error, 'Erro ao reativar conta.')
  return data
}

/* ------------------------------------------------------------------ */
/* Categorias (CRUD)                                                   */
/* ------------------------------------------------------------------ */

export async function salvarCategoria(payload) {
  garantirSupabase()
  const name = String(payload.name || '').trim()
  if (!name) throw new Error('Nome da categoria é obrigatório.')
  const kind = String(payload.kind || '').toUpperCase()
  if (!['RECEITA', 'DESPESA', 'TRANSFERENCIA'].includes(kind)) {
    throw new Error('Tipo de categoria inválido.')
  }

  const body = {
    name,
    slug: payload.slug?.trim() || slugify(name),
    kind,
    color: payload.color?.trim() || null,
    active: payload.active !== false,
    sort_order: Number.isFinite(Number(payload.sort_order)) ? Number(payload.sort_order) : 0,
  }

  const query = payload.id
    ? supabase.from('finance_categories').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('finance_categories').insert(body).select('*').single()

  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao salvar categoria.')
  return data
}

export async function arquivarCategoria(id) {
  garantirSupabase()
  if (!id) throw new Error('Categoria inválida.')
  // Preserva categorias usadas: arquiva, não exclui. Verificamos uso para mensagem clara.
  const livre = await garantirSemLancamentos({ categoryId: id })
  const { data, error } = await supabase
    .from('finance_categories')
    .update({ active: false })
    .eq('id', id)
    .select('id,active')
    .single()
  if (error) throw msgErro(error, 'Erro ao arquivar categoria.')
  return { ...data, hadEntries: !livre }
}

export async function reativarCategoria(id) {
  garantirSupabase()
  if (!id) throw new Error('Categoria inválida.')
  const { data, error } = await supabase
    .from('finance_categories')
    .update({ active: true })
    .eq('id', id)
    .select('id,active')
    .single()
  if (error) throw msgErro(error, 'Erro ao reativar categoria.')
  return data
}

/* ------------------------------------------------------------------ */
/* Eventos (CRUD)                                                      */
/* ------------------------------------------------------------------ */

export async function salvarEvento(payload) {
  garantirSupabase()
  const name = String(payload.name || '').trim()
  if (!name) throw new Error('Nome do evento é obrigatório.')
  const status = String(payload.status || 'PLANEJADO').toUpperCase()
  if (!['PLANEJADO', 'ATIVO', 'ENCERRADO'].includes(status)) {
    throw new Error('Status de evento inválido.')
  }

  const body = {
    name,
    slug: payload.slug?.trim() || slugify(name),
    status,
    starts_at: payload.starts_at || null,
    ends_at: payload.ends_at || null,
    expected_revenue: Number(payload.expected_revenue ?? 0),
    notes: payload.notes?.trim() || null,
  }

  const query = payload.id
    ? supabase.from('finance_events').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('finance_events').insert(body).select('*').single()

  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao salvar evento.')
  return { ...data, expected_revenue: Number(data.expected_revenue ?? 0) }
}

export async function alterarStatusEvento(id, status) {
  garantirSupabase()
  if (!id) throw new Error('Evento inválido.')
  const st = String(status || '').toUpperCase()
  if (!['PLANEJADO', 'ATIVO', 'ENCERRADO'].includes(st)) throw new Error('Status inválido.')
  const { data, error } = await supabase
    .from('finance_events')
    .update({ status: st })
    .eq('id', id)
    .select('id,status')
    .single()
  if (error) throw msgErro(error, 'Erro ao alterar status do evento.')
  return data
}

/* ------------------------------------------------------------------ */
/* Fechamentos (Fase 3B)                                               */
/* ------------------------------------------------------------------ */

export async function listarFechamentos({ accountId } = {}) {
  garantirSupabase()
  let query = supabase
    .from('finance_closings')
    .select(
      `id,account_id,period_start,period_end,opening_balance,total_in,total_out,expected_balance,counted_balance,difference,status,notes,closed_by,closed_at,reopened_by,reopened_at,reopen_reason,created_at,updated_at,
       finance_accounts:account_id(id,name,slug,kind)`,
    )
    .order('period_end', { ascending: false })
    .order('created_at', { ascending: false })
  if (accountId) query = query.eq('account_id', accountId)
  const { data, error } = await query
  if (error) throw msgErro(error, 'Erro ao carregar fechamentos.')
  return (data ?? []).map((r) => ({
    ...r,
    opening_balance: Number(r.opening_balance ?? 0),
    total_in: Number(r.total_in ?? 0),
    total_out: Number(r.total_out ?? 0),
    expected_balance: Number(r.expected_balance ?? 0),
    counted_balance: r.counted_balance == null ? null : Number(r.counted_balance),
    difference: r.difference == null ? null : Number(r.difference),
    account: r.finance_accounts
      ? { id: r.finance_accounts.id, name: r.finance_accounts.name, slug: r.finance_accounts.slug, kind: r.finance_accounts.kind }
      : null,
  }))
}

export async function obterTotaisFechamento({ accountId, periodStart, periodEnd }) {
  garantirSupabase()
  if (!accountId) throw new Error('Conta inválida.')
  if (!periodStart || !periodEnd) throw new Error('Período inválido.')
  const { data, error } = await supabase.rpc('finance_closing_totals', {
    p_account_id: accountId,
    p_start: periodStart,
    p_end: periodEnd,
  })
  if (error) throw msgErro(error, 'Erro ao calcular totais do fechamento.')
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return { opening_balance: 0, total_in: 0, total_out: 0, expected_balance: 0 }
  return {
    opening_balance: Number(row.opening_balance ?? 0),
    total_in: Number(row.total_in ?? 0),
    total_out: Number(row.total_out ?? 0),
    expected_balance: Number(row.expected_balance ?? 0),
  }
}

export async function criarFechamento(payload) {
  garantirSupabase()
  const accountId = payload.account_id
  const periodStart = payload.period_start
  const periodEnd = payload.period_end
  if (!accountId) throw new Error('Selecione a conta.')
  if (!periodStart || !periodEnd) throw new Error('Informe o período.')
  if (periodEnd < periodStart) throw new Error('A data final deve ser maior ou igual à inicial.')

  const body = {
    account_id: accountId,
    period_start: periodStart,
    period_end: periodEnd,
    counted_balance: payload.counted_balance === '' || payload.counted_balance == null ? null : Number(payload.counted_balance),
    notes: payload.notes?.trim() || null,
    status: 'ABERTO',
  }

  const { data, error } = await supabase
    .from('finance_closings')
    .insert(body)
    .select('id,status,account_id,period_start,period_end')
    .single()
  if (error) throw msgErro(error, 'Erro ao criar fechamento.')
  return data
}

export async function fecharFechamento({ id, countedBalance, notes }) {
  garantirSupabase()
  if (!id) throw new Error('Fechamento inválido.')
  if (countedBalance === '' || countedBalance == null || !Number.isFinite(Number(countedBalance))) {
    throw new Error('Informe o valor contado para fechar.')
  }
  const body = {
    status: 'FECHADO',
    counted_balance: Number(countedBalance),
    notes: notes?.trim() || null,
  }
  const { data, error } = await supabase
    .from('finance_closings')
    .update(body)
    .eq('id', id)
    .in('status', ['ABERTO', 'REABERTO'])
    .select('id,status,closed_at,expected_balance,counted_balance,difference')
    .single()
  if (error) throw msgErro(error, 'Erro ao fechar caixa.')
  return data
}

export async function reabrirFechamento({ id, motivo }) {
  garantirSupabase()
  if (!id) throw new Error('Fechamento inválido.')
  const reason = String(motivo || '').trim()
  if (!reason) throw new Error('Informe o motivo da reabertura.')
  const { data, error } = await supabase
    .from('finance_closings')
    .update({ status: 'REABERTO', reopen_reason: reason })
    .eq('id', id)
    .eq('status', 'FECHADO')
    .select('id,status,reopened_at,reopen_reason')
    .single()
  if (error) throw msgErro(error, 'Erro ao reabrir fechamento.')
  return data
}

/* ------------------------------------------------------------------ */
/* Comprovantes / anexos (Fase 3C)                                     */
/* ------------------------------------------------------------------ */

const ANEXO_BUCKET = 'finance-receipts'
const ANEXO_MAX_BYTES = 10 * 1024 * 1024
const ANEXO_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const ANEXO_EXT = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function validarArquivoAnexo(file) {
  if (!file) return 'Selecione um arquivo.'
  if (!ANEXO_MIME_TYPES.includes(file.type)) {
    return 'Tipo inválido. Use PDF, JPG, PNG ou WebP.'
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'Arquivo inválido.'
  }
  if (file.size > ANEXO_MAX_BYTES) {
    return 'Arquivo acima de 10 MB. Reduza o tamanho antes de enviar.'
  }
  return ''
}

export async function listarAnexosLancamento(entryId) {
  garantirSupabase()
  if (!entryId) throw new Error('Lançamento inválido.')
  const { data, error } = await supabase
    .from('finance_entry_attachments')
    .select('id,entry_id,storage_path,file_name,mime_type,size_bytes,uploaded_by,uploaded_by_name,created_at,deleted_at')
    .eq('entry_id', entryId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar comprovantes.')
  return (data ?? []).map((a) => ({ ...a, size_bytes: Number(a.size_bytes ?? 0) }))
}

export async function uploadAnexoLancamento({ entryId, file, actor }) {
  garantirSupabase()
  if (!entryId) throw new Error('Lançamento inválido.')
  const erroValidacao = validarArquivoAnexo(file)
  if (erroValidacao) throw new Error(erroValidacao)

  const ext = ANEXO_EXT[file.type]
  if (!ext) throw new Error('Tipo de arquivo não suportado.')
  const storagePath = `${entryId}/${uid()}.${ext}`

  const { error: uploadError } = await supabase.storage
    .from(ANEXO_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
      cacheControl: '3600',
    })
  if (uploadError) throw msgErro(uploadError, 'Erro ao enviar comprovante.')

  const payload = {
    entry_id: entryId,
    storage_path: storagePath,
    file_name: String(file.name || `comprovante.${ext}`).slice(0, 255),
    mime_type: file.type,
    size_bytes: file.size,
    uploaded_by: actor?.id || null,
    uploaded_by_name: actor?.name || null,
  }

  const { data, error: insertError } = await supabase
    .from('finance_entry_attachments')
    .insert(payload)
    .select('id,entry_id,storage_path,file_name,mime_type,size_bytes,uploaded_by,uploaded_by_name,created_at,deleted_at')
    .single()

  if (insertError) {
    // Best-effort cleanup: não deixar arquivo órfão no bucket.
    await supabase.storage.from(ANEXO_BUCKET).remove([storagePath]).catch(() => {})
    throw msgErro(insertError, 'Erro ao registrar comprovante.')
  }

  return { ...data, size_bytes: Number(data.size_bytes ?? 0) }
}

export async function obterSignedUrlAnexo(storagePath, { expiresIn = 60 } = {}) {
  garantirSupabase()
  if (!storagePath) throw new Error('Comprovante inválido.')
  const { data, error } = await supabase.storage
    .from(ANEXO_BUCKET)
    .createSignedUrl(storagePath, expiresIn)
  if (error) throw msgErro(error, 'Erro ao gerar link do comprovante.')
  const url = data?.signedUrl || data?.signedURL
  if (!url) throw new Error('Não foi possível gerar o link do comprovante.')
  return url
}

export async function excluirAnexoLancamento({ attachmentId, storagePath }) {
  garantirSupabase()
  if (!attachmentId) throw new Error('Comprovante inválido.')

  const { data, error } = await supabase
    .from('finance_entry_attachments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', attachmentId)
    .is('deleted_at', null)
    .select('id,storage_path')
    .single()
  if (error) throw msgErro(error, 'Erro ao excluir comprovante.')

  const path = storagePath || data?.storage_path
  if (path) {
    const { error: removeError } = await supabase.storage.from(ANEXO_BUCKET).remove([path])
    if (removeError) {
      // Registro já foi soft-deleted; reportar erro de storage sem quebrar estado.
      throw msgErro(removeError, 'Comprovante removido do registro, mas houve falha ao remover o arquivo do storage.')
    }
  }
  return data
}
