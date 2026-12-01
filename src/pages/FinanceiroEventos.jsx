import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, RefreshCw, AlertTriangle, TrendingUp, MapPin, Ticket, Store, Receipt } from 'lucide-react'
import { brl } from '../lib/format'
import { listarFestasFinanceiro } from '../lib/financeApi'

const STATUS_LABEL = {
  PLANEJADO: 'Planejado',
  VENDAS_ABERTAS: 'Vendas abertas',
  ENCERRADO: 'Encerrado',
}

function StatusBadge({ status }) {
  const st = String(status || '').toUpperCase()
  const map = {
    PLANEJADO: 'border-line bg-white/[0.03] text-muted',
    VENDAS_ABERTAS: 'border-brand/30 bg-brand/8 text-brand',
    ENCERRADO: 'border-gold/30 bg-gold/8 text-gold',
  }
  return (
    <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${map[st] || 'border-line text-muted'}`}>
      {STATUS_LABEL[st] || st || '—'}
    </span>
  )
}

function fmtDate(value) {
  if (!value) return '—'
  const s = String(value).slice(0, 10)
  const [y, m, d] = s.split('-')
  if (!y || !m || !d) return s
  return `${d}/${m}/${y}`
}

export default function FinanceiroEventos() {
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [festas, setFestas] = useState([])
  const [filtroStatus, setFiltroStatus] = useState('')

  const carregar = async () => {
    setCarregando(true)
    setErro('')
    try {
      const data = await listarFestasFinanceiro()
      setFestas(Array.isArray(data) ? data : [])
    } catch (e) {
      setErro(e?.message || 'Erro ao carregar festas.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => { carregar() }, [])

  const lista = useMemo(() => {
    return festas.filter((f) => (filtroStatus ? String(f.status).toUpperCase() === filtroStatus : true))
  }, [festas, filtroStatus])

  const totais = useMemo(() => {
    return lista.reduce((acc, f) => {
      acc.nittio += Number(f.nittio || 0)
      acc.salinha += Number(f.salinha || 0)
      acc.faturamento += Number(f.faturamento || 0)
      acc.custos += Number(f.custos || 0)
      acc.resultado += Number(f.resultado || 0)
      return acc
    }, { nittio: 0, salinha: 0, faturamento: 0, custos: 0, resultado: 0 })
  }, [lista])

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Financeiro · eventos</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <CalendarDays size={26} className="text-brand" /> Eventos
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Auditoria financeira das festas reais da Atlética. Criação e gestão de eventos ficam na Diretoria de Eventos.</p>
        </div>
        <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2" aria-label="Recarregar">
          <RefreshCw size={14} /> Atualizar
        </button>
      </header>

      {erro && (
        <div className="flex items-start gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]" role="alert">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{erro}</span>
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4">
          <div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Faturamento Nittio</p><Ticket size={14} className="text-brand/70" /></div>
          <p className="mt-1 text-[22px] font-extrabold tnum text-brand">{brl(totais.nittio)}</p>
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Faturamento Salinha</p><Store size={14} className="text-brand/70" /></div>
          <p className="mt-1 text-[22px] font-extrabold tnum text-bone">{brl(totais.salinha)}</p>
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Custos Totais</p><Receipt size={14} className="text-rose-400/80" /></div>
          <p className="mt-1 text-[22px] font-extrabold tnum text-[#ff8b96]">{brl(totais.custos)}</p>
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Resultado Líquido</p><TrendingUp size={14} className={totais.resultado >= 0 ? 'text-gold/80' : 'text-rose-400/80'} /></div>
          <p className={`mt-1 text-[22px] font-extrabold tnum ${totais.resultado >= 0 ? 'text-gold' : 'text-[#ff8b96]'}`}>{brl(totais.resultado)}</p>
        </div>
      </section>

      <div className="panel p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setFiltroStatus('')} className={`press border px-3 py-1.5 text-[11px] ${!filtroStatus ? 'border-brand/40 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>Todos</button>
          {Object.keys(STATUS_LABEL).map((s) => (
            <button key={s} type="button" onClick={() => setFiltroStatus(s)} className={`press border px-3 py-1.5 text-[11px] ${filtroStatus === s ? 'border-brand/40 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>{STATUS_LABEL[s]}</button>
          ))}
        </div>

        {carregando ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse bg-line/25" />)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-muted">
                  <th className="py-2 pr-3 font-medium">Festa</th>
                  <th className="px-3 py-2 font-medium">Data / Local</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Nittio</th>
                  <th className="px-3 py-2 font-medium">Salinha</th>
                  <th className="px-3 py-2 font-medium">Faturamento</th>
                  <th className="px-3 py-2 font-medium">Custos Totais</th>
                  <th className="py-2 pl-3 font-medium">Resultado Líquido</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((f) => {
                  const resultado = Number(f.resultado || 0)
                  return (
                    <tr key={f.id} className="border-b border-line/40 align-top hover:bg-white/[0.02]">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-bone">{f.name}</p>
                      </td>
                      <td className="px-3 py-3 text-muted">
                        <p className="whitespace-nowrap">{fmtDate(f.date)}</p>
                        <p className="mt-0.5 text-[11px] inline-flex items-center gap-1"><MapPin size={11} /> {f.location || '—'}</p>
                      </td>
                      <td className="px-3 py-3"><StatusBadge status={f.status} /></td>
                      <td className="px-3 py-3 tnum text-brand">{brl(f.nittio)}</td>
                      <td className="px-3 py-3 tnum text-bone/90">{brl(f.salinha)}</td>
                      <td className="px-3 py-3 tnum font-semibold text-bone">{brl(f.faturamento)}</td>
                      <td className="px-3 py-3 tnum text-[#ff8b96]">{brl(f.custos)}</td>
                      <td className={`py-3 pl-3 tnum font-semibold ${resultado < 0 ? 'text-[#ff8b96]' : 'text-gold'}`}>
                        <span className="inline-flex items-center gap-1"><TrendingUp size={13} /> {brl(resultado)}</span>
                      </td>
                    </tr>
                  )
                })}
                {!lista.length && (
                  <tr><td colSpan={8} className="py-10 text-center text-muted">Nenhuma festa encontrada em parties_events.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
