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

export const CARGOS_DIRETORIA = [
  'Presidência',
  'Vice',
  'Produtos',
  'Financeiro',
  'Esportes',
  'Eventos',
  'Marketing',
  'Secretaria',
  'Patrocínios',
]

export const TIPOS_REUNIAO = [
  { value: 'DIRETORIA', label: 'Reunião de Diretoria' },
  { value: 'ASSEMBLEIA_GERAL', label: 'Assembleia Geral da Atlética' },
  { value: 'EXTRAORDINARIA', label: 'Reunião Extraordinária' },
]

function normalizarTipoReuniao(value) {
  const v = String(value || '').toUpperCase().trim()
  if (v === 'ASSEMBLEIA' || v === 'ASSEMBLEIA_GERAL') return 'ASSEMBLEIA_GERAL'
  if (v === 'EXTRAORDINARIA') return 'EXTRAORDINARIA'
  return 'DIRETORIA'
}

function normalizarAta(row) {
  const attendance = Array.isArray(row?.meeting_attendance) ? row.meeting_attendance : (Array.isArray(row?.attendance) ? row.attendance : [])
  return {
    id: row.id,
    title: clean(row.title),
    meeting_type: normalizarTipoReuniao(row.meeting_type),
    meeting_date: row.meeting_date || '',
    meeting_time: row.meeting_time || '',
    location: clean(row.location),
    google_drive_url: clean(row.google_drive_url || row.drive_url),
    topics: clean(row.topics || row.agenda || row.pautas),
    decisions: clean(row.decisions || row.deliberacoes),
    status: String(clean(row.status) || 'APROVADA').toUpperCase(),
    created_at: row.created_at || null,
    attendance: attendance.map((a) => {
      const participantName = clean(a.participant_name || a.director_name || a.name || a.nome)
      const participantRole = clean(a.participant_role || a.role || a.cargo)
      return {
        id: a.id,
        meeting_id: a.meeting_id,
        participant_name: participantName || participantRole,
        participant_role: participantRole || 'Membro',
        status: ['PRESENTE', 'FALTA', 'JUSTIFICADA'].includes(String(a.attendance_status || a.status || '').toUpperCase()) ? String(a.attendance_status || a.status).toUpperCase() : 'PRESENTE',
        justification: clean(a.justification || a.justificativa),
      }
    }),
  }
}

