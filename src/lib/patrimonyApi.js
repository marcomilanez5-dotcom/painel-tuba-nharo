import { supabase, isSupabaseConfigured } from './supabase'

function garantir() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}
function msgErro(error, fallback) {
  console.error('[patrimonyApi]', error)
  const msg = String(error?.message || '')
  if (/row-level security|permission denied|42501/i.test(msg)) return new Error('Sem permissão para esta ação de patrimônio.')
  if (/failed to fetch|network|load failed/i.test(msg)) return new Error('Falha de conexão com o Supabase.')
  if (/patrimony_items_quantity_available_non_negative|patrimony_items_quantity_available_lte_total|patrimony_items_quantity_total_non_negative/i.test(msg)) {
    return new Error('Quantidade inválida: disponível não pode ser negativa nem maior que o total.')
  }
  return new Error(error?.message || fallback)
}
const clean = (v) => String(v ?? '').trim()
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def }

export const TIPOS_CONTROLE = [
  { value: 'QUANTIDADE', label: 'Quantidade' },
  { value: 'INDIVIDUAL', label: 'Individual' },
]
export const ESTADOS_PATRIMONIO = [
  { value: 'BOM', label: 'Bom' },
  { value: 'ATENCAO', label: 'Atenção' },
  { value: 'MANUTENCAO', label: 'Manutenção' },
  { value: 'BAIXADO', label: 'Baixado' },
]
export const TIPOS_MOVIMENTACAO = [
  { value: 'EMPRESTIMO', label: 'Empréstimo' },
  { value: 'DEVOLUCAO', label: 'Devolução' },
  { value: 'TRANSFERENCIA', label: 'Transferência' },
  { value: 'MANUTENCAO', label: 'Manutenção' },
  { value: 'BAIXA', label: 'Baixa' },
  { value: 'AJUSTE', label: 'Ajuste' },
]

function normalizarCategoria(row) {
  return {
    id: row.id,
    name: clean(row.name),
    slug: clean(row.slug),
    description: clean(row.description),
    active: row.active !== false,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  }
}

function normalizarItem(row) {
  const cat = row.patrimony_categories || row.category || null
  return {
    id: row.id,
    code: clean(row.code),
    name: clean(row.name),
    category_id: row.category_id || null,
    category_name: clean(cat?.name || row.category_name),
    category_slug: clean(cat?.slug || row.category_slug),
    description: clean(row.description),
    control_type: String(row.control_type || 'QUANTIDADE').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'QUANTIDADE',
    quantity_total: num(row.quantity_total),
    quantity_available: num(row.quantity_available),
    location: clean(row.location),
    condition_state: ['BOM', 'ATENCAO', 'MANUTENCAO', 'BAIXADO'].includes(String(row.condition_state || '').toUpperCase()) ? String(row.condition_state).toUpperCase() : 'BOM',
    estimated_value: row.estimated_value == null ? null : num(row.estimated_value),
    acquisition_date: row.acquisition_date || '',
    supplier: clean(row.supplier),
    photo_url: clean(row.photo_url),
    notes: clean(row.notes),
    active: row.active !== false,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  }
}

function normalizarMovimentacao(row) {
  const item = row.patrimony_items || null
  return {
    id: row.id,
    item_id: row.item_id,
    item_code: clean(item?.code || row.item_code),
    item_name: clean(item?.name || row.item_name),
    movement_type: String(row.movement_type || '').toUpperCase(),
    quantity: num(row.quantity),
    origin_location: clean(row.origin_location),
    destination_location: clean(row.destination_location),
    responsible_name: clean(row.responsible_name),
    authorized_by: clean(row.authorized_by),
    reason: clean(row.reason),
    movement_date: row.movement_date || row.created_at || null,
    notes: clean(row.notes),
    created_by: row.created_by || null,
    created_at: row.created_at || null,
  }
}

export async function listarCategorias({ incluirInativas = true } = {}) {
  garantir()
  let q = supabase.from('patrimony_categories').select('*').order('name', { ascending: true })
  if (!incluirInativas) q = q.eq('active', true)
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao carregar categorias de patrimônio.')
  return (data ?? []).map(normalizarCategoria)
}

export async function salvarCategoria(payload) {
  garantir()
  const name = clean(payload.name)
  if (!name) throw new Error('Nome da categoria é obrigatório.')
  const slug = clean(payload.slug || name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''))
  const body = {
    name,
    slug,
    description: clean(payload.description) || null,
    active: payload.active !== false,
    updated_at: new Date().toISOString(),
  }
  const q = payload.id
    ? supabase.from('patrimony_categories').update(body).eq('id', payload.id).select('*').single()
    : supabase.from('patrimony_categories').insert(body).select('*').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar categoria.')
  return normalizarCategoria(data)
}

