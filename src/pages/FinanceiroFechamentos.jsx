import { useEffect, useMemo, useState } from 'react'
import { Lock, Unlock, Plus, RefreshCw, AlertTriangle, X, Save, Calculator, Landmark } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { brl } from '../lib/format'
import { normalizarRole } from '../lib/rotas'
import {
  listarContas,
  listarFechamentos,
  obterTotaisFechamento,
  criarFechamento,
  fecharFechamento,
  reabrirFechamento,
} from '../lib/financeApi'

const hoje = () => new Date().toISOString().slice(0, 10)
const inicioMes = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }

function Campo({ label, children, required = false, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label} {required && <span className="text-danger">*</span>}</span>
      {children}
    </label>
  )
}
const inputCls = 'field !pl-3 py-2 text-[13px]'

function StatusBadge({ status }) {
  const map = {
    ABERTO: 'border-gold/35 bg-gold/10 text-gold',
    FECHADO: 'border-brand/35 bg-brand/10 text-brand',
    REABERTO: 'border-danger/30 bg-danger/10 text-[#ff8b96]',
  }
  return <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${map[status] || 'border-line text-muted'}`}>{status}</span>
}

function fmt(iso) {
  if (!iso) return '—'
  const d = new Date(String(iso).length <= 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleDateString('pt-BR')
}

export default function FinanceiroFechamentos() {
  const { push } = useToast()
  const { profile } = useAuth()
  const role = normalizarRole(profile?.role)
  const isPresidencia = role === 'presidencia'

  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [contas, setContas] = useState([])
  const [fechamentos, setFechamentos] = useState([])
  const [criando, setCriando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [preview, setPreview] = useState(null)
  const [previewErro, setPreviewErro] = useState('')
  const [acaoId, setAcaoId] = useState(null)

  const [form, setForm] = useState({
    account_id: '',
    period_start: inicioMes(),
    period_end: hoje(),
    counted_balance: '',
    notes: '',
  })

  const [fecharModal, setFecharModal] = useState(null) // { id, counted_balance, notes }
  const [reabrirModal, setReabrirModal] = useState(null) // { id, motivo }

  const carregar = async () => {
    setCarregando(true)
    setErro('')
    try {
      const [cs, fs] = await Promise.all([listarContas(), listarFechamentos()])
      setContas(cs.filter((c) => c.active !== false))
      setFechamentos(fs)
    } catch (e) {
      setErro(e.message || 'Erro ao carregar fechamentos.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => { carregar() }, [])

  useEffect(() => {
    if (!form.account_id && contas[0]?.id) setForm((f) => ({ ...f, account_id: contas[0].id }))
  }, [contas])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const calcularPreview = async () => {
    setPreviewErro('')
    setPreview(null)
    try {
      if (!form.account_id || !form.period_start || !form.period_end) return
      const t = await obterTotaisFechamento({
        accountId: form.account_id,
        periodStart: form.period_start,
        periodEnd: form.period_end,
      })
      setPreview(t)
    } catch (e) {
      setPreviewErro(e.message || 'Erro ao calcular totais.')
    }
  }

  useEffect(() => {
    if (criando) calcularPreview()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criando, form.account_id, form.period_start, form.period_end])

  const criar = async (e) => {
    e.preventDefault()
    setSalvando(true)
    try {
      await criarFechamento(form)
      push('Fechamento criado.')
      setCriando(false)
      setPreview(null)
      setForm((f) => ({ ...f, counted_balance: '', notes: '' }))
      await carregar()
    } catch (err) {
      push(err.message || 'Erro ao criar fechamento.', 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const confirmarFechar = async (e) => {
    e.preventDefault()
    if (!fecharModal) return
    if (!confirm('Confirmar fechamento de caixa? Lançamentos no período fechado ficarão bloqueados até reabertura pela presidência.')) return
    setAcaoId(fecharModal.id)
    try {
      await fecharFechamento({ id: fecharModal.id, countedBalance: fecharModal.counted_balance, notes: fecharModal.notes })
      push('Caixa fechado.')
      setFecharModal(null)
      await carregar()
    } catch (err) {
      push(err.message || 'Erro ao fechar caixa.', 'erro')
    } finally {
      setAcaoId(null)
    }
  }

  const confirmarReabrir = async (e) => {
    e.preventDefault()
    if (!reabrirModal) return
    if (!reabrirModal.motivo?.trim()) return push('Informe o motivo da reabertura.', 'erro')
    if (!confirm('Confirmar reabertura? Somente a presidência pode reabrir fechamentos.')) return
    setAcaoId(reabrirModal.id)
    try {
      await reabrirFechamento({ id: reabrirModal.id, motivo: reabrirModal.motivo })
      push('Fechamento reaberto.')
      setReabrirModal(null)
      await carregar()
    } catch (err) {
      push(err.message || 'Erro ao reabrir fechamento.', 'erro')
    } finally {
      setAcaoId(null)
    }
  }

  const resumo = useMemo(() => {
    const abertos = fechamentos.filter((f) => f.status === 'ABERTO' || f.status === 'REABERTO').length
    const fechados = fechamentos.filter((f) => f.status === 'FECHADO').length
    return { abertos, fechados }
  }, [fechamentos])

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Financeiro · fechamentos</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Lock size={26} className="text-brand" /> Fechamentos
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Fechamento de caixa por conta e período. Financeiro fecha; somente presidência reabre.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone" aria-label="Recarregar"><RefreshCw size={14} /></button>
          <button type="button" onClick={() => setCriando((v) => !v)} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
            <span className="inline-flex items-center gap-2"><Plus size={14} /> Novo fechamento</span>
          </button>
        </div>
      </header>

      {erro && <div className="flex items-start gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]" role="alert"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{erro}</span></div>}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="panel p-4"><p className="text-[11px] text-muted">Abertos / reabertos</p><p className="mt-2 text-[24px] font-extrabold tnum text-gold">{resumo.abertos}</p></div>
        <div className="panel p-4"><p className="text-[11px] text-muted">Fechados</p><p className="mt-2 text-[24px] font-extrabold tnum text-brand">{resumo.fechados}</p></div>
        <div className="panel p-4"><p className="text-[11px] text-muted">Regra</p><p className="mt-2 text-[12px] leading-relaxed text-muted">Período fechado bloqueia novos lançamentos no banco. Reabertura exige presidência e motivo.</p></div>
      </section>

      {criando && (
        <form onSubmit={criar} className="panel p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] font-bold">Novo fechamento</p>
              <p className="mt-0.5 text-[11px] text-muted">Crie o período e, quando conferir, feche com o valor contado.</p>
            </div>
            <button type="button" onClick={() => setCriando(false)} className="press grid size-8 place-items-center border border-line text-muted hover:text-bone"><X size={16} /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo label="Conta" required className="sm:col-span-2">
              <select className={inputCls} value={form.account_id} onChange={(e) => set('account_id', e.target.value)} required>
                <option value="">Selecione...</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Campo>
            <Campo label="Início" required><input className={inputCls} type="date" value={form.period_start} onChange={(e) => set('period_start', e.target.value)} required /></Campo>
            <Campo label="Fim" required><input className={inputCls} type="date" value={form.period_end} onChange={(e) => set('period_end', e.target.value)} required /></Campo>
            <Campo label="Valor contado (opcional)"><input className={inputCls} type="number" step="0.01" value={form.counted_balance} onChange={(e) => set('counted_balance', e.target.value)} /></Campo>
            <Campo label="Observações" className="sm:col-span-2 lg:col-span-3"><input className={inputCls} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Campo>
          </div>

          <div className="border border-line/70 bg-ink/25 p-3">
            <p className="flex items-center gap-2 text-[12px] font-semibold text-muted"><Calculator size={14} /> Prévia calculada</p>
            {previewErro && <p className="mt-2 text-[12px] text-[#ff8b96]">{previewErro}</p>}
            {preview && (
              <div className="mt-2 grid gap-2 sm:grid-cols-4 text-[12px]">
                <div><p className="text-muted">Saldo inicial</p><p className="font-bold tnum">{brl(preview.opening_balance)}</p></div>
                <div><p className="text-muted">Entradas</p><p className="font-bold tnum text-brand">{brl(preview.total_in)}</p></div>
                <div><p className="text-muted">Saídas</p><p className="font-bold tnum text-[#ff8b96]">{brl(preview.total_out)}</p></div>
                <div><p className="text-muted">Saldo esperado</p><p className="font-bold tnum text-gold">{brl(preview.expected_balance)}</p></div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-line/70 pt-4">
            <button type="button" onClick={() => setCriando(false)} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">Cancelar</button>
            <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">
              <span className="inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Criar fechamento'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="panel overflow-hidden">
        <div className="border-b border-line/70 px-4 py-3.5 sm:px-5">
          <p className="text-[13px] font-bold flex items-center gap-2"><Landmark size={15} className="text-brand" /> Períodos</p>
          <p className="mt-0.5 text-[11px] text-muted">Abertos, fechados e reabertos por conta.</p>
        </div>
        {carregando ? (
          <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-12 animate-pulse bg-line/25" />)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-muted">
                  <th className="py-2.5 pl-4 pr-3 font-medium sm:pl-5">Conta / período</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Inicial</th>
                  <th className="px-3 py-2.5 font-medium">Entradas</th>
                  <th className="px-3 py-2.5 font-medium">Saídas</th>
                  <th className="px-3 py-2.5 font-medium">Esperado</th>
                  <th className="px-3 py-2.5 font-medium">Contado</th>
                  <th className="px-3 py-2.5 font-medium">Diferença</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Ações</th>
                </tr>
              </thead>
              <tbody>
                {fechamentos.map((f) => {
                  const diff = f.difference == null ? null : Number(f.difference)
                  const podeFechar = f.status === 'ABERTO' || f.status === 'REABERTO'
                  const podeReabrir = f.status === 'FECHADO' && isPresidencia
                  return (
                    <tr key={f.id} className="border-b border-line/40 align-top hover:bg-white/[0.02]">
                      <td className="py-3 pl-4 pr-3 sm:pl-5">
                        <p className="font-semibold text-bone">{f.account?.name || 'Conta'}</p>
                        <p className="text-[11px] text-muted">{fmt(f.period_start)} — {fmt(f.period_end)}</p>
                        {f.reopen_reason && <p className="mt-1 text-[10.5px] text-[#ff8b96]/80">Reabertura: {f.reopen_reason}</p>}
                      </td>
                      <td className="px-3 py-3"><StatusBadge status={f.status} /></td>
                      <td className="px-3 py-3 tnum text-muted">{brl(f.opening_balance)}</td>
                      <td className="px-3 py-3 tnum text-brand">{brl(f.total_in)}</td>
                      <td className="px-3 py-3 tnum text-[#ff8b96]">{brl(f.total_out)}</td>
                      <td className="px-3 py-3 tnum font-semibold text-gold">{brl(f.expected_balance)}</td>
                      <td className="px-3 py-3 tnum text-muted">{f.counted_balance == null ? '—' : brl(f.counted_balance)}</td>
                      <td className={`px-3 py-3 tnum font-semibold ${diff == null ? 'text-muted' : diff === 0 ? 'text-brand' : 'text-[#ff8b96]'}`}>{diff == null ? '—' : brl(diff)}</td>
                      <td className="py-3 pl-3 pr-4 sm:pr-5">
                        <div className="flex justify-end gap-1.5">
                          {podeFechar && (
                            <button
                              type="button"
                              onClick={() => setFecharModal({ id: f.id, counted_balance: f.counted_balance ?? f.expected_balance ?? '', notes: f.notes ?? '' })}
                              className="press border border-brand/35 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10"
                              disabled={acaoId === f.id}
                            >
                              <span className="inline-flex items-center gap-1"><Lock size={12} /> Fechar</span>
                            </button>
                          )}
                          {podeReabrir && (
                            <button
                              type="button"
                              onClick={() => setReabrirModal({ id: f.id, motivo: '' })}
                              className="press border border-gold/35 px-2.5 py-1.5 text-[11px] font-semibold text-gold hover:bg-gold/10"
                              disabled={acaoId === f.id}
                            >
                              <span className="inline-flex items-center gap-1"><Unlock size={12} /> Reabrir</span>
                            </button>
                          )}
                          {f.status === 'FECHADO' && !isPresidencia && (
                            <span className="text-[10.5px] text-muted">Só presidência reabre</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!fechamentos.length && <tr><td colSpan={9} className="py-10 text-center text-muted">Nenhum fechamento encontrado.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {fecharModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
          <div className="panel relative my-6 w-full max-w-lg p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 className="text-[18px] font-bold">Fechar caixa</h2>
              <button type="button" onClick={() => setFecharModal(null)} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone"><X size={18} /></button>
            </div>
            <form onSubmit={confirmarFechar} className="space-y-4">
              <p className="text-[12px] text-muted">Ao fechar, lançamentos no período ficam bloqueados até reabertura pela presidência.</p>
              <Campo label="Valor contado (R$)" required>
                <input className={inputCls} type="number" step="0.01" value={fecharModal.counted_balance} onChange={(e) => setFecharModal((m) => ({ ...m, counted_balance: e.target.value }))} required />
              </Campo>
              <Campo label="Observações"><input className={inputCls} value={fecharModal.notes} onChange={(e) => setFecharModal((m) => ({ ...m, notes: e.target.value }))} /></Campo>
              <div className="flex justify-end gap-2 border-t border-line/70 pt-4">
                <button type="button" onClick={() => setFecharModal(null)} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">Cancelar</button>
                <button type="submit" disabled={acaoId === fecharModal.id} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">{acaoId === fecharModal.id ? 'Fechando...' : 'Confirmar fechamento'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reabrirModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
          <div className="panel relative my-6 w-full max-w-lg p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 className="text-[18px] font-bold">Reabrir fechamento</h2>
              <button type="button" onClick={() => setReabrirModal(null)} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone"><X size={18} /></button>
            </div>
            <form onSubmit={confirmarReabrir} className="space-y-4">
              <p className="text-[12px] text-muted">Somente a presidência pode reabrir. O motivo é obrigatório e ficará registrado.</p>
              <Campo label="Motivo da reabertura" required>
                <textarea className="field !pl-3 py-2 text-[13px] min-h-[96px]" value={reabrirModal.motivo} onChange={(e) => setReabrirModal((m) => ({ ...m, motivo: e.target.value }))} required />
              </Campo>
              <div className="flex justify-end gap-2 border-t border-line/70 pt-4">
                <button type="button" onClick={() => setReabrirModal(null)} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">Cancelar</button>
                <button type="submit" disabled={acaoId === reabrirModal.id} className="press cut bg-gold px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#f0c55d] disabled:opacity-60">{acaoId === reabrirModal.id ? 'Reabrindo...' : 'Confirmar reabertura'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
