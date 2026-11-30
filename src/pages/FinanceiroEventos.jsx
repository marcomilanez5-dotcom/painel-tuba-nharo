import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Plus, Pencil, RefreshCw, X, Save, AlertTriangle, TrendingUp } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { brl } from '../lib/format'
import { listarEventos, listarResultadoPorEvento, salvarEvento, alterarStatusEvento } from '../lib/financeApi'

const STATUS = ['PLANEJADO', 'ATIVO', 'ENCERRADO']
const vazio = () => ({ id: null, name: '', status: 'PLANEJADO', starts_at: '', ends_at: '', expected_revenue: 0, notes: '' })

function Campo({ label, children, required = false, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label} {required && <span className="text-danger">*</span>}</span>
      {children}
    </label>
  )
}
const inputCls = 'field !pl-3 py-2 text-[13px]'

function Modal({ titulo, onClose, children }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
      <div className="panel relative my-6 w-full max-w-2xl p-5 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-[18px] font-bold">{titulo}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function StatusBadge({ status }) {
  const map = {
    PLANEJADO: 'border-line bg-white/[0.03] text-muted',
    ATIVO: 'border-brand/30 bg-brand/8 text-brand',
    ENCERRADO: 'border-gold/30 bg-gold/8 text-gold',
  }
  return <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${map[status] || 'border-line text-muted'}`}>{status}</span>
}

function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10)
  return d.toLocaleDateString('pt-BR')
}

export default function FinanceiroEventos() {
  const { push } = useToast()
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [eventos, setEventos] = useState([])
  const [resultados, setResultados] = useState([])
  const [editando, setEditando] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [filtroStatus, setFiltroStatus] = useState('')

  const carregar = async () => {
    setCarregando(true); setErro('')
    try {
      const [evs, res] = await Promise.all([listarEventos({ activeOnly: false }), listarResultadoPorEvento()])
      setEventos(evs)
      setResultados(res)
    } catch (e) { setErro(e.message || 'Erro ao carregar eventos.') }
    finally { setCarregando(false) }
  }
  useEffect(() => { carregar() }, [])

  const resPorId = useMemo(() => new Map(resultados.map((r) => [r.event_id, r])), [resultados])
  const lista = useMemo(() => {
    return eventos
      .filter((e) => (filtroStatus ? e.status === filtroStatus : true))
      .map((e) => ({ ...e, resultado: resPorId.get(e.id) }))
  }, [eventos, filtroStatus, resPorId])

  const set = (k, v) => setEditando((old) => ({ ...old, [k]: v }))

  const abrirEditar = (e) => setEditando({
    ...vazio(), ...e,
    starts_at: e.starts_at ? String(e.starts_at).slice(0, 10) : '',
    ends_at: e.ends_at ? String(e.ends_at).slice(0, 10) : '',
    expected_revenue: Number(e.expected_revenue ?? 0),
  })

  const salvar = async (e) => {
    e.preventDefault()
    if (!editando?.name?.trim()) return push('Nome do evento é obrigatório.', 'erro')
    setSalvando(true)
    try {
      await salvarEvento({
        ...editando,
        starts_at: editando.starts_at || null,
        ends_at: editando.ends_at || null,
      })
      push(editando.id ? 'Evento atualizado.' : 'Evento criado.')
      setEditando(null)
      await carregar()
    } catch (err) { push(err.message || 'Erro ao salvar evento.', 'erro') }
    finally { setSalvando(false) }
  }

  const mudarStatus = async (evento, status) => {
    if (evento.status === status) return
    if (!confirm(`Alterar status do evento "${evento.name}" para ${status}?`)) return
    try {
      await alterarStatusEvento(evento.id, status)
      push(`Evento marcado como ${status}.`)
      await carregar()
    } catch (err) { push(err.message || 'Erro ao alterar status.', 'erro') }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Financeiro · eventos</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <CalendarDays size={26} className="text-brand" /> Eventos
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Planejamento, status e resultado financeiro por evento.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone" aria-label="Recarregar"><RefreshCw size={14} /></button>
          <button type="button" onClick={() => setEditando(vazio())} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
            <span className="inline-flex items-center gap-2"><Plus size={14} /> Novo evento</span>
          </button>
        </div>
      </header>

      {erro && <div className="flex items-start gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]" role="alert"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{erro}</span></div>}

      <div className="panel p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setFiltroStatus('')} className={`press border px-3 py-1.5 text-[11px] ${!filtroStatus ? 'border-brand/40 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>Todos</button>
          {STATUS.map((s) => (
            <button key={s} type="button" onClick={() => setFiltroStatus(s)} className={`press border px-3 py-1.5 text-[11px] ${filtroStatus === s ? 'border-brand/40 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>{s}</button>
          ))}
        </div>

        {carregando ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse bg-line/25" />)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-muted">
                  <th className="py-2 pr-3 font-medium">Evento</th>
                  <th className="px-3 py-2 font-medium">Período</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Orçado</th>
                  <th className="px-3 py-2 font-medium">Receitas</th>
                  <th className="px-3 py-2 font-medium">Despesas</th>
                  <th className="px-3 py-2 font-medium">Resultado</th>
                  <th className="py-2 pl-3 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((e) => {
                  const r = e.resultado || {}
                  const receitas = Number(r.receitas ?? 0)
                  const despesas = Number(r.despesas ?? 0)
                  const resultado = Number(r.resultado ?? 0)
                  return (
                    <tr key={e.id} className="border-b border-line/40 align-top hover:bg-white/[0.02]">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-bone">{e.name}</p>
                        {e.notes && <p className="mt-0.5 text-[11px] text-muted line-clamp-2">{e.notes}</p>}
                      </td>
                      <td className="px-3 py-3 text-muted whitespace-nowrap">{fmtDate(e.starts_at)}{e.ends_at ? ` — ${fmtDate(e.ends_at)}` : ''}</td>
                      <td className="px-3 py-3"><StatusBadge status={e.status} /></td>
                      <td className="px-3 py-3 tnum text-muted">{brl(e.expected_revenue)}</td>
                      <td className="px-3 py-3 tnum text-brand">{brl(receitas)}</td>
                      <td className="px-3 py-3 tnum text-[#ff8b96]">{brl(despesas)}</td>
                      <td className={`px-3 py-3 tnum font-semibold ${resultado < 0 ? 'text-[#ff8b96]' : 'text-gold'}`}>
                        <span className="inline-flex items-center gap-1"><TrendingUp size={13} /> {brl(resultado)}</span>
                      </td>
                      <td className="py-3 pl-3">
                        <div className="flex justify-end gap-1.5 flex-wrap">
                          <button type="button" onClick={() => abrirEditar(e)} className="press grid size-8 place-items-center border border-line text-muted hover:text-brand hover:border-brand/40" aria-label={`Editar ${e.name}`}><Pencil size={14} /></button>
                          <select
                            className="field !pl-2 !pr-6 py-1.5 text-[11px] w-[130px]"
                            value={e.status}
                            onChange={(ev) => mudarStatus(e, ev.target.value)}
                            aria-label={`Status de ${e.name}`}
                          >
                            {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!lista.length && <tr><td colSpan={8} className="py-10 text-center text-muted">Nenhum evento encontrado.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editando && (
        <Modal titulo={editando.id ? 'Editar evento' : 'Novo evento'} onClose={() => setEditando(null)}>
          <form onSubmit={salvar} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required className="sm:col-span-2"><input className={inputCls} value={editando.name} onChange={(e) => set('name', e.target.value)} required /></Campo>
              <Campo label="Status" required>
                <select className={inputCls} value={editando.status} onChange={(e) => set('status', e.target.value)}>
                  {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Campo>
              <Campo label="Orçamento previsto (R$)"><input className={inputCls} type="number" min="0" step="0.01" value={editando.expected_revenue} onChange={(e) => set('expected_revenue', e.target.value)} /></Campo>
              <Campo label="Início"><input className={inputCls} type="date" value={editando.starts_at || ''} onChange={(e) => set('starts_at', e.target.value)} /></Campo>
              <Campo label="Fim"><input className={inputCls} type="date" value={editando.ends_at || ''} onChange={(e) => set('ends_at', e.target.value)} /></Campo>
              <Campo label="Observações" className="sm:col-span-2"><input className={inputCls} value={editando.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Campo>
            </div>
            <div className="flex justify-end gap-2 border-t border-line/70 pt-4">
              <button type="button" onClick={() => setEditando(null)} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">
                <span className="inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
