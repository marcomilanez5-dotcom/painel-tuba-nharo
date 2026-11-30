import { useParams, Navigate } from 'react-router-dom'
import { ArrowUpRight, Construction } from 'lucide-react'
import { acharDiretoria } from '../lib/diretorias'
import Produtos from './Produtos'
import Financeiro from './Financeiro'

export default function Diretoria() {
  const { slug } = useParams()
  const diretoria = acharDiretoria(slug)

  if (!diretoria) return <Navigate to="/admin" replace />
  if (slug === 'produtos') return <Produtos />
  if (slug === 'financeiro') return <Financeiro />

  const { nome, Icon, resumo, itens } = diretoria

  return (
    <div className="space-y-5">
      <header>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
          Presidência · diretoria
        </p>
        <div className="mt-2 flex items-center gap-3">
          <span className="grid size-11 place-items-center border border-brand/25 bg-brand/8">
            <Icon size={20} className="text-brand" strokeWidth={1.7} />
          </span>
          <div>
            <h1 className="text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
              {nome}
            </h1>
            <p className="mt-1 text-[12px] text-muted">{resumo}</p>
          </div>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="panel p-5 sm:p-6">
          <p className="flex items-center gap-2 text-[13px] font-bold">
            <Construction size={15} className="text-gold" strokeWidth={1.8} />
            Módulo em preparação
          </p>
          <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-muted">
            Este atalho já está no menu da presidência para a diretoria de {nome.toLowerCase()}.
            A estrutura abaixo define o que entra na próxima etapa, sem misturar com o caixa do PDV.
          </p>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {itens.map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 border border-line/70 bg-ink/30 px-3.5 py-3"
              >
                <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-brand/80" />
                <p className="text-[12px] leading-snug text-bone/90">{item}</p>
              </div>
            ))}
          </div>
        </section>

        <aside className="panel hatch p-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
            Status
          </p>
          <p className="mt-3 text-[20px] font-extrabold leading-tight">Pronto para receber dados</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            Quando a tabela e a política de acesso estiverem definidas no Supabase, esta rota vira
            o módulo completo da diretoria.
          </p>
          <div className="mt-4 border-t border-line/70 pt-4 text-[11px] text-muted">
            <p>
              <span className="text-bone/80">Rota:</span> /admin/d/{slug}
            </p>
            <p className="mt-1">
              <span className="text-bone/80">Acesso:</span> presidência e diretoria responsável
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
