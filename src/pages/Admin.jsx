import { useMemo } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Boxes,
  CircleDollarSign,
  Clock,
  ReceiptText,
  TrendingUp,
} from 'lucide-react'
import VendasTable, { PagamentoBadge } from '../components/VendasTable'
import { useContagem } from '../hooks/useContagem'
import { useDados } from '../context/DataContext'
import { calcularMetricas, serieUltimosDias, variantesComEstoqueBaixo } from '../lib/api'
import { brl, diaSemana, numero } from '../lib/format'

function formatarMoedaAnimada(valor) {
  return brl(Math.round(valor))
}

function CardMetrica({ rotulo, valor, animado, formato = 'moeda', Icon, tom = 'brand', detalhe }) {
  const estilos = {
    brand: { icon: 'text-brand', borda: 'border-brand/25', bg: 'bg-brand/8' },
    gold: { icon: 'text-gold', borda: 'border-gold/25', bg: 'bg-gold/8' },
    bone: { icon: 'text-bone', borda: 'border-line', bg: 'bg-white/[0.03]' },
  }
  const e = estilos[tom] ?? estilos.brand
  const exibido =
    formato === 'moeda' ? formatarMoedaAnimada(animado) : numero(Math.round(animado))

  return (
    <article className="panel flex flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-medium text-muted">{rotulo}</p>
        <span className={`grid size-8 shrink-0 place-items-center border ${e.borda} ${e.bg}`}>
          <Icon size={15} className={e.icon} strokeWidth={1.8} />
        </span>
      </div>
      <p className={`mt-3 text-[28px] font-extrabold leading-none tracking-tight tnum ${tom === 'gold' ? 'text-gold' : 'text-bone'}`}>
        {exibido}
      </p>
      <p className="mt-2 text-[11px] leading-snug text-muted">{detalhe}</p>
    </article>
  )
}

