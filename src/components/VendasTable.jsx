import { Banknote, CreditCard, QrCode, ReceiptText, AlertTriangle } from 'lucide-react'
import { useConfirm } from '../components/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import { useDados } from '../context/DataContext'
import { cancelVenda as apiCancelVenda } from '../lib/api'
import { friendlyError } from '../lib/errors'
import { brl, quando, iniciais, rotuloPagamento } from '../lib/format'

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
        title={cancelReason || undefined}
      >
        <AlertTriangle size={9} strokeWidth={1.5} />
        CANCELADO
      </span>
    )
  }
  return null
}

export default function VendasTable({ vendas, limite, onCancelado }) {
  const { push } = useToast()
  const confirmar = useConfirm()
  const { recarregar } = useDados()
  const lista = limite ? vendas.slice(0, limite) : vendas

  async function handleCancelarVenda(venda) {
    const motivo = await confirmar({
      titulo: 'Cancelar venda',
      mensagem: `Cancelar a venda de ${venda.vendedor?.nome ?? 'Vendedor'} no valor de ${brl(venda.total)}?`,
      detalhe:
        'A venda e o lançamento financeiro vinculado serão marcados como cancelados. Esta ação não pode ser desfeita.',
      textoConfirmar: 'Cancelar venda',
      textoCancelar: 'Manter venda',
      perigo: true,
      campoTexto: {
        rotulo: 'Motivo do cancelamento',
        placeholder: 'Ex.: erro de cadastro, devolução…',
        obrigatorio: true,
      },
    })
    if (typeof motivo !== 'string' || !motivo.trim()) return

    try {
      const resultado = await apiCancelVenda(venda.id, motivo.trim())
      if (resultado && resultado.success === false) {
        push(resultado.message || 'Não foi possível cancelar a venda.', 'erro')
        return
      }
      push('Venda cancelada com sucesso. O lançamento financeiro vinculado também foi cancelado.', 'sucesso')
      if (onCancelado) onCancelado()
      else await recarregar(true)
    } catch (err) {
      console.error('[handleCancelarVenda] erro ao cancelar venda:', err)
      const erro = friendlyError(err, {
        fallback: 'Não foi possível cancelar a venda. Tente novamente.',
        context: 'handleCancelarVenda',
      })
      push(erro.message, 'erro')
    }
  }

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
              <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Status</th>
              <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Ações</th>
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
                  {venda.status === 'CANCELADO' && (
                    <StatusVendaBadge status={venda.status} cancelReason={venda.cancel_reason} />
                  )}
                </td>
                <td className="py-2.5 pl-3 pr-4 text-right text-[11px]">
                  {venda.status === 'CANCELADO' ? 'CANCELADO' : 'ATIVA'}
                </td>
                <td className="py-2.5 pl-3 pr-4 text-right">
                  {venda.status !== 'CANCELADO' && (
                    <button
                      type="button"
                      onClick={() => handleCancelarVenda(venda)}
                      className="press text-[10px] font-bold text-danger hover:text-[#ff8b96] ml-2"
                      title="Cancelar venda"
                    >
                      Cancelar
                    </button>
                  )}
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
              {venda.status === 'CANCELADO' && (
                <div className="mt-1.5">
                  <StatusVendaBadge status={venda.status} cancelReason={venda.cancel_reason} />
                </div>
              )}
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[12.5px] font-semibold text-gold tnum">{brl(venda.total)}</p>
              <p className="mt-0.5 text-[10px] text-muted">
                {venda.itens.reduce((s, i) => s + i.quantidade, 0)} peças
              </p>
              {venda.status !== 'CANCELADO' && (
                <button
                  type="button"
                  onClick={() => handleCancelarVenda(venda)}
                  className="press text-[10px] font-bold text-danger hover:text-[#ff8b96] ml-2"
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
