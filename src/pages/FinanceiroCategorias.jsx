import { useEffect, useMemo, useState } from 'react'
import { Tags, Plus, Pencil, Archive, RefreshCw, X, Save, AlertTriangle } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { useConfirm } from '../components/ConfirmDialog'
import { listarCategorias, salvarCategoria, arquivarCategoria, reativarCategoria } from '../lib/financeApi'

const KINDS = ['RECEITA', 'DESPESA', 'TRANSFERENCIA']
const vazio = () => ({ id: null, name: '', kind: 'RECEITA', color: '', active: true, sort_order: 0 })

function Campo({ label, children, required = false, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label} {required && <span className="text-danger">*</span>}</span>
      {children}
    </label>
  )
}
const inputCls = 'field !pl-3 py-2 text-[13px]'

function Modal({ titulo, onClose, children }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
      <div className="panel relative my-6 w-full max-w-2xl p-5 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-[18px] font-bold">{titulo}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function KindBadge({ kind }) {
  const map = {
    RECEITA: 'border-brand/30 bg-brand/8 text-brand',
    DESPESA: 'border-danger/30 bg-danger/8 text-[#ff8b96]',
    TRANSFERENCIA: 'border-gold/30 bg-gold/8 text-gold',
  }
  return <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${map[kind] || 'border-line text-muted'}`}>{kind}</span>
}

export default function FinanceiroCategorias() {
  const { push } = useToast()
  const confirmar = useConfirm()
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [categorias, setCategorias] = useState([])
  const [editando, setEditando] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [filtroKind, setFiltroKind] = useState('')
  const [mostrarInativas, setMostrarInativas] = useState(false)

  const carregar = async () => {
    setCarregando(true); setErro('')
    try { setCategorias(await listarCategorias({ activeOnly: false })) }
    catch (e) { setErro(e.message || 'Erro ao carregar categorias.') }
    finally { setCarregando(false) }
  }
  useEffect(() => { carregar() }, [])

  const lista = useMemo(() => {
    return categorias
      .filter((c) => (mostrarInativas ? true : c.active !== false))
      .filter((c) => (filtroKind ? c.kind === filtroKind : true))
      .sort((a, b) => a.kind.localeCompare(b.kind) || (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))
  }, [categorias, filtroKind, mostrarInativas])

  const set = (k, v) => setEditando((old) => ({ ...old, [k]: v }))

  const salvar = async (e) => {
    e.preventDefault()
    if (!editando?.name?.trim()) return push('Nome da categoria é obrigatório.', 'erro')
    setSalvando(true)
    try {
      await salvarCategoria(editando)
      push(editando.id ? 'Categoria atualizada.' : 'Categoria criada.')
      setEditando(null)
      await carregar()
    } catch (err) { push(err.message || 'Erro ao salvar categoria.', 'erro') }
    finally { setSalvando(false) }
  }

  const arquivar = async (cat) => {
    const ok = await confirmar({
      titulo: 'Arquivar categoria',
      mensagem: `Arquivar a categoria "${cat.name}"?`,
      detalhe: 'Categorias usadas em lançamentos serão preservadas e apenas inativadas.',
      textoConfirmar: 'Arquivar',
    })
    if (!ok) return
    try {
      const res = await arquivarCategoria(cat.id)
      push(res?.hadEntries ? 'Categoria arquivada (há lançamentos vinculados; histórico preservado).' : 'Categoria arquivada.')
      await carregar()
    } catch (err) { push(err.message || 'Erro ao arquivar categoria.', 'erro') }
  }

  const reativar = async (cat) => {
    try { await reativarCategoria(cat.id); push('Categoria reativada.'); await carregar() }
    catch (err) { push(err.message || 'Erro ao reativar categoria.', 'erro') }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Financeiro · categorias</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Tags size={26} className="text-brand" /> Categorias
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Categorias por tipo, ordem e arquivamento com preservação do histórico.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone" aria-label="Recarregar"><RefreshCw size={14} /></button>
          <button type="button" onClick={() => setEditando(vazio())} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
            <span className="inline-flex items-center gap-2"><Plus size={14} /> Nova categoria</span>
          </button>
        </div>
      </header>

      {erro && <div className="flex items-start gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]" role="alert"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{erro}</span></div>}

      <div className="panel p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setFiltroKind('')} className={`press border px-3 py-1.5 text-[11px] ${!filtroKind ? 'border-brand/40 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>Todas</button>
            {KINDS.map((k) => (
              <button key={k} type="button" onClick={() => setFiltroKind(k)} className={`press border px-3 py-1.5 text-[11px] ${filtroKind === k ? 'border-brand/40 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>{k}</button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-[12px] text-muted">
            <input type="checkbox" checked={mostrarInativas} onChange={(e) => setMostrarInativas(e.target.checked)} /> Mostrar arquivadas
          </label>
        </div>

        {carregando ? (
          <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-11 animate-pulse bg-line/25" />)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-muted">
                  <th className="py-2 pr-3 font-medium">Categoria</th>
                  <th className="px-3 py-2 font-medium">Tipo</th>
                  <th className="px-3 py-2 font-medium">Ordem</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="py-2 pl-3 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.id} className="border-b border-line/40 hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-semibold text-bone">{c.name}</td>
                    <td className="px-3 py-3"><KindBadge kind={c.kind} /></td>
                    <td className="px-3 py-3 tnum text-muted">{c.sort_order ?? 0}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${c.active !== false ? 'border-brand/30 bg-brand/8 text-brand' : 'border-line bg-white/[0.03] text-muted'}`}>
                        {c.active !== false ? 'Ativa' : 'Arquivada'}
                      </span>
                    </td>
                    <td className="py-3 pl-3">
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => setEditando({ ...c })} className="press grid size-8 place-items-center border border-line text-muted hover:text-brand hover:border-brand/40" aria-label={`Editar ${c.name}`}><Pencil size={14} /></button>
                        {c.active !== false ? (
                          <button type="button" onClick={() => arquivar(c)} className="press grid size-8 place-items-center border border-line text-muted hover:text-gold hover:border-gold/40" aria-label={`Arquivar ${c.name}`}><Archive size={14} /></button>
                        ) : (
                          <button type="button" onClick={() => reativar(c)} className="press border border-brand/35 px-2.5 py-1.5 text-[11px] text-brand hover:bg-brand/10">Reativar</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!lista.length && <tr><td colSpan={5} className="py-10 text-center text-muted">Nenhuma categoria encontrada.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editando && (
        <Modal titulo={editando.id ? 'Editar categoria' : 'Nova categoria'} onClose={() => setEditando(null)}>
          <form onSubmit={salvar} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required className="sm:col-span-2"><input className={inputCls} value={editando.name} onChange={(e) => set('name', e.target.value)} required /></Campo>
              <Campo label="Tipo" required>
                <select className={inputCls} value={editando.kind} onChange={(e) => set('kind', e.target.value)} disabled={!!editando.id}>
                  {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </Campo>
              <Campo label="Ordem"><input className={inputCls} type="number" value={editando.sort_order ?? 0} onChange={(e) => set('sort_order', e.target.value)} /></Campo>
            </div>
            {editando.id && <p className="text-[11px] text-muted">O tipo não é alterado após criação para preservar a consistência dos lançamentos.</p>}
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={editando.active !== false} onChange={(e) => set('active', e.target.checked)} /> Categoria ativa
            </label>
            <div className="flex justify-end gap-2 border-t border-line/70 pt-4">
              <button type="button" onClick={() => setEditando(null)} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">
                <span className="inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
