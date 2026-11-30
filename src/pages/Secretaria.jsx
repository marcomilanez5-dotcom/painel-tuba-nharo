import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Users, RefreshCw, Search, Upload, FileSpreadsheet, BadgeCheck, UserPlus, Repeat2,
  Wallet, Landmark, X, Save, Phone, ExternalLink, IdCard, ShieldCheck,
} from 'lucide-react'
import Brasao from '../components/Brasao'
import { useToast } from '../context/ToastContext'
import { brl, numero } from '../lib/format'
import { listarSocios, upsertSociosNittio, normalizeWhatsapp } from '../lib/secretariaApi'
import { listarContas, listarCategorias, criarLancamento } from '../lib/financeApi'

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
      <div className={`panel relative my-6 w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} p-5 sm:p-6`}>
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

function parseCsvLine(line, delim) {
  const out = []; let cur = ''; let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ } else inQuotes = !inQuotes }
    else if (ch === delim && !inQuotes) { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}
function parseMoney(raw) {
  if (raw == null) return NaN
  let s = String(raw).trim().replace(/\s/g, '').replace(/^R\$/i, '')
  if (!s) return NaN
  const hasComma = s.includes(','), hasDot = s.includes('.')
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
  } else if (hasComma) s = s.replace(/\./g, '').replace(',', '.')
  else s = s.replace(/,/g, '')
  const n = Number(s); return Number.isFinite(n) ? n : NaN
}

function parseMembrosCsv(text, semesterDefault) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new Error('CSV vazio ou sem dados.')
  const delim = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ','
  const headers = parseCsvLine(lines[0], delim).map((h) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  const rows = lines.slice(1).map((l) => parseCsvLine(l, delim)).filter((r) => r.some((c) => c.trim()))
  const findCol = (...keys) => headers.findIndex((h) => keys.some((k) => h.includes(k)))
  const nomeCol = findCol('nome', 'name', 'aluno')
  const emailCol = findCol('email', 'e-mail')
  const telCol = findCol('telefone', 'celular', 'whatsapp', 'phone')
  const cpfCol = findCol('cpf', 'documento')
  const faseCol = findCol('fase', 'periodo', 'turma')
  const valorCol = findCol('valor', 'amount', 'preco', 'total')
  const tipoCol = findCol('tipo', 'associacao', 'reassociacao', 'membership')

  const out = []
  for (const row of rows) {
    const name = nomeCol >= 0 ? String(row[nomeCol] || '').trim() : ''
    const email = emailCol >= 0 ? String(row[emailCol] || '').trim() : ''
    if (!name || !email) continue
    const tipoRaw = tipoCol >= 0 ? String(row[tipoCol] || '').toLowerCase() : ''
    const membership_type = /reassoc/.test(tipoRaw) ? 'REASSOCIACAO' : 'ASSOCIACAO'
    const amount = valorCol >= 0 ? parseMoney(row[valorCol]) : 0
    out.push({
      full_name: name,
      email,
      phone: telCol >= 0 ? String(row[telCol] || '').trim() : '',
      cpf: cpfCol >= 0 ? String(row[cpfCol] || '').trim() : '',
      phase: faseCol >= 0 ? String(row[faseCol] || '').trim() : '',
      amount: Number.isFinite(amount) ? Math.max(0, amount) : 0,
      membership_type,
      status: 'ATIVO',
      semester: semesterDefault,
    })
  }
  if (out.length === 0) throw new Error('Nenhum sócio válido encontrado. Verifique colunas Nome e E-mail no CSV.')
  return out
}

