import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calculator, Plus, Trash2, ArrowLeft, TrendingUp, Target, Ticket, DollarSign } from 'lucide-react'
import { brl, numero } from '../lib/format'

const inputCls = 'field !pl-3 py-2 text-[13px]'

function Campo({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-muted">{label}</span>
      {children}
    </label>
  )
}

export default function SimuladorBreakEven() {
  const [custos, setCustos] = useState({ bebidas: 0, som: 0, local: 0, seguranca: 0, limpeza: 0, outros: 0 })
  const [lotes, setLotes] = useState([
    { id: 1, nome: 'Promo', preco: 30, qtd: 50 },
    { id: 2, nome: '1º Lote', preco: 40, qtd: 100 },
    { id: 3, nome: '2º Lote', preco: 50, qtd: 100 },
    { id: 4, nome: 'Porta', preco: 60, qtd: 50 },
  ])
  const nextId = useRef(5)

  const custoTotal = Object.values(custos).reduce((s, v) => s + (Number(v) || 0), 0)
  const capacidade = lotes.reduce((s, l) => s + Math.max(0, Number(l.qtd) || 0), 0)
  const faturamentoMax = lotes.reduce((s, l) => s + Math.max(0, Number(l.qtd) || 0) * Math.max(0, Number(l.preco) || 0), 0)

  const breakEven = useMemo(() => {
    let restante = custoTotal
    let ingressos = 0
    let loteIndex = -1
    let atingiu = custoTotal <= 0
    for (let i = 0; i < lotes.length; i++) {
      const qtd = Math.max(0, Number(lotes[i].qtd) || 0)
      const preco = Math.max(0, Number(lotes[i].preco) || 0)
      if (atingiu) break
      if (preco <= 0 || qtd <= 0) { ingressos += qtd; continue }
      const receitaLote = qtd * preco
      if (receitaLote >= restante) {
        ingressos += Math.ceil(restante / preco)
        loteIndex = i
        atingiu = true
        restante = 0
      } else {
        restante -= receitaLote
        ingressos += qtd
      }
    }
    return { atingiu, ingressos: atingiu ? ingressos : null, loteIndex, restante }
  }, [lotes, custoTotal])

  const receitaParaQtd = (targetQtd) => {
    let faltam = Math.max(0, Math.min(targetQtd, capacidade))
    let receita = 0
    for (const l of lotes) {
      if (faltam <= 0) break
      const qtd = Math.max(0, Number(l.qtd) || 0)
      const preco = Math.max(0, Number(l.preco) || 0)
      const take = Math.min(qtd, faltam)
      receita += take * preco
      faltam -= take
    }
    return receita
  }

  const qtd50 = Math.round(capacidade * 0.5)
  const receita50 = receitaParaQtd(qtd50)
  const receitaBE = breakEven.ingressos != null ? receitaParaQtd(breakEven.ingressos) : 0
  const cenarios = [
    { label: 'Prejuízo 50%', qtd: qtd50, receita: receita50, lucro: receita50 - custoTotal },
    { label: 'Empate', qtd: breakEven.ingressos ?? 0, receita: receitaBE, lucro: receitaBE - custoTotal },
    { label: 'Lucro 100%', qtd: capacidade, receita: faturamentoMax, lucro: faturamentoMax - custoTotal },
  ]

  const progresso = capacidade > 0 && breakEven.ingressos != null ? Math.min(100, (breakEven.ingressos / capacidade) * 100) : (breakEven.atingiu ? 0 : 100)
  const setCusto = (k, v) => setCustos((p) => ({ ...p, [k]: v }))
  const setLote = (id, k, v) => setLotes((p) => p.map((l) => l.id === id ? { ...l, [k]: v } : l))
  const addLote = () => setLotes((p) => [...p, { id: nextId.current++, nome: `Lote ${p.length + 1}`, preco: 0, qtd: 0 }])
  const removeLote = (id) => setLotes((p) => p.filter((l) => l.id !== id))

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Link to="/admin/d/eventos" className="press inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-brand">
          <ArrowLeft size={14} /> Voltar para Eventos
        </Link>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · eventos</p>
        <h1 className="flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[36px]">
          <Calculator size={28} className="text-brand" /> Simulador de Break-even &amp; Lotes
        </h1>
        <p className="text-[13px] text-muted">Planejamento financeiro e ponto de equilíbrio para festas da AAAMCTN</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-12 xl:gap-8">
        <div className="xl:col-span-7 space-y-6">
          <section className="panel p-5 sm:p-6">
            <div className="flex items-center gap-2 mb-4">
              <DollarSign size={16} className="text-brand" />
              <h2 className="text-[14px] font-bold uppercase tracking-[0.08em]">1. Custos Estimados</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                ['bebidas', 'Bebidas/Open Bar'],
                ['som', 'DJ/Som'],
                ['local', 'Local'],
                ['seguranca', 'Segurança'],
                ['limpeza', 'Limpeza'],
                ['outros', 'Outros'],
              ].map(([k, label]) => (
                <Campo key={k} label={`${label} (R$)`}>
                  <input type="number" min="0" step="0.01" value={custos[k]} onChange={(e) => setCusto(k, e.target.value)} className={inputCls} />
                </Campo>
              ))}
            </div>
            <div className="mt-4 border border-brand/30 bg-brand/5 px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted">Custo Total Estimado</p>
                <p className="text-[12px] text-muted mt-0.5">Soma de todos os custos fixos da festa</p>
              </div>
              <p className="text-[26px] font-extrabold tnum text-rose-400">{brl(custoTotal)}</p>
            </div>
          </section>

          <section className="panel p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
              <div className="flex items-center gap-2">
                <Ticket size={16} className="text-brand" />
                <h2 className="text-[14px] font-bold uppercase tracking-[0.08em]">2. Escadinha de Lotes</h2>
              </div>
              <button type="button" onClick={addLote} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1.5 self-start">
                <Plus size={13} /> Adicionar lote
              </button>
            </div>
            <div className="space-y-3">
              {lotes.map((l, idx) => (
                <div key={l.id} className="grid gap-3 sm:grid-cols-[1fr_140px_140px_44px] items-end border border-line/60 bg-ink/20 p-3">
                  <Campo label={`Lote ${idx + 1} · Nome`}>
                    <input value={l.nome} onChange={(e) => setLote(l.id, 'nome', e.target.value)} className={inputCls} placeholder="Ex: 1º Lote" />
                  </Campo>
                  <Campo label="Preço (R$)">
                    <input type="number" min="0" step="0.01" value={l.preco} onChange={(e) => setLote(l.id, 'preco', e.target.value)} className={inputCls} />
                  </Campo>
                  <Campo label="Quantidade">
                    <input type="number" min="0" step="1" value={l.qtd} onChange={(e) => setLote(l.id, 'qtd', e.target.value)} className={inputCls} />
                  </Campo>
                  <button type="button" onClick={() => removeLote(l.id)} className="press h-[40px] border border-danger/30 text-danger hover:bg-danger/10 grid place-items-center" aria-label={`Remover ${l.nome || 'lote'}`} title="Remover lote">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="border border-line/60 bg-[#060d17]/40 px-4 py-3">
                <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted">Capacidade Total</p>
                <p className="text-[22px] font-extrabold tnum text-bone">{numero(capacidade)} <span className="text-[12px] font-medium text-muted">pessoas</span></p>
              </div>
              <div className="border border-line/60 bg-[#060d17]/40 px-4 py-3">
                <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted">Receita por Lote (seq.)</p>
                <p className="text-[13px] text-muted mt-1">Calculada em ordem sequencial no painel de resultados.</p>
              </div>
            </div>
          </section>
        </div>

        <div className="xl:col-span-5">
          <aside className="xl:sticky xl:top-6 space-y-4">
            <section className="panel p-5 sm:p-6 border-brand/25">
              <div className="flex items-center gap-2 mb-4">
                <Target size={16} className="text-brand" />
                <h2 className="text-[14px] font-bold uppercase tracking-[0.08em]">Painel de Resultados</h2>
              </div>

              <div className={`border px-4 py-4 ${breakEven.atingiu ? 'border-emerald-400/35 bg-emerald-400/10' : 'border-danger/35 bg-danger/10'}`}>
                <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Ponto de Equilíbrio</p>
                <p className={`text-[34px] leading-none mt-1 font-extrabold tnum transition-colors duration-150 ${breakEven.atingiu ? 'text-emerald-400' : 'text-danger'}`}>
                  {breakEven.ingressos != null ? numero(breakEven.ingressos) : '—'}
                </p>
                <p className="text-[12px] text-muted mt-1">ingressos para cobrir 100% dos custos</p>
                <p className="text-[12px] mt-2 text-bone">
                  {breakEven.atingiu
                    ? <>Momento da virada: <span className="text-brand font-semibold">{breakEven.loteIndex >= 0 ? lotes[breakEven.loteIndex]?.nome : 'Início'}</span></>
                    : <>Mesmo no sold out faltam <span className="text-danger font-semibold">{brl(breakEven.restante)}</span></>}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="border border-line/60 bg-ink/20 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-[0.1em] text-muted">Faturamento Sold Out 100%</p>
                  <p className="text-[20px] font-extrabold tnum text-gold mt-1">{brl(faturamentoMax)}</p>
                </div>
                <div className="border border-line/60 bg-ink/20 px-3 py-3">
                  <p className="text-[10px] uppercase tracking-[0.1em] text-muted">Lucro Sold Out</p>
                  <p className={`text-[20px] font-extrabold tnum mt-1 ${faturamentoMax - custoTotal >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{brl(faturamentoMax - custoTotal)}</p>
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex justify-between text-[10px] text-muted">
                  <span>0</span>
                  <span>{breakEven.atingiu ? `Break-even: ${numero(breakEven.ingressos)} (${progresso.toFixed(0)}%)` : 'Break-even não atingido'}</span>
                  <span>{numero(capacidade)}</span>
                </div>
                <div className="h-4 bg-[#060d17] border border-line/60 relative overflow-hidden">
                  <div className={`absolute inset-y-0 left-0 origin-left ${breakEven.atingiu ? 'bg-emerald-400/80' : 'bg-danger/70'}`} style={{ width: '100%', transform: `scaleX(${progresso / 100})`, transition: 'transform 180ms cubic-bezier(0.23, 1, 0.32, 1)' }} />
                </div>
              </div>

              <div className="mt-5">
                <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted mb-2 flex items-center gap-1.5"><TrendingUp size={12} /> Tabela de Cenários de Lucro</p>
                <div className="overflow-x-auto border border-line/60">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-line/70 text-muted bg-ink/30">
                        <th className="py-2.5 px-3">Cenário</th>
                        <th className="py-2.5 px-3">Ingressos</th>
                        <th className="py-2.5 px-3">Receita</th>
                        <th className="py-2.5 px-3">Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cenarios.map((c) => (
                        <tr key={c.label} className="border-b border-line/30 last:border-0">
                          <td className="py-2.5 px-3 text-bone font-medium">{c.label}</td>
                          <td className="py-2.5 px-3 tnum text-muted">{numero(c.qtd)}</td>
                          <td className="py-2.5 px-3 tnum text-muted">{brl(c.receita)}</td>
                          <td className={`py-2.5 px-3 tnum font-semibold transition-colors duration-150 ${c.lucro >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {c.lucro >= 0 ? '+' : '-'}{brl(Math.abs(c.lucro))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  )
}
