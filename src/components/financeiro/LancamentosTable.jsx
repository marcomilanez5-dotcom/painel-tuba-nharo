import { useState, Fragment } from 'react'
import { CheckCircle2, Ban, ReceiptText, Paperclip } from 'lucide-react'
import StatusBadge from './StatusBadge'
import AnexosLancamento from './AnexosLancamento'
import { brl, quando, rotuloPagamento } from '../../lib/format'

const KIND_LABEL = {
  RECEITA: { label: 'Receita', cls: 'text-brand' },
  DESPESA: { label: 'Despesa', cls: 'text-[#ff8b96]' },
  TRANSFERENCIA: { label: 'Transferência', cls: 'text-gold' },
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('pt-BR')
}

export default function LancamentosTable({
  lancamentos = [],
  carregando = false,
  onConfirmar,
  onCancelar,
  confirmandoId = null,
  cancelandoId = null,
}) {
  const [motivoId, setMotivoId] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [anexosId, setAnexosId] = useState(null)

  if (carregando) {
    return (
      <div className="space-y-2 p-5">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse bg-line/25" />
        ))}
      </div>
    )
  }

  if (!lancamentos.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <span className="hatch grid size-12 place-items-center border border-line">
          <ReceiptText size={20} className="text-brand/60" strokeWidth={1.6} />
        </span>
        <div>
          <p className="text-[12.5px] font-medium">Nenhum lançamento encontrado</p>
          <p className="mt-1 text-[11px] text-muted">Ajuste os filtros ou registre um novo lançamento.</p>
        </div>
      </div>
    )
  }

  const abrirCancelamento = (id) => {
    setMotivoId(id)
    setMotivo('')
  }

  const enviarCancelamento = async (id) => {
    if (!motivo.trim()) return
    await onCancelar?.(id, motivo.trim())
    setMotivoId(null)
    setMotivo('')
  }

  return (
    <>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line/70 text-[10.5px] text-muted">
              <th className="py-2.5 pl-4 pr-3 font-medium sm:pl-5">Data</th>
              <th className="px-3 py-2.5 font-medium">Descrição</th>
              <th className="px-3 py-2.5 font-medium">Tipo</th>
              <th className="px-3 py-2.5 font-medium">Categoria / conta</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Valor</th>
              <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Ações</th>
            </tr>
          </thead>
          <tbody>
            {lancamentos.map((l) => {
              const kind = KIND_LABEL[l.kind] || { label: l.kind, cls: 'text-muted' }
              const conta = l.kind === 'TRANSFERENCIA'
                ? `${l.account?.name || '—'} → ${l.destination_account?.name || '—'}`
                : l.account?.name || '—'
              const categoria = l.kind === 'TRANSFERENCIA' ? 'Transferência entre contas' : l.category?.name || '—'
              const podeConfirmar = l.status === 'PREVISTO' && !!onConfirmar
              const podeCancelar = l.status !== 'CANCELADO' && !!onCancelar
              const anexosAbertos = anexosId === l.id
              return (
                <Fragment key={l.id}>
                  <tr className="border-b border-line/35 align-top transition-colors last:border-0 hover:bg-white/[0.022]">
                    <td className="py-3 pl-4 pr-3 text-[11.5px] text-muted sm:pl-5 whitespace-nowrap">
                      {formatDate(l.entry_date)}
                      {l.due_date && <p className="mt-0.5 text-[10px]">venc. {formatDate(l.due_date)}</p>}
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-[12px] font-medium text-bone leading-snug">{l.description}</p>
                      <p className="mt-0.5 text-[10.5px] text-muted">
                        {[l.counterparty, l.event?.name, l.sale_id ? `Venda #${String(l.sale_id).slice(0, 8)}` : null]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </p>
                      {motivoId === l.id && (
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            className="field !pl-3 py-1.5 text-[12px] max-w-xs"
                            placeholder="Motivo do cancelamento"
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={!motivo.trim() || cancelandoId === l.id}
                            onClick={() => enviarCancelamento(l.id)}
                            className="press border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#ff8b96] disabled:opacity-50"
                          >
                            Cancelar
                          </button>
                          <button type="button" onClick={() => setMotivoId(null)} className="press text-[11px] text-muted hover:text-bone">Voltar</button>
                        </div>
                      )}
                      {l.status === 'CANCELADO' && l.cancel_reason && (
                        <p className="mt-1 text-[10.5px] text-[#ff8b96]/80">Motivo: {l.cancel_reason}</p>
                      )}
                    </td>
                    <td className={`px-3 py-3 text-[11.5px] font-medium ${kind.cls}`}>{kind.label}</td>
                    <td className="px-3 py-3">
                      <p className="text-[10px] text-muted">
                        {l.payment_method && rotuloPagamento[l.payment_method] || ''}
                        {l.card_type && rotuloPagamento[l.card_type] && (
                          <span className="text-[10px] text-brand ml-1">({rotuloPagamento[l.card_type]})</span>
                        )}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-[11.5px] text-bone/90">{categoria}</p>
                      <p className="text-[10.5px] text-muted">{conta}</p>
                    </td>
                    <td className="px-3 py-3"><StatusBadge status={l.status} /></td>
                    <td className={`px-3 py-3 text-right text-[12.5px] font-semibold tnum ${l.kind === 'DESPESA' ? 'text-[#ff8b96]' : l.kind === 'RECEITA' ? 'text-brand' : 'text-gold'}`}>
                      {l.kind === 'DESPESA' ? '- ' : ''}{brl(l.amount)}
                    </td>
                    <td className="py-3 pl-3 pr-4 sm:pr-5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          title="Comprovantes"
                          aria-label="Comprovantes"
                          aria-expanded={anexosAbertos}
                          onClick={() => setAnexosId(anexosAbertos ? null : l.id)}
                          className={`press grid size-8 place-items-center border ${anexosAbertos ? 'border-brand/50 bg-brand/10 text-brand' : 'border-line text-muted hover:text-brand hover:border-brand/40'}`}
                        >
                          <Paperclip size={14} />
                        </button>
                        {podeConfirmar && (
                          <button
                            type="button"
                            title="Confirmar lançamento"
                            disabled={confirmandoId === l.id}
                            onClick={() => onConfirmar?.(l.id)}
                            className="press grid size-8 place-items-center border border-brand/35 text-brand hover:bg-brand/10 disabled:opacity-50"
                          >
                            <CheckCircle2 size={14} />
                          </button>
                        )}
                        {podeCancelar && motivoId !== l.id && (
                          <button
                            type="button"
                            title="Cancelar lançamento"
                            disabled={cancelandoId === l.id}
                            onClick={() => abrirCancelamento(l.id)}
                            className="press grid size-8 place-items-center border border-danger/35 text-[#ff8b96] hover:bg-danger/10 disabled:opacity-50"
                          >
                            <Ban size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {anexosAbertos && (
                    <tr className="border-b border-line/35 bg-ink/10">
                      <td colSpan={7} className="px-4 py-3 sm:px-5">
                        <AnexosLancamento entryId={l.id} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-line/40 lg:hidden">
        {lancamentos.map((l) => {
          const kind = KIND_LABEL[l.kind] || { label: l.kind, cls: 'text-muted' }
          const podeConfirmar = l.status === 'PREVISTO' && !!onConfirmar
          const podeCancelar = l.status !== 'CANCELADO' && !!onCancelar
          const anexosAbertos = anexosId === l.id
          return (
            <div key={l.id} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[11px] font-semibold ${kind.cls}`}>{kind.label}</span>
                    <StatusBadge status={l.status} />
                    <span className="text-[10px] text-muted">{formatDate(l.entry_date)}</span>
                    <span className="text-[10px] text-brand ml-1">{l.payment_method && rotuloPagamento[l.payment_method] || ''}</span>
                  </div>
                  <p className="mt-1 text-[12px] font-medium leading-snug">{l.description}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">
                    {(l.category?.name || (l.kind === 'TRANSFERENCIA' ? 'Transferência' : '—'))}
                    {' · '}
                    {l.kind === 'TRANSFERENCIA'
                      ? `${l.account?.name || '—'} → ${l.destination_account?.name || '—'}`
                      : l.account?.name || '—'}
                  </p>
                  {motivoId === l.id && (
                    <div className="mt-2 space-y-2">
                      <input
                        className="field !pl-3 py-1.5 text-[12px] w-full"
                        placeholder="Motivo do cancelamento"
                        value={motivo}
                        onChange={(e) => setMotivo(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button type="button" disabled={!motivo.trim() || cancelandoId === l.id} onClick={() => enviarCancelamento(l.id)} className="press border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#ff8b96] disabled:opacity-50">Cancelar lançamento</button>
                        <button type="button" onClick={() => setMotivoId(null)} className="press text-[11px] text-muted">Voltar</button>
                      </div>
                    </div>
                  )}
                  {l.status === 'CANCELADO' && l.cancel_reason && (
                    <p className="mt-1 text-[10.5px] text-[#ff8b96]/80">Motivo: {l.cancel_reason}</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-[13px] font-bold tnum ${l.kind === 'DESPESA' ? 'text-[#ff8b96]' : l.kind === 'RECEITA' ? 'text-brand' : 'text-gold'}`}>
                    {l.kind === 'DESPESA' ? '- ' : ''}{brl(l.amount)}
                  </p>
                  <div className="mt-2 flex justify-end gap-1.5">
                    <button
                      type="button"
                      title="Comprovantes"
                      aria-label="Comprovantes"
                      aria-expanded={anexosAbertos}
                      onClick={() => setAnexosId(anexosAbertos ? null : l.id)}
                      className={`press grid size-8 place-items-center border ${anexosAbertos ? 'border-brand/50 bg-brand/10 text-brand' : 'border-line text-muted hover:text-brand hover:border-brand/40'}`}
                    >
                      <Paperclip size={14} />
                    </button>
                    {podeConfirmar && (
                      <button type="button" title="Confirmar" disabled={confirmandoId === l.id} onClick={() => onConfirmar?.(l.id)} className="press grid size-8 place-items-center border border-brand/35 text-brand disabled:opacity-50">
                        <CheckCircle2 size={14} />
                      </button>
                    )}
                    {podeCancelar && motivoId !== l.id && (
                      <button type="button" title="Cancelar" disabled={cancelandoId === l.id} onClick={() => abrirCancelamento(l.id)} className="press grid size-8 place-items-center border border-danger/35 text-[#ff8b96] disabled:opacity-50">
                        <Ban size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {anexosAbertos && (
                <div className="mt-3">
                  <AnexosLancamento entryId={l.id} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
