import { Search, X } from 'lucide-react'

function Campo({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label}</span>
      {children}
    </label>
  )
}

const selectCls = 'field !pl-3 py-2 text-[13px]'
const inputCls = 'field !pl-3 py-2 text-[13px]'

export default function FiltrosFinanceiros({
  filtros,
  onChange,
  onLimpar,
  categorias = [],
  contas = [],
  eventos = [],
}) {
  const set = (k, v) => onChange({ ...filtros, [k]: v })

  return (
    <section className="panel p-4 sm:p-5" aria-label="Filtros financeiros">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[13px] font-bold">Filtros</p>
          <p className="mt-0.5 text-[11px] text-muted">Refine os lançamentos por período, status, tipo, categoria, conta e evento.</p>
        </div>
        <button
          type="button"
          onClick={onLimpar}
          className="press inline-flex items-center gap-1.5 border border-line px-3 py-1.5 text-[11px] text-muted hover:text-bone"
        >
          <X size={13} /> Limpar
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        <Campo label="Início">
          <input type="date" className={inputCls} value={filtros.inicio || ''} onChange={(e) => set('inicio', e.target.value)} />
        </Campo>
        <Campo label="Fim">
          <input type="date" className={inputCls} value={filtros.fim || ''} onChange={(e) => set('fim', e.target.value)} />
        </Campo>
        <Campo label="Status">
          <select className={selectCls} value={filtros.status || ''} onChange={(e) => set('status', e.target.value)}>
            <option value="">Todos</option>
            <option value="PREVISTO">Previsto</option>
            <option value="CONFIRMADO">Confirmado</option>
            <option value="CANCELADO">Cancelado</option>
          </select>
        </Campo>
        <Campo label="Tipo">
          <select className={selectCls} value={filtros.kind || ''} onChange={(e) => set('kind', e.target.value)}>
            <option value="">Todos</option>
            <option value="RECEITA">Receita</option>
            <option value="DESPESA">Despesa</option>
            <option value="TRANSFERENCIA">Transferência</option>
          </select>
        </Campo>
        <Campo label="Categoria">
          <select className={selectCls} value={filtros.categoryId || ''} onChange={(e) => set('categoryId', e.target.value)}>
            <option value="">Todas</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Campo>
        <Campo label="Conta">
          <select className={selectCls} value={filtros.accountId || ''} onChange={(e) => set('accountId', e.target.value)}>
            <option value="">Todas</option>
            {contas.map((c) => (
              <option key={c.id || c.account_id} value={c.id || c.account_id}>{c.name}</option>
            ))}
          </select>
        </Campo>
        <Campo label="Evento">
          <select className={selectCls} value={filtros.eventId || ''} onChange={(e) => set('eventId', e.target.value)}>
            <option value="">Todos</option>
            {eventos.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </Campo>
        <Campo label="Busca">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
            <input
              type="search"
              className="field py-2 text-[13px]"
              placeholder="Descrição, pessoa..."
              value={filtros.busca || ''}
              onChange={(e) => set('busca', e.target.value)}
            />
          </div>
        </Campo>
      </div>
    </section>
  )
}
