import { useMemo, useState } from 'react'
import { Search, Package, History, Filter, AlertTriangle, RefreshCw } from 'lucide-react'
import ProductCard from '../components/ProductCard'
import { useDados } from '../context/DataContext'
import { CATEGORIAS } from '../lib/demoData'
import { brl } from '../lib/format'

function Estado({ titulo, texto, onAcao, rotuloAcao }) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <span className="hatch grid size-12 place-items-center border border-line">
        <AlertTriangle size={20} className="text-brand/70" strokeWidth={1.6} />
      </span>
      <div>
        <p className="text-[13px] font-semibold">{titulo}</p>
        <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted">{texto}</p>
      </div>
      {onAcao && (
        <button
          type="button"
          onClick={onAcao}
          className="press mt-1 inline-flex items-center gap-2 border border-brand/40 bg-brand/10 px-4 py-2 text-[12px] font-semibold text-brand hover:bg-brand/16"
        >
          <RefreshCw size={14} />
          {rotuloAcao}
        </button>
      )}
    </div>
  )
}

function toDateInputValue(d) {
  return d.toISOString().slice(0, 10)
}

function inicioMes() {
  const d = new Date()
  return toDateInputValue(new Date(d.getFullYear(), d.getMonth(), 1))
}

function hoje() {
  return toDateInputValue(new Date())
}

