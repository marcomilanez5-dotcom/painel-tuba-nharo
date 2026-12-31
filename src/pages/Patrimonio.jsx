import { useCallback, useEffect, useMemo, useState } from 'react'
import { Boxes, Plus, Search, RefreshCw, Pencil, Archive, History, Package, ArrowRightLeft, Wrench, Undo2, Handshake, SlidersHorizontal, Eye } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { useConfirm } from '../components/ConfirmDialog'
import { friendlyError } from '../lib/errors'
import {
  listarCategorias, salvarCategoria, listarItens, listarItensPublicos, salvarItem,
  listarMovimentacoes, registrarMovimentacao,
  TIPOS_CONTROLE, ESTADOS_PATRIMONIO, TIPOS_MOVIMENTACAO,
} from '../lib/patrimonyApi'

const inputCls = 'field !pl-3 py-2.5 text-[13px]'
const fmtBRL = (v) => v == null || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtDate = (v) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('pt-BR') }
const fmtDateTime = (v) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('pt-BR') }

function Campo({ label, children, required, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[11px] font-medium text-muted">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
    </label>
  )
}

function Badge({ children, tone = 'muted' }) {
  const tones = {
    muted: 'border-line text-muted bg-white/5',
    brand: 'border-brand/35 text-brand bg-brand/10',
    gold: 'border-gold/35 text-gold bg-gold/10',
    ok: 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10',
    warn: 'border-amber-400/35 text-amber-400 bg-amber-400/10',
    danger: 'border-rose-400/35 text-rose-400 bg-rose-400/10',
  }
  return <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${tones[tone] || tones.muted}`}>{children}</span>
}

function estadoTone(s) {
  if (s === 'BOM') return 'ok'
  if (s === 'ATENCAO') return 'warn'
  if (s === 'MANUTENCAO') return 'gold'
  if (s === 'BAIXADO') return 'danger'
  return 'muted'
}

const ITEM_VAZIO = { name: '', category_id: '', description: '', control_type: 'QUANTIDADE', quantity_total: 1, quantity_available: 1, location: '', condition_state: 'BOM', estimated_value: '', acquisition_date: '', supplier: '', photo_url: '', notes: '', active: true }
const CAT_VAZIA = { name: '', slug: '', description: '', active: true }
const MOV_VAZIA = { item_id: '', movement_type: 'EMPRESTIMO', quantity: 1, origin_location: '', destination_location: '', responsible_name: '', authorized_by: '', reason: '', movement_date: new Date().toISOString().slice(0, 16), notes: '', new_quantity_total: '', new_quantity_available: '' }

export default function Patrimonio() {
  const { push } = useToast()
  const confirmar = useConfirm()
  const [tab, setTab] = useState('itens')
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [categorias, setCategorias] = useState([])
  const [itens, setItens] = useState([])
  const [movs, setMovs] = useState([])
  const [publicos, setPublicos] = useState([])
  const [busca, setBusca] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('TODOS')
  const [filtroCat, setFiltroCat] = useState('TODOS')
  const [mostrarInativos, setMostrarInativos] = useState(false)

  const [modalItem, setModalItem] = useState(null)
  const [modalCat, setModalCat] = useState(null)
  const [modalMov, setModalMov] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [baixandoId, setBaixandoId] = useState(null)

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const [cats, its, ms, pubs] = await Promise.all([
        listarCategorias({ incluirInativas: true }),
        listarItens({ incluirInativos: true }),
        listarMovimentacoes(),
        listarItensPublicos().catch(() => []),
      ])
      setCategorias(cats)
      setItens(its)
      setMovs(ms)
      setPublicos(pubs)
    } catch (e) {
      setErro(friendlyError(e, { fallback: 'Erro ao carregar patrimônio.', context: 'Patrimonio.carregar' }).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const categoriasAtivas = useMemo(() => categorias.filter((c) => c.active), [categorias])

  const itensFiltrados = useMemo(() => {
    const term = busca.trim().toLowerCase()
    return itens.filter((i) => {
      if (!mostrarInativos && !i.active) return false
      if (filtroEstado !== 'TODOS' && i.condition_state !== filtroEstado) return false
      if (filtroCat !== 'TODOS' && i.category_id !== filtroCat) return false
      if (!term) return true
      return [i.code, i.name, i.category_name, i.location, i.supplier, i.description].join(' ').toLowerCase().includes(term)
    })
  }, [itens, busca, filtroEstado, filtroCat, mostrarInativos])

  const stats = useMemo(() => {
    const ativos = itens.filter((i) => i.active)
    const emManut = ativos.filter((i) => i.condition_state === 'MANUTENCAO').length
    const baixados = itens.filter((i) => i.condition_state === 'BAIXADO' || !i.active).length
    const totalDisponivel = ativos.reduce((s, i) => s + Number(i.quantity_available || 0), 0)
    return { total: ativos.length, emManut, baixados, totalDisponivel }
  }, [itens])

  const abrirItem = (item = null) => setModalItem(item ? { ...item, estimated_value: item.estimated_value ?? '' } : { ...ITEM_VAZIO })
  const abrirCat = (cat = null) => setModalCat(cat ? { ...cat } : { ...CAT_VAZIA })
  const abrirMov = (item = null) => setModalMov({
    ...MOV_VAZIA,
    item_id: item?.id || '',
    origin_location: item?.location || '',
    new_quantity_total: item ? (item.quantity_total ?? '') : '',
    new_quantity_available: item ? (item.quantity_available ?? '') : '',
    movement_date: new Date().toISOString().slice(0, 16),
  })

  const salvarCat = async (e) => {
    e.preventDefault()
    setSalvando(true)
    try {
      const saved = await salvarCategoria(modalCat)
      setCategorias((prev) => {
        const idx = prev.findIndex((c) => c.id === saved.id)
        const next = idx >= 0 ? prev.map((c) => c.id === saved.id ? saved : c) : [...prev, saved]
        return next.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      })
      push(modalCat.id ? 'Categoria atualizada.' : 'Categoria criada.')
      setModalCat(null)
    } catch (err) { push(friendlyError(err, { fallback: 'Erro ao salvar categoria.', context: 'Patrimonio.salvarCat' }).message, 'erro') }
    finally { setSalvando(false) }
  }

  const salvarItemForm = async (e) => {
    e.preventDefault()
    setSalvando(true)
    try {
      const saved = await salvarItem(modalItem)
      setItens((prev) => {
        const idx = prev.findIndex((i) => i.id === saved.id)
        return idx >= 0 ? prev.map((i) => i.id === saved.id ? saved : i) : [saved, ...prev]
      })
      push(modalItem.id ? 'Item atualizado.' : `Item cadastrado${saved.code ? ` (${saved.code})` : ''}.`)
      setModalItem(null)
    } catch (err) { push(friendlyError(err, { fallback: 'Erro ao salvar item.', context: 'Patrimonio.salvarItem' }).message, 'erro') }
    finally { setSalvando(false) }
  }

  const baixarItem = async (item) => {
    const ok = await confirmar({
      titulo: 'Baixar item do patrimônio',
      mensagem: `Baixar "${item.name}"${item.code ? ` (${item.code})` : ''}?`,
      detalhe: 'O item não é apagado: a quantidade é baixada, ele fica inativo com estado "Baixado" e a baixa fica registrada no histórico de movimentações.',
      textoConfirmar: 'Baixar',
    })
    if (!ok) return
    setBaixandoId(item.id)
    try {
      const total = Number(item.quantity_total || 0)
      let salvo
      if (total > 0) {
        // Baixa transacional via RPC: valida permissão/quantidade, registra a
        // movimentação BAIXA e inativa o item quando a quantidade chega a zero.
        salvo = await registrarMovimentacao({
          item_id: item.id,
          movement_type: 'BAIXA',
          quantity: total,
          origin_location: item.location || '',
          reason: 'Baixa pela interface do painel',
        })
      } else {
        // Item já sem quantidade: apenas inativa com estado BAIXADO.
        salvo = await salvarItem({ ...item, active: false, condition_state: 'BAIXADO', quantity_available: 0 })
      }
      setItens((prev) => prev.map((i) => i.id === salvo.id ? salvo : i))
      const novosMovs = await listarMovimentacoes().catch(() => null)
      if (novosMovs) setMovs(novosMovs)
      push('Item baixado com sucesso.')
    } catch (err) { push(friendlyError(err, { fallback: 'Erro ao baixar item.', context: 'Patrimonio.baixarItem' }).message, 'erro') }
    finally { setBaixandoId(null) }
  }

  const salvarMov = async (e) => {
    e.preventDefault()
    setSalvando(true)
    try {
      const itemAtualizado = await registrarMovimentacao(modalMov)
      setItens((prev) => prev.map((i) => i.id === itemAtualizado.id ? itemAtualizado : i))
      const novosMovs = await listarMovimentacoes()
      setMovs(novosMovs)
      push('Movimentação registrada.')
      setModalMov(null)
    } catch (err) { push(friendlyError(err, { fallback: 'Erro ao registrar movimentação.', context: 'Patrimonio.salvarMov' }).message, 'erro') }
    finally { setSalvando(false) }
  }

  const movIcon = (type) => {
    if (type === 'EMPRESTIMO') return Handshake
    if (type === 'DEVOLUCAO') return Undo2
    if (type === 'TRANSFERENCIA') return ArrowRightLeft
    if (type === 'MANUTENCAO') return Wrench
    if (type === 'AJUSTE') return SlidersHorizontal
    return Archive
  }

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · patrimônio</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Boxes size={26} className="text-brand" /> Patrimônio AAAMCTN
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Cadastro, controle, movimentações e histórico de bens da atlética.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
          <button type="button" onClick={() => abrirCat()} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><Plus size={14} /> Categoria</button>
          <button type="button" onClick={() => abrirItem()} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Novo item</button>
        </div>
      </header>

      {erro && <div className="border border-danger/30 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]">{erro}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4"><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Itens ativos</p><p className="mt-2 text-2xl font-bold text-bone">{stats.total}</p></div>
        <div className="panel p-4"><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Qtd. disponível</p><p className="mt-2 text-2xl font-bold text-brand">{stats.totalDisponivel.toLocaleString('pt-BR')}</p></div>
        <div className="panel p-4"><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Em manutenção</p><p className="mt-2 text-2xl font-bold text-gold">{stats.emManut}</p></div>
        <div className="panel p-4"><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Baixados/arquivados</p><p className="mt-2 text-2xl font-bold text-rose-300">{stats.baixados}</p></div>
      </section>

      <div className="flex flex-wrap gap-2">
        {[['itens','Itens'],['categorias','Categorias'],['movimentacoes','Movimentações'],['consulta','Consulta pública']].map(([k,l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`press px-4 py-2.5 text-[12px] font-bold border ${tab===k ? 'border-[#38b6ff]/60 bg-[#38b6ff]/12 text-[#38b6ff]' : 'border-line text-muted hover:text-bone'}`}>{l}</button>
        ))}
      </div>

      {tab === 'itens' && (
        <section className="panel p-4 sm:p-5 space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_180px_180px_auto]">
            <label className="relative block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input value={busca} onChange={(e) => setBusca(e.target.value)} className="field !pl-9 py-2.5 text-[13px]" placeholder="Buscar por código, nome, local..." /></label>
            <select value={filtroCat} onChange={(e) => setFiltroCat(e.target.value)} className={inputCls}><option value="TODOS">Todas categorias</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className={inputCls}><option value="TODOS">Todos estados</option>{ESTADOS_PATRIMONIO.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
            <label className="flex items-center gap-2 text-[12px] text-muted px-1"><input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} /> Mostrar inativos</label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-[12px]">
              <thead><tr className="border-b border-line/60 text-left text-muted uppercase tracking-[0.08em] text-[10px]"><th className="py-2 pr-3">Código</th><th className="py-2 pr-3">Item</th><th className="py-2 pr-3">Categoria</th><th className="py-2 pr-3">Qtd</th><th className="py-2 pr-3">Local</th><th className="py-2 pr-3">Estado</th><th className="py-2 pr-3">Valor</th><th className="py-2 text-right">Ações</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={8} className="py-8 text-center text-muted">Carregando...</td></tr>
                : itensFiltrados.length === 0 ? <tr><td colSpan={8} className="py-8 text-center text-muted">Nenhum item encontrado.</td></tr>
                : itensFiltrados.map((i) => (
                  <tr key={i.id} className="border-b border-line/30 last:border-0 align-top">
                    <td className="py-3 pr-3 font-mono text-[11px] text-brand">{i.code || '—'}</td>
                    <td className="py-3 pr-3"><p className="font-semibold text-bone">{i.name}</p><p className="text-[11px] text-muted">{i.control_type === 'INDIVIDUAL' ? 'Individual' : 'Quantidade'}</p></td>
                    <td className="py-3 pr-3 text-muted">{i.category_name || '—'}</td>
                    <td className="py-3 pr-3 text-muted">{Number(i.quantity_available).toLocaleString('pt-BR')} / {Number(i.quantity_total).toLocaleString('pt-BR')}</td>
                    <td className="py-3 pr-3 text-muted">{i.location || '—'}</td>
                    <td className="py-3 pr-3"><div className="flex flex-col gap-1"><Badge tone={estadoTone(i.condition_state)}>{i.condition_state}</Badge>{!i.active && <Badge>Inativo</Badge>}</div></td>
                    <td className="py-3 pr-3 text-muted">{fmtBRL(i.estimated_value)}</td>
                    <td className="py-3"><div className="flex justify-end gap-2 flex-wrap">
                      <button type="button" onClick={() => abrirMov(i)} className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] text-brand inline-flex items-center gap-1"><ArrowRightLeft size={12} /> Movimentar</button>
                      <button type="button" onClick={() => abrirItem(i)} className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Pencil size={12} /> Editar</button>
                      {i.active && <button type="button" onClick={() => arquivarItem(i)} className="press border border-danger/30 px-2.5 py-1.5 text-[11px] text-danger hover:bg-danger/10 inline-flex items-center gap-1"><Archive size={12} /> Baixar</button>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'categorias' && (
        <section className="panel p-4 sm:p-5 space-y-4">
          <div className="flex justify-between items-center"><p className="text-[12px] text-muted">Categorias organizam o patrimônio. Não há exclusão física.</p><button type="button" onClick={() => abrirCat()} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2"><Plus size={14} /> Nova categoria</button></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[12px]">
              <thead><tr className="border-b border-line/60 text-left text-muted uppercase tracking-[0.08em] text-[10px]"><th className="py-2 pr-3">Nome</th><th className="py-2 pr-3">Slug</th><th className="py-2 pr-3">Descrição</th><th className="py-2 pr-3">Status</th><th className="py-2 text-right">Ações</th></tr></thead>
              <tbody>
                {categorias.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-muted">Nenhuma categoria.</td></tr> : categorias.map((c) => (
                  <tr key={c.id} className="border-b border-line/30 last:border-0"><td className="py-3 pr-3 font-semibold text-bone">{c.name}</td><td className="py-3 pr-3 text-muted font-mono text-[11px]">{c.slug}</td><td className="py-3 pr-3 text-muted">{c.description || '—'}</td><td className="py-3 pr-3"><Badge tone={c.active ? 'ok' : 'muted'}>{c.active ? 'Ativa' : 'Inativa'}</Badge></td><td className="py-3 text-right"><button type="button" onClick={() => abrirCat(c)} className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Pencil size={12} /> Editar</button></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'movimentacoes' && (
        <section className="panel p-4 sm:p-5 space-y-4">
          <div className="flex justify-between items-center"><p className="text-[12px] text-muted">Histórico de empréstimos, devoluções, transferências, manutenção, baixas e ajustes.</p><button type="button" onClick={() => abrirMov()} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2"><Plus size={14} /> Registrar movimentação</button></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-[12px]">
              <thead><tr className="border-b border-line/60 text-left text-muted uppercase tracking-[0.08em] text-[10px]"><th className="py-2 pr-3">Data</th><th className="py-2 pr-3">Tipo</th><th className="py-2 pr-3">Item</th><th className="py-2 pr-3">Qtd</th><th className="py-2 pr-3">Origem → Destino</th><th className="py-2 pr-3">Responsável</th><th className="py-2 pr-3">Motivo</th></tr></thead>
              <tbody>
                {movs.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-muted">Nenhuma movimentação registrada.</td></tr> : movs.map((m) => { const Icon = movIcon(m.movement_type); return (
                  <tr key={m.id} className="border-b border-line/30 last:border-0 align-top">
                    <td className="py-3 pr-3 text-muted whitespace-nowrap">{fmtDateTime(m.movement_date)}</td>
                    <td className="py-3 pr-3"><span className="inline-flex items-center gap-1.5 text-bone"><Icon size={13} className="text-brand" /> {m.movement_type}</span></td>
                    <td className="py-3 pr-3"><p className="text-bone font-medium">{m.item_name || '—'}</p><p className="text-[11px] text-muted font-mono">{m.item_code || ''}</p></td>
                    <td className="py-3 pr-3 text-muted">{Number(m.quantity).toLocaleString('pt-BR')}</td>
                    <td className="py-3 pr-3 text-muted">{m.origin_location || '—'} → {m.destination_location || '—'}</td>
                    <td className="py-3 pr-3 text-muted"><div>{m.responsible_name || '—'}</div>{m.authorized_by && <div className="text-[11px]">Aut.: {m.authorized_by}</div>}</td>
                    <td className="py-3 pr-3 text-muted">{m.reason || m.notes || '—'}</td>
                  </tr>
                )})}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'consulta' && (
        <section className="panel p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-3 border border-brand/20 bg-brand/5 px-4 py-3 text-[12px] text-muted"><Eye size={16} className="text-brand mt-0.5 shrink-0" /><div><p className="text-bone font-semibold">Consulta pública (view `patrimony_items_public`)</p><p>Exibe apenas itens ativos e campos não sensíveis. Valores, fornecedor, data de aquisição e observações sensíveis não são expostos nesta visão.</p></div></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[12px]">
              <thead><tr className="border-b border-line/60 text-left text-muted uppercase tracking-[0.08em] text-[10px]"><th className="py-2 pr-3">Código</th><th className="py-2 pr-3">Item</th><th className="py-2 pr-3">Categoria</th><th className="py-2 pr-3">Qtd</th><th className="py-2 pr-3">Local</th><th className="py-2 pr-3">Estado</th></tr></thead>
              <tbody>
                {publicos.length === 0 ? <tr><td colSpan={6} className="py-8 text-center text-muted">Nenhum item ativo na consulta pública.</td></tr> : publicos.map((i) => (
                  <tr key={i.id} className="border-b border-line/30 last:border-0"><td className="py-3 pr-3 font-mono text-[11px] text-brand">{i.code}</td><td className="py-3 pr-3 font-semibold text-bone">{i.name}</td><td className="py-3 pr-3 text-muted">{i.category_name || '—'}</td><td className="py-3 pr-3 text-muted">{Number(i.quantity_available).toLocaleString('pt-BR')} / {Number(i.quantity_total).toLocaleString('pt-BR')}</td><td className="py-3 pr-3 text-muted">{i.location || '—'}</td><td className="py-3 pr-3"><Badge tone={estadoTone(i.condition_state)}>{i.condition_state}</Badge></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {modalCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"><div className="w-full max-w-lg bg-[#0c1b2e] border border-white/10 rounded-2xl p-6 relative shadow-2xl my-auto">
          <h2 className="text-[18px] font-bold text-bone mb-5">{modalCat.id ? 'Editar categoria' : 'Nova categoria'}</h2>
          <form onSubmit={salvarCat} className="space-y-4">
            <Campo label="Nome" required><input value={modalCat.name} onChange={(e) => setModalCat((m) => ({ ...m, name: e.target.value }))} className={inputCls} required /></Campo>
            <Campo label="Slug"><input value={modalCat.slug || ''} onChange={(e) => setModalCat((m) => ({ ...m, slug: e.target.value }))} className={inputCls} placeholder="gerado automaticamente se vazio" /></Campo>
            <Campo label="Descrição"><textarea value={modalCat.description || ''} onChange={(e) => setModalCat((m) => ({ ...m, description: e.target.value }))} className={`${inputCls} min-h-[90px]`} /></Campo>
            <label className="flex items-center gap-2 text-[12px] text-muted"><input type="checkbox" checked={modalCat.active !== false} onChange={(e) => setModalCat((m) => ({ ...m, active: e.target.checked }))} /> Categoria ativa</label>
            <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setModalCat(null)} className="press border border-line px-4 py-2.5 text-[12px] text-muted hover:text-bone">Cancelar</button><button type="submit" disabled={salvando} className="press cut bg-brand px-5 py-2.5 text-[12px] font-bold text-ink disabled:opacity-60">{salvando ? 'Salvando...' : 'Salvar'}</button></div>
          </form>
        </div></div>
      )}

      {modalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"><div className="w-full max-w-3xl bg-[#0c1b2e] border border-white/10 rounded-2xl p-6 relative shadow-2xl my-auto">
          <h2 className="text-[18px] font-bold text-bone mb-1">{modalItem.id ? 'Editar item' : 'Novo item'}</h2>
          <p className="text-[12px] text-muted mb-5">{modalItem.id ? `Código: ${modalItem.code}` : 'Código AAAMCTN gerado automaticamente ao salvar.'}</p>
          <form onSubmit={salvarItemForm} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Campo label="Nome" required><input value={modalItem.name} onChange={(e) => setModalItem((m) => ({ ...m, name: e.target.value }))} className={inputCls} required /></Campo>
              <Campo label="Categoria"><select value={modalItem.category_id || ''} onChange={(e) => setModalItem((m) => ({ ...m, category_id: e.target.value || null }))} className={inputCls}><option value="">Sem categoria</option>{categoriasAtivas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Campo>
              <Campo label="Tipo de controle"><select value={modalItem.control_type} onChange={(e) => setModalItem((m) => ({ ...m, control_type: e.target.value }))} className={inputCls}>{TIPOS_CONTROLE.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Campo>
              <Campo label="Estado"><select value={modalItem.condition_state} onChange={(e) => setModalItem((m) => ({ ...m, condition_state: e.target.value }))} className={inputCls}>{ESTADOS_PATRIMONIO.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Campo>
              <Campo label="Quantidade total"><input type="number" min="0" step={modalItem.control_type === 'INDIVIDUAL' ? '1' : '0.01'} value={modalItem.quantity_total} onChange={(e) => setModalItem((m) => ({ ...m, quantity_total: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Quantidade disponível"><input type="number" min="0" step={modalItem.control_type === 'INDIVIDUAL' ? '1' : '0.01'} value={modalItem.quantity_available} onChange={(e) => setModalItem((m) => ({ ...m, quantity_available: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Localização"><input value={modalItem.location || ''} onChange={(e) => setModalItem((m) => ({ ...m, location: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Foto (URL)"><input value={modalItem.photo_url || ''} onChange={(e) => setModalItem((m) => ({ ...m, photo_url: e.target.value }))} className={inputCls} placeholder="https://..." /></Campo>
            </div>
            <div className="border border-gold/20 bg-gold/5 p-4 space-y-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">Campos sensíveis (gestores)</p>
              <div className="grid gap-4 md:grid-cols-3">
                <Campo label="Valor estimado (R$)"><input type="number" min="0" step="0.01" value={modalItem.estimated_value ?? ''} onChange={(e) => setModalItem((m) => ({ ...m, estimated_value: e.target.value }))} className={inputCls} /></Campo>
                <Campo label="Data de aquisição"><input type="date" value={modalItem.acquisition_date || ''} onChange={(e) => setModalItem((m) => ({ ...m, acquisition_date: e.target.value }))} className={inputCls} /></Campo>
                <Campo label="Fornecedor"><input value={modalItem.supplier || ''} onChange={(e) => setModalItem((m) => ({ ...m, supplier: e.target.value }))} className={inputCls} /></Campo>
              </div>
            </div>
            <Campo label="Descrição"><textarea value={modalItem.description || ''} onChange={(e) => setModalItem((m) => ({ ...m, description: e.target.value }))} className={`${inputCls} min-h-[70px]`} /></Campo>
            <Campo label="Observações"><textarea value={modalItem.notes || ''} onChange={(e) => setModalItem((m) => ({ ...m, notes: e.target.value }))} className={`${inputCls} min-h-[70px]`} /></Campo>
            <label className="flex items-center gap-2 text-[12px] text-muted"><input type="checkbox" checked={modalItem.active !== false} onChange={(e) => setModalItem((m) => ({ ...m, active: e.target.checked }))} /> Item ativo (baixa/arquivamento usa inativo)</label>
            <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setModalItem(null)} className="press border border-line px-4 py-2.5 text-[12px] text-muted hover:text-bone">Cancelar</button><button type="submit" disabled={salvando} className="press cut bg-brand px-5 py-2.5 text-[12px] font-bold text-ink disabled:opacity-60">{salvando ? 'Salvando...' : 'Salvar item'}</button></div>
          </form>
        </div></div>
      )}

      {modalMov && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"><div className="w-full max-w-2xl bg-[#0c1b2e] border border-white/10 rounded-2xl p-6 relative shadow-2xl my-auto">
          <h2 className="text-[18px] font-bold text-bone mb-5">Registrar movimentação</h2>
          <form onSubmit={salvarMov} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Campo label="Item" required><select value={modalMov.item_id} onChange={(e) => { const it = itens.find((x) => x.id === e.target.value); setModalMov((m) => ({ ...m, item_id: e.target.value, origin_location: it?.location || m.origin_location, new_quantity_total: it?.quantity_total ?? '', new_quantity_available: it?.quantity_available ?? '' })) }} className={inputCls} required><option value="">Selecione...</option>{itens.filter((i) => i.active || i.id === modalMov.item_id).map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}</option>)}</select></Campo>
              <Campo label="Tipo" required><select value={modalMov.movement_type} onChange={(e) => setModalMov((m) => ({ ...m, movement_type: e.target.value }))} className={inputCls}>{TIPOS_MOVIMENTACAO.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Campo>
              {modalMov.movement_type !== 'AJUSTE' ? (
                <Campo label="Quantidade" required><input type="number" min="0.01" step="0.01" required value={modalMov.quantity} onChange={(e) => setModalMov((m) => ({ ...m, quantity: e.target.value }))} className={inputCls} /></Campo>
              ) : (<>
                <Campo label="Novo total" required><input type="number" min="0" step="0.01" required value={modalMov.new_quantity_total} onChange={(e) => setModalMov((m) => ({ ...m, new_quantity_total: e.target.value }))} className={inputCls} /></Campo>
                <Campo label="Novo disponível" required><input type="number" min="0" step="0.01" required value={modalMov.new_quantity_available} onChange={(e) => setModalMov((m) => ({ ...m, new_quantity_available: e.target.value }))} className={inputCls} /></Campo>
              </>)}
              <Campo label="Data/hora"><input type="datetime-local" value={modalMov.movement_date} onChange={(e) => setModalMov((m) => ({ ...m, movement_date: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Origem"><input value={modalMov.origin_location || ''} onChange={(e) => setModalMov((m) => ({ ...m, origin_location: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Destino"><input value={modalMov.destination_location || ''} onChange={(e) => setModalMov((m) => ({ ...m, destination_location: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Responsável"><input value={modalMov.responsible_name || ''} onChange={(e) => setModalMov((m) => ({ ...m, responsible_name: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Autorizado por"><input value={modalMov.authorized_by || ''} onChange={(e) => setModalMov((m) => ({ ...m, authorized_by: e.target.value }))} className={inputCls} /></Campo>
            </div>
            <Campo label="Motivo"><input value={modalMov.reason || ''} onChange={(e) => setModalMov((m) => ({ ...m, reason: e.target.value }))} className={inputCls} /></Campo>
            <Campo label="Observações"><textarea value={modalMov.notes || ''} onChange={(e) => setModalMov((m) => ({ ...m, notes: e.target.value }))} className={`${inputCls} min-h-[70px]`} /></Campo>
            <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setModalMov(null)} className="press border border-line px-4 py-2.5 text-[12px] text-muted hover:text-bone">Cancelar</button><button type="submit" disabled={salvando} className="press cut bg-brand px-5 py-2.5 text-[12px] font-bold text-ink disabled:opacity-60">{salvando ? 'Registrando...' : 'Registrar'}</button></div>
          </form>
        </div></div>
      )}
    </div>
  )
}
