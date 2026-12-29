import { supabase, isSupabaseConfigured } from './supabase'
import { friendlyError } from './errors'

function garantir() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}

function msgErro(error, fallback) {
  return friendlyError(error, {
    fallback,
    permission: 'Sem permissão para acessar Esportes.',
    context: 'sportsApi',
  })
}

const num = (v, def = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : def
}

export const FASES = ['1ª','2ª','3ª','4ª','5ª','6ª','7ª','8ª','9ª','10ª','11ª','12ª']
export const DISCOUNT_TYPES = [
  { value: 'NENHUM', label: 'Nenhum' },
  { value: 'ISENCAO_100', label: 'Isenção 100%' },
  { value: 'DESCONTO_RS', label: 'Desconto em R$' },
  { value: 'DESCONTO_PCT', label: 'Desconto em %' },
  { value: 'VALOR_FINAL', label: 'Valor Final de Atleta' },
]
export const COST_TYPES = [
  { value: 'MENSAL', label: 'Mensal' },
  { value: 'POR_TREINO', label: 'Por Treino' },
  { value: 'VOLUNTARIO', label: 'Voluntário' },
]

export function calcularIntermed(base, athlete) {
  const b = Math.max(0, num(base, 0))
  const type = String(athlete?.discount_type || 'NENHUM').toUpperCase()
  const val = Math.max(0, num(athlete?.discount_value, 0))
  let final = b
  let desconto = 0
  if (type === 'ISENCAO_100') { final = 0; desconto = b }
  else if (type === 'DESCONTO_RS') { desconto = Math.min(b, val); final = b - desconto }
  else if (type === 'DESCONTO_PCT') { desconto = Math.min(b, b * (Math.min(val, 100) / 100)); final = b - desconto }
  else if (type === 'VALOR_FINAL') { final = Math.min(b, val); desconto = b - final }
  else { final = b; desconto = 0 }
  return { base: b, desconto, final, type }
}

/* Modalidades */
export async function listarModalidades() {
  garantir()
  const { data, error } = await supabase
    .from('sports_modalities')
    .select('*')
    .order('name', { ascending: true })
  if (error) throw msgErro(error, 'Erro ao carregar modalidades.')
  return (data ?? []).map((m) => ({
    ...m,
    coach_cost_amount: num(m.coach_cost_amount, 0),
    coach_cost_type: String(m.coach_cost_type ?? 'VOLUNTARIO').toUpperCase(),
    active: m.active !== false,
  }))
}

export async function salvarModalidade(payload) {
  garantir()
  const body = {
    name: String(payload.name ?? '').trim(),
    coach_name: String(payload.coach_name ?? '').trim() || null,
    coach_phone: String(payload.coach_phone ?? '').trim() || null,
    coach_cost_type: String(payload.coach_cost_type ?? 'VOLUNTARIO').toUpperCase(),
    coach_cost_amount: Math.max(0, num(payload.coach_cost_amount, 0)),
    training_schedule: String(payload.training_schedule ?? '').trim() || null,
    training_location: String(payload.training_location ?? '').trim() || null,
    active: payload.active !== false,
  }
  if (!body.name) throw new Error('Nome da modalidade é obrigatório.')
  const q = payload.id
    ? supabase.from('sports_modalities').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('sports_modalities').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar modalidade.')
  return data
}

export async function excluirModalidade(id) {
  garantir()
  const { error } = await supabase.from('sports_modalities').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir modalidade.')
}

/* Atletas */
export async function listarAtletas() {
  garantir()
  const { data, error } = await supabase
    .from('sports_athletes')
    .select('*, sports_athlete_modalities(id, modality_id, is_captain, selected_intermed, selected_jumed, sports_modalities(id,name))')
    .order('name', { ascending: true })
  if (error) throw msgErro(error, 'Erro ao carregar atletas.')
  return (data ?? []).map((a) => ({
    ...a,
    discount_value: num(a.discount_value, 0),
    status: String(a.status ?? 'ATIVO').toUpperCase(),
    modalities: (a.sports_athlete_modalities ?? []).map((m) => ({
      id: m.id,
      modality_id: m.modality_id,
      is_captain: !!m.is_captain,
      selected_intermed: m.selected_intermed === true,
      selected_jumed: m.selected_jumed === true,
      name: m.sports_modalities?.name || '',
    })),
  }))
}