function inPeriod(iso, inicio, fim) {
  if (!iso) return false
  const d = String(iso).slice(0, 10)
  if (inicio && d < inicio) return false
  if (fim && d > fim) return false
  return true
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function PDVConsulta() {
  const { produtos, vendas, carregando, erro, recarregar } = useDados()
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('Todas')
  const [inicio, setInicio] = useState(inicioMes())
  const [fim, setFim] = useState(hoje())
  const [produtoFiltro, setProdutoFiltro] = useState('')
  const [vendedorFiltro, setVendedorFiltro] = useState('')

  const categorias = useMemo(() => {
    const presentes = new Set(produtos.map((p) => p.categoria).filter(Boolean))
    // Categorias reais do catálogo: conhecidas na ordem fixa + extras (ex. Acessórios, Vestuário) em ordem alfabética.
    const extras = [...presentes].filter((c) => !CATEGORIAS.includes(c)).sort((a, b) => a.localeCompare(b))
    return ['Todas', ...CATEGORIAS.filter((c) => presentes.has(c)), ...extras]
  }, [produtos])

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return produtos.filter((p) => {
      if (categoria !== 'Todas' && p.categoria !== categoria) return false
      if (termo && !p.nome.toLowerCase().includes(termo)) return false
      return true
    })
  }, [produtos, busca, categoria])

  const vendedores = useMemo(() => {
    const map = new Map()
    for (const v of vendas) {
      const id = v.vendedor?.id || v.vendedor?.nome || 'sem-id'
      const nome = v.vendedor?.nome || 'Vendedor'
      if (!map.has(id)) map.set(id, { id, nome })
    }
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome))
  }, [vendas])

  const produtosFiltroOpts = useMemo(() => {
    return [...produtos]
      .map((p) => ({ id: p.id, nome: p.nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome))
  }, [produtos])

  const vendasFiltradas = useMemo(() => {
    return vendas.filter((v) => {
      if (!inPeriod(v.created_at, inicio, fim)) return false
      if (vendedorFiltro && String(v.vendedor?.id || '') !== vendedorFiltro && String(v.vendedor?.nome || '') !== vendedorFiltro) return false
      if (produtoFiltro) {
        const temProduto = (v.itens || []).some((i) => String(i.productId || i.product_id || '') === produtoFiltro)
        if (!temProduto) return false
      }
      return true
    })
  }, [vendas, inicio, fim, vendedorFiltro, produtoFiltro])

  const vendidosResumo = useMemo(() => {
    const map = new Map()
    for (const v of vendasFiltradas) {
      for (const item of v.itens || []) {
        const pid = String(item.productId || item.product_id || item.nome || 'desconhecido')
        const nome = item.nome || 'Produto'
        const tamanho = item.tamanho || 'Único'
        const qtd = Number(item.quantidade || 0)
        const valor = qtd * Number(item.preco_unitario ?? item.preco ?? 0)
        const key = `${pid}__${tamanho}`
        const prev = map.get(key) || { productId: pid, nome, tamanho, quantidade: 0, valor: 0 }
        prev.quantidade += qtd
        prev.valor += valor
        map.set(key, prev)
      }
    }
    return Array.from(map.values()).sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome))
  }, [vendasFiltradas])

  const totalVendido = vendasFiltradas.reduce((s, v) => s + Number(v.total || 0), 0)
  const pecasVendidas = vendidosResumo.reduce((s, i) => s + i.quantidade, 0)

  const inputCls = 'field !pl-3 py-2 text-[13px]'

  return (
    <div className="space-y-5 sm:space-y-6">
      <header>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">Produtos · consulta</p>
        <h1 className="mt-1 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
          PDV móvel — Consulta
        </h1>
        <p className="mt-1.5 text-[12px] text-muted">
          Visualização de catálogo, estoque por tamanho e histórico de vendas. Sem registro de venda real.
        </p>
      </header>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="flex items-center gap-2 text-[13px] font-bold"><Package size={15} className="text-brand" /> Catálogo e estoque</p>
            <p className="mt-0.5 text-[11px] text-muted">Estoque disponível por tamanho. Modo consulta: sem adicionar ao carrinho.</p>
          </div>
          <div className="relative w-full sm:w-60">
            <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar peça…"
              aria-label="Buscar peça no catálogo"
              className="field py-2.5 text-[13px]"
            />
          </div>
        </div>

        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {categorias.map((cat) => {
            const ativa = categoria === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoria(cat)}
                aria-pressed={ativa}
                className={`press shrink-0 border px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
                  ativa ? 'border-brand/60 bg-brand/12 text-brand' : 'border-line bg-panel/30 text-muted hover:border-brand/35 hover:text-bone'
                }`}
              >
                {cat}
              </button>
            )
          })}
        </div>

        {erro && !produtos.length ? (
          <Estado titulo="Não deu para carregar o catálogo" texto={erro} onAcao={() => recarregar()} rotuloAcao="Tentar de novo" />
        ) : carregando && !produtos.length ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="panel h-[170px] animate-pulse bg-panel/40" />)}
          </div>
        ) : filtrados.length === 0 ? (
          <Estado titulo="Nenhuma peça encontrada" texto="Tente outro nome ou limpe o filtro de categoria." onAcao={() => { setBusca(''); setCategoria('Todas') }} rotuloAcao="Limpar filtros" />
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {filtrados.map((produto) => (
              <ProductCard key={produto.id} produto={produto} somenteLeitura />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-bold"><History size={15} className="text-brand" /> Histórico de vendas</p>
          <p className="mt-0.5 text-[11px] text-muted">Filtre por período, produto e vendedor. Somente leitura.</p>
        </div>

        <div className="panel p-4 sm:p-5">
          <p className="mb-3 flex items-center gap-2 text-[12px] font-semibold text-muted"><Filter size={14} /> Filtros</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Início</span>
              <input type="date" className={inputCls} value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Fim</span>
              <input type="date" className={inputCls} value={fim} onChange={(e) => setFim(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Produto</span>
              <select className={inputCls} value={produtoFiltro} onChange={(e) => setProdutoFiltro(e.target.value)}>
                <option value="">Todos</option>
                {produtosFiltroOpts.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-muted">Vendedor</span>
              <select className={inputCls} value={vendedorFiltro} onChange={(e) => setVendedorFiltro(e.target.value)}>
                <option value="">Todos</option>
                {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="panel p-4"><p className="text-[11px] text-muted">Vendas no período</p><p className="mt-2 text-[24px] font-extrabold tnum text-brand">{vendasFiltradas.length}</p></div>
          <div className="panel p-4"><p className="text-[11px] text-muted">Peças vendidas</p><p className="mt-2 text-[24px] font-extrabold tnum text-gold">{pecasVendidas}</p></div>
          <div className="panel p-4"><p className="text-[11px] text-muted">Total vendido</p><p className="mt-2 text-[24px] font-extrabold tnum text-bone">{brl(totalVendido)}</p></div>
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="panel overflow-hidden">
            <div className="border-b border-line/70 px-4 py-3.5 sm:px-5">
              <p className="text-[13px] font-bold">Vendas registradas</p>
              <p className="mt-0.5 text-[11px] text-muted">Histórico filtrado por período, produto e vendedor.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line/70 text-muted">
                    <th className="py-2.5 pl-4 pr-3 font-medium sm:pl-5">Data</th>
                    <th className="px-3 py-2.5 font-medium">Vendedor</th>
                    <th className="px-3 py-2.5 font-medium">Itens</th>
                    <th className="px-3 py-2.5 font-medium">Pagamento</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium sm:pr-5">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {vendasFiltradas.map((v) => {
                    const resumoItens = (v.itens || []).map((i) => `${i.quantidade}x ${i.nome} (${i.tamanho})`).join(', ')
                    return (
                      <tr key={v.id} className="border-b border-line/40 align-top hover:bg-white/[0.02]">
                        <td className="py-3 pl-4 pr-3 text-muted whitespace-nowrap sm:pl-5">{fmtDateTime(v.created_at)}</td>
                        <td className="px-3 py-3">{v.vendedor?.nome || '—'}</td>
                        <td className="px-3 py-3 text-muted max-w-[360px]"><span className="line-clamp-2" title={resumoItens}>{resumoItens || '—'}</span></td>
                        <td className="px-3 py-3 text-muted">{v.forma_pagamento || '—'}</td>
                        <td className="py-3 pl-3 pr-4 text-right font-semibold tnum text-gold sm:pr-5">{brl(v.total)}</td>
                      </tr>
                    )
                  })}
                  {!vendasFiltradas.length && (
                    <tr><td colSpan={5} className="py-10 text-center text-muted">Nenhuma venda encontrada para os filtros.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel overflow-hidden">
            <div className="border-b border-line/70 px-4 py-3.5 sm:px-5">
              <p className="text-[13px] font-bold">Produtos vendidos</p>
              <p className="mt-0.5 text-[11px] text-muted">Agrupado por produto e tamanho.</p>
            </div>
            <div className="divide-y divide-line/40">
              {vendidosResumo.slice(0, 20).map((i) => (
                <div key={`${i.productId}-${i.tamanho}`} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium">{i.nome} <span className="text-muted">({i.tamanho})</span></p>
                    <p className="text-[10.5px] text-muted">{i.quantidade} peça(s)</p>
                  </div>
                  <p className="shrink-0 text-[12px] font-bold tnum text-gold">{brl(i.valor)}</p>
                </div>
              ))}
              {!vendidosResumo.length && <p className="px-5 py-8 text-center text-[12px] text-muted">Sem produtos vendidos no filtro.</p>}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
