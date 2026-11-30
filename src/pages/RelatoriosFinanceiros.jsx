import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3, Download, Printer, Presentation, ChevronLeft, ChevronRight, X,
  TrendingUp, TrendingDown, Wallet, CalendarDays, Trophy, Landmark, Maximize, Minimize,
} from 'lucide-react'
import Brasao from '../components/Brasao'
import { useToast } from '../context/ToastContext'
import { brl, numero } from '../lib/format'
import {
  listarContas, listarSaldosContas, listarCategorias, listarEventos,
  listarLancamentos, listarResumoMensal, listarResultadoPorEvento,
} from '../lib/financeApi'
import { buscarRankingVendas } from '../lib/api'

const PERIODOS = [
  { id: 'mes', label: 'Este Mês' },
  { id: '3m', label: 'Últimos 3 Meses' },
  { id: 'ano', label: 'Este Ano' },
  { id: 'todo', label: 'Todo o Período' },
]

function isoDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function rangePeriodo(id) {
  const now = new Date()
  const end = isoDate(now)
  if (id === 'mes') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    return { inicio: isoDate(start), fim: end, label: 'Este Mês' }
  }
  if (id === '3m') {
    const start = new Date(now.getFullYear(), now.getMonth() - 2, 1)
    return { inicio: isoDate(start), fim: end, label: 'Últimos 3 Meses' }
  }
  if (id === 'ano') {
    const start = new Date(now.getFullYear(), 0, 1)
    return { inicio: isoDate(start), fim: end, label: 'Este Ano' }
  }
  return { inicio: null, fim: null, label: 'Todo o Período' }
}

function monthLabel(iso) {
  if (!iso) return '—'
  const d = new Date(typeof iso === 'string' && iso.length <= 10 ? `${iso}T00:00:00` : iso)
  return d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '')
}

function money(v) { return brl(Number(v || 0)) }