export async function salvarAtleta(payload) {
  garantir()
  const status = String(payload.status ?? 'ATIVO').toUpperCase()
  const body = {
    name: String(payload.name ?? '').trim(),
    phase: String(payload.phase ?? '').trim() || null,
    phone: String(payload.phone ?? '').trim() || null,
    status: ['ATIVO', 'LESIONADO', 'AFASTADO'].includes(status) ? status : 'ATIVO',
    discount_type: String(payload.discount_type ?? 'NENHUM').toUpperCase(),
    discount_value: Math.max(0, num(payload.discount_value, 0)),
    discount_reason: String(payload.discount_reason ?? '').trim() || null,
    notes: String(payload.notes ?? '').trim() || null,
  }
  if (!body.name) throw new Error('Nome do atleta é obrigatório.')
  const q = payload.id
    ? supabase.from('sports_athletes').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('sports_athletes').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar atleta.')
  return data
}

export async function salvarAtletaModalidades(athleteId, modalities) {
  garantir()
  const desired = (modalities ?? []).filter((m) => m.modality_id).map((m) => ({
    athlete_id: athleteId,
    modality_id: m.modality_id,
    is_captain: !!m.is_captain,
  }))
  const { data: existing, error: eErr } = await supabase
    .from('sports_athlete_modalities')
    .select('id,modality_id')
    .eq('athlete_id', athleteId)
  if (eErr) throw msgErro(eErr, 'Erro ao carregar vínculos do atleta.')
  const desiredIds = new Set(desired.map((d) => d.modality_id))
  const toDelete = (existing ?? []).filter((e) => !desiredIds.has(e.modality_id)).map((e) => e.id)
  if (toDelete.length) {
    const { error } = await supabase.from('sports_athlete_modalities').delete().in('id', toDelete)
    if (error) throw msgErro(error, 'Erro ao remover vínculos do atleta.')
  }
  for (const d of desired) {
    const ex = (existing ?? []).find((e) => e.modality_id === d.modality_id)
    if (ex) {
      const { error } = await supabase.from('sports_athlete_modalities').update({ is_captain: d.is_captain }).eq('id', ex.id)
      if (error) throw msgErro(error, 'Erro ao atualizar vínculo do atleta.')
    } else {
      const { error } = await supabase.from('sports_athlete_modalities').insert(d)
      if (error) throw msgErro(error, 'Erro ao vincular modalidade ao atleta.')
    }
  }
}

export async function atualizarConvocacaoModalidade(linkId, patch) {
  garantir()
  const body = {}
  if ('selected_intermed' in patch) body.selected_intermed = !!patch.selected_intermed
  if ('selected_jumed' in patch) body.selected_jumed = !!patch.selected_jumed
  const { data, error } = await supabase
    .from('sports_athlete_modalities')
    .update(body)
    .eq('id', linkId)
    .select('id,athlete_id,modality_id,selected_intermed,selected_jumed,is_captain')
    .single()
  if (error) throw msgErro(error, 'Erro ao atualizar convocação.')
  return data
}

export async function convocarAtletaModalidade({ athlete_id, modality_id, tipo }) {
  garantir()
  const field = tipo === 'JUMED' ? 'selected_jumed' : 'selected_intermed'
  const { data: existing, error: eErr } = await supabase
    .from('sports_athlete_modalities')
    .select('id,athlete_id,modality_id,is_captain,selected_intermed,selected_jumed')
    .eq('athlete_id', athlete_id)
    .eq('modality_id', modality_id)
    .maybeSingle()
  if (eErr) throw msgErro(eErr, 'Erro ao verificar vínculo do atleta.')

  if (existing?.id) {
    const { data, error } = await supabase
      .from('sports_athlete_modalities')
      .update({ [field]: true })
      .eq('id', existing.id)
      .select('id,athlete_id,modality_id,is_captain,selected_intermed,selected_jumed')
      .single()
    if (error) throw msgErro(error, 'Erro ao convocar atleta.')
    return data
  }

  const payload = {
    athlete_id,
    modality_id,
    is_captain: false,
    selected_intermed: field === 'selected_intermed',
    selected_jumed: field === 'selected_jumed',
  }
  const { data, error } = await supabase
    .from('sports_athlete_modalities')
    .insert(payload)
    .select('id,athlete_id,modality_id,is_captain,selected_intermed,selected_jumed')
    .single()
  if (error) throw msgErro(error, 'Erro ao convocar atleta.')
  return data
}