export async function listarAtas() {
  garantir()
  const { data, error } = await supabase
    .from('meeting_minutes')
    .select('*, meeting_attendance(*)')
    .order('meeting_date', { ascending: false })
    .order('meeting_time', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar atas de reunião.')
  return (data ?? []).map(normalizarAta)
}

export async function salvarAta(payload) {
  garantir()
  const meetingType = normalizarTipoReuniao(payload.meeting_type)
  const body = {
    title: clean(payload.title),
    meeting_date: payload.meeting_date || null,
    meeting_time: payload.meeting_time || null,
    location: clean(payload.location) || null,
    topics: clean(payload.topics ?? payload.agenda) || null,
    decisions: clean(payload.decisions) || null,
    google_drive_url: clean(payload.google_drive_url) || null,
    meeting_type: meetingType,
    status: String(clean(payload.status) || 'APROVADA').toUpperCase(),
  }
  if (!body.title) throw new Error('Título da reunião é obrigatório.')
  if (!body.meeting_date) throw new Error('Data da reunião é obrigatória.')

  const q = payload.id
    ? supabase.from('meeting_minutes').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('meeting_minutes').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar ata.')

  const attendanceRows = (payload.attendance || []).map((a) => {
    const participantName = clean(a.participant_name || a.director_name || a.name)
    const participantRole = clean(a.participant_role || a.director_role || a.role || 'Membro')
    const attendanceStatus = ['PRESENTE', 'FALTA', 'JUSTIFICADA'].includes(String(a.attendance_status || a.status || '').toUpperCase())
      ? String(a.attendance_status || a.status).toUpperCase()
      : 'PRESENTE'
    return {
      meeting_id: data.id,
      participant_name: participantName || participantRole,
      participant_role: participantRole,
      attendance_status: attendanceStatus,
      justification: clean(a.justification) || null,
    }
  }).filter((a) => a.participant_name)

  const { error: delErr } = await supabase.from('meeting_attendance').delete().eq('meeting_id', data.id)
  if (delErr) throw msgErro(delErr, 'Erro ao atualizar chamada da reunião.')

  if (attendanceRows.length > 0) {
    const { error: insErr } = await supabase.from('meeting_attendance').insert(attendanceRows)
    if (insErr) throw msgErro(insErr, 'Erro ao salvar chamada da reunião.')
  }

  const { data: full, error: fullErr } = await supabase
    .from('meeting_minutes')
    .select('*, meeting_attendance(*)')
    .eq('id', data.id)
    .single()
  if (fullErr) throw msgErro(fullErr, 'Ata salva, mas houve falha ao recarregar.')
  return normalizarAta(full)
}

export async function excluirAta(id) {
  garantir()
  if (!id) throw new Error('Ata inválida.')
  const { error: attErr } = await supabase.from('meeting_attendance').delete().eq('meeting_id', id)
  if (attErr) throw msgErro(attErr, 'Erro ao excluir chamada da ata.')
  const { error } = await supabase.from('meeting_minutes').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir ata.')
}

export async function obterAta(id) {
  garantir()
  if (!id) throw new Error('Ata inválida.')
  const { data, error } = await supabase
    .from('meeting_minutes')
    .select('*, meeting_attendance(*)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw msgErro(error, 'Erro ao carregar ata.')
  if (!data) return null
  return normalizarAta(data)
}

export async function atualizarAta(id, payload) {
  garantir()
  if (!id) throw new Error('Ata inválida.')
  const meetingType = normalizarTipoReuniao(payload.meeting_type)
  const body = {
    title: clean(payload.title),
    meeting_date: payload.meeting_date || null,
    meeting_time: payload.meeting_time || null,
    location: clean(payload.location) || null,
    topics: clean(payload.topics ?? payload.agenda) || null,
    decisions: clean(payload.decisions) || null,
    google_drive_url: clean(payload.google_drive_url) || null,
    meeting_type: meetingType,
    status: String(clean(payload.status) || 'APROVADA').toUpperCase(),
  }
  if (!body.title) throw new Error('Título da reunião é obrigatório.')
  if (!body.meeting_date) throw new Error('Data da reunião é obrigatória.')

  const { data, error } = await supabase
    .from('meeting_minutes')
    .update(body)
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw msgErro(error, 'Erro ao salvar alterações da ata.')
  if (!data) throw new Error('Ata não encontrada.')

  const payloadAttendance = Array.isArray(payload.attendance) ? payload.attendance : []
  const normalized = payloadAttendance.map((a) => {
    const participantName = clean(a.participant_name || a.director_name || a.name)
    const participantRole = clean(a.participant_role || a.director_role || a.role || 'Membro')
    const attendanceStatus = ['PRESENTE', 'FALTA', 'JUSTIFICADA'].includes(String(a.attendance_status || a.status || '').toUpperCase())
      ? String(a.attendance_status || a.status).toUpperCase()
      : 'PRESENTE'
    return {
      id: a.id || null,
      meeting_id: id,
      participant_name: participantName || participantRole,
      participant_role: participantRole,
      attendance_status: attendanceStatus,
      justification: clean(a.justification) || null,
    }
  }).filter((a) => a.participant_name)

  const { data: existing, error: exErr } = await supabase
    .from('meeting_attendance')
    .select('id')
    .eq('meeting_id', id)
  if (exErr) throw msgErro(exErr, 'Erro ao carregar participantes da ata.')

  const existingIds = new Set((existing || []).map((r) => r.id))
  const keepIds = new Set(normalized.filter((r) => r.id && existingIds.has(r.id)).map((r) => r.id))
  const toDelete = [...existingIds].filter((eid) => !keepIds.has(eid))

  if (toDelete.length > 0) {
    const { error: delErr } = await supabase.from('meeting_attendance').delete().in('id', toDelete)
    if (delErr) throw msgErro(delErr, 'Erro ao remover participantes da ata.')
  }

  const toUpdate = normalized.filter((r) => r.id && keepIds.has(r.id))
  for (const r of toUpdate) {
    const { error: upErr } = await supabase
      .from('meeting_attendance')
      .update({
        participant_name: r.participant_name,
        participant_role: r.participant_role,
        attendance_status: r.attendance_status,
        justification: r.justification,
      })
      .eq('id', r.id)
      .eq('meeting_id', id)
    if (upErr) throw msgErro(upErr, 'Erro ao atualizar participante da ata.')
  }

  const toInsert = normalized.filter((r) => !r.id || !keepIds.has(r.id)).map(({ id: _id, ...rest }) => rest)
  if (toInsert.length > 0) {
    const { error: insErr } = await supabase.from('meeting_attendance').insert(toInsert)
    if (insErr) throw msgErro(insErr, 'Erro ao adicionar participantes da ata.')
  }

  const { data: full, error: fullErr } = await supabase
    .from('meeting_minutes')
    .select('*, meeting_attendance(*)')
    .eq('id', id)
    .single()
  if (fullErr) throw msgErro(fullErr, 'Ata salva, mas houve falha ao recarregar.')
  return normalizarAta(full)
}

export const TIPOS_PESSOA = [
  { value: 'DIRETORIA', label: 'Diretoria' },
  { value: 'ATLETICANO', label: 'Atleticano' },
]

function normalizarPessoa(row) {
  return {
    id: row.id,
    full_name: clean(row.full_name),
    person_type: String(row.person_type || '').toUpperCase() === 'ATLETICANO' ? 'ATLETICANO' : 'DIRETORIA',
    position: clean(row.position || row.cargo),
    email: clean(row.email).toLowerCase(),
    phone: clean(row.phone),
    active: row.active !== false,
    created_at: row.created_at || null,
  }
}

export async function listarPessoasDiretorio({ personType, active, search } = {}) {
  garantir()
  let q = supabase.from('people_directory').select('*').order('full_name', { ascending: true })
  if (personType) q = q.eq('person_type', String(personType).toUpperCase())
  if (typeof active === 'boolean') q = q.eq('active', active)
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao carregar base de pessoas.')
  let rows = (data ?? []).map(normalizarPessoa)
  const term = clean(search).toLowerCase()
  if (term) {
    rows = rows.filter((p) => [p.full_name, p.position, p.email, p.phone, p.person_type].join(' ').toLowerCase().includes(term))
  }
  return rows
}

export async function salvarPessoaDiretorio(payload) {
  garantir()
  const body = {
    full_name: clean(payload.full_name),
    person_type: String(payload.person_type || 'DIRETORIA').toUpperCase() === 'ATLETICANO' ? 'ATLETICANO' : 'DIRETORIA',
    position: clean(payload.position || payload.cargo) || null,
    email: clean(payload.email).toLowerCase() || null,
    phone: clean(payload.phone) || null,
    active: payload.active !== false,
    updated_at: new Date().toISOString(),
  }
  if (!body.full_name) throw new Error('Nome é obrigatório.')
  if (!['DIRETORIA', 'ATLETICANO'].includes(body.person_type)) throw new Error('Tipo de pessoa inválido.')

  const q = payload.id
    ? supabase.from('people_directory').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('people_directory').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar pessoa.')
  return normalizarPessoa(data)
}

export async function alternarAtivoPessoaDiretorio(id, active) {
  garantir()
  if (!id) throw new Error('Pessoa inválida.')
  const { data, error } = await supabase
    .from('people_directory')
    .update({ active: !!active, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw msgErro(error, 'Erro ao atualizar status da pessoa.')
  return normalizarPessoa(data)
}
