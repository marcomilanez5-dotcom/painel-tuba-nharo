import { supabase, isSupabaseConfigured } from './supabase'
import { friendlyError } from './errors'

function garantir() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}
function msgErro(error, fallback) {
  return friendlyError(error, {
    fallback,
    permission: 'Sem permissão para acessar Eventos.',
    context: 'eventsApi',
  })
}
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def }

export async function listarEventosFestas() {
  garantir()
  const { data, error } = await supabase
    .from('parties_events')
    .select('*')
    .order('date', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar eventos.')
  return (data ?? []).map((e) => ({
    ...e,
    target_revenue: num(e.target_revenue),
    online_revenue: num(e.online_revenue),
  }))
}

export async function salvarEventoFesta(payload) {
  garantir()
  const body = {
    name: String(payload.name ?? '').trim(),
    date: payload.date || null,
    location: String(payload.location ?? '').trim() || null,
    status: String(payload.status ?? 'PLANEJADO').toUpperCase(),
    target_revenue: Math.max(0, num(payload.target_revenue)),
    online_platform_name: String(payload.online_platform_name ?? '').trim() || null,
    online_revenue: Math.max(0, num(payload.online_revenue)),
    notes: String(payload.notes ?? '').trim() || null,
  }
  if (!body.name) throw new Error('Nome do evento é obrigatório.')
  if (!body.date) throw new Error('Data do evento é obrigatória.')
  const q = payload.id
    ? supabase.from('parties_events').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('parties_events').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar evento.')
  return data
}

export async function listarLotes(partyId) {
  garantir()
  const { data, error } = await supabase
    .from('party_batches')
    .select('*')
    .eq('party_id', partyId)
    .order('created_at', { ascending: true })
  if (error) throw msgErro(error, 'Erro ao carregar lotes.')
  return (data ?? []).map((b) => ({
    ...b,
    price: num(b.price),
    total_quantity: Number(b.total_quantity ?? 0),
    available_in_room: b.available_in_room !== false,
    active: b.active !== false,
  }))
}

export async function salvarLote(payload) {
  garantir()
  const body = {
    party_id: payload.party_id,
    name: String(payload.name ?? '').trim(),
    price: Math.max(0, num(payload.price)),
    total_quantity: Math.max(0, parseInt(payload.total_quantity ?? 0, 10) || 0),
    available_in_room: payload.available_in_room !== false,
    active: payload.active !== false,
  }
  if (!body.party_id) throw new Error('Evento inválido.')
  if (!body.name) throw new Error('Nome do lote é obrigatório.')
  const q = payload.id
    ? supabase.from('party_batches').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('party_batches').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar lote.')
  return data
}

export async function listarVendasIngressos(partyId) {
  garantir()
  const { data, error } = await supabase
    .from('party_ticket_sales')
    .select('*, party_batches(id,name,price)')
    .eq('party_id', partyId)
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar vendas de ingressos.')
  return (data ?? []).map((s) => ({
    ...s,
    quantity: Number(s.quantity ?? 0),
    total_amount: num(s.total_amount),
  }))
}

export async function registrarVendaIngresso(payload) {
  garantir()
  const body = {
    party_id: payload.party_id,
    batch_id: payload.batch_id,
    customer_name: String(payload.customer_name ?? '').trim(),
    customer_phone: String(payload.customer_phone ?? '').trim() || null,
    quantity: Math.max(1, parseInt(payload.quantity ?? 1, 10) || 1),
    total_amount: Math.max(0, num(payload.total_amount)),
    payment_method: String(payload.payment_method ?? 'PIX').toUpperCase(),
    seller_name: String(payload.seller_name ?? '').trim(),
  }
  if (!body.party_id) throw new Error('Evento inválido.')
  if (!body.batch_id) throw new Error('Selecione o lote.')
  if (!body.customer_name) throw new Error('Informe o nome do comprador.')
  if (!body.seller_name) throw new Error('Vendedor não identificado.')
  if (!['PIX', 'DINHEIRO', 'CARTAO'].includes(body.payment_method)) throw new Error('Forma de pagamento inválida.')
  const { data, error } = await supabase
    .from('party_ticket_sales')
    .insert(body)
    .select('*, party_batches(id,name,price)')
    .single()
  if (error) throw msgErro(error, 'Erro ao registrar venda de ingresso.')
  return data
}

export async function listarDespesasFesta(partyId) {
  garantir()
  const { data, error } = await supabase
    .from('party_expenses')
    .select('*')
    .eq('party_id', partyId)
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar despesas da festa.')
  return (data ?? []).map((d) => ({ ...d, amount: num(d.amount), paid: !!d.paid }))
}

export async function salvarDespesaFesta(payload) {
  garantir()
  const body = {
    party_id: payload.party_id,
    category: String(payload.category ?? 'Outros').trim(),
    description: String(payload.description ?? '').trim(),
    amount: Math.max(0, num(payload.amount)),
    paid: !!payload.paid,
  }
  if (!body.party_id) throw new Error('Evento inválido.')
  if (!body.description) throw new Error('Descrição é obrigatória.')
  if (body.amount <= 0) throw new Error('Informe um valor maior que zero.')
  const q = payload.id
    ? supabase.from('party_expenses').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('party_expenses').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar despesa.')
  return data
}

export async function alternarDespesaPaga(id, paid) {
  garantir()
  const { data, error } = await supabase.from('party_expenses').update({ paid: !!paid }).eq('id', id).select('*').single()
  if (error) throw msgErro(error, 'Erro ao atualizar despesa.')
  return data
}

export async function excluirDespesaFesta(id) {
  garantir()
  const { error } = await supabase.from('party_expenses').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir despesa.')
}

export async function atualizarReceitaOnlineEvento(partyId, onlineRevenue, platformName) {
  garantir()
  const body = { online_revenue: Math.max(0, num(onlineRevenue)) }
  if (platformName !== undefined) body.online_platform_name = String(platformName ?? '').trim() || null
  const { data, error } = await supabase
    .from('parties_events')
    .update(body)
    .eq('id', partyId)
    .select('*')
    .single()
  if (error) throw msgErro(error, 'Erro ao atualizar faturamento online.')
  return { ...data, target_revenue: num(data.target_revenue), online_revenue: num(data.online_revenue) }
}

function normalizarStatusNittio(raw) {
  const s = String(raw ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (/(cancel|estorn|reembols|devolv|recus|failed|expir)/.test(s)) return 'CANCELADO'
  return 'CONFIRMADO'
}

export async function importarIngressosNittio(partyId, tickets) {
  garantir()
  if (!partyId) throw new Error('Evento inválido.')
  const rows = (tickets || [])
    .map((t) => {
      const ticketCode = String(t.ticket_code ?? '').trim()
      if (!ticketCode) return null
      return {
        party_id: partyId,
        ticket_code: ticketCode,
        buyer_name: String(t.buyer_name ?? '').trim() || null,
        buyer_email: String(t.buyer_email ?? '').trim() || null,
        ticket_type: String(t.ticket_type ?? '').trim() || null,
        amount: Math.max(0, num(t.amount)),
        purchased_at: t.purchased_at || null,
        status: normalizarStatusNittio(t.status),
        raw_payload: t.raw_payload ?? null,
      }
    })
    .filter(Boolean)

  if (rows.length === 0) throw new Error('Nenhum ingresso válido encontrado no CSV.')

  const { data, error } = await supabase
    .from('party_nittio_tickets')
    .upsert(rows, { onConflict: 'party_id,ticket_code', ignoreDuplicates: true })
    .select('id')

  if (error) throw msgErro(error, 'Erro ao importar ingressos da Nittio.')
  const inserted = (data ?? []).length
  const ignored = Math.max(0, rows.length - inserted)
  return { inserted, ignored, total: rows.length }
}

export async function recalcularReceitaOnlineNittio(partyId) {
  garantir()
  const { data, error } = await supabase
    .from('party_nittio_tickets')
    .select('amount,status')
    .eq('party_id', partyId)
  if (error) throw msgErro(error, 'Erro ao recalcular faturamento Nittio.')

  const total = (data ?? []).reduce((sum, t) => {
    const status = normalizarStatusNittio(t.status)
    if (status !== 'CONFIRMADO') return sum
    return sum + Math.max(0, num(t.amount))
  }, 0)

  return atualizarReceitaOnlineEvento(partyId, total, 'Nittio')
}

export async function listarIngressosNittio(partyId) {
  garantir()
  const { data, error } = await supabase
    .from('party_nittio_tickets')
    .select('id,ticket_code,buyer_name,buyer_email,ticket_type,amount,purchased_at,status,created_at')
    .eq('party_id', partyId)
    .order('purchased_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar ingressos Nittio.')
  return (data ?? []).map((t) => ({
    ...t,
    amount: num(t.amount),
    status: normalizarStatusNittio(t.status),
  }))
}

export async function listarResumoEventosFestas() {
  garantir()
  const [salesRes, expRes, nittioRes] = await Promise.all([
    supabase.from('party_ticket_sales').select('party_id,quantity,total_amount'),
    supabase.from('party_expenses').select('party_id,amount'),
    supabase.from('party_nittio_tickets').select('party_id,status').catch(() => ({ data: [], error: null })),
  ])
  if (salesRes.error) throw msgErro(salesRes.error, 'Erro ao carregar resumo de vendas.')
  if (expRes.error) throw msgErro(expRes.error, 'Erro ao carregar resumo de despesas.')

  const map = new Map()
  const get = (id) => {
    if (!map.has(id)) map.set(id, { salinhaTickets: 0, salinhaTotal: 0, custos: 0, nittioTickets: 0 })
    return map.get(id)
  }
  for (const s of salesRes.data ?? []) {
    const r = get(s.party_id)
    r.salinhaTickets += Number(s.quantity ?? 0)
    r.salinhaTotal += num(s.total_amount)
  }
  for (const e of expRes.data ?? []) {
    const r = get(e.party_id)
    r.custos += num(e.amount)
  }
  for (const t of nittioRes.data ?? []) {
    if (String(t.status || '').toUpperCase() === 'CANCELADO') continue
    const r = get(t.party_id)
    r.nittioTickets += 1
  }
  return map
}