import { useState } from 'react'
import { estoqueTotal } from '../lib/demoData'
import { iconeCategoria } from '../lib/icones'
import { brl } from '../lib/format'

export default function ProductCard({ produto, reservado = {}, onAdicionar, somenteLeitura = false }) {
  const Icon = iconeCategoria(produto.categoria)
  const total = estoqueTotal(produto)
  const [flash, setFlash] = useState(null)

  const adicionar = (variant) => {
    if (somenteLeitura || !onAdicionar) return
    const ok = onAdicionar(produto, variant)
    if (ok) {
      setFlash(variant.id)
      window.setTimeout(() => setFlash((atual) => (atual === variant.id ? null : atual)), 420)
    }
  }

  return (
    <article className="panel group relative overflow-hidden transition-[border-color,transform] duration-200 hover:-translate-y-[2px] hover:border-brand/40">
      <div className="hatch relative flex h-[60px] items-center justify-center border-b border-line/70 sm:h-[66px]">
        <Icon
          size={27}
          strokeWidth={1.4}
          className="text-brand/40 transition-transform duration-300 group-hover:scale-110"
        />
        <span className="absolute left-2 top-1.5 text-[9.5px] font-medium text-brand/80">
          {produto.categoria}
        </span>
        {total === 0 && (
          <span className="absolute right-1.5 top-1.5 border border-line bg-ink/80 px-1.5 py-0.5 text-[9px] text-muted">
            Esgotado
          </span>
        )}
        {total > 0 && total < 6 && (
          <span className="absolute right-1.5 top-1.5 border border-danger/40 bg-danger/10 px-1.5 py-0.5 text-[9px] font-semibold text-[#ff8b96]">
            Últimas {total}
          </span>
        )}
      </div>

      <div className="p-2.5 sm:p-3">
        <h3
          className="truncate text-[12.5px] font-semibold leading-tight sm:text-[13px]"
          title={produto.nome}
        >
          {produto.nome}
        </h3>
        <p className="mt-0.5 text-[14px] font-bold text-gold tnum">{brl(produto.preco)}</p>

        <div className="mt-2 flex flex-wrap gap-1">
          {produto.variants.map((variant) => {
            const noCarrinho = reservado[variant.id] ?? 0
            const disponivel = Math.max(0, variant.estoque - noCarrinho)
            const esgotado = disponivel <= 0
            const ativo = flash === variant.id
            const rotulo = `${produto.nome} · ${variant.tamanho} — ${esgotado ? 'sem estoque' : `${disponivel} em estoque`}`

            // Modo consulta: rótulo estático, sem aparência de botão clicável.
            if (somenteLeitura) {
              return (
                <span
                  key={variant.id}
                  title={rotulo}
                  className={`inline-flex items-center gap-0.5 border px-1.5 py-[5px] text-[10.5px] font-semibold ${
                    esgotado
                      ? 'border-line/60 bg-ink/20 text-muted/35'
                      : 'border-line bg-ink/40 text-bone/90'
                  }`}
                >
                  {variant.tamanho}
                  <span
                    className={`text-[9px] font-normal tnum ${esgotado ? 'text-muted/35' : 'text-muted/70'}`}
                  >
                    {variant.estoque}
                  </span>
                </span>
              )
            }

            return (
              <button
                key={variant.id}
                type="button"
                disabled={esgotado}
                onClick={() => adicionar(variant)}
                aria-label={`Adicionar ${produto.nome}, tamanho ${variant.tamanho}, ${disponivel} em estoque`}
                title={rotulo}
                className={`press inline-flex items-center gap-0.5 border px-1.5 py-[5px] text-[10.5px] font-semibold transition-colors ${
                  ativo
                    ? 'border-brand bg-brand text-ink'
                    : esgotado
                      ? 'cursor-not-allowed border-line/60 bg-ink/20 text-muted/35'
                      : 'border-line bg-ink/40 text-bone/90 hover:border-brand/60 hover:text-brand'
                }`}
              >
                {variant.tamanho}
                <span
                  className={`text-[9px] font-normal tnum ${
                    esgotado ? 'text-muted/35' : ativo ? 'text-ink/70' : 'text-muted/70'
                  }`}
                >
                  {variant.estoque}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </article>
  )
}
