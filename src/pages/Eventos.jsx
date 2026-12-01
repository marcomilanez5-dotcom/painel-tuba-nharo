import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays, Plus, RefreshCw, Ticket, TrendingUp, TrendingDown,
  Wallet, ShoppingBag, Receipt, CheckCircle2, Circle, Trash2, Edit2, X, Save, Upload, FileSpreadsheet, Banknote, Search, Users, Calculator,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { brl, numero } from '../lib/format'
import {
  listarEventosFestas, salvarEventoFesta,
  listarLotes, salvarLote,
  listarVendasIngressos, registrarVendaIngresso,
  listarDespesasFesta, salvarDespesaFesta, alternarDespesaPaga, excluirDespesaFesta,
  importarIngressosNittio, recalcularReceitaOnlineNittio, listarIngressosNittio,
  listarResumoEventosFestas,
} from '../lib/eventsApi'
import { listarContas, listarCategorias, criarLancamento } from '../lib/financeApi'

const STATUS_EVENTO = ['PLANEJADO', 'VENDAS_ABERTAS', 'ENCERRADO']
const CATEGORIAS_DESPESA = ['Bebidas', 'DJ/Som', 'Local', 'Segurança', 'Limpeza', 'Outros']
const PAGAMENTOS = ['PIX', 'DINHEIRO', 'CARTAO']
const inputCls = 'field !pl-3 py-2 text-[13px]'

function Campo({ label, children, required, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
    </label>
  )
}

function Modal({ title, subtitle, onClose, children, wide = false, size = '' }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])
  const widthCls = size === '6xl' ? 'max-w-6xl max-h-[92vh] overflow-y-auto' : wide ? 'max-w-3xl' : 'max-w-xl'
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
      <div className={`panel relative my-6 w-full ${widthCls} p-5 sm:p-6`}>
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

const emptyBatch = (partyId) => ({ id: null, party_id: partyId, name: '', price: 0, total_quantity: 100, available_in_room: true, active: true })
const emptyExpense = (partyId) => ({ id: null, party_id: partyId, category: 'Bebidas', description: '', amount: 0, paid: false, account_id: '', originalPaid: false })

function parseCsvLine(line, delim) {
  const out = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ }
      else inQuotes = !inQuotes
    } else if (ch === delim && !inQuotes) {
      out.push(cur); cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

function parseMoney(raw) {
  if (raw == null) return NaN
  let s = String(raw).trim().replace(/\s/g, '').replace(/^R\$/i, '')
  if (!s) return NaN
  const hasComma = s.includes(',')
  const hasDot = s.includes('.')
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
  } else if (hasComma) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else {
    s = s.replace(/,/g, '')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}

function parseDateFlex(raw) {
  if (!raw) return null
  const s = String(raw).trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) {
    const [, dd, mm, yy, hh = '0', mi = '0', ss = '0'] = m
    const year = yy.length === 2 ? Number(`20${yy}`) : Number(yy)
    const d = new Date(year, Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss))
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function parseNittioCsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new Error('CSV vazio ou sem dados.')
  const delim = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ','
  const headers = parseCsvLine(lines[0], delim).map((h) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  const rows = lines.slice(1).map((l) => parseCsvLine(l, delim)).filter((r) => r.some((c) => c.trim()))

  const findCol = (...keys) => headers.findIndex((h) => keys.some((k) => h.includes(k)))
  const codeCol = findCol('codigo', 'id do ingresso', 'id ingresso', 'ticket id', 'ticket_code', 'referencia', 'pedido', 'order', 'numero do ingresso')
  const nameCol = findCol('nome do comprador', 'comprador', 'nome', 'buyer', 'participante')
  const emailCol = findCol('email', 'e-mail')
  const typeCol = findCol('tipo de ingresso', 'tipo ingresso', 'tipo', 'lote', 'categoria', 'ticket type')
  const valueCol = findCol('valor total', 'total', 'valor', 'amount', 'price', 'preco', 'liquido', 'receita')
  const dateCol = findCol('data', 'criado', 'compra', 'purchased', 'created')
  const statusCol = findCol('status', 'situacao')

  const tickets = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const statusRaw = statusCol >= 0 ? String(row[statusCol] || '') : ''
    const statusNorm = statusRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (statusNorm && /(cancel|estorn|reembols|devolv|recus|failed|expir)/.test(statusNorm)) continue

    let ticketCode = codeCol >= 0 ? String(row[codeCol] || '').trim() : ''
    if (!ticketCode) {
      const ref = [row[nameCol] || '', row[emailCol] || '', row[typeCol] || '', row[valueCol] || '', row[dateCol] || '', i + 1].join('|')
      ticketCode = `NITTIO-${i + 1}-${Math.abs(hashStr(ref))}`
    }

    let amount = valueCol >= 0 ? parseMoney(row[valueCol]) : NaN
    if (!Number.isFinite(amount)) {
      const nums = row.map(parseMoney).filter((n) => Number.isFinite(n) && n >= 0)
      amount = nums.length ? Math.max(...nums) : 0
    }

    tickets.push({
      ticket_code: ticketCode,
      buyer_name: nameCol >= 0 ? String(row[nameCol] || '').trim() : '',
      buyer_email: emailCol >= 0 ? String(row[emailCol] || '').trim() : '',
      ticket_type: typeCol >= 0 ? String(row[typeCol] || '').trim() : '',
      amount: Math.max(0, Number.isFinite(amount) ? amount : 0),
      purchased_at: dateCol >= 0 ? parseDateFlex(row[dateCol]) : null,
      status: 'CONFIRMADO',
      raw_payload: { headers, row },
    })
  }

  if (tickets.length === 0) throw new Error('Nenhum ingresso válido encontrado no CSV (linhas canceladas/estornadas são ignoradas).')
  return { tickets }
}

