import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, AlertTriangle, CalendarClock, TrendingUp, Wallet } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { brl } from '../../lib/format'
import {
  listarSaldosContas,
  listarCategorias,
  listarEventos,
  listarLancamentos,
  listarUpcoming,
  listarResumoMensal,
  listarTotaisPorCategoria,
  listarResultadoPorEvento,
  criarLancamento,
  confirmarLancamento,
  cancelarLancamento,
} from '../../lib/financeApi'
import SaldoCards from './SaldoCards'
import FiltrosFinanceiros from './FiltrosFinanceiros'
import LancamentoForm from './LancamentoForm'
import LancamentosTable from './LancamentosTable'
import StatusBadge from './StatusBadge'

const hojeISO = () => new Date().toISOString().slice(0, 10)
const mesAtual = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
const inicioMes = () => mesAtual()
const fimMes = () => {
  const d = new Date()
  const fim = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return fim.toISOString().slice(0, 10)
}

const FILTROS_INICIAIS = {
  inicio: inicioMes(),
  fim: fimMes(),
  status: '',
  kind: '',
  categoryId: '',
  accountId: '',
  eventId: '',
  busca: '',
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('pt-BR')
}

function SecaoTitulo({ icon: Icon, title, detail, action }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
      <div>
        <p className="flex items-center gap-2 text-[13px] font-bold">
          {Icon && <Icon size={15} className="text-brand" strokeWidth={1.8} />}
          {title}
        </p>
        {detail && <p className="mt-0.5 text-[11px] text-muted">{detail}</p>}
      </div>
      {action}
    </div>
  )
}

