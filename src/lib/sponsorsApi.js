import { supabase, isSupabaseConfigured } from './supabase'

function garantir() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}
function msgErro(error, fallback) {
  console.error('[sponsorsApi]', error)
  const msg = String(error?.message || '')
  if (/row-level security|permission denied/i.test(msg)) return new Error('Sem permissão para acessar Patrocínios.')
  if (/failed to fetch|network|load failed/i.test(msg)) return new Error('Falha de conexão com o Supabase.')
  return new Error(error?.message || fallback)
}
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def }

export function normalizeWhatsapp(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`
  return `https://wa.me/${withCountry}`
}

export async function listarPatrocinios() {
  garantir()
  const { data, error } = await supabase
    .from('sponsors_partners')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar patrocinadores.')
  return (data ?? []).map((r) => ({
    ...r,
    contract_value: num(r.contract_value),
    amount_received: num(r.amount_received),
    pending_amount: Math.max(0, num(r.contract_value) - num(r.amount_received)),
  }))
}

export async function salvarPatrocinio(payload) {
  garantir()
  const body = {
    company_name: String(payload.company_name ?? '').trim(),
    contact_name: String(payload.contact_name ?? '').trim() || null,
    phone: String(payload.phone ?? '').trim() || null,
    whatsapp_url: String(payload.whatsapp_url ?? '').trim() || normalizeWhatsapp(payload.phone) || null,
    partnership_type: String(payload.partnership_type ?? 'VALOR_LIVRE').toUpperCase(),
    contract_value: Math.max(0, num(payload.contract_value)),
    amount_received: Math.max(0, num(payload.amount_received)),
    member_benefit: String(payload.member_benefit ?? '').trim() || null,
    linked_event: String(payload.linked_event ?? '').trim() || null,
    status: String(payload.status ?? 'PROSPECTO').toUpperCase(),
    notes: String(payload.notes ?? '').trim() || null,
    updated_at: new Date().toISOString(),
  }
  if (!body.company_name) throw new Error('Nome da empresa é obrigatório.')
  if (!['VALOR_LIVRE', 'POR_EVENTO', 'PERMUTA', 'MISTO'].includes(body.partnership_type)) throw new Error('Tipo de parceria inválido.')
  if (!['PROSPECTO', 'ATIVO', 'PAGO', 'PENDENTE', 'ENCERRADO'].includes(body.status)) throw new Error('Status inválido.')

  const q = payload.id
    ? supabase.from('sponsors_partners').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('sponsors_partners').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar patrocinador.')
  return { ...data, contract_value: num(data.contract_value), amount_received: num(data.amount_received), pending_amount: Math.max(0, num(data.contract_value) - num(data.amount_received)) }
}

export async function excluirPatrocinio(id) {
  garantir()
  const { error } = await supabase.from('sponsors_partners').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir patrocinador.')
}

export async function marcarFinanceiroPatrocinio(id, financeEntryId) {
  garantir()
  const { data, error } = await supabase
    .from('sponsors_partners')
    .update({ finance_entry_id: financeEntryId, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw msgErro(error, 'Erro ao vincular lançamento financeiro.')
  return data
}