function StatusBadge({ status }) {
  const s = String(status || '').toUpperCase()
  const cls = s === 'ATIVO' ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10'
    : s === 'PENDENTE' ? 'border-gold/35 text-gold bg-gold/10'
    : 'border-rose-400/35 text-rose-400 bg-rose-400/10'
  return <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${cls}`}>{s}</span>
}

export default function Secretaria() {
  const { push } = useToast()
  const fileRef = useRef(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [socios, setSocios] = useState([])
  const [busca, setBusca] = useState('')
  const [semester, setSemester] = useState('2026.1')
  const [dragOver, setDragOver] = useState(false)
  const [importing, setImporting] = useState(false)
  const [cardSocio, setCardSocio] = useState(null)

  const [financeOpen, setFinanceOpen] = useState(false)
  const [accounts, setAccounts] = useState([])
  const [categoryId, setCategoryId] = useState('')
  const [financeLoading, setFinanceLoading] = useState(false)
  const [financeSaving, setFinanceSaving] = useState(false)
  const [financeForm, setFinanceForm] = useState({ account_id: '', amount: 0, payment_method: 'PIX', entry_date: new Date().toISOString().slice(0, 10) })

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const data = await listarSocios({ semester })
      setSocios(data)
    } catch (e) { setErro(e?.message || 'Erro ao carregar sócios.') }
    finally { setLoading(false) }
  }, [semester])

  useEffect(() => { carregar() }, [carregar])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return socios
    return socios.filter((s) => [s.full_name, s.email, s.cpf, s.phone].some((v) => String(v || '').toLowerCase().includes(q)))
  }, [socios, busca])

  const metricas = useMemo(() => {
    const ativos = socios.filter((s) => String(s.status).toUpperCase() === 'ATIVO')
    return {
      totalAtivos: ativos.length,
      arrecadacao: socios.reduce((sum, s) => sum + Number(s.amount || 0), 0),
      novas: socios.filter((s) => String(s.membership_type).toUpperCase() === 'ASSOCIACAO').length,
      reassociacoes: socios.filter((s) => String(s.membership_type).toUpperCase() === 'REASSOCIACAO').length,
    }
  }, [socios])

  const importarCsv = async (file) => {
    if (!file) return
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { push('Selecione um arquivo .csv exportado da Nittio.', 'erro'); return }
    setImporting(true)
    try {
      const text = await file.text()
      const rows = parseMembrosCsv(text, semester)
      const res = await upsertSociosNittio(rows)
      push(`${numero(res.inserted)} sócio(s) cadastrado(s), ${numero(res.updated)} atualizado(s).`)
      await carregar()
    } catch (err) { push(err?.message || 'Erro ao importar CSV.', 'erro') }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = '' }
  }
  const onDrop = async (e) => { e.preventDefault(); setDragOver(false); await importarCsv(e.dataTransfer?.files?.[0]) }

  const abrirFinanceiro = async () => {
    setFinanceOpen(true)
    setFinanceForm({ account_id: '', amount: metricas.arrecadacao, payment_method: 'PIX', entry_date: new Date().toISOString().slice(0, 10) })
    setFinanceLoading(true)
    try {
      const [contas, categorias] = await Promise.all([listarContas(), listarCategorias({ activeOnly: true })])
      const ativas = (contas || []).filter((c) => c.active !== false)
      setAccounts(ativas)
      const cat = (categorias || []).find((c) => /repasses?-?socios?|semest|socio/i.test(String(c.slug || '')) || /repasses?.*socio|semestr|s[oó]cio/i.test(String(c.name || '')))
      setCategoryId(cat?.id || '')
      setFinanceForm((f) => ({ ...f, account_id: ativas[0]?.id || '' }))
    } catch (err) { push(err?.message || 'Erro ao carregar financeiro.', 'erro') }
    finally { setFinanceLoading(false) }
  }

  const confirmarFinanceiro = async (e) => {
    e.preventDefault()
    if (!financeForm.account_id) return push('Selecione a conta.', 'erro')
    if (!categoryId) return push('Categoria de repasses de sócios não encontrada no Financeiro.', 'erro')
    const amount = Number(financeForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) return push('Informe um valor válido.', 'erro')
    setFinanceSaving(true)
    try {
      await criarLancamento({
        kind: 'RECEITA', status: 'CONFIRMADO', amount, account_id: financeForm.account_id, category_id: categoryId,
        description: `Semestralidades Sócios - ${semester}`, payment_method: financeForm.payment_method, entry_date: financeForm.entry_date,
      })
      push('Lançamento financeiro das semestralidades registrado com sucesso!')
      setFinanceOpen(false)
    } catch (err) { push(err?.message || 'Erro ao lançar no Financeiro.', 'erro') }
    finally { setFinanceSaving(false) }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · secretaria</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Users size={26} className="text-brand" /> Secretaria &amp; Sócios
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Gestão de sócios-torcedores, semestralidades e carteirinha digital.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
          <button type="button" onClick={abrirFinanceiro} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Landmark size={14} /> 💸 Lançar no Financeiro</button>
        </div>
      </header>

      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Sócios Ativos</p><BadgeCheck size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-emerald-400">{numero(metricas.totalAtivos)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Arrecadação Semestral</p><Wallet size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-gold">{brl(metricas.arrecadacao)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Novas Associações</p><UserPlus size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-brand">{numero(metricas.novas)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Reassociações</p><Repeat2 size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-bone">{numero(metricas.reassociacoes)}</p></div>
      </section>

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-[14px] font-bold flex items-center gap-2"><FileSpreadsheet size={16} className="text-brand" /> Importador Nittio (Membros CSV)</h2><p className="text-[11px] text-muted mt-0.5">Upsert seguro por e-mail + semestre ({semester}).</p></div>
          <Campo label="Semestre"><input value={semester} onChange={(e) => setSemester(e.target.value)} className={`${inputCls} w-32`} placeholder="2026.1" /></Campo>
        </div>
        <div onDragOver={(e) => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)} onDrop={onDrop} className={`mt-3 border border-dashed px-4 py-6 text-center transition-colors ${dragOver ? 'border-brand bg-brand/10' : 'border-line/80 bg-ink/20'}`}>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => importarCsv(e.target.files?.[0])} />
          <Upload size={22} className="mx-auto text-brand/80" />
          <p className="mt-2 text-[13px] font-semibold text-bone">📥 Importar CSV de Membros (Nittio)</p>
          <p className="mt-1 text-[11px] text-muted">Nome, E-mail, Telefone, CPF, Fase, Valor, Tipo (Associação/Reassociação)</p>
          <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className="press mt-3 border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-50">{importing ? 'Importando...' : 'Selecionar CSV'}</button>
        </div>
      </section>

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <h2 className="text-[14px] font-bold">Lista Geral de Sócios</h2>
          <div className="relative w-full sm:w-96">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por Nome, E-mail ou CPF..." className={`${inputCls} !pl-9`} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-[12px]">
            <thead><tr className="border-b border-line/70 text-muted">
              <th className="py-2.5 pr-3">Nome</th><th className="py-2.5 pr-3">Fase</th><th className="py-2.5 pr-3">Contato</th><th className="py-2.5 pr-3">Tipo</th><th className="py-2.5 pr-3">Status</th><th className="py-2.5 pr-3">Semestre</th><th className="py-2.5 text-right">Ação</th>
            </tr></thead>
            <tbody className="stagger-enter">
              {loading ? <tr><td colSpan={7} className="py-8 text-center text-muted">Carregando...</td></tr>
              : filtrados.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-muted">Nenhum sócio encontrado.</td></tr>
              : filtrados.map((s) => {
                const wa = normalizeWhatsapp(s.phone)
                return (
                  <tr key={s.id} className="border-b border-line/30 last:border-0">
                    <td className="py-3 pr-3"><p className="font-semibold text-bone">{s.full_name}</p><p className="text-[11px] text-muted">{s.email || '—'}</p></td>
                    <td className="py-3 pr-3 text-muted">{s.phase || '—'}</td>
                    <td className="py-3 pr-3 text-muted">
                      {s.phone ? <p className="flex items-center gap-1"><Phone size={11} /> {s.phone}</p> : <p>—</p>}
                      {wa && <a href={wa} target="_blank" rel="noreferrer" className="press inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 mt-0.5"><ExternalLink size={11} /> WhatsApp</a>}
                    </td>
                    <td className="py-3 pr-3 text-muted">{String(s.membership_type) === 'REASSOCIACAO' ? 'Reassociação' : 'Associação'}</td>
                    <td className="py-3 pr-3"><StatusBadge status={s.status} /></td>
                    <td className="py-3 pr-3 text-muted">{s.semester || '—'}</td>
                    <td className="py-3 text-right"><button type="button" onClick={() => setCardSocio(s)} className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><IdCard size={12} /> Ver Carteirinha</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {cardSocio && (
        <Modal title="Carteirinha Digital" subtitle="AAAMCTN" onClose={() => setCardSocio(null)}>
          <div className="mx-auto max-w-md">
            <div className="relative overflow-hidden border border-gold/35 bg-[#060d17] p-6">
              <div className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'repeating-linear-gradient(135deg,#38b6ff 0 1px,transparent 1px 10px)' }} />
              <div className="relative">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Brasao size={58} className="shrink-0" />
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.22em] text-brand font-semibold">AAAMCTN</p>
                      <p className="text-[18px] font-extrabold text-bone leading-tight">Carteirinha de Sócio</p>
                      <p className="text-[10px] text-muted uppercase tracking-[0.14em]">Atlética de Medicina Cacique Tuba-Nharô</p>
                    </div>
                  </div>
                  {String(cardSocio.status).toUpperCase() === 'ATIVO' && (
                    <div className="shrink-0 border border-gold/45 bg-gold/10 px-2 py-1 text-center">
                      <ShieldCheck size={16} className="text-gold mx-auto" />
                      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-gold mt-0.5">Sócio Ativo</p>
                    </div>
                  )}
                </div>

                <div className="mt-6 border-t border-line/60 pt-4 space-y-3">
                  <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Nome do Aluno</p><p className="text-[20px] font-extrabold text-bone">{cardSocio.full_name}</p></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Fase</p><p className="text-[14px] font-semibold text-bone">{cardSocio.phase || '—'}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Semestre</p><p className="text-[14px] font-semibold text-bone">{cardSocio.semester || '—'}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Validade</p><p className="text-[14px] font-semibold text-gold">{cardSocio.semester || '—'}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Status</p><StatusBadge status={cardSocio.status} /></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {financeOpen && (
        <Modal title="Lançar Semestralidades no Financeiro" subtitle="Secretaria" onClose={() => !financeSaving && setFinanceOpen(false)}>
          {financeLoading ? <p className="text-[12px] text-muted">Carregando dados financeiros...</p> : (
            <form onSubmit={confirmarFinanceiro} className="space-y-4">
              <div className="border border-line/70 bg-ink/30 px-3 py-3 text-[12px]">
                <p><span className="text-muted">Semestre:</span> <span className="text-bone font-medium">{semester}</span></p>
                <p className="mt-1"><span className="text-muted">Arrecadação calculada:</span> <span className="text-gold font-semibold tnum">{brl(metricas.arrecadacao)}</span></p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Conta" required className="sm:col-span-2">
                  <select value={financeForm.account_id} onChange={(e) => setFinanceForm((f) => ({ ...f, account_id: e.target.value }))} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {accounts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
              {!categoryId && <p className="text-[11px] text-danger">Categoria de repasses de sócios não encontrada no Financeiro. Cadastre/ative para lançar.</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setFinanceOpen(false)} disabled={financeSaving} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={financeSaving || !categoryId} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Landmark size={14} /> {financeSaving ? 'Lançando...' : 'Confirmar lançamento'}</button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  )
}