export async function excluirAtleta(id) {
  garantir()
  const { error } = await supabase.from('sports_athletes').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir atleta.')
}

/* Treinos e presença */
export async function listarSessoesTreino(modalityId = null) {
  garantir()
  let q = supabase.from('sports_training_sessions').select('*, sports_modalities(id,name)').order('training_date', { ascending: false }).order('created_at', { ascending: false })
  if (modalityId) q = q.eq('modality_id', modalityId)
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao carregar sessões de treino.')
  return data ?? []
}

export async function criarSessaoTreino({ modality_id, training_date, notes }) {
  garantir()
  if (!modality_id) throw new Error('Selecione a modalidade.')
  if (!training_date) throw new Error('Informe a data do treino.')
  const { data, error } = await supabase
    .from('sports_training_sessions')
    .insert({ modality_id, training_date, notes: String(notes ?? '').trim() || null })
    .select('*, sports_modalities(id,name)')
    .single()
  if (error) throw msgErro(error, 'Erro ao criar sessão de treino.')
  return data
}

export async function excluirSessaoTreino(id) {
  garantir()
  const { error } = await supabase.from('sports_training_sessions').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir sessão.')
}

export async function listarPresencasSessao(sessionId) {
  garantir()
  const { data, error } = await supabase
    .from('sports_attendance')
    .select('id,session_id,athlete_id,present')
    .eq('session_id', sessionId)
  if (error) throw msgErro(error, 'Erro ao carregar presenças.')
  return data ?? []
}

export async function upsertPresenca({ session_id, athlete_id, present }) {
  garantir()
  const { data, error } = await supabase
    .from('sports_attendance')
    .upsert({ session_id, athlete_id, present: !!present }, { onConflict: 'session_id,athlete_id' })
    .select('id,session_id,athlete_id,present')
    .single()
  if (error) throw msgErro(error, 'Erro ao salvar presença.')
  return data
}

export async function listarPresencasPorModalidade(modalityId) {
  garantir()
  // Busca sessões da modalidade e presenças dessas sessões.
  const { data: sessions, error: sErr } = await supabase
    .from('sports_training_sessions')
    .select('id')
    .eq('modality_id', modalityId)
  if (sErr) throw msgErro(sErr, 'Erro ao carregar sessões da modalidade.')
  const ids = (sessions ?? []).map((s) => s.id)
  if (!ids.length) return { sessions: [], attendance: [] }
  const { data: attendance, error: aErr } = await supabase
    .from('sports_attendance')
    .select('session_id,athlete_id,present')
    .in('session_id', ids)
  if (aErr) throw msgErro(aErr, 'Erro ao carregar presenças da modalidade.')
  return { sessions: ids, attendance: attendance ?? [] }
}

export async function listarTaxasPresencaPorModalidade(modalityId) {
  const { sessions, attendance } = await listarPresencasPorModalidade(modalityId)
  const totalSessions = sessions.length
  const byAthlete = new Map()
  for (const a of attendance) {
    const cur = byAthlete.get(a.athlete_id) || { present: 0, total: 0 }
    cur.total += 1
    if (a.present === true) cur.present += 1
    byAthlete.set(a.athlete_id, cur)
  }
  // convert to rate over totalSessions (missing record counts as not marked; use marked total if you prefer)
  const rates = {}
  for (const [athleteId, v] of byAthlete.entries()) {
    rates[athleteId] = { present: v.present, total: totalSessions, rate: totalSessions ? (v.present / totalSessions) * 100 : 0 }
  }
  return { totalSessions, rates }
}