function hashStr(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h |= 0 }
  return h
}

function StatusBadge({ status }) {
  const s = String(status || '').toUpperCase()
  const cls = s === 'VENDAS_ABERTAS'
    ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10'
    : s === 'ENCERRADO'
      ? 'border-line text-muted bg-ink/30'
      : 'border-gold/35 text-gold bg-gold/10'
  const label = s === 'VENDAS_ABERTAS' ? 'Vendas abertas' : s === 'ENCERRADO' ? 'Encerrado' : 'Planejado'
  return <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${cls}`}>{label}</span>
}

function exportarEventosExcel(eventos, resumoMap) {
  const header = ['Título', 'Local', 'Data de Início', 'Ingressos Vendidos', 'Faturamento', 'Status']
  const rows = eventos.map((ev) => {
    const r = resumoMap.get(ev.id) || { salinhaTickets: 0, salinhaTotal: 0, nittioTickets: 0 }
    const ingressos = Number(r.salinhaTickets || 0) + Number(r.nittioTickets || 0)
    const faturamento = Number(ev.online_revenue || 0) + Number(r.salinhaTotal || 0)
    return [ev.name || '', ev.location || '', ev.date ? new Date(`${ev.date}T00:00:00`).toLocaleDateString('pt-BR') : '', String(ingressos), faturamento.toFixed(2).replace('.', ','), ev.status || '']
  })
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `eventos-aaamctn-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export default function Eventos() {
  const { profile } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()
  const sellerName = String(profile?.name ?? profile?.nome ?? '').trim()
  const fileRef = useRef(null)

  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [eventos, setEventos] = useState([])
  const [resumoMap, setResumoMap] = useState(new Map())
  const [aba, setAba] = useState('ativos')
  const [busca, setBusca] = useState('')
  const [eventoAbertoId, setEventoAbertoId] = useState(null)

  const [lotes, setLotes] = useState([])
  const [vendas, setVendas] = useState([])
  const [despesas, setDespesas] = useState([])
  const [nittioTickets, setNittioTickets] = useState([])
  const [nittioSearch, setNittioSearch] = useState('')
  const [showNittio, setShowNittio] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  const [editBatch, setEditBatch] = useState(null)
  const [editExpense, setEditExpense] = useState(null)
  const [editEvento, setEditEvento] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [financeAccounts, setFinanceAccounts] = useState([])
  const [financeCategorias, setFinanceCategorias] = useState([])

  const [saleForm, setSaleForm] = useState({ batch_id: '', customer_name: '', customer_phone: '', quantity: 1, payment_method: 'PIX' })
  const [selling, setSelling] = useState(false)

  const eventoAtual = useMemo(() => eventos.find((e) => e.id === eventoAbertoId) || null, [eventos, eventoAbertoId])

  const carregarEventos = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const [evs, resumo] = await Promise.all([listarEventosFestas(), listarResumoEventosFestas().catch(() => new Map())])
      setEventos(evs)
      setResumoMap(resumo instanceof Map ? resumo : new Map())
    } catch (e) {
      setErro(e?.message || 'Erro ao carregar eventos.')
    } finally {
      setLoading(false)
    }
  }, [])

  const carregarDetalhes = useCallback(async (id) => {
    if (!id) { setLotes([]); setVendas([]); setDespesas([]); setNittioTickets([]); return }
    try {
      const [ls, vs, ds, nts] = await Promise.all([
        listarLotes(id), listarVendasIngressos(id), listarDespesasFesta(id), listarIngressosNittio(id).catch(() => []),
      ])
      setLotes(ls); setVendas(vs); setDespesas(ds); setNittioTickets(nts)
    } catch (e) { push(e?.message || 'Erro ao carregar dados do evento.', 'erro') }
  }, [push])

  useEffect(() => { carregarEventos() }, [carregarEventos])
  useEffect(() => { carregarDetalhes(eventoAbertoId) }, [eventoAbertoId, carregarDetalhes])
  useEffect(() => {
    ;(async () => {
      try {
        const [acc, cats] = await Promise.all([listarContas(), listarCategorias({ activeOnly: true })])
        setFinanceAccounts((acc || []).filter((a) => a.active !== false))
        setFinanceCategorias(cats || [])
      } catch (e) { console.error('[Eventos] erro ao carregar contas/categorias financeiras', e) }
    })()
  }, [])
  useEffect(() => {
    if (!editExpense) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape' && !salvando) setEditExpense(null) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [editExpense, salvando])

  const eventosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return eventos.filter((ev) => {
      const ativo = String(ev.status || '').toUpperCase() !== 'ENCERRADO'
      if (aba === 'ativos' && !ativo) return false
      if (aba === 'passados' && ativo) return false
      if (!q) return true
      return String(ev.name || '').toLowerCase().includes(q) || String(ev.location || '').toLowerCase().includes(q)
    })
  }, [eventos, aba, busca])

  const vendasPorLote = useMemo(() => {
    const map = new Map()
    for (const v of vendas) map.set(v.batch_id, (map.get(v.batch_id) || 0) + Number(v.quantity || 0))
    return map
  }, [vendas])

  const faturamentoSalinha = useMemo(() => vendas.reduce((s, v) => s + Number(v.total_amount || 0), 0), [vendas])
  const custosTotais = useMemo(() => despesas.reduce((s, d) => s + Number(d.amount || 0), 0), [despesas])
  const faturamentoOnline = Number(eventoAtual?.online_revenue || 0)
  const lucroLiquido = faturamentoOnline + faturamentoSalinha - custosTotais
  const receitaTotal = faturamentoOnline + faturamentoSalinha
  const margem = receitaTotal > 0 ? (lucroLiquido / receitaTotal) * 100 : 0

  const lotesSala = useMemo(() => lotes.filter((l) => l.active && l.available_in_room), [lotes])
  const nittioFiltrados = useMemo(() => {
    const q = String(nittioSearch || '').trim().toLowerCase()
    if (!q) return nittioTickets
    return nittioTickets.filter((t) => String(t.buyer_name || '').toLowerCase().includes(q) || String(t.ticket_code || '').toLowerCase().includes(q))
  }, [nittioTickets, nittioSearch])

  const setB = (k, v) => setEditBatch((o) => ({ ...o, [k]: v }))
  const setD = (k, v) => setEditExpense((o) => ({ ...o, [k]: v }))
  const setE = (k, v) => setEditEvento((o) => ({ ...o, [k]: v }))

  const abrirNovoEvento = () => setEditEvento({ id: null, name: '', date: new Date().toISOString().slice(0, 10), location: '', status: 'PLANEJADO', target_revenue: 0, online_platform_name: 'Nittio', online_revenue: 0, notes: '' })

  const importarNittio = async (file) => {
    if (!file || !eventoAtual) return
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { push('Selecione um arquivo .csv exportado da Nittio.', 'erro'); return }
    setImporting(true)
    try {
      const text = await file.text()
      const { tickets } = parseNittioCsv(text)
      const { inserted, ignored } = await importarIngressosNittio(eventoAtual.id, tickets)
      const updated = await recalcularReceitaOnlineNittio(eventoAtual.id)
      setEventos((prev) => prev.map((ev) => ev.id === updated.id ? { ...ev, ...updated } : ev))
      const nts = await listarIngressosNittio(eventoAtual.id).catch(() => [])
      setNittioTickets(nts)
      push(`Planilha processada! ${numero(inserted)} novos ingressos adicionados (${numero(ignored)} ingressos antigos ignorados sem duplicação).`)
    } catch (err) { push(err?.message || 'Erro ao importar CSV da Nittio.', 'erro') }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = '' }
  }
  const onDropCsv = async (e) => { e.preventDefault(); setDragOver(false); await importarNittio(e.dataTransfer?.files?.[0]) }

  const salvarEvento = async (e) => {
    e.preventDefault()
    if (!editEvento?.name?.trim()) return push('Nome do evento é obrigatório.', 'erro')
    setSalvando(true)
    try {
      const saved = await salvarEventoFesta(editEvento)
      push(editEvento.id ? 'Evento salvo.' : 'Evento criado.')
      setEditEvento(null)
      await carregarEventos()
      if (!editEvento.id && saved?.id) setEventoAbertoId(saved.id)
    } catch (err) { push(err?.message || 'Erro ao salvar evento.', 'erro') }
    finally { setSalvando(false) }
  }

  const salvarBatch = async (e) => {
    e.preventDefault()
    if (!editBatch?.name?.trim()) return push('Nome do lote é obrigatório.', 'erro')
    setSalvando(true)
    try {
      await salvarLote(editBatch)
      push(editBatch.id ? 'Lote atualizado.' : 'Lote criado.')
      setEditBatch(null)
      await carregarDetalhes(eventoAbertoId)
      await carregarEventos()
    } catch (err) { push(err?.message || 'Erro ao salvar lote.', 'erro') }
    finally { setSalvando(false) }
  }

  const salvarExpense = async (e) => {
    e.preventDefault()
    if (!editExpense?.description?.trim()) return push('Descrição é obrigatória.', 'erro')
    if (editExpense?.paid && !editExpense?.account_id) return push('Selecione a conta de saída para despesa paga.', 'erro')
    setSalvando(true)
    try {
      const saved = await salvarDespesaFesta(editExpense)
      const wasPaid = !!editExpense.originalPaid
      const isPaid = !!editExpense.paid
      if (isPaid && editExpense.account_id && (!editExpense.id || !wasPaid)) {
        const catEventos = financeCategorias.find((c) => String(c.kind || '').toUpperCase() === 'DESPESA' && /evento/i.test(String(c.name || c.slug || '')))
        try {
          await criarLancamento({
            kind: 'DESPESA',
            status: 'CONFIRMADO',
            amount: Number(editExpense.amount || 0),
            entry_date: new Date().toISOString().slice(0, 10),
            account_id: editExpense.account_id,
            category_id: catEventos?.id || null,
            description: `Festa ${eventoAtual?.name || ''}: ${String(editExpense.description || '').trim()}`.trim(),
          })
        } catch (finErr) {
          console.error('[Eventos] erro ao lançar despesa no financeiro', finErr)
          push(finErr?.message || 'Despesa salva, mas houve falha ao lançar no financeiro.', 'erro')
        }
      }
      push(editExpense.id ? 'Despesa atualizada.' : 'Despesa adicionada.')
      setEditExpense(null)
      await carregarDetalhes(eventoAbertoId)
      await carregarEventos()
    } catch (err) { push(err?.message || 'Erro ao salvar despesa.', 'erro') }
    finally { setSalvando(false) }
  }

  const togglePaid = async (d) => {
    if (!d.paid) {
      setEditExpense({ ...emptyExpense(d.party_id || eventoAbertoId), ...d, paid: true, account_id: d.account_id || '', originalPaid: !!d.paid })
      return
    }
    try { await alternarDespesaPaga(d.id, false); await carregarDetalhes(eventoAbertoId); await carregarEventos() }
    catch (err) { push(err?.message || 'Erro ao atualizar despesa.', 'erro') }
  }
  const removerDespesa = async (d) => {
    if (!confirm(`Excluir despesa "${d.description}"?`)) return
    try { await excluirDespesaFesta(d.id); push('Despesa excluída.'); await carregarDetalhes(eventoAbertoId); await carregarEventos() }
    catch (err) { push(err?.message || 'Erro ao excluir despesa.', 'erro') }
  }

  const venderIngresso = async (e) => {
    e.preventDefault()
    if (!eventoAtual) return
    if (!saleForm.batch_id) return push('Selecione um lote.', 'erro')
    if (!saleForm.customer_name.trim()) return push('Informe o nome do comprador.', 'erro')
    if (!sellerName) return push('Seu perfil está sem nome. Não é possível registrar venda.', 'erro')
    const batch = lotes.find((b) => b.id === saleForm.batch_id)
    const qty = Math.max(1, parseInt(saleForm.quantity, 10) || 1)
    const vendidos = vendasPorLote.get(batch?.id) || 0
    const disponivel = Math.max(0, Number(batch?.total_quantity || 0) - vendidos)
    if (batch && qty > disponivel) return push(`Quantidade excede o disponível no lote (${disponivel}).`, 'erro')
    setSelling(true)
    try {
      await registrarVendaIngresso({
        party_id: eventoAtual.id, batch_id: saleForm.batch_id, customer_name: saleForm.customer_name,
        customer_phone: saleForm.customer_phone, quantity: qty,
        total_amount: Number(batch?.price || 0) * qty, payment_method: saleForm.payment_method, seller_name: sellerName,
      })
      push('Venda de ingresso registrada.')
      setSaleForm({ batch_id: saleForm.batch_id, customer_name: '', customer_phone: '', quantity: 1, payment_method: saleForm.payment_method })
      await carregarDetalhes(eventoAbertoId)
      await carregarEventos()
    } catch (err) { push(err?.message || 'Erro ao registrar venda.', 'erro') }
    finally { setSelling(false) }
  }

  if (!eventoAbertoId) {
    return (
      <div className="space-y-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · eventos</p>
            <h1 className="mt-1 text-[30px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[36px]">Eventos</h1>
            <p className="mt-1.5 text-[12px] text-muted">Crie e gerencie os eventos da sua atlética</p>
          </div>
          <div className="flex flex-wrap gap-2 self-start">
            <button type="button" onClick={() => navigate('/admin/d/eventos/simulador')} className="press border border-brand/35 bg-brand/5 px-4 py-2.5 text-[12px] font-bold text-brand hover:bg-brand/10 inline-flex items-center gap-2">
              <Calculator size={14} /> Simulador de Break-even
            </button>
            <button type="button" onClick={abrirNovoEvento} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2">
              <Plus size={14} /> Criar
            </button>
          </div>
        </header>

        <section className="panel p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line/60 pb-4">
            <div className="flex items-center gap-5">
              {[{ key: 'ativos', label: 'Eventos ativos' }, { key: 'passados', label: 'Eventos passados' }].map((t) => (
                <button key={t.key} type="button" onClick={() => setAba(t.key)} className={`relative pb-2 text-[13px] font-semibold transition-colors ${aba === t.key ? 'text-[#38b6ff]' : 'text-muted hover:text-bone'}`}>
                  {t.label}
                  {aba === t.key && <span className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#38b6ff]" />}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-80">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por Nome / Local" className={`${inputCls} !pl-9`} />
            </div>
          </div>

          {erro && <div className="mt-4 border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-[12px]">
              <thead><tr className="border-b border-line/70 text-muted">
                <th className="py-2.5 pr-3 font-medium">TÍTULO</th>
                <th className="py-2.5 pr-3 font-medium">LOCAL</th>
                <th className="py-2.5 pr-3 font-medium">DATA DE INÍCIO</th>
                <th className="py-2.5 pr-3 font-medium">INGRESSOS VENDIDOS</th>
                <th className="py-2.5 pr-3 font-medium">FATURAMENTO</th>
                <th className="py-2.5 pr-3 font-medium">STATUS</th>
              </tr></thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted">Carregando eventos...</td></tr>
                ) : eventosFiltrados.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-muted">Nenhum evento encontrado.</td></tr>
                ) : eventosFiltrados.map((ev) => {
                  const r = resumoMap.get(ev.id) || { salinhaTickets: 0, salinhaTotal: 0, nittioTickets: 0 }
                  const ingressos = Number(r.salinhaTickets || 0) + Number(r.nittioTickets || 0)
                  const faturamento = Number(ev.online_revenue || 0) + Number(r.salinhaTotal || 0)
                  return (
                    <tr key={ev.id} onClick={() => setEventoAbertoId(ev.id)} className="border-b border-line/30 last:border-0 cursor-pointer hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 pr-3 font-semibold text-bone">{ev.name}</td>
                      <td className="py-3 pr-3 text-muted">{ev.location || '—'}</td>
                      <td className="py-3 pr-3 text-muted">{ev.date ? new Date(`${ev.date}T00:00:00`).toLocaleDateString('pt-BR') : '—'}</td>
                      <td className="py-3 pr-3 tnum text-bone">{numero(ingressos)}</td>
                      <td className="py-3 pr-3 tnum text-gold font-semibold">{brl(faturamento)}</td>
                      <td className="py-3 pr-3"><StatusBadge status={ev.status} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex justify-end border-t border-line/50 pt-4">
            <button type="button" onClick={() => exportarEventosExcel(eventosFiltrados, resumoMap)} className="press border border-line px-3 py-2 text-[12px] font-semibold text-muted hover:text-bone inline-flex items-center gap-2">
              <FileSpreadsheet size={14} /> Exportar Excel
            </button>
          </div>
        </section>

        {editEvento && (
          <Modal title={editEvento.id ? 'Editar evento' : 'Criar evento'} subtitle="Eventos" onClose={() => !salvando && setEditEvento(null)} wide>
            <form onSubmit={salvarEvento} className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required className="sm:col-span-2"><input value={editEvento.name || ''} onChange={(e) => setE('name', e.target.value)} className={inputCls} required /></Campo>
              <Campo label="Data de início" required><input type="date" value={String(editEvento.date || '').slice(0, 10)} onChange={(e) => setE('date', e.target.value)} className={inputCls} required /></Campo>
              <Campo label="Status"><select value={editEvento.status || 'PLANEJADO'} onChange={(e) => setE('status', e.target.value)} className={inputCls}>{STATUS_EVENTO.map((s) => <option key={s} value={s}>{s}</option>)}</select></Campo>
              <Campo label="Local" className="sm:col-span-2"><input value={editEvento.location || ''} onChange={(e) => setE('location', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Plataforma online"><input value={editEvento.online_platform_name || ''} onChange={(e) => setE('online_platform_name', e.target.value)} className={inputCls} placeholder="Ex: Nittio" /></Campo>
              <Campo label="Faturamento online (R$)"><input type="number" min="0" step="0.01" value={editEvento.online_revenue ?? 0} onChange={(e) => setE('online_revenue', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Meta de faturamento (R$)" className="sm:col-span-2"><input type="number" min="0" step="0.01" value={editEvento.target_revenue ?? 0} onChange={(e) => setE('target_revenue', e.target.value)} className={inputCls} /></Campo>
              <div className="sm:col-span-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end mt-2">
                <button type="button" onClick={() => setEditEvento(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : (editEvento.id ? 'Salvar evento' : 'Criar evento')}</button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <button type="button" onClick={() => { setEventoAbertoId(null); carregarEventos() }} className="press text-[12px] text-muted hover:text-brand inline-flex items-center gap-1.5 mb-2">← Voltar para lista de eventos</button>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · eventos</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]"><CalendarDays size={26} className="text-brand" /> {eventoAtual?.name || 'Evento'}</h1>
          <p className="mt-1.5 text-[12px] text-muted">{eventoAtual?.location || 'Local não informado'} · {eventoAtual?.date ? new Date(`${eventoAtual.date}T00:00:00`).toLocaleDateString('pt-BR') : '—'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => carregarDetalhes(eventoAbertoId)} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
          {eventoAtual && <button type="button" onClick={() => setEditExpense(emptyExpense(eventoAtual.id))} className="press cut bg-brand px-3 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Banknote size={14} /> Lançar Despesa</button>}
          {eventoAtual && <button type="button" onClick={() => setEditEvento({ ...eventoAtual })} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><Edit2 size={14} /> Editar evento</button>}
        </div>
      </header>

      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}

      {!eventoAtual ? (
        <div className="panel p-6 text-[13px] text-muted">Evento não encontrado.</div>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Faturamento Nittio (Online)</p><TrendingUp size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-emerald-400">{brl(faturamentoOnline)}</p><p className="text-[11px] text-muted mt-1">{eventoAtual.online_platform_name || 'Plataforma externa'}</p></div>
            <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Vendas Salinha (Físico)</p><ShoppingBag size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-brand">{brl(faturamentoSalinha)}</p><p className="text-[11px] text-muted mt-1">{numero(vendas.reduce((s, v) => s + Number(v.quantity || 0), 0))} ingressos</p></div>
            <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Custos Totais</p><TrendingDown size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-rose-400">{brl(custosTotais)}</p><p className="text-[11px] text-muted mt-1">{numero(despesas.length)} despesas</p></div>
            <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Lucro Líquido da Festa</p><Wallet size={14} className="text-brand/70" /></div><p className={`mt-1 text-[24px] font-extrabold tnum ${lucroLiquido >= 0 ? 'text-gold' : 'text-rose-400'}`}>{brl(lucroLiquido)}</p><p className="text-[11px] text-muted mt-1">Nittio + Salinha − Custos <span className={`ml-1 border px-1.5 py-0.5 text-[10px] font-semibold ${margem >= 0 ? 'border-gold/35 text-gold bg-gold/10' : 'border-rose-400/35 text-rose-400 bg-rose-400/10'}`}>{margem.toFixed(1)}%</span></p></div>
          </section>

          <section className="panel p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div><h2 className="text-[14px] font-bold flex items-center gap-2"><FileSpreadsheet size={16} className="text-brand" /> Importador Nittio</h2><p className="text-[11px] text-muted mt-0.5">Importe o CSV exportado da Nittio. Deduplicação automática por código do ingresso.</p></div>
              <button type="button" onClick={() => setShowNittio(true)} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><Users size={14} /> Participantes Nittio ({numero(nittioTickets.length)})</button>
            </div>
            <div onDragOver={(e) => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)} onDrop={onDropCsv} className={`mt-3 border border-dashed px-4 py-6 text-center transition-colors ${dragOver ? 'border-brand bg-brand/10' : 'border-line/80 bg-ink/20'}`}>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => importarNittio(e.target.files?.[0])} />
              <Upload size={22} className="mx-auto text-brand/80" />
              <p className="mt-2 text-[13px] font-semibold text-bone">Importar Relatório da Nittio (CSV)</p>
              <p className="mt-1 text-[11px] text-muted">Arraste e solte o arquivo .csv aqui, ou clique para selecionar.</p>
              <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className="press mt-3 border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-50">{importing ? 'Importando...' : 'Selecionar CSV'}</button>
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="panel p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-[14px] font-bold flex items-center gap-2"><Ticket size={16} className="text-brand" /> Lotes de Ingressos</h2>
                <button type="button" onClick={() => setEditBatch(emptyBatch(eventoAtual.id))} className="press cut bg-brand px-3 py-2 text-[11px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-1.5"><Plus size={13} /> Novo Lote</button>
              </div>
              <div className="space-y-3 stagger-enter">
                {lotes.length === 0 ? <p className="text-[12px] text-muted">Nenhum lote cadastrado.</p> : lotes.map((l) => {
                  const vendidos = vendasPorLote.get(l.id) || 0
                  const total = Number(l.total_quantity || 0)
                  const disponivel = Math.max(0, total - vendidos)
                  const pct = total > 0 ? Math.min(100, (vendidos / total) * 100) : 0
                  return (
                    <div key={l.id} className="border border-line/60 bg-ink/20 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0"><p className="font-semibold text-bone truncate">{l.name} {!l.active && <span className="text-[10px] text-muted">(inativo)</span>}</p><p className="text-[11px] text-muted mt-0.5">Preço: <span className="text-gold font-semibold tnum">{brl(l.price)}</span> · {l.available_in_room ? 'Salinha' : 'Sem salinha'}</p></div>
                        <button type="button" onClick={() => setEditBatch({ ...l })} className="press border border-line px-2 py-1.5 text-muted hover:text-bone"><Edit2 size={13} /></button>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="border border-line/50 bg-[#060d17]/40 px-2 py-1.5"><span className="text-muted block">Disponível</span><span className="text-bone font-bold tnum text-[14px]">{numero(disponivel)}</span></div>
                        <div className="border border-line/50 bg-[#060d17]/40 px-2 py-1.5"><span className="text-muted block">Vendido</span><span className="text-brand font-bold tnum text-[14px]">{numero(vendidos)}</span></div>
                      </div>
                      <div className="mt-2 h-2 bg-[#060d17] border border-line/40"><div className="h-full bg-brand/80" style={{ width: `${pct}%` }} /></div>
                      <p className="mt-1 text-[10px] text-muted tnum">{numero(vendidos)} / {numero(total)} ({pct.toFixed(0)}%)</p>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="panel p-4 sm:p-5">
              <h2 className="mb-4 text-[14px] font-bold flex items-center gap-2"><ShoppingBag size={16} className="text-brand" /> Venda Física de Balcão</h2>
              <form onSubmit={venderIngresso} className="space-y-3">
                <Campo label="Lote da festa" required>
                  <select value={saleForm.batch_id} onChange={(e) => setSaleForm((f) => ({ ...f, batch_id: e.target.value }))} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {lotesSala.map((l) => { const disp = Math.max(0, Number(l.total_quantity || 0) - (vendasPorLote.get(l.id) || 0)); return <option key={l.id} value={l.id} disabled={disp <= 0}>{l.name} — {brl(l.price)} ({disp} disp.)</option> })}
                  </select>
                </Campo>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Nome do comprador" required><input value={saleForm.customer_name} onChange={(e) => setSaleForm((f) => ({ ...f, customer_name: e.target.value }))} className={inputCls} required /></Campo>
                  <Campo label="WhatsApp"><input value={saleForm.customer_phone} onChange={(e) => setSaleForm((f) => ({ ...f, customer_phone: e.target.value }))} className={inputCls} /></Campo>
                  <Campo label="Quantidade" required><input type="number" min="1" value={saleForm.quantity} onChange={(e) => setSaleForm((f) => ({ ...f, quantity: e.target.value }))} className={inputCls} required /></Campo>
                  <Campo label="Forma de pagamento"><select value={saleForm.payment_method} onChange={(e) => setSaleForm((f) => ({ ...f, payment_method: e.target.value }))} className={inputCls}>{PAGAMENTOS.map((p) => <option key={p} value={p}>{p}</option>)}</select></Campo>
                </div>
                <div className="border border-line/60 bg-ink/20 px-3 py-2 text-[12px] text-muted">Vendedor: <span className="text-bone font-medium">{sellerName || '—'}</span>{saleForm.batch_id && <span className="ml-2">· Total: <span className="text-gold font-semibold tnum">{brl(Number(lotes.find((l) => l.id === saleForm.batch_id)?.price || 0) * Math.max(1, parseInt(saleForm.quantity || 1, 10) || 1))}</span></span>}</div>
                <button type="submit" disabled={selling || !eventoAtual} className="press cut w-full bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">{selling ? 'Registrando...' : 'Registrar venda na salinha'}</button>
              </form>
            </section>
          </div>

          <section className="panel p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[14px] font-bold flex items-center gap-2"><Receipt size={16} className="text-brand" /> Custos da Festa</h2>
              <button type="button" onClick={() => setEditExpense(emptyExpense(eventoAtual.id))} className="press cut bg-brand px-3 py-2 text-[11px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-1.5"><Plus size={13} /> Nova Despesa</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[12px]">
                <thead><tr className="border-b border-line/70 text-muted"><th className="py-2 pr-3">Categoria</th><th className="py-2 pr-3">Descrição</th><th className="py-2 pr-3">Valor</th><th className="py-2 pr-3">Status</th><th className="py-2 text-right">Ações</th></tr></thead>
                <tbody>
                  {despesas.length === 0 ? <tr><td colSpan={5} className="py-6 text-center text-muted">Nenhuma despesa registrada.</td></tr> : despesas.map((d) => (
                    <tr key={d.id} className="border-b border-line/30 last:border-0">
                      <td className="py-2.5 pr-3 text-muted">{d.category}</td><td className="py-2.5 pr-3 text-bone">{d.description}</td><td className="py-2.5 pr-3 tnum text-rose-400 font-semibold">{brl(d.amount)}</td>
                      <td className="py-2.5 pr-3"><button type="button" onClick={() => togglePaid(d)} className={`press inline-flex items-center gap-1.5 border px-2 py-1 text-[11px] ${d.paid ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10' : 'border-gold/35 text-gold bg-gold/10'}`}>{d.paid ? <CheckCircle2 size={12} /> : <Circle size={12} />} {d.paid ? 'Pago' : 'Pendente'}</button></td>
                      <td className="py-2.5"><div className="flex justify-end gap-2"><button type="button" onClick={() => setEditExpense({ ...d })} className="press border border-line px-2 py-1.5 text-muted hover:text-bone"><Edit2 size={13} /></button><button type="button" onClick={() => removerDespesa(d)} className="press border border-danger/30 px-2 py-1.5 text-danger hover:bg-danger/10"><Trash2 size={13} /></button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {editEvento && (
        <Modal title={editEvento.id ? 'Editar evento' : 'Criar evento'} subtitle="Eventos" onClose={() => !salvando && setEditEvento(null)} wide>
          <form onSubmit={salvarEvento} className="grid gap-3 sm:grid-cols-2">
            <Campo label="Nome" required className="sm:col-span-2"><input value={editEvento.name || ''} onChange={(e) => setE('name', e.target.value)} className={inputCls} required /></Campo>
            <Campo label="Data de início" required><input type="date" value={String(editEvento.date || '').slice(0, 10)} onChange={(e) => setE('date', e.target.value)} className={inputCls} required /></Campo>
            <Campo label="Status"><select value={editEvento.status || 'PLANEJADO'} onChange={(e) => setE('status', e.target.value)} className={inputCls}>{STATUS_EVENTO.map((s) => <option key={s} value={s}>{s}</option>)}</select></Campo>
            <Campo label="Local" className="sm:col-span-2"><input value={editEvento.location || ''} onChange={(e) => setE('location', e.target.value)} className={inputCls} /></Campo>
            <Campo label="Plataforma online"><input value={editEvento.online_platform_name || ''} onChange={(e) => setE('online_platform_name', e.target.value)} className={inputCls} placeholder="Ex: Nittio" /></Campo>
            <Campo label="Faturamento online (R$)"><input type="number" min="0" step="0.01" value={editEvento.online_revenue ?? 0} onChange={(e) => setE('online_revenue', e.target.value)} className={inputCls} /></Campo>
            <Campo label="Meta de faturamento (R$)" className="sm:col-span-2"><input type="number" min="0" step="0.01" value={editEvento.target_revenue ?? 0} onChange={(e) => setE('target_revenue', e.target.value)} className={inputCls} /></Campo>
            <div className="sm:col-span-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end mt-2">
              <button type="button" onClick={() => setEditEvento(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar evento'}</button>
            </div>
          </form>
        </Modal>
      )}

      {editBatch && (
        <Modal title={editBatch.id ? 'Editar lote' : 'Novo Lote'} subtitle="Eventos" onClose={() => !salvando && setEditBatch(null)}>
          <form onSubmit={salvarBatch} className="space-y-4">
            <Campo label="Nome do lote" required><input value={editBatch.name} onChange={(e) => setB('name', e.target.value)} className={inputCls} required /></Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Preço (R$)" required><input type="number" min="0" step="0.01" value={editBatch.price ?? 0} onChange={(e) => setB('price', e.target.value)} className={inputCls} required /></Campo>
              <Campo label="Quantidade total" required><input type="number" min="0" step="1" value={editBatch.total_quantity ?? 0} onChange={(e) => setB('total_quantity', e.target.value)} className={inputCls} required /></Campo>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-bone"><input type="checkbox" checked={!!editBatch.available_in_room} onChange={(e) => setB('available_in_room', e.target.checked)} /> Disponível na Salinha</label>
            <label className="flex items-center gap-2 text-[12px] text-bone"><input type="checkbox" checked={!!editBatch.active} onChange={(e) => setB('active', e.target.checked)} /> Lote ativo</label>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setEditBatch(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar lote'}</button>
            </div>
          </form>
        </Modal>
      )}

      {editExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget && !salvando) setEditExpense(null) }}>
          <div className="w-full max-w-lg bg-[#0c1b2e] border border-white/10 rounded-2xl p-6 relative shadow-2xl my-auto">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">Eventos</p>
                <h2 className="text-[18px] font-bold">{editExpense.id ? 'Editar despesa' : 'Lançar Despesa'}</h2>
              </div>
              <button type="button" onClick={() => !salvando && setEditExpense(null)} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone" aria-label="Fechar"><X size={18} /></button>
            </div>
            <form onSubmit={salvarExpense} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Categoria"><select value={editExpense.category} onChange={(e) => setD('category', e.target.value)} className={inputCls}>{CATEGORIAS_DESPESA.map((c) => <option key={c} value={c}>{c}</option>)}</select></Campo>
                <Campo label="Valor (R$)" required><input type="number" min="0.01" step="0.01" value={editExpense.amount ?? 0} onChange={(e) => setD('amount', e.target.value)} className={inputCls} required /></Campo>
                <Campo label="Conta de Saída" required={!!editExpense.paid} className="sm:col-span-2">
                  <select value={editExpense.account_id || ''} onChange={(e) => setD('account_id', e.target.value)} className={inputCls}>
                    <option value="">Selecione a conta...</option>
                    {financeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} {a.kind ? `(${a.kind})` : ''}</option>)}
                  </select>
                </Campo>
              </div>
              <Campo label="Descrição" required><input value={editExpense.description} onChange={(e) => setD('description', e.target.value)} className={inputCls} required /></Campo>
              <label className="flex items-center gap-2 text-[12px] text-bone"><input type="checkbox" checked={!!editExpense.paid} onChange={(e) => setD('paid', e.target.checked)} /> Pago</label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setEditExpense(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar despesa'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showNittio && (
        <Modal title="Participantes Nittio" subtitle="Ingressos importados" onClose={() => setShowNittio(false)} wide>
          <div className="space-y-3">
            <div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input value={nittioSearch} onChange={(e) => setNittioSearch(e.target.value)} placeholder="Buscar por nome do comprador ou código do ingresso..." className={`${inputCls} !pl-9`} /></div>
            <div className="text-[11px] text-muted">{numero(nittioFiltrados.length)} de {numero(nittioTickets.length)} ingresso(s) · Total confirmado: <span className="text-gold font-semibold tnum">{brl(nittioTickets.filter((t) => t.status === 'CONFIRMADO').reduce((s, t) => s + Number(t.amount || 0), 0))}</span></div>
            <div className="overflow-x-auto border border-line/60">
              <table className="w-full min-w-[760px] text-left text-[12px]">
                <thead><tr className="border-b border-line/70 text-muted bg-ink/30"><th className="py-2 px-3">Código</th><th className="py-2 px-3">Comprador</th><th className="py-2 px-3">Email</th><th className="py-2 px-3">Tipo</th><th className="py-2 px-3">Valor</th><th className="py-2 px-3">Data</th><th className="py-2 px-3">Status</th></tr></thead>
                <tbody>
                  {nittioFiltrados.length === 0 ? <tr><td colSpan={7} className="py-6 text-center text-muted">Nenhum ingresso encontrado.</td></tr> : nittioFiltrados.map((t) => (
                    <tr key={t.id} className="border-b border-line/30 last:border-0">
                      <td className="py-2 px-3 font-mono text-[11px] text-bone">{t.ticket_code}</td>
                      <td className="py-2 px-3 text-bone">{t.buyer_name || '—'}</td>
                      <td className="py-2 px-3 text-muted">{t.buyer_email || '—'}</td>
                      <td className="py-2 px-3 text-muted">{t.ticket_type || '—'}</td>
                      <td className="py-2 px-3 tnum text-gold font-semibold">{brl(t.amount)}</td>
                      <td className="py-2 px-3 text-muted">{t.purchased_at ? new Date(t.purchased_at).toLocaleString('pt-BR') : '—'}</td>
                      <td className="py-2 px-3"><span className={`border px-2 py-0.5 text-[10px] font-semibold ${t.status === 'CONFIRMADO' ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10' : 'border-rose-400/35 text-rose-400 bg-rose-400/10'}`}>{t.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
