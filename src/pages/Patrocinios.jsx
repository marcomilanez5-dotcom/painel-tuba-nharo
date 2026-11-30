import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Handshake, Plus, RefreshCw, Search, Building2, Phone, ExternalLink, BadgeDollarSign,
  Wallet, Clock3, Gift, Edit2, Trash2, X, Save, Landmark, CheckCircle2,
} from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { brl, numero } from '../lib/format'
import { listarPatrocinios, salvarPatrocinio, excluirPatrocinio, marcarFinanceiroPatrocinio, normalizeWhatsapp } from '../lib/sponsorsApi'
import { listarContas, listarCategorias, criarLancamento } from '../lib/financeApi'

const TIPOS = [
  { value: 'VALOR_LIVRE', label: 'Valor Livre' },
  { value: 'POR_EVENTO', label: 'Por Evento' },
  { value: 'PERMUTA', label: 'Permuta' },
  { value: 'MISTO', label: 'Misto' },
]
const STATUS = ['PROSPECTO', 'ATIVO', 'PAGO', 'PENDENTE', 'ENCERRADO']
const inputCls = 'field !pl-3 py-2 text-[13px]'

function Campo({ label, children, required, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
    </label>
  )
}

function Modal({ title, subtitle, onClose, children, wide = false }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
      <div className={`panel relative my-6 w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} p-5 sm:p-6`}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            {subtitle && <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">{subtitle}</p>}
            <h2 className="text-[18px] font-bold">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone" aria-label="Fechar"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function StatusBadge({ status }) {
  const s = String(status || '').toUpperCase()
  const cls = s === 'PAGO' ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10'
    : s === 'ATIVO' ? 'border-brand/35 text-brand bg-brand/10'
    : s === 'PENDENTE' ? 'border-gold/35 text-gold bg-gold/10'
    : s === 'ENCERRADO' ? 'border-line text-muted bg-ink/30'
    : 'border-line/70 text-muted bg-ink/20'
  return <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${cls}`}>{s}</span>
}

const emptySponsor = () => ({
  id: null, company_name: '', contact_name: '', phone: '', whatsapp_url: '',
  partnership_type: 'VALOR_LIVRE', contract_value: 0, amount_received: 0,
  member_benefit: '', linked_event: '', status: 'PROSPECTO', notes: '',
})

export default function Patrocinios() {
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [itens, setItens] = useState([])
  const [aba, setAba] = useState('patrocinadores')
  const [busca, setBusca] = useState('')

  const [edit, setEdit] = useState(null)
  const [salvando, setSalvando] = useState(false)

  const [financeTarget, setFinanceTarget] = useState(null)
  const [accounts, setAccounts] = useState([])
  const [categoryId, setCategoryId] = useState('')
  const [financeForm, setFinanceForm] = useState({ account_id: '', amount: 0, payment_method: 'PIX', entry_date: new Date().toISOString().slice(0, 10) })
  const [financeLoading, setFinanceLoading] = useState(false)
  const [financeSaving, setFinanceSaving] = useState(false)

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const data = await listarPatrocinios()
      setItens(data)
    } catch (e) {
      setErro(e?.message || 'Erro ao carregar patrocínios.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return itens
    return itens.filter((p) => [p.company_name, p.contact_name, p.linked_event, p.member_benefit, p.status].some((v) => String(v || '').toLowerCase().includes(q)))
  }, [itens, busca])

  const metricas = useMemo(() => {
    const totalContratos = itens.reduce((s, p) => s + Number(p.contract_value || 0), 0)
    const totalRecebido = itens.reduce((s, p) => s + Number(p.amount_received || 0), 0)
    const totalPendente = itens.reduce((s, p) => s + Math.max(0, Number(p.contract_value || 0) - Number(p.amount_received || 0)), 0)
    const parceirosComBeneficio = itens.filter((p) => String(p.member_benefit || '').trim()).length
    return { totalContratos, totalRecebido, totalPendente, parceirosComBeneficio }
  }, [itens])

  const beneficios = useMemo(() => itens.filter((p) => String(p.member_benefit || '').trim()), [itens])

  const setE = (k, v) => setEdit((o) => ({ ...o, [k]: v }))

  const abrirNovo = () => setEdit(emptySponsor())
  const abrirEditar = (p) => setEdit({ ...p })

  const salvar = async (e) => {
    e.preventDefault()
    if (!edit?.company_name?.trim()) return push('Nome da empresa é obrigatório.', 'erro')
    setSalvando(true)
    try {
      const payload = { ...edit, whatsapp_url: edit.whatsapp_url || normalizeWhatsapp(edit.phone) }
      await salvarPatrocinio(payload)
      push(edit.id ? 'Patrocinador atualizado.' : 'Patrocinador criado.')
      setEdit(null)
      await carregar()
    } catch (err) { push(err?.message || 'Erro ao salvar patrocinador.', 'erro') }
    finally { setSalvando(false) }
  }

  const remover = async (p) => {
    if (!confirm(`Excluir patrocinador "${p.company_name}"?`)) return
    try { await excluirPatrocinio(p.id); push('Patrocinador excluído.'); await carregar() }
    catch (err) { push(err?.message || 'Erro ao excluir patrocinador.', 'erro') }
  }

  const abrirLancamentoFinanceiro = async (p) => {
    setFinanceTarget(p)
    setFinanceForm({
      account_id: '',
      amount: Math.max(0, Number(p.contract_value || 0) - Number(p.amount_received || 0)) || Number(p.contract_value || 0),
      payment_method: 'PIX',
      entry_date: new Date().toISOString().slice(0, 10),
    })
    setFinanceLoading(true)
    try {
      const [contas, categorias] = await Promise.all([listarContas(), listarCategorias({ activeOnly: true })])
      const ativas = (contas || []).filter((c) => c.active !== false)
      setAccounts(ativas)
      const cat = (categorias || []).find((c) => /patrocin/i.test(String(c.slug || '')) || /patrocin/i.test(String(c.name || '')))
      setCategoryId(cat?.id || '')
      setFinanceForm((f) => ({ ...f, account_id: ativas[0]?.id || '' }))
    } catch (err) {
      push(err?.message || 'Erro ao carregar dados financeiros.', 'erro')
    } finally {
      setFinanceLoading(false)
    }
  }

  const confirmarLancamentoFinanceiro = async (e) => {
    e.preventDefault()
    if (!financeTarget) return
    if (!financeForm.account_id) return push('Selecione a conta.', 'erro')
    if (!categoryId) return push('Categoria de Patrocínio não encontrada no Financeiro.', 'erro')
    const amount = Number(financeForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) return push('Informe um valor válido.', 'erro')
    setFinanceSaving(true)
    try {
      const entry = await criarLancamento({
        kind: 'RECEITA',
        status: 'CONFIRMADO',
        amount,
        account_id: financeForm.account_id,
        category_id: categoryId,
        description: `Patrocínio: ${financeTarget.company_name}${financeTarget.linked_event ? ` - ${financeTarget.linked_event}` : ''}`,
        payment_method: financeForm.payment_method,
        entry_date: financeForm.entry_date,
        counterparty: financeTarget.company_name,
      })
      if (entry?.id) await marcarFinanceiroPatrocinio(financeTarget.id, entry.id)
      push('Receita de patrocínio lançada no Financeiro com sucesso!')
      setFinanceTarget(null)
      await carregar()
    } catch (err) {
      push(err?.message || 'Erro ao lançar no Financeiro.', 'erro')
    } finally {
      setFinanceSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · patrocínios</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Handshake size={26} className="text-brand" /> Patrocínios &amp; Parcerias
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Gestão de contratos, recebimentos e benefícios para sócios.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
          <button type="button" onClick={abrirNovo} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Novo Patrocinador</button>
        </div>
      </header>

      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Total de Contratos</p><BadgeDollarSign size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-gold">{brl(metricas.totalContratos)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Total Recebido/Pago</p><Wallet size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-emerald-400">{brl(metricas.totalRecebido)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Pendente a Receber</p><Clock3 size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-rose-400">{brl(metricas.totalPendente)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Parceiros com Benefício</p><Gift size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-brand">{numero(metricas.parceirosComBeneficio)}</p></div>
      </section>

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line/60 pb-4">
          <div className="flex items-center gap-5">
            {[{ key: 'patrocinadores', label: 'Patrocinadores' }, { key: 'beneficios', label: 'Benefícios para Sócios' }].map((t) => (
              <button key={t.key} type="button" onClick={() => setAba(t.key)} className={`press relative pb-2 text-[13px] font-semibold transition-colors ${aba === t.key ? 'text-[#38b6ff]' : 'text-muted hover:text-bone'}`}>
                {t.label}
                {aba === t.key && <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#38b6ff]" />}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa, contato, evento..." className={`${inputCls} !pl-9`} />
          </div>
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse bg-panel/40 border border-line/50" />)}</div>
        ) : aba === 'patrocinadores' ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-[12px]">
              <thead><tr className="border-b border-line/70 text-muted">
                <th className="py-2.5 pr-3">Empresa</th><th className="py-2.5 pr-3">Contato</th><th className="py-2.5 pr-3">Tipo</th><th className="py-2.5 pr-3">Valor</th><th className="py-2.5 pr-3">Evento Vinculado</th><th className="py-2.5 pr-3">Status</th><th className="py-2.5 text-right">Ações</th>
              </tr></thead>
              <tbody className="stagger-enter">
                {filtrados.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-muted">Nenhum patrocinador encontrado.</td></tr> : filtrados.map((p) => {
                  const wa = p.whatsapp_url || normalizeWhatsapp(p.phone)
                  const canFinance = (p.status === 'PAGO' || p.status === 'ATIVO') && !p.finance_entry_id
                  return (
                    <tr key={p.id} className="border-b border-line/30 last:border-0 align-top">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-bone flex items-center gap-2"><Building2 size={14} className="text-brand/70" /> {p.company_name}</p>
                        {p.member_benefit && <p className="text-[11px] text-muted mt-0.5 line-clamp-1">Benefício: {p.member_benefit}</p>}
                      </td>
                      <td className="py-3 pr-3 text-muted">
                        <p>{p.contact_name || '—'}</p>
                        {p.phone && <p className="text-[11px] flex items-center gap-1"><Phone size={11} /> {p.phone}</p>}
                        {wa && <a href={wa} target="_blank" rel="noreferrer" className="press inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 mt-0.5"><ExternalLink size={11} /> WhatsApp</a>}
                      </td>
                      <td className="py-3 pr-3 text-muted">{TIPOS.find((t) => t.value === p.partnership_type)?.label || p.partnership_type}</td>
                      <td className="py-3 pr-3">
                        <p className="tnum text-gold font-semibold">{brl(p.contract_value)}</p>
                        <p className="text-[11px] text-muted tnum">Recebido: {brl(p.amount_received)}</p>
                      </td>
                      <td className="py-3 pr-3 text-muted">{p.linked_event || '—'}</td>
                      <td className="py-3 pr-3"><StatusBadge status={p.status} />{p.finance_entry_id && <p className="text-[10px] text-emerald-400 mt-1 flex items-center gap-1"><CheckCircle2 size={10} /> Lançado</p>}</td>
                      <td className="py-3">
                        <div className="flex justify-end gap-1.5 flex-wrap">
                          {canFinance && <button type="button" onClick={() => abrirLancamentoFinanceiro(p)} className="press border border-brand/35 bg-brand/5 px-2 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><Landmark size={12} /> 💸 Lançar</button>}
                          <button type="button" onClick={() => abrirEditar(p)} className="press border border-line px-2 py-1.5 text-muted hover:text-bone" aria-label="Editar"><Edit2 size={13} /></button>
                          <button type="button" onClick={() => remover(p)} className="press border border-danger/30 px-2 py-1.5 text-danger hover:bg-danger/10" aria-label="Excluir"><Trash2 size={13} /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 stagger-enter">
            {beneficios.length === 0 ? <p className="text-[12px] text-muted">Nenhum benefício cadastrado.</p> : beneficios.map((p) => (
              <article key={p.id} className="panel p-4 border-brand/15">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.14em] text-brand font-semibold">Benefício para Sócios</p>
                    <h3 className="mt-1 text-[16px] font-bold text-bone">{p.company_name}</h3>
                  </div>
                  <Gift size={18} className="text-gold shrink-0" />
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-bone/90">{p.member_benefit}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
                  {p.contact_name && <span>{p.contact_name}</span>}
                  {(p.whatsapp_url || p.phone) && <a href={p.whatsapp_url || normalizeWhatsapp(p.phone)} target="_blank" rel="noreferrer" className="press text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"><ExternalLink size={11} /> WhatsApp</a>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {edit && (
        <Modal title={edit.id ? 'Editar Patrocinador' : 'Novo Patrocinador'} subtitle="Patrocínios" onClose={() => !salvando && setEdit(null)} wide>
          <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
            <Campo label="Empresa" required className="sm:col-span-2"><input value={edit.company_name} onChange={(e) => setE('company_name', e.target.value)} className={inputCls} required /></Campo>
            <Campo label="Responsável"><input value={edit.contact_name || ''} onChange={(e) => setE('contact_name', e.target.value)} className={inputCls} /></Campo>
            <Campo label="Telefone / WhatsApp"><input value={edit.phone || ''} onChange={(e) => setE('phone', e.target.value)} className={inputCls} /></Campo>
            <Campo label="Tipo"><select value={edit.partnership_type} onChange={(e) => setE('partnership_type', e.target.value)} className={inputCls}>{TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Campo>
            <Campo label="Status"><select value={edit.status} onChange={(e) => setE('status', e.target.value)} className={inputCls}>{STATUS.map((s) => <option key={s} value={s}>{s}</option>)}</select></Campo>
            <Campo label="Valor Contrato (R$)"><input type="number" min="0" step="0.01" value={edit.contract_value ?? 0} onChange={(e) => setE('contract_value', e.target.value)} className={inputCls} /></Campo>
            <Campo label="Valor Recebido (R$)"><input type="number" min="0" step="0.01" value={edit.amount_received ?? 0} onChange={(e) => setE('amount_received', e.target.value)} className={inputCls} /></Campo>
            <Campo label="Evento vinculado" className="sm:col-span-2"><input value={edit.linked_event || ''} onChange={(e) => setE('linked_event', e.target.value)} className={inputCls} placeholder="Ex: Cervejada 20 anos" /></Campo>
            <Campo label="Benefício aos Sócios" className="sm:col-span-2"><textarea value={edit.member_benefit || ''} onChange={(e) => setE('member_benefit', e.target.value)} className={`${inputCls} min-h-[88px] resize-y`} placeholder="Ex: 10% de desconto para sócios mediante apresentação da carteirinha." /></Campo>
            <div className="sm:col-span-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end mt-2">
              <button type="button" onClick={() => setEdit(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar'}</button>
            </div>
          </form>
        </Modal>
      )}

      {financeTarget && (
        <Modal title="Lançar no Financeiro" subtitle="Patrocínio" onClose={() => !financeSaving && setFinanceTarget(null)}>
          {financeLoading ? <p className="text-[12px] text-muted">Carregando dados financeiros...</p> : (
            <form onSubmit={confirmarLancamentoFinanceiro} className="space-y-4">
              <div className="border border-line/70 bg-ink/30 px-3 py-3 text-[12px] space-y-1.5">
                <p><span className="text-muted">Empresa:</span> <span className="text-bone font-medium">{financeTarget.company_name}</span></p>
                <p><span className="text-muted">Tipo:</span> <span className="text-bone font-medium">{TIPOS.find((t) => t.value === financeTarget.partnership_type)?.label || financeTarget.partnership_type}</span></p>
                <p><span className="text-muted">Valor do contrato:</span> <span className="text-gold font-semibold tnum">{brl(financeTarget.contract_value)}</span></p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Conta" required className="sm:col-span-2">
                  <select value={financeForm.account_id} onChange={(e) => setFinanceForm((f) => ({ ...f, account_id: e.target.value }))} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {accounts.map((c) => <option key={c.id} value={c.id}>{c.name} {c.kind ? `(${c.kind})` : ''}</option>)}
                  </select>
                </Campo>
                <Campo label="Valor (R$)" required><input type="number" min="0.01" step="0.01" value={financeForm.amount} onChange={(e) => setFinanceForm((f) => ({ ...f, amount: e.target.value }))} className={inputCls} required /></Campo>
                <Campo label="Data" required><input type="date" value={financeForm.entry_date} onChange={(e) => setFinanceForm((f) => ({ ...f, entry_date: e.target.value }))} className={inputCls} required /></Campo>
                <Campo label="Forma de pagamento" className="sm:col-span-2">
                  <select value={financeForm.payment_method} onChange={(e) => setFinanceForm((f) => ({ ...f, payment_method: e.target.value }))} className={inputCls}>
                    <option value="PIX">PIX</option>
                    <option value="DINHEIRO">DINHEIRO</option>
                    <option value="TRANSFERENCIA">TRANSFERÊNCIA</option>
                  </select>
                </Campo>
              </div>
              {!categoryId && <p className="text-[11px] text-danger">Categoria "Patrocínio" não encontrada no Financeiro. Cadastre/ative para lançar.</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setFinanceTarget(null)} disabled={financeSaving} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={financeSaving || !categoryId} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Landmark size={14} /> {financeSaving ? 'Lançando...' : 'Confirmar lançamento'}</button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  )
}