export async function listarItens({ incluirInativos = true } = {}) {
  garantir()
  let q = supabase.from('patrimony_items').select('*, patrimony_categories(id,name,slug)').order('created_at', { ascending: false })
  if (!incluirInativos) q = q.eq('active', true)
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao carregar itens do patrimônio.')
  return (data ?? []).map(normalizarItem)
}

export async function listarItensPublicos() {
  garantir()
  const { data, error } = await supabase.from('patrimony_items_public').select('*').order('created_at', { ascending: false })
  if (error) throw msgErro(error, 'Erro ao consultar patrimônio público.')
  return (data ?? []).map((row) => normalizarItem({ ...row, estimated_value: null, acquisition_date: '', supplier: '', notes: '' }))
}

export async function salvarItem(payload) {
  garantir()
  const name = clean(payload.name)
  if (!name) throw new Error('Nome do item é obrigatório.')
  const controlType = String(payload.control_type || 'QUANTIDADE').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'QUANTIDADE'
  const conditionState = ['BOM', 'ATENCAO', 'MANUTENCAO', 'BAIXADO'].includes(String(payload.condition_state || 'BOM').toUpperCase()) ? String(payload.condition_state).toUpperCase() : 'BOM'
  let quantityTotal = Math.max(0, num(payload.quantity_total, controlType === 'INDIVIDUAL' ? 1 : 0))
  let quantityAvailable = Math.max(0, num(payload.quantity_available, quantityTotal))
  if (controlType === 'INDIVIDUAL') {
    quantityTotal = Math.round(quantityTotal)
    quantityAvailable = Math.round(quantityAvailable)
  }
  if (quantityAvailable > quantityTotal) throw new Error('Quantidade disponível não pode ser maior que a quantidade total.')

  const body = {
    name,
    category_id: payload.category_id || null,
    description: clean(payload.description) || null,
    control_type: controlType,
    quantity_total: quantityTotal,
    quantity_available: quantityAvailable,
    location: clean(payload.location) || null,
    condition_state: conditionState,
    estimated_value: payload.estimated_value === '' || payload.estimated_value == null ? null : Math.max(0, num(payload.estimated_value)),
    acquisition_date: payload.acquisition_date || null,
    supplier: clean(payload.supplier) || null,
    photo_url: clean(payload.photo_url) || null,
    notes: clean(payload.notes) || null,
    active: payload.active !== false,
    updated_at: new Date().toISOString(),
  }
  if (conditionState === 'BAIXADO') body.active = false

  const q = payload.id
    ? supabase.from('patrimony_items').update(body).eq('id', payload.id).select('*, patrimony_categories(id,name,slug)').single()
    : supabase.from('patrimony_items').insert(body).select('*, patrimony_categories(id,name,slug)').single()
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao salvar item do patrimônio.')
  return normalizarItem(data)
}

export async function listarMovimentacoes({ itemId } = {}) {
  garantir()
  let q = supabase.from('patrimony_movements').select('*, patrimony_items(id,code,name)').order('movement_date', { ascending: false }).order('created_at', { ascending: false })
  if (itemId) q = q.eq('item_id', itemId)
  const { data, error } = await q
  if (error) throw msgErro(error, 'Erro ao carregar movimentações.')
  return (data ?? []).map(normalizarMovimentacao)
}

/**
 * Registra movimentação de patrimônio via RPC atômica (SECURITY DEFINER).
 * Integridade/estoque/estado são validados no banco, com lock da linha do item.
 */
export async function registrarMovimentacao(payload) {
  garantir()
  const itemId = payload.item_id
  if (!itemId) throw new Error('Item inválido.')
  const type = String(payload.movement_type || '').toUpperCase()
  if (!TIPOS_MOVIMENTACAO.some((t) => t.value === type)) throw new Error('Tipo de movimentação inválido.')

  const rpcPayload = {
    p_item_id: itemId,
    p_type: type,
    p_qty: payload.quantity ?? 1,
    p_origin: clean(payload.origin_location) || null,
    p_dest: clean(payload.destination_location) || null,
    p_resp: clean(payload.responsible_name) || null,
    p_auth: clean(payload.authorized_by) || null,
    p_reason: clean(payload.reason) || null,
    p_notes: clean(payload.notes) || null,
    p_movement_date: payload.movement_date || new Date().toISOString(),
    p_new_quantity_total: payload.new_quantity_total ?? null,
    p_new_quantity_available: payload.new_quantity_available ?? null,
  }

  const { data, error } = await supabase.rpc('registrar_movimentacao_patrimonio', rpcPayload)
  if (error) throw msgErro(error, 'Erro ao registrar movimentação.')

  // Recarrega o item para refletir estado calculado no banco (fonte de verdade).
  const { data: updated, error: readErr } = await supabase
    .from('patrimony_items')
    .select('*, patrimony_categories(id,name,slug)')
    .eq('id', itemId)
    .single()
  if (readErr) throw msgErro(readErr, 'Movimentação registrada, mas falha ao recarregar o item.')
  return normalizarItem(updated)
}
