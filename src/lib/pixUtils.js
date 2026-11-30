// Gerador de payload PIX (BR Code / EMVCo) - Banco Central do Brasil
export const CHAVE_PIX = 'contato.aaamctn@gmail.com'
export const NOME_RECEBEDOR_BRCODE = 'AAAMC TUBA NHARO' // máx 25 caracteres
export const NOME_COMPLETO_EXIBICAO = 'Associação Atlética Medicina Cacique Tubá-Nharô (Unicred)'
export const CIDADE = 'TUBARAO'

function emv(id, value) {
  const len = String(value.length).padStart(2, '0')
  return `${id}${len}${value}`
}

function crc16Ccitt(payload) {
  // CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF)
  let crc = 0xffff
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xffff
      else crc = (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

function normalizeText(value, maxLen) {
  const s = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
  return maxLen ? s.slice(0, maxLen) : s
}

function normalizeTxid(txid) {
  const s = String(txid || '***')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 25)
  return s || '***'
}

export function gerarPixPayload({ valor, txid = '***', descricao = '' } = {}) {
  const amount = Number(valor)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Valor PIX inválido.')

  const merchantAccount = emv(
    '26',
    emv('00', 'BR.GOV.BCB.PIX') +
    emv('01', CHAVE_PIX) +
    (descricao ? emv('02', normalizeText(descricao, 50)) : '')
  )

  const additionalData = emv('62', emv('05', normalizeTxid(txid)))

  const payloadSemCrc =
    emv('00', '01') + // Payload Format Indicator
    emv('01', '12') + // Point of Initiation: 12 = dynamic? 11=static, 12=dynamic; valor presente => 12
    merchantAccount +
    emv('52', '0000') + // Merchant Category Code
    emv('53', '986') + // Currency BRL
    emv('54', amount.toFixed(2)) +
    emv('58', 'BR') +
    emv('59', normalizeText(NOME_RECEBEDOR_BRCODE, 25)) +
    emv('60', normalizeText(CIDADE, 15)) +
    additionalData +
    '6304'

  const crc = crc16Ccitt(payloadSemCrc)
  return `${payloadSemCrc}${crc}`
}