function downloadCsv(filename, rows) {
  const esc = (v) => {
    const s = String(v ?? '')
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = rows.map((r) => r.map(esc).join(';')).join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function Kpi({ label, value, tone = 'text-bone', icon: Icon }) {
  return (
    <div className="border border-line/70 bg-[#0c1b2e]/50 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">{label}</p>
        {Icon && <Icon size={14} className="text-brand/70" />}
      </div>
      <p className={`mt-1 text-[22px] font-extrabold tnum ${tone}`}>{value}</p>
    </div>
  )
}

function BarPair({ label, a, b, aLabel = 'Receitas', bLabel = 'Despesas' }) {
  const max = Math.max(Number(a || 0), Number(b || 0), 1)
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate text-muted">{label}</span>
        <span className="shrink-0 text-muted tnum">{money(a)} / {money(b)}</span>
      </div>
      <div className="space-y-1">
        <div className="h-2 bg-[#060d17] border border-line/40">
          <div className="h-full bg-emerald-400/80" style={{ width: `${(Number(a || 0) / max) * 100}%` }} />
        </div>
        <div className="h-2 bg-[#060d17] border border-line/40">
          <div className="h-full bg-rose-400/80" style={{ width: `${(Number(b || 0) / max) * 100}%` }} />
        </div>
      </div>
      <div className="mt-1 flex gap-3 text-[10px] text-muted">
        <span className="inline-flex items-center gap-1"><span className="size-2 bg-emerald-400/80" />{aLabel}</span>
        <span className="inline-flex items-center gap-1"><span className="size-2 bg-rose-400/80" />{bLabel}</span>
      </div>
    </div>
  )
}

export default function RelatoriosFinanceiros() {
  const { push } = useToast()
  const [periodo, setPeriodo] = useState('mes')
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')

  const [contas, setContas] = useState([])
  const [saldos, setSaldos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [eventos, setEventos] = useState([])
  const [lancamentos, setLancamentos] = useState([])
  const [resumoMensal, setResumoMensal] = useState([])
  const [resultadoEventos, setResultadoEventos] = useState([])
  const [ranking, setRanking] = useState([])

  const [slideOpen, setSlideOpen] = useState(false)
  const [slideIdx, setSlideIdx] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const slideContainerRef = useRef(null)

  const range = useMemo(() => rangePeriodo(periodo), [periodo])

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const { inicio, fim } = rangePeriodo(periodo)
      const filtrosLanc = { inicio: inicio || undefined, fim: fim || undefined, limit: 2000 }
      const [cs, ss, cats, evs, lcs, resumo, resEv, rk] = await Promise.all([
        listarContas(),
        listarSaldosContas(),
        listarCategorias({ activeOnly: false }),
        listarEventos({ activeOnly: false }),
        listarLancamentos(filtrosLanc),
        listarResumoMensal({}),
        listarResultadoPorEvento({}),
        buscarRankingVendas(periodo === 'todo' ? 'todo' : periodo === '3m' ? 'ano' : periodo).catch(() => []),
      ])
      setContas(cs || [])
      setSaldos(ss || [])
      setCategorias(cats || [])
      setEventos(evs || [])
      setLancamentos(lcs || [])
      setResumoMensal(resumo || [])
      setResultadoEventos(resEv || [])
      setRanking(rk || [])
    } catch (e) {
      console.error(e)
      setErro(e?.message || 'Não foi possível carregar relatórios.')
    } finally {
      setLoading(false)
    }
  }, [periodo])

  useEffect(() => { carregar() }, [carregar])

  const lancConfirmados = useMemo(
    () => (lancamentos || []).filter((l) => String(l.status || '').toUpperCase() === 'CONFIRMADO'),
    [lancamentos],
  )

  const receitas = useMemo(() => lancConfirmados.filter((l) => l.kind === 'RECEITA').reduce((s, l) => s + Number(l.amount || 0), 0), [lancConfirmados])
  const despesas = useMemo(() => lancConfirmados.filter((l) => l.kind === 'DESPESA').reduce((s, l) => s + Number(l.amount || 0), 0), [lancConfirmados])
  const resultado = receitas - despesas

  const dre = useMemo(() => {
    const byCat = new Map()
    for (const l of lancConfirmados) {
      if (l.kind !== 'RECEITA' && l.kind !== 'DESPESA') continue
      const catId = l.category_id || l.finance_categories?.id || 'sem-categoria'
      const catName = l.finance_categories?.name || categorias.find((c) => c.id === catId)?.name || 'Sem categoria'
      const cur = byCat.get(catId) || { id: catId, name: catName, kind: l.kind, total: 0 }
      cur.total += Number(l.amount || 0)
      // if mixed, keep first kind but we separate by kind below
      byCat.set(catId, cur)
    }
    const rows = Array.from(byCat.values())
    const rec = rows.filter((r) => r.kind === 'RECEITA').sort((a, b) => b.total - a.total)
    const desp = rows.filter((r) => r.kind === 'DESPESA').sort((a, b) => b.total - a.total)
    return { rec, desp }
  }, [lancConfirmados, categorias])

  const fluxoMensal = useMemo(() => {
    const { inicio, fim } = range
    let rows = [...(resumoMensal || [])]
    if (inicio) rows = rows.filter((r) => String(r.month).slice(0, 10) >= inicio.slice(0, 10))
    if (fim) rows = rows.filter((r) => String(r.month).slice(0, 10) <= `${fim.slice(0, 7)}-31`)
    rows.sort((a, b) => String(a.month).localeCompare(String(b.month)))
    let acc = 0
    return rows.map((r) => {
      acc += Number(r.resultado || 0)
      return { ...r, acumulado: acc }
    })
  }, [resumoMensal, range])

  const extratoContas = useMemo(() => {
    const byAcc = new Map()
    for (const s of saldos) {
      byAcc.set(s.account_id, {
        id: s.account_id, name: s.name, kind: s.kind,
        saldoAtual: Number(s.balance || 0),
        entradas: 0, saidas: 0,
      })
    }
    for (const l of lancConfirmados) {
      if (l.kind === 'RECEITA') {
        const acc = byAcc.get(l.account_id)
        if (acc) acc.entradas += Number(l.amount || 0)
      } else if (l.kind === 'DESPESA') {
        const acc = byAcc.get(l.account_id)
        if (acc) acc.saidas += Number(l.amount || 0)
      } else if (l.kind === 'TRANSFERENCIA') {
        const src = byAcc.get(l.account_id)
        const dst = byAcc.get(l.destination_account_id)
        if (src) src.saidas += Number(l.amount || 0)
        if (dst) dst.entradas += Number(l.amount || 0)
      }
    }
    return Array.from(byAcc.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [saldos, lancConfirmados])

  const eventosFiltrados = useMemo(() => {
    const byId = new Map((resultadoEventos || []).map((r) => [r.event_id, r]))
    return (eventos || []).map((e) => {
      const r = byId.get(e.id) || {}
      return {
        ...e,
        receitas: Number(r.receitas || 0),
        despesas: Number(r.despesas || 0),
        resultado: Number(r.resultado || 0),
      }
    }).filter((e) => e.receitas !== 0 || e.despesas !== 0 || String(e.status || '').toUpperCase() !== 'CANCELADO')
  }, [eventos, resultadoEventos])

  const exportarCsv = () => {
    const rows = [[
      'Data', 'Tipo', 'Status', 'Descrição', 'Categoria', 'Conta', 'Conta Destino', 'Evento', 'Pagamento', 'Valor', 'Contraparte', 'Documento'
    ]]
    for (const l of lancamentos) {
      rows.push([
        l.entry_date || '',
        l.kind || '',
        l.status || '',
        l.description || '',
        l.finance_categories?.name || '',
        l.finance_accounts?.name || '',
        l.destination_account?.name || '',
        l.finance_events?.name || '',
        l.payment_method || '',
        Number(l.amount || 0).toFixed(2).replace('.', ','),
        l.counterparty || '',
        l.document_number || '',
      ])
    }
    downloadCsv(`relatorio-financeiro-${periodo}-${isoDate(new Date())}.csv`, rows)
    push('CSV exportado.')
  }

  const imprimir = () => window.print()

  const slides = useMemo(() => {
    const topEventos = [...eventosFiltrados].sort((a, b) => b.resultado - a.resultado).slice(0, 5)
    const topVendedores = (ranking || []).slice(0, 5)
    return [
      { id: 'capa', title: 'Capa' },
      { id: 'resumo', title: 'Resumo Geral' },
      { id: 'dre', title: 'DRE e Gráfico' },
      { id: 'eventos', title: 'Eventos' },
      { id: 'conclusao', title: 'Vendedores e Conclusão' },
    ].map((s) => ({ ...s, topEventos, topVendedores }))
  }, [eventosFiltrados, ranking])

  const sairFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
    } catch {}
  }, [])

  const fecharSlides = useCallback(async () => {
    await sairFullscreen()
    setSlideOpen(false)
    setIsFullscreen(false)
  }, [sairFullscreen])

  useEffect(() => {
    const onFsChange = () => {
      const ativo = !!document.fullscreenElement
      setIsFullscreen(ativo)
      if (!ativo) setSlideOpen(false)
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  useEffect(() => {
    if (!slideOpen) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        fecharSlides()
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault()
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1))
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        setSlideIdx((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slideOpen, slides.length, fecharSlides])

  const abrirSlides = async () => {
    setSlideIdx(0)
    setSlideOpen(true)
    // Aguarda render do modal para solicitar fullscreen no container.
    setTimeout(async () => {
      const el = slideContainerRef.current
      if (!el || document.fullscreenElement) return
      try {
        const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen
        if (req) await req.call(el)
      } catch {
        // Navegador pode bloquear; modal continua aberto em modo normal.
      }
    }, 60)
  }

  return (
    <div className="space-y-5 print:space-y-4">
      <style>{`
        @media print {
          body { background: white !important; }
          aside, .no-print, nav.fixed { display: none !important; }
          header.sticky { display: none !important; }
          main { padding: 0 !important; max-width: 100% !important; }
          .print-surface { background: white !important; color: #111 !important; border-color: #ddd !important; box-shadow: none !important; }
          .print-surface * { color: #111 !important; border-color: #ccc !important; }
          .print-surface .text-gold, .print-surface .text-brand { color: #0c1b2e !important; }
        }
      `}</style>

      <header className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between no-print">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Financeiro · relatórios</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <BarChart3 size={26} className="text-brand" /> Relatórios
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">DRE, fluxo de caixa, eventos e extrato por conta. Período: <span className="text-bone">{range.label}</span>.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={abrirSlides} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Presentation size={14} /> Apresentar Resultados</button>
          <button type="button" onClick={exportarCsv} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><Download size={14} /> Exportar CSV</button>
          <button type="button" onClick={imprimir} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><Printer size={14} /> Imprimir / PDF</button>
        </div>
      </header>

      <div className="no-print flex flex-wrap gap-1.5">
        {PERIODOS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriodo(p.id)}
            className={`press border px-3 py-1.5 text-[11px] font-medium transition-colors ${periodo === p.id ? 'border-brand/60 bg-brand/12 text-brand' : 'border-line bg-panel/30 text-muted hover:text-bone'}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger no-print">{erro}</div>}

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 no-print">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse border border-line/50 bg-panel/30" />)}
        </div>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print-surface">
            <Kpi label="Receitas confirmadas" value={money(receitas)} tone="text-emerald-400" icon={TrendingUp} />
            <Kpi label="Despesas confirmadas" value={money(despesas)} tone="text-rose-400" icon={TrendingDown} />
            <Kpi label="Resultado líquido" value={money(resultado)} tone={resultado >= 0 ? 'text-gold' : 'text-rose-400'} icon={Wallet} />
            <Kpi label="Lançamentos" value={numero(lancConfirmados.length)} icon={BarChart3} />
          </section>

          <section className="panel p-4 sm:p-5 print-surface">
            <div className="mb-4 flex items-center gap-2">
              <BarChart3 size={16} className="text-brand" />
              <h2 className="text-[14px] font-bold">DRE Simplificado</h2>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-400">Receitas por categoria</p>
                <div className="space-y-2">
                  {dre.rec.length === 0 ? <p className="text-[12px] text-muted">Sem receitas no período.</p> : dre.rec.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-3 border-b border-line/30 pb-1.5 text-[12px]">
                      <span className="truncate text-bone/90">{r.name}</span>
                      <span className="tnum text-emerald-400 font-semibold">{money(r.total)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-rose-400">Despesas por categoria</p>
                <div className="space-y-2">
                  {dre.desp.length === 0 ? <p className="text-[12px] text-muted">Sem despesas no período.</p> : dre.desp.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-3 border-b border-line/30 pb-1.5 text-[12px]">
                      <span className="truncate text-bone/90">{r.name}</span>
                      <span className="tnum text-rose-400 font-semibold">{money(r.total)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4 border-t border-line/60 pt-3 flex items-center justify-between text-[13px] font-bold">
              <span className="text-muted">Resultado líquido</span>
              <span className={`tnum ${resultado >= 0 ? 'text-gold' : 'text-rose-400'}`}>{money(resultado)}</span>
            </div>
          </section>

          <section className="panel p-4 sm:p-5 print-surface">
            <div className="mb-4 flex items-center gap-2">
              <TrendingUp size={16} className="text-brand" />
              <h2 className="text-[14px] font-bold">Fluxo de Caixa Mensal</h2>
            </div>
            {fluxoMensal.length === 0 ? (
              <p className="text-[12px] text-muted">Sem dados mensais no período.</p>
            ) : (
              <div className="space-y-4">
                {fluxoMensal.map((m) => (
                  <BarPair key={String(m.month)} label={monthLabel(m.month)} a={m.receitas} b={m.despesas} />
                ))}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-[12px]">
                    <thead><tr className="border-b border-line/70 text-muted"><th className="py-2 pr-3">Mês</th><th className="py-2 pr-3">Entradas</th><th className="py-2 pr-3">Saídas</th><th className="py-2 pr-3">Resultado</th><th className="py-2">Saldo acumulado</th></tr></thead>
                    <tbody>
                      {fluxoMensal.map((m) => (
                        <tr key={String(m.month)} className="border-b border-line/30 last:border-0">
                          <td className="py-2 pr-3 text-bone">{monthLabel(m.month)}</td>
                          <td className="py-2 pr-3 tnum text-emerald-400">{money(m.receitas)}</td>
                          <td className="py-2 pr-3 tnum text-rose-400">{money(m.despesas)}</td>
                          <td className={`py-2 pr-3 tnum font-semibold ${Number(m.resultado) >= 0 ? 'text-gold' : 'text-rose-400'}`}>{money(m.resultado)}</td>
                          <td className={`py-2 tnum font-semibold ${Number(m.acumulado) >= 0 ? 'text-bone' : 'text-rose-400'}`}>{money(m.acumulado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="panel p-4 sm:p-5 print-surface">
            <div className="mb-4 flex items-center gap-2">
              <CalendarDays size={16} className="text-brand" />
              <h2 className="text-[14px] font-bold">Resultado por Evento</h2>
            </div>
            {eventosFiltrados.length === 0 ? <p className="text-[12px] text-muted">Sem eventos com movimentação.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[12px]">
                  <thead><tr className="border-b border-line/70 text-muted"><th className="py-2 pr-3">Evento</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Faturamento</th><th className="py-2 pr-3">Despesas</th><th className="py-2">Margem</th></tr></thead>
                  <tbody>
                    {eventosFiltrados.map((e) => (
                      <tr key={e.id} className="border-b border-line/30 last:border-0">
                        <td className="py-2 pr-3 font-medium text-bone">{e.name}</td>
                        <td className="py-2 pr-3 text-muted">{e.status || '—'}</td>
                        <td className="py-2 pr-3 tnum text-emerald-400">{money(e.receitas)}</td>
                        <td className="py-2 pr-3 tnum text-rose-400">{money(e.despesas)}</td>
                        <td className={`py-2 tnum font-semibold ${e.resultado >= 0 ? 'text-gold' : 'text-rose-400'}`}>{money(e.resultado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel p-4 sm:p-5 print-surface">
            <div className="mb-4 flex items-center gap-2">
              <Landmark size={16} className="text-brand" />
              <h2 className="text-[14px] font-bold">Extrato por Conta</h2>
            </div>
            {extratoContas.length === 0 ? <p className="text-[12px] text-muted">Sem contas financeiras.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[12px]">
                  <thead><tr className="border-b border-line/70 text-muted"><th className="py-2 pr-3">Conta</th><th className="py-2 pr-3">Tipo</th><th className="py-2 pr-3">Entradas</th><th className="py-2 pr-3">Saídas</th><th className="py-2">Saldo atual</th></tr></thead>
                  <tbody>
                    {extratoContas.map((c) => (
                      <tr key={c.id} className="border-b border-line/30 last:border-0">
                        <td className="py-2 pr-3 font-medium text-bone">{c.name}</td>
                        <td className="py-2 pr-3 text-muted">{c.kind || '—'}</td>
                        <td className="py-2 pr-3 tnum text-emerald-400">{money(c.entradas)}</td>
                        <td className="py-2 pr-3 tnum text-rose-400">{money(c.saidas)}</td>
                        <td className={`py-2 tnum font-semibold ${c.saldoAtual >= 0 ? 'text-gold' : 'text-rose-400'}`}>{money(c.saldoAtual)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {slideOpen && (
        <div ref={slideContainerRef} className="fixed inset-0 z-[120] h-screen w-screen bg-[#060d17] text-bone">
          <div className="absolute inset-0 bg-[#060d17]" />
          <div className="relative flex h-full w-full flex-col">
            <button
              type="button"
              onClick={fecharSlides}
              className="no-print absolute right-5 top-5 z-30 inline-flex items-center gap-2 border border-[#16324a] bg-[#0c1b2e] px-3 py-2 text-[11px] font-semibold text-bone/90 transition hover:border-brand/50 hover:text-brand"
              aria-label="Sair da apresentação"
              title="Sair (Esc)"
            >
              {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
              <span>Sair (Esc)</span>
            </button>

            <div className="flex h-full w-full flex-col">
              <div className="flex items-center justify-between border-b border-line/60 px-6 py-4 sm:px-10 lg:px-14">
                <div className="flex items-center gap-4">
                  <Brasao size={42} />
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-[0.32em] text-[#38b6ff]">AAAMCTN</p>
                    <p className="text-[14px] font-bold text-bone/90 sm:text-[16px]">Apresentação Financeira · {range.label}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 pr-32 sm:pr-36">
                  <span className="text-[13px] text-muted tnum">{slideIdx + 1} / {slides.length}</span>
                  <button type="button" onClick={fecharSlides} className="press grid size-10 place-items-center border border-line text-muted hover:text-bone" aria-label="Fechar apresentação"><X size={18} /></button>
                </div>
              </div>

              <div className="flex-1 overflow-auto px-6 py-8 sm:px-10 lg:px-16 xl:px-20">
                {slides[slideIdx]?.id === 'capa' && (
                  <div className="flex h-full min-h-[60vh] flex-col items-center justify-center text-center">
                    <Brasao size={180} />
                    <h2
                      className="mt-10 text-6xl md:text-7xl font-black tracking-widest text-white"
                      style={{ textShadow: '0 0 18px rgba(56,182,255,.55), 0 0 42px rgba(56,182,255,.28)' }}
                    >
                      AAAMCTN
                    </h2>
                    <p className="mt-5 text-[24px] font-semibold text-gold sm:text-[32px]">Relatório Financeiro</p>
                    <p className="mt-3 text-[16px] text-muted sm:text-[18px]">{range.label} · {new Date().toLocaleDateString('pt-BR')}</p>
                  </div>
                )}

                {slides[slideIdx]?.id === 'resumo' && (
                  <div className="mx-auto flex h-full w-full w-full flex-col justify-center">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.24em] text-[#38b6ff]">Slide 2</p>
                    <h2 className="mt-2 text-[42px] font-extrabold sm:text-[56px]">Resumo Geral</h2>
                    <div className="mt-10 grid gap-5 md:grid-cols-3">
                      <div className="border border-emerald-400/25 bg-emerald-400/5 p-6 sm:p-8"><p className="text-[12px] uppercase tracking-[0.16em] text-muted">Receitas</p><p className="mt-3 text-[40px] font-extrabold tnum text-emerald-400 sm:text-[52px]">{money(receitas)}</p></div>
                      <div className="border border-rose-400/25 bg-rose-400/5 p-6 sm:p-8"><p className="text-[12px] uppercase tracking-[0.16em] text-muted">Despesas</p><p className="mt-3 text-[40px] font-extrabold tnum text-rose-400 sm:text-[52px]">{money(despesas)}</p></div>
                      <div className="border border-gold/25 bg-gold/5 p-6 sm:p-8"><p className="text-[12px] uppercase tracking-[0.16em] text-muted">Resultado líquido</p><p className={`mt-3 text-[40px] font-extrabold tnum sm:text-[52px] ${resultado >= 0 ? 'text-gold' : 'text-rose-400'}`}>{money(resultado)}</p></div>
                    </div>
                    <div className="mt-6 grid gap-5 md:grid-cols-2 text-[16px] text-muted sm:text-[18px]">
                      <div className="border border-line/60 bg-[#0c1b2e]/40 p-5">Lançamentos confirmados: <span className="font-bold text-bone">{numero(lancConfirmados.length)}</span></div>
                      <div className="border border-line/60 bg-[#0c1b2e]/40 p-5">Período: <span className="font-bold text-bone">{range.label}</span></div>
                    </div>
                  </div>
                )}

                {slides[slideIdx]?.id === 'dre' && (
                  <div className="mx-auto flex h-full w-full w-full flex-col justify-center">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.24em] text-[#38b6ff]">Slide 3</p>
                    <h2 className="mt-2 text-[42px] font-extrabold sm:text-[56px]">DRE e Gráfico</h2>
                    <div className="mt-8 grid gap-6 xl:grid-cols-2">
                      <div className="border border-line/60 bg-[#0c1b2e]/35 p-5 sm:p-6">
                        <p className="mb-4 text-[13px] font-semibold uppercase tracking-[0.16em] text-emerald-400">Receitas por categoria</p>
                        <div className="space-y-3">{dre.rec.slice(0, 7).map((r) => <div key={r.id} className="flex justify-between gap-4 text-[15px] sm:text-[16px]"><span className="text-bone/90">{r.name}</span><span className="tnum text-emerald-400 font-semibold">{money(r.total)}</span></div>)}</div>
                      </div>
                      <div className="border border-line/60 bg-[#0c1b2e]/35 p-5 sm:p-6">
                        <p className="mb-4 text-[13px] font-semibold uppercase tracking-[0.16em] text-rose-400">Despesas por categoria</p>
                        <div className="space-y-3">{dre.desp.slice(0, 7).map((r) => <div key={r.id} className="flex justify-between gap-4 text-[15px] sm:text-[16px]"><span className="text-bone/90">{r.name}</span><span className="tnum text-rose-400 font-semibold">{money(r.total)}</span></div>)}</div>
                      </div>
                    </div>
                    <div className="mt-6 border border-line/60 bg-[#0c1b2e]/35 p-5 sm:p-6">
                      <p className="mb-4 text-[13px] font-semibold uppercase tracking-[0.16em] text-[#38b6ff]">Fluxo mensal</p>
                      <div className="space-y-4">{fluxoMensal.slice(-6).map((m) => <BarPair key={String(m.month)} label={monthLabel(m.month)} a={m.receitas} b={m.despesas} />)}</div>
                    </div>
                  </div>
                )}

                {slides[slideIdx]?.id === 'eventos' && (
                  <div className="mx-auto flex h-full w-full w-full flex-col justify-center">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.24em] text-[#38b6ff]">Slide 4</p>
                    <h2 className="mt-2 text-[42px] font-extrabold sm:text-[56px]">Resultado por Eventos</h2>
                    <div className="mt-8 overflow-hidden border border-line/60 bg-[#0c1b2e]/35">
                      <table className="w-full text-left text-[15px] sm:text-[17px]">
                        <thead><tr className="border-b border-line/60 text-muted"><th className="px-5 py-4 sm:px-6">Evento</th><th className="px-5 py-4 sm:px-6">Faturamento</th><th className="px-5 py-4 sm:px-6">Despesas</th><th className="px-5 py-4 sm:px-6">Margem</th></tr></thead>
                        <tbody>
                          {(slides[slideIdx].topEventos.length ? slides[slideIdx].topEventos : [{ id: 'none', name: 'Sem eventos no período', receitas: 0, despesas: 0, resultado: 0 }]).map((e) => (
                            <tr key={e.id} className="border-b border-line/30 last:border-0">
                              <td className="px-5 py-4 sm:px-6 font-medium text-bone">{e.name}</td>
                              <td className="px-5 py-4 sm:px-6 tnum text-emerald-400">{money(e.receitas)}</td>
                              <td className="px-5 py-4 sm:px-6 tnum text-rose-400">{money(e.despesas)}</td>
                              <td className={`px-5 py-4 sm:px-6 tnum font-semibold ${Number(e.resultado) >= 0 ? 'text-gold' : 'text-rose-400'}`}>{money(e.resultado)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {slides[slideIdx]?.id === 'conclusao' && (
                  <div className="mx-auto flex h-full w-full w-full flex-col justify-center">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.24em] text-[#38b6ff]">Slide 5</p>
                    <h2 className="mt-2 text-[42px] font-extrabold sm:text-[56px]">Vendedores e Conclusão</h2>
                    <div className="mt-8 grid gap-6 xl:grid-cols-2">
                      <div className="border border-line/60 bg-[#0c1b2e]/35 p-5 sm:p-6">
                        <p className="mb-4 text-[13px] font-semibold uppercase tracking-[0.16em] text-gold"><Trophy size={15} className="inline mr-1.5" />Top vendedores</p>
                        <div className="space-y-3">
                          {(slides[slideIdx].topVendedores.length ? slides[slideIdx].topVendedores : [{ seller_name: 'Sem dados de vendas no período', total: 0, pecas: 0 }]).map((r, i) => (
                            <div key={`${r.seller_name}-${i}`} className="flex items-center justify-between gap-4 border-b border-line/30 pb-3 text-[15px] sm:text-[17px]">
                              <span className="text-bone"><span className="text-[#38b6ff] font-bold mr-3">{i + 1}º</span>{r.seller_name}</span>
                              <span className="tnum text-gold font-semibold">{money(r.total)} <span className="text-muted text-[12px] font-normal">({numero(r.pecas)} peças)</span></span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="border border-brand/25 bg-brand/5 p-6 sm:p-8 flex flex-col justify-center">
                        <p className="text-[13px] font-semibold uppercase tracking-[0.2em] text-[#38b6ff]">Conclusão</p>
                        <p className="mt-4 text-[34px] font-extrabold text-bone sm:text-[44px]">Resultado líquido: <span className={resultado >= 0 ? 'text-gold' : 'text-rose-400'}>{money(resultado)}</span></p>
                        <p className="mt-4 text-[16px] leading-relaxed text-muted sm:text-[18px]">
                          {resultado >= 0
                            ? 'A atlética fechou o período com saldo positivo. Manter controle de despesas e fortalecer eventos/vendas ajuda a sustentar o resultado.'
                            : 'O período fechou com resultado negativo. Recomenda-se revisar despesas, reforçar arrecadação e acompanhar eventos com maior margem.'}
                        </p>
                        <p className="mt-8 text-[13px] text-muted tracking-[0.12em] uppercase">AAAMCTN · Gestão Financeira</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-line/60 px-6 py-4 sm:px-10 lg:px-14">
                <button type="button" onClick={() => setSlideIdx((i) => Math.max(0, i - 1))} disabled={slideIdx === 0} className="press inline-flex items-center gap-2 border border-line px-4 py-2.5 text-[13px] text-muted hover:text-bone disabled:opacity-35"><ChevronLeft size={16} /> Anterior</button>
                <div className="flex gap-2">{slides.map((s, i) => <button key={s.id} type="button" onClick={() => setSlideIdx(i)} className={`h-2.5 w-2.5 rounded-full ${i === slideIdx ? 'bg-[#38b6ff]' : 'bg-line'}`} aria-label={`Ir para slide ${i + 1}`} />)}</div>
                <button type="button" onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))} disabled={slideIdx === slides.length - 1} className="press inline-flex items-center gap-2 border border-line px-4 py-2.5 text-[13px] text-muted hover:text-bone disabled:opacity-35">Próximo <ChevronRight size={16} /></button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}