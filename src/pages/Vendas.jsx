import { useMemo, useState } from 'react'
import { ReceiptText, Search } from 'lucide-react'
import VendasTable from '../components/VendasTable'
import { useDados } from '../context/DataContext'
import { brl } from '../lib/format'

export default function Vendas() {
  const { vendas, carregando, recarregar } = useDados()
  const [busca, setBusca] = useState('')

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return vendas
    return vendas.filter((v) => {
      const vendedor = v.vendedor?.nome?.toLowerCase() ?? ''
      const itens = v.itens.map((i) => i.nome.toLowerCase()).join(' ')
      const detalhe = String(v.detalhe_pagamento ?? '').toLowerCase()
      return vendedor.includes(termo) || itens.includes(termo) || String(v.forma_pagamento ?? '').toLowerCase().includes(termo) || detalhe.includes(termo)
    })
  }, [vendas, busca])

  const ativas = filtradas.filter((v) => v.status !== 'CANCELADO')
  const total = ativas.reduce((soma, v) => soma + v.total, 0)

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
            Presidência · caixa
          </p>
          <h1 className="mt-1 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            Histórico de vendas
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">
            Todas as vendas registradas no PDV, com vendedor, pagamento e horário.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70"
          />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar vendedor, peça, pagamento…"
            aria-label="Buscar no histórico de vendas"
            className="field py-2.5 text-[13px]"
          />
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="panel px-4 py-3.5">
          <p className="text-[11px] text-muted">Registros</p>
          <p className="mt-1 text-[22px] font-extrabold tnum">{filtradas.length}</p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="text-[11px] text-muted">Total filtrado</p>
          <p className="mt-1 text-[22px] font-extrabold text-gold tnum">{brl(total)}</p>
        </div>
        <div className="panel px-4 py-3.5">
          <p className="text-[11px] text-muted">Peças</p>
          <p className="mt-1 text-[22px] font-extrabold tnum">
            {filtradas.reduce((s, v) => s + v.itens.reduce((a, i) => a + i.quantidade, 0), 0)}
          </p>
        </div>
      </div>

      <section className="panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line/70 px-4 py-3.5 sm:px-5">
          <ReceiptText size={15} className="text-brand" strokeWidth={1.8} />
          <h2 className="text-[13px] font-bold">Vendas</h2>
        </div>
        {carregando && !vendas.length ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse bg-line/25" />
            ))}
          </div>
        ) : (
          <VendasTable vendas={filtradas} onCancelado={() => recarregar(true)} />
        )}
      </section>
    </div>
  )
}
