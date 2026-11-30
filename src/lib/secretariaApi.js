import { supabase, isSupabaseConfigured } from './supabase'

function garantir() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}
function msgErro(error, fallback) {
  console.error('[secretariaApi]', error)
  const msg = String(error?.message || '')
  if (/row-level security|permission denied/i.test(msg)) return new Error('Sem permissão para acessar Secretaria.')
  if (/failed to fetch|network|load failed/i.test(msg)) return new Error('Falha de conexão com o Supabase.')
  return new Error(error?.message || fallback)
}
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def }
const clean = (v) => String(v ?? '').trim()

export function normalizeWhatsapp(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`
  return `https://wa.me/${withCountry}`
}

export async function listarSocios({ semester } = {}) {
  garantir()
  let q = supabase.from('members_athletes').select('*').order('full_name', { ascending: true })
  if (semester) q = q.eq('semester', semester)
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao carregar sócios.')
  return (data ?? []).map((r) => ({ ...r, amount: num(r.amount) }))
}

export async function upsertSociosNittio(rows) {
  garantir()
  const payload = (rows || []).map((r) => {
    const email = clean(r.email).toLowerCase() || null
    const semester = clean(r.semester) || '2026.1'
    return {
      full_name: clean(r.full_name ?? r.name),
      email,
      phone: clean(r.phone) || null,
      cpf: clean(r.cpf) || null,
      phase: clean(r.phase) || null,
      semester,
      amount: Math.max(0, num(r.amount)),
      membership_type: String(r.membership_type || 'ASSOCIACAO').toUpperCase() === 'REASSOCIACAO' ? 'REASSOCIACAO' : 'ASSOCIACAO',
      status: ['ATIVO', 'PENDENTE', 'VENCIDO'].includes(String(r.status || 'ATIVO').toUpperCase()) ? String(r.status).toUpperCase() : 'ATIVO',
      source: 'NITTIO',
      updated_at: new Date().toISOString(),
    }
  }).filter((r) => r.full_name && r.email)

  if (payload.length === 0) throw new Error('Nenhum sócio válido encontrado no CSV (nome e e-mail são obrigatórios).')

  // Detect existing for counts (by email+semester)
  const keys = payload.map((p) => ({ email: p.email, semester: p.semester }))
  const semesters = [...new Set(keys.map((k) => k.semester))]
  const emails = [...new Set(keys.map((k) => k.email))]
  let existingSet = new Set()
  if (emails.length > 0) {
    const { data: existing, error: exErr } = await supabase
      .from('members_athletes')
      .select('email,semester')
      .in('semester', semesters)
      .in('email', emails.slice(0, 500))
    if (!exErr) existingSet = new Set((existing || []).map((e) => `${String(e.email).toLowerCase()}::${e.semester}`))
  }

  const { error } = await supabase
    .from('members_athletes')
    .upsert(payload, { onConflict: 'email,semester' })
  if (error) throw msgErro(error, 'Erro ao importar sócios da Nittio.')

  let updated = 0
  let inserted = 0
  for (const p of payload) {
    const k = `${String(p.email).toLowerCase()}::${p.semester}`
    if (existingSet.has(k)) updated++
    else inserted++
  }
  return { inserted, updated, total: payload.length }
}

export async function salvarSocio(payload) {
  garantir()
  const body = {
    full_name: clean(payload.full_name ?? payload.name),
    email: clean(payload.email).toLowerCase() || null,
    phone: clean(payload.phone) || null,
    cpf: clean(payload.cpf) || null,
    phase: clean(payload.phase) || null,
    semester: clean(payload.semester) || '2026.1',
    amount: Math.max(0, num(payload.amount)),
    membership_type: String(payload.membership_type || 'ASSOCIACAO').toUpperCase() === 'REASSOCIACAO' ? 'REASSOCIACAO' : 'ASSOCIACAO',
    status: ['ATIVO', 'PENDENTE', 'VENCIDO'].includes(String(payload.status || 'ATIVO').toUpperCase()) ? String(payload.status).toUpperCase() : 'ATIVO',
    source: payload.source || 'MANUAL',
    updated_at: new Date().toISOString(),
  }
  if (!body.full_name) throw new Error('Nome é obrigatório.')
  if (!body.email) throw new Error('E-mail é obrigatório.')
  const q = payload.id
    ? supabase.from('members_athletes').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('members_athletes').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar sócio.')
  return { ...data, amount: num(data.amount) }
}