function GraficoSemana({ serie }) {
  const maximo = Math.max(1, ...serie.map((p) => p.total))
  return (
    <div className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-bold">
            <TrendingUp size={15} className="text-brand" strokeWidth={1.8} />
            Movimento dos últimos 7 dias
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Faturamento diário registrado no PDV.</p>
        </div>
        <span className="shrink-0 text-[10.5px] text-muted">
          {brl(serie.reduce((s, p) => s + p.total, 0))} na semana
        </span>
      </div>

      <div className="mt-5 flex h-[148px] items-end gap-2 sm:gap-3">
        {serie.map((ponto, i) => {
          const altura = ponto.total > 0 ? Math.max(8, (ponto.total / maximo) * 100) : 3
          const hoje = i === serie.length - 1
          return (
            <div key={ponto.data.toISOString()} className="flex min-w-0 flex-1 flex-col items-center gap-2">
              <span className="text-[9.5px] text-muted tnum">
                {ponto.total > 0 ? brl(ponto.total).replace('R$', '').trim() : ''}
              </span>
              <div className="flex h-[108px] w-full items-end justify-center">
                <div
                  className={`anim-bar w-full max-w-[34px] ${
                    hoje
                      ? 'bg-brand'
                      : ponto.total > 0
                        ? 'bg-brand/35'
                        : 'bg-line/50'
                  }`}
                  style={{ height: `${altura}%`, animationDelay: `${i * 45}ms` }}
                  title={`${diaSemana(ponto.data)}: ${brl(ponto.total)} em ${ponto.vendas} venda(s)`}
                />
              </div>
              <span className={`text-[10px] ${hoje ? 'font-semibold text-brand' : 'text-muted'}`}>
                {diaSemana(ponto.data)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AlertaEstoque({ alertas }) {
  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-bold">
            <AlertTriangle size={15} className="text-danger" strokeWidth={1.8} />
            Alerta de estoque
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Produtos com menos de 5 peças disponíveis.</p>
        </div>
        <span
          className={`shrink-0 border px-2 py-0.5 text-[10.5px] font-semibold ${
            alertas.length
              ? 'border-danger/35 bg-danger/10 text-[#ff8b96]'
              : 'border-brand/30 bg-brand/8 text-brand'
          }`}
        >
          {alertas.length ? `${alertas.length} alerta${alertas.length > 1 ? 's' : ''}` : 'Em dia'}
        </span>
      </div>

      {alertas.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="text-[12.5px] font-medium text-bone">Nenhum tamanho crítico</p>
          <p className="mt-1 text-[11px] text-muted">O estoque está acima do limite de alerta.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line/60 text-[10.5px] text-muted">
                <th className="py-2.5 pl-4 pr-3 font-medium sm:pl-5">Produto</th>
                <th className="px-3 py-2.5 font-medium">Tam.</th>
                <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Estoque</th>
              </tr>
            </thead>
            <tbody>
              {alertas.map((item) => (
                <tr
                  key={item.variantId}
                  className="border-b border-line/35 last:border-0 hover:bg-danger/[0.035]"
                >
                  <td className="py-2.5 pl-4 pr-3 sm:pl-5">
                    <p className="text-[12px] font-medium leading-tight">{item.productNome}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{item.categoria}</p>
                  </td>
                  <td className="px-3 py-2.5 text-[11.5px] text-muted">{item.tamanho}</td>
                  <td className="py-2.5 pl-3 pr-4 text-right sm:pr-5">
                    <span
                      className={`inline-flex min-w-[54px] justify-center border px-2 py-0.5 text-[10.5px] font-bold tnum ${
                        item.estoque === 0
                          ? 'border-danger/45 bg-danger/12 text-[#ff8b96]'
                          : 'border-danger/30 bg-danger/8 text-[#ff9aa4]'
                      }`}
                    >
                      {item.estoque === 0 ? 'Zerado' : `${item.estoque} un.`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function Admin() {
  const { produtos, vendas, carregando } = useDados()

  const metricas = useMemo(() => calcularMetricas(vendas, produtos), [vendas, produtos])
  const serie = useMemo(() => serieUltimosDias(vendas, 7), [vendas])
  const alertas = useMemo(() => variantesComEstoqueBaixo(produtos, 5), [produtos])

  const totalAnim = useContagem(metricas.total)
  const vendasAnim = useContagem(metricas.vendas)
  const pecasAnim = useContagem(metricas.pecas)
  const liquidoAnim = useContagem(metricas.liquido)

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* BANNER TESTE DOS AGENTES */}
      <div className="bg-yellow-400 text-slate-950 font-black p-4 text-center rounded-xl shadow-2xl border-2 border-yellow-500 text-sm tracking-wide">
        🍳 RECEITA TESTE DOS AGENTES: 1x Xícara de IA + 2x Colheres de Groq. Deploy realizado com sucesso!
      </div>

      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
            Presidência · visão geral
          </p>
          <h1 className="mt-1 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            Painel master
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">
            Faturamento, estoque crítico e as últimas vendas da atlética.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted">
          <Clock size={13} className="text-brand/70" />
          Atualiza automaticamente com novas vendas
        </div>
      </header>

      <section
        aria-label="Métricas"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <CardMetrica
          rotulo="Total faturado"
          valor={metricas.total}
          animado={totalAnim}
          formato="moeda"
          Icon={CircleDollarSign}
          tom="brand"
          detalhe="Soma de todas as vendas registradas"
        />
        <CardMetrica
          rotulo="Vendas realizadas"
          valor={metricas.vendas}
          animado={vendasAnim}
          formato="numero"
          Icon={ReceiptText}
          tom="bone"
          detalhe="Registros confirmados no PDV"
        />
        <CardMetrica
          rotulo="Peças vendidas"
          valor={metricas.pecas}
          animado={pecasAnim}
          formato="numero"
          Icon={Boxes}
          tom="bone"
          detalhe="Unidades que saíram do estoque"
        />
        <CardMetrica
          rotulo="Saldo líquido"
          valor={metricas.liquido}
          animado={liquidoAnim}
          formato="moeda"
          Icon={Banknote}
          tom="gold"
          detalhe={`Receita menos custo estimado (${brl(metricas.custo)})`}
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <GraficoSemana serie={serie} />
        <AlertaEstoque alertas={alertas} />
      </section>

      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3.5 sm:px-5">
          <div>
            <p className="flex items-center gap-2 text-[13px] font-bold">
              <ReceiptText size={15} className="text-brand" strokeWidth={1.8} />
              Vendas recentes
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              Quem vendeu, como pagou e quando entrou no caixa.
            </p>
          </div>
          <span className="hidden items-center gap-1 text-[11px] text-muted sm:inline-flex">
            Últimos registros <ArrowRight size={12} />
          </span>
        </div>
        {carregando && !vendas.length ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse bg-line/25" />
            ))}
          </div>
        ) : (
          <VendasTable vendas={vendas} limite={10} />
        )}
      </section>
    </div>
  )
}
