import { Banknote, CreditCard, QrCode, ReceiptText, AlertTriangle, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useConfirm } from '../components/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import { cancelVenda as apiCancelVenda } from '../lib/api'
import { brl, numero, quando, iniciais, rotuloPagamento } from '../lib/format'

const ESTILO_PAGAMENTO = {
  pix: { Icon: QrCode, classe: 'border-brand/25 bg-brand/8 text-brand' },
  dinheiro: { Icon: Banknote, classe: 'border-gold/25 bg-gold/8 text-gold' },
  cartao: { Icon: CreditCard, classe: 'border-line bg-white/[0.03] text-bone/80' },
}

export function PagamentoBadge({ forma, detalhe }) {
  const { Icon, classe } = ESTILO_PAGAMENTO[forma] ?? ESTILO_PAGAMENTO.cartao
  const rotulo = detalhe || rotuloPagamento[forma] || forma
  return (
    <span
      className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-medium ${classe}`}
    >
      <Icon size={10.5} strokeWidth={1.9} />
      {rotulo}
    </span>
  )
}

const resumoItens = (venda) => {
  const [primeiro] = venda.itens
  if (!primeiro) return 'Sem itens'
  const extras = venda.itens.length - 1
  return `${primeiro.nome} · ${primeiro.tamanho}${extras > 0 ? ` +${extras}` : ''}`
}

function StatusVendaBadge({ status, cancelReason }) {
  if (status === 'CANCELADO') {
    return (
      <span
        className="inline-flex items-center gap-1 border px-2 py-0.5 text-[9px] font-medium text-danger bg-danger/10 text-danger"
      >
        <AlertTriangle size={9} strokeWidth={1.5} />
        CANCELADO
      </span>
    )
  }
  return null
}

export default function VendasTable({ vendas, limite }) {
  const navigate = useNavigate()
  const { push } = useToast()
  const confirmar = useConfirm()
  const lista = limite ? vendas.slice(0, limite) : vendas

  if (!lista.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <span className="hatch grid size-12 place-items-center border border-line">
          <ReceiptText size={20} className="text-brand/60" strokeWidth={1.6} />
        </span>
        <div>
          <p className="text-[12.5px] font-medium">Nenhuma venda por aqui ainda</p>
          <p className="mt-1 text-[11px] text-muted">
            As vendas registradas no PDV aparecem nesta lista na hora.
          </p>
        </div>
      </div>
    )
  }

  async function handleCancelarVenda(venda) {
    const ok = await confirmar({
      titulo: 'Cancelar venda',
      mensagem: `Cancelar venda #${venda.id}?`,
      detalhe: 'Esta ação reverterá o estoque ao catálogo e cancelará o lançamento financeiro vinculado. Informe o motivo:',
      textoConfirmar: 'Cancelar',
      textoCancelar: 'Manter',
      perigo: true,
    })
    if (!ok) return

    const motivo = prompt('Motivo do cancelamento:') || 'Cancelamento via interface'
    if (!motivo.trim()) {
      push('Motivo é obrigatório para cancelamento.', 'erro')
      return
    }

    try {
      const result = await apiCancelVenda(venda.id, motivo)
      if (result?.success) {
        push('Venda cancelada com sucesso. Estoque restituído e lançamento financeiro cancelado.', 'sucesso')
      } else {
        push(result?.message || 'Erro desconhecido ao cancelar.', 'erro')
      }
    } catch (err) {
      push(err?.message || 'Não foi possível cancelar a venda.', 'erro')
    }
  }

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-line/70 text-[10.5px] text-muted">
              <th className="py-2.5 pl-4 pr-3 font-medium sm:pl-5">Vendedor</th>
              <th className="px-3 py-2.5 font-medium">Peças</th>
              <th className="px-3 py-2.5 font-medium">Pagamento</th>
              <th className="px-3 py-2.5 font-medium">Quando</th>
              <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Total</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((venda) => (
              <tr
                key={venda.id}
                className="border-b border-line/35 transition-colors last:border-0 hover:bg-white/[0.022]"
              >
                <td className="py-2.5 pl-4 pr-3 sm:pl-5">
                  <div className="flex items-center gap-2">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-panel text-[9px] font-bold text-bone/90">
                      {iniciais(venda.vendedor?.nome)}
                    </span>
                    <span className="whitespace-nowrap text-[12px] font-medium">
                      {venda.vendedor?.nome ?? 'Vendedor'}
                    </span>
                  </div>
                </td>
                <td className="max-w-[220px] px-3 py-2.5">
                  <p className="truncate text-[11.5px] text-muted">{resumoItens(venda)}</p>
                </td>
                <td className="px-3 py-2.5">
                  <PagamentoBadge forma={venda.forma_pagamento} detalhe={venda.detalhe_pagamento} />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-muted">
                  {quando(venda.created_at)}
                </td>
                <td className="py-2.5 pl-3 pr-4 text-right text-[12.5px] font-semibold text-gold tnum sm:pr-5">
                  {brl(venda.total)}
                  {venda.status === 'CANCELADO' && <StatusVendaBadge status={venda.status} cancelReason={venda.cancel_reason} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-line/40 md:hidden">
        {lista.map((venda) => (
          <div key={venda.id} className="flex items-start justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-panel text-[9px] font-bold text-bone/90">
                  {iniciais(venda.vendedor?.nome)}
                </span>
                <p className="truncate text-[12px] font-medium">{venda.vendedor?.nome}</p>
                <span className="shrink-0 text-[10px] text-muted/80">
                  {quando(venda.created_at)}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-muted">{resumoItens(venda)}</p>
              <div className="mt-1.5">
                <PagamentoBadge forma={venda.forma_pagamento} detalhe={venda.detalhe_pagamento} />
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[12.5px] font-semibold text-gold tnum">{brl(venda.total)}</p>
              <p className="mt-0.5 text-[10px] text-muted">
                {venda.itens.reduce((s, i) => s + i.quantidade, 0)} peças
              </p>
              {venda.status !== 'CANCELADO' && (
                <button
                  onClick={() => handleCancelarVenda(venda)}
                  className="press text-[10px] font-bold text-danger hover:text-[#ff8b96] ml-2"
                  title="Cancelar venda"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}