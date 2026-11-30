import { supabase, isSupabaseConfigured } from './supabase'

function garantir() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}
function msgErro(error, fallback) {
  console.error('[marketingApi]', error)
  const msg = String(error?.message || '')
  if (/row-level security|permission denied/i.test(msg)) return new Error('Sem permissão para acessar Marketing.')
  if (/failed to fetch|network|load failed/i.test(msg)) return new Error('Falha de conexão com o Supabase.')
  return new Error(error?.message || fallback)
}
const clean = (v) => String(v ?? '').trim()

const STATUS = new Set(['IDEIA', 'EM_PRODUCAO', 'APROVACAO', 'AGENDADO', 'POSTADO'])
const FORMATS = new Set(['REELS', 'CARROSSEL', 'FEED', 'STORIES'])
const MEDIA_CATS = new Set(['DRIVE_FOTOS', 'LOGOS_VETOR', 'DOCUMENTOS', 'OUTRO'])

export async function listarPosts() {
  garantir()
  const { data, error } = await supabase
    .from('marketing_posts')
    .select('*')
    .order('publish_date', { ascending: false, nullsFirst: false })
    .order('publish_time', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar posts.')
  return data ?? []
}

export async function salvarPost(payload) {
  garantir()
  const body = {
    title: clean(payload.title),
    caption: clean(payload.caption) || null,
    format: FORMATS.has(String(payload.format).toUpperCase()) ? String(payload.format).toUpperCase() : 'FEED',
    status: STATUS.has(String(payload.status).toUpperCase()) ? String(payload.status).toUpperCase() : 'IDEIA',
    publish_date: clean(payload.publish_date) || null,
    publish_time: clean(payload.publish_time) || null,
    responsible: clean(payload.responsible) || null,
    asset_url: clean(payload.asset_url) || null,
    event_id: payload.event_id || null,
    sport_modality_id: payload.sport_modality_id || null,
    updated_at: new Date().toISOString(),
  }
  if (!body.title) throw new Error('Título é obrigatório.')
  const q = payload.id
    ? supabase.from('marketing_posts').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('marketing_posts').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar post.')
  return data
}

export async function atualizarStatusPost(id, status) {
  garantir()
  const st = String(status || '').toUpperCase()
  if (!STATUS.has(st)) throw new Error('Status inválido.')
  const { data, error } = await supabase
    .from('marketing_posts')
    .update({ status: st, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw msgErro(error, 'Erro ao atualizar status.')
  return data
}

export async function excluirPost(id) {
  garantir()
  const { error } = await supabase.from('marketing_posts').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir post.')
}

export async function listarMediaLinks() {
  garantir()
  const { data, error } = await supabase
    .from('marketing_media_links')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao carregar links de mídia.')
  return data ?? []
}

export async function salvarMediaLink(payload) {
  garantir()
  const body = {
    name: clean(payload.name),
    category: MEDIA_CATS.has(String(payload.category).toUpperCase()) ? String(payload.category).toUpperCase() : 'OUTRO',
    url: clean(payload.url),
    description: clean(payload.description) || null,
    updated_at: new Date().toISOString(),
  }
  if (!body.name) throw new Error('Nome é obrigatório.')
  if (!body.url) throw new Error('URL é obrigatória.')
  const q = payload.id
    ? supabase.from('marketing_media_links').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('marketing_media_links').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar link de mídia.')
  return data
}

export async function excluirMediaLink(id) {
  garantir()
  const { error } = await supabase.from('marketing_media_links').delete().eq('id', id)
  if (error) throw msgErro(error, 'Erro ao excluir link de mídia.')
}

export async function listarEventosVinculo() {
  garantir()
  const { data, error } = await supabase.from('parties_events').select('id,name').order('created_at', { ascending: false }).limit(100)
  if (error) return []
  return data ?? []
}

export async function listarModalidadesVinculo() {
  garantir()
  const { data, error } = await supabase.from('sports_modalities').select('id,name').order('name', { ascending: true }).limit(100)
  if (error) return []
  return data ?? []
}
