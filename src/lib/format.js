export const brl = (valor) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  }).format(Number(valor) || 0)

export const numero = (valor) => new Intl.NumberFormat('pt-BR').format(Number(valor) || 0)

export const hora = (iso) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

export const diaCurto = (date) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
    .format(date)
    .replace('.', '')

export const diaSemana = (date) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(date).replace('.', '')

export const dataLonga = (date = new Date()) =>
  new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(date)

export function quando(iso) {
  const d = new Date(iso)
  const hoje = new Date()
  const ontem = new Date()
  ontem.setDate(hoje.getDate() - 1)
  const mesmoDia = (a, b) =>
    a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()

  if (mesmoDia(d, hoje)) return `Hoje · ${hora(d)}`
  if (mesmoDia(d, ontem)) return `Ontem · ${hora(d)}`
  return `${diaCurto(d)} · ${hora(d)}`
}

export const iniciais = (nome = '') =>
  nome
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'TN'

export const codigoVenda = (id = '') => {
  const limpo = String(id).replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  return (limpo.slice(-6) || 'TNHARO').padStart(4, '0')
}

export const normalizarTexto = (texto) => {
  if (!texto) return ''
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

export const rotuloPagamento = {
  pix: 'PIX',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  debito: 'Cartão de Débito',
  credito: 'Cartão de Crédito',
}
