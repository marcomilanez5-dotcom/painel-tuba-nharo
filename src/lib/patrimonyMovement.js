export const TIPOS_MOVIMENTACAO = [
  { value: 'EMPRESTIMO', label: 'Empréstimo' },
  { value: 'DEVOLUCAO', label: 'Devolução' },
  { value: 'TRANSFERENCIA', label: 'Transferência' },
  { value: 'MANUTENCAO', label: 'Manutenção' },
  { value: 'BAIXA', label: 'Baixa' },
  { value: 'AJUSTE', label: 'Ajuste' },
]

const TIPOS_VALIDOS = new Set(TIPOS_MOVIMENTACAO.map((t) => t.value))
const clean = (v) => String(v ?? '').trim()

function numeroOuNulo(v) {
  if (v == null) return null
  if (typeof v === 'string' && v.trim() === '') return null
  const raw = typeof v === 'number' ? v : String(v).trim().replace(',', '.')
  const n = Number(raw)
  return Number.isFinite(n) ? n : NaN
}

/**
 * Monta o payload da RPC registrar_movimentacao_patrimonio com tipos corretos.
 * Campos numéricos nunca são enviados como string vazia (o PostgREST rejeita
 * "" em parâmetros numeric com "invalid input syntax for type numeric").
 */
export function montarPayloadMovimentacao(payload = {}) {
  const itemId = payload.item_id
  if (!itemId) throw new Error('Item inválido.')

  const type = String(payload.movement_type || '').toUpperCase()
  if (!TIPOS_VALIDOS.has(type)) throw new Error('Tipo de movimentação inválido.')

  const rawQty = payload.quantity
  const qty = rawQty === undefined ? 1 : numeroOuNulo(rawQty)
  if (Number.isNaN(qty)) throw new Error('Quantidade inválida.')
  if (type !== 'AJUSTE' && (qty == null || qty <= 0)) {
    throw new Error('Informe uma quantidade maior que zero.')
  }

  let newTotal = null
  let newAvailable = null
  if (type === 'AJUSTE') {
    newTotal = numeroOuNulo(payload.new_quantity_total)
    newAvailable = numeroOuNulo(payload.new_quantity_available)
    if (Number.isNaN(newTotal) || Number.isNaN(newAvailable)) {
      throw new Error('Informe valores numéricos válidos para o ajuste.')
    }
    if (newTotal == null || newAvailable == null) {
      throw new Error('Informe o novo total e o novo disponível para o ajuste.')
    }
    if (newTotal < 0 || newAvailable < 0) {
      throw new Error('As quantidades do ajuste não podem ser negativas.')
    }
  }

  const dateRaw = clean(payload.movement_date)
  let movementDate = new Date().toISOString()
  if (dateRaw) {
    const parsed = new Date(dateRaw)
    if (Number.isNaN(parsed.getTime())) throw new Error('Data/hora da movimentação inválida.')
    movementDate = parsed.toISOString()
  }

  return {
    p_item_id: itemId,
    p_type: type,
    p_qty: type === 'AJUSTE' ? (qty ?? 1) : qty,
    p_origin: clean(payload.origin_location) || null,
    p_dest: clean(payload.destination_location) || null,
    p_resp: clean(payload.responsible_name) || null,
    p_auth: clean(payload.authorized_by) || null,
    p_reason: clean(payload.reason) || null,
    p_notes: clean(payload.notes) || null,
    p_movement_date: movementDate,
    p_new_quantity_total: newTotal,
    p_new_quantity_available: newAvailable,
  }
}