export default function FinanceiroDashboard() {
  const { push } = useToast()
  const [carregando, setCarregando] = useState(true)
  const [carregado, setCarregado] = useState(false)
  const [erro, setErro] = useState('')
  const [saldos, setSaldos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [eventos, setEventos] = useState([])
  const [lancamentos, setLancamentos] = useState([])
  const [upcoming, setUpcoming] = useState([])
  const [resumoMensal, setResumoMensal] = useState([])
  const [totaisCategoria, setTotaisCategoria] = useState([])
  const [resultadosEvento, setResultadosEvento] = useState([])
  const [filtros, setFiltros] = useState(FILTROS_INICIAIS)
  const [mostrarForm, setMostrarForm] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [confirmandoId, setConfirmandoId] = useState(null)
  const [cancelandoId, setCancelandoId] = useState(null)

  const resumoMesAtual = useMemo(() => {
    const mes = mesAtual()
    return resumoMensal.find((r) => r.month === mes) || {
      month: mes,
      receitas: 0,
      despesas: 0,
      resultado: 0,
      receitas_previstas: 0,
      despesas_previstas: 0,
    }
  }, [resumoMensal])

  const previstosTotal = useMemo(
    () => lancamentos.filter((l) => l.status === 'PREVISTO').reduce((s, l) => s + Number(l.amount || 0), 0),
    [lancamentos],
  )

  const vencidos = useMemo(() => {
    const hoje = hojeISO()
    return upcoming.filter((u) => u.due_date && u.due_date < hoje)
  }, [upcoming])

  const carregar = useCallback(async (f = filtros) => {
    setCarregando(true)
    setErro('')
    try {
      const [saldosRes, catsRes, eventosRes, lRes, upRes, resumoRes, catTotaisRes, evRes] = await Promise.all([
        listarSaldosContas(),
        listarCategorias({ activeOnly: false }),
        listarEventos({ activeOnly: false }),
        listarLancamentos(f),
        listarUpcoming({ limit: 50 }),
        listarResumoMensal({ inicio: `${new Date().getFullYear()}-01-01` }),
        listarTotaisPorCategoria({ month: mesAtual() }),
        listarResultadoPorEvento(),
      ])
      setSaldos(saldosRes)
      setCategorias(catsRes)
      setEventos(eventosRes)
      setLancamentos(lRes)
      setUpcoming(upRes)
      setResumoMensal(resumoRes)
      setTotaisCategoria(catTotaisRes)
      setResultadosEvento(evRes)
    } catch (e) {
      console.error(e)
      setErro(e.message || 'Erro ao carregar o financeiro.')
    } finally {
      setCarregando(false)
      setCarregado(true)
    }
  }, [filtros])

  useEffect(() => {
    carregar(filtros)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onFinanceUpdated = () => { carregar(filtros) }
    window.addEventListener('finance:updated', onFinanceUpdated)
    return () => window.removeEventListener('finance:updated', onFinanceUpdated)
  }, [carregar, filtros])

  const aplicarFiltros = async (novos) => {
    setFiltros(novos)
    await carregar(novos)
  }

  const limparFiltros = async () => {
    setFiltros(FILTROS_INICIAIS)
    await carregar(FILTROS_INICIAIS)
  }

  const aoSalvar = async (payload) => {
    setSalvando(true)
    try {
      await criarLancamento(payload)
      push('Lançamento registrado.')
      setMostrarForm(false)
      await carregar(filtros)
    } finally {
      setSalvando(false)
    }
  }

  const aoConfirmar = async (id) => {
    setConfirmandoId(id)
    try {
      await confirmarLancamento(id)
      push('Lançamento confirmado.')
      await carregar(filtros)
    } catch (e) {
      console.error(e)
      push(e.message || 'Erro ao confirmar lançamento.', 'erro')
    } finally {
      setConfirmandoId(null)
    }
  }

  const aoCancelar = async (id, motivo) => {
    setCancelandoId(id)
    try {
      await cancelarLancamento(id, motivo)
      push('Lançamento cancelado.')
      await carregar(filtros)
    } catch (e) {
      console.error(e)
      push(e.message || 'Erro ao cancelar lançamento.', 'erro')
    } finally {
      setCancelandoId(null)
    }
  }

  const contasAtivas = useMemo(() => saldos.filter((c) => c.active !== false), [saldos])
  const categoriasAtivas = useMemo(() => categorias.filter((c) => c.active !== false), [categorias])

  // Skeleton apenas na primeira carga: refiltros mantêm os dados já carregados na tela.
  const esqueleto = carregando && !carregado

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · financeiro</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Wallet size={26} className="text-brand" /> Financeiro
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Caixa, lançamentos, contas e resultado. Acesso restrito à presidência e financeiro.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => carregar(filtros)}
            className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone"
            aria-label="Recarregar"
          >
            <RefreshCw size={14} />
          </button>
          <button
            type="button"
            onClick={() => setMostrarForm((v) => !v)}
            className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]"
          >
            <span className="inline-flex items-center gap-2"><Plus size={14} /> Novo lançamento</span>
          </button>
        </div>
      </header>

      {erro && (
        <div className="flex items-start gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]" role="alert">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {esqueleto ? <SkeletonSaldos /> : <SaldoCards saldos={saldos} resumoMes={resumoMesAtual} />}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {esqueleto ? (
          <>
            <CardEsqueleto />
            <CardEsqueleto />
            <CardEsqueleto />
          </>
        ) : (
          <>
            <div className="panel p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Lançamentos previstos (filtro atual)</p>
              <p className="mt-2 text-[24px] font-extrabold tnum text-gold">{brl(previstosTotal)}</p>
              <p className="mt-1 text-[11px] text-muted">
                {lancamentos.filter((l) => l.status === 'PREVISTO').length} lançamento(s) previsto(s)
              </p>
            </div>
            <div className="panel p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Contas vencidas</p>
              <p className={`mt-2 text-[24px] font-extrabold tnum ${vencidos.length ? 'text-[#ff8b96]' : 'text-bone'}`}>
                {vencidos.length}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                {vencidos.length ? `${brl(vencidos.reduce((s, v) => s + Number(v.amount || 0), 0))} em atraso` : 'Nenhuma conta vencida'}
              </p>
            </div>
            <div className="panel p-4 sm:p-5">
              <p className="text-[11px] font-medium text-muted">Previsão do mês</p>
              <p className="mt-2 text-[24px] font-extrabold tnum text-bone">
                {brl(Number(resumoMesAtual.receitas_previstas || 0) - Number(resumoMesAtual.despesas_previstas || 0))}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                +{brl(resumoMesAtual.receitas_previstas)} / -{brl(resumoMesAtual.despesas_previstas)}
              </p>
            </div>
          </>
        )}
      </section>

      {mostrarForm && (
        <LancamentoForm
          contas={contasAtivas}
          categorias={categoriasAtivas}
          eventos={eventos}
          onSalvar={aoSalvar}
          onCancelar={() => setMostrarForm(false)}
          salvando={salvando}
        />
      )}

      <FiltrosFinanceiros
        filtros={filtros}
        onChange={aplicarFiltros}
        onLimpar={limparFiltros}
        categorias={categoriasAtivas}
        contas={contasAtivas}
        eventos={eventos}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel overflow-hidden">
          <SecaoTitulo
            icon={ReceiptTextIcon}
            title="Lançamentos"
            detail="Confirme previstos, cancele com motivo e acompanhe o caixa."
            action={<span className="text-[11px] text-muted">{lancamentos.length} registro(s)</span>}
          />
          <LancamentosTable
            lancamentos={lancamentos}
            carregando={carregando}
            onConfirmar={aoConfirmar}
            onCancelar={aoCancelar}
            confirmandoId={confirmandoId}
            cancelandoId={cancelandoId}
          />
        </section>

        <div className="space-y-5">
          <section className="panel overflow-hidden">
            <SecaoTitulo
              icon={CalendarClock}
              title="Contas vencidas / a vencer"
              detail="Previstos com vencimento."
            />
            {esqueleto ? (
              <LinhasEsqueleto n={4} />
            ) : (
            <div className="divide-y divide-line/40">
              {upcoming.slice(0, 8).map((u) => {
                const vencido = u.due_date < hojeISO()
                return (
                  <div key={u.id} className="px-4 py-3 sm:px-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium">{u.description}</p>
                        <p className="mt-0.5 text-[10.5px] text-muted">
                          {u.category_name || u.kind} · {formatDate(u.due_date)}
                          {vencido && <span className="text-[#ff8b96]"> · vencido</span>}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={`text-[12px] font-bold tnum ${u.kind === 'DESPESA' ? 'text-[#ff8b96]' : 'text-brand'}`}>
                          {u.kind === 'DESPESA' ? '- ' : ''}{brl(u.amount)}
                        </p>
                        <StatusBadge status={u.status} className="mt-1" />
                      </div>
                    </div>
                  </div>
                )
              })}
              {!upcoming.length && (
                <p className="px-5 py-8 text-center text-[12px] text-muted">Nenhum lançamento previsto com vencimento.</p>
              )}
            </div>
            )}
          </section>

          <section className="panel overflow-hidden">
            <SecaoTitulo icon={TrendingUp} title="Resultado por evento" detail="Receitas e despesas confirmadas." />
            {esqueleto ? (
              <LinhasEsqueleto n={3} />
            ) : (
            <div className="divide-y divide-line/40">
              {resultadosEvento.slice(0, 6).map((ev) => (
                <div key={ev.event_id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium">{ev.name}</p>
                    <p className="text-[10.5px] text-muted">{ev.status}</p>
                  </div>
                  <p className={`shrink-0 text-[12px] font-bold tnum ${Number(ev.resultado) < 0 ? 'text-[#ff8b96]' : 'text-gold'}`}>
                    {brl(ev.resultado)}
                  </p>
                </div>
              ))}
              {!resultadosEvento.length && (
                <p className="px-5 py-8 text-center text-[12px] text-muted">Nenhum evento com movimentação.</p>
              )}
            </div>
            )}
          </section>

          <section className="panel overflow-hidden">
            <SecaoTitulo icon={Wallet} title="Totais por categoria" detail={`Competência ${formatDate(mesAtual())}`} />
            {esqueleto ? (
              <LinhasEsqueleto n={4} />
            ) : (
            <div className="divide-y divide-line/40">
              {totaisCategoria.slice(0, 8).map((c) => (
                <div key={`${c.category_id}-${c.month}`} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium">{c.category_name}</p>
                    <p className="text-[10.5px] text-muted">{c.kind}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-[12px] font-bold tnum ${c.kind === 'DESPESA' ? 'text-[#ff8b96]' : 'text-brand'}`}>
                      {brl(c.confirmado)}
                    </p>
                    {Number(c.previsto) > 0 && (
                      <p className="text-[10px] text-muted tnum">prev. {brl(c.previsto)}</p>
                    )}
                  </div>
                </div>
              ))}
              {!totaisCategoria.length && (
                <p className="px-5 py-8 text-center text-[12px] text-muted">Sem totais no mês atual.</p>
              )}
            </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function ReceiptTextIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
      <path d="M14 8H8" /><path d="M16 12H8" /><path d="M13 16H8" />
    </svg>
  )
}

/* Skeletons de carregamento: mesmo layout dos cards reais, sem exibir R$0,00. */
function CardEsqueleto() {
  return (
    <div className="panel p-4 sm:p-5" aria-hidden="true">
      <div className="h-3 w-28 animate-pulse bg-line/25" />
      <div className="mt-3 h-7 w-24 animate-pulse bg-line/25" />
      <div className="mt-2 h-3 w-36 animate-pulse bg-line/25" />
    </div>
  )
}

function LinhasEsqueleto({ n = 4 }) {
  return (
    <div className="p-4 sm:p-5" aria-hidden="true">
      <div className="space-y-2.5">
        {Array.from({ length: n }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse bg-line/25" />
        ))}
      </div>
    </div>
  )
}

function SkeletonSaldos() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <CardEsqueleto key={i} />
        ))}
      </div>
      <section className="panel p-4 sm:p-5" aria-hidden="true">
        <div className="mb-3 h-4 w-40 animate-pulse bg-line/25" />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse border border-line/70 bg-ink/25" />
          ))}
        </div>
      </section>
    </div>
  )
}
