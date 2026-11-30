import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Megaphone, RefreshCw, Plus, X, Save, Copy, ExternalLink, Link2,
  CalendarDays, Clock3, Image as ImageIcon, FileText, FolderOpen, Trash2, Pencil, Eye, CheckCircle2, Loader2, ChevronLeft, ChevronRight, LayoutGrid, Calendar as CalendarIcon,
} from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { numero } from '../lib/format'
import {
  listarPosts, salvarPost, atualizarStatusPost, excluirPost,
  listarMediaLinks, salvarMediaLink, excluirMediaLink,
  listarEventosVinculo, listarModalidadesVinculo,
} from '../lib/marketingApi'

const inputCls = 'field !pl-3 py-2 text-[13px]'
const STATUS_COLS = [
  { value: 'IDEIA', label: 'Ideias', icon: '💡', tone: 'border-line/70' },
  { value: 'EM_PRODUCAO', label: 'Em Produção', icon: '🎨', tone: 'border-amber-400/30' },
  { value: 'APROVACAO', label: 'Aguardando Aprovação', icon: '⏳', tone: 'border-brand/30' },
  { value: 'AGENDADO', label: 'Agendado', icon: '📅', tone: 'border-violet-400/30' },
  { value: 'POSTADO', label: 'Postado', icon: '✅', tone: 'border-emerald-400/30' },
]
const FORMAT_OPTS = [
  { value: 'REELS', label: 'Reels' },
  { value: 'CARROSSEL', label: 'Carrossel' },
  { value: 'FEED', label: 'Feed' },
  { value: 'STORIES', label: 'Stories' },
]
const MEDIA_CATS = [
  { value: 'DRIVE_FOTOS', label: 'Drive Fotos', Icon: ImageIcon },
  { value: 'LOGOS_VETOR', label: 'Logos / Vetor', Icon: FolderOpen },
  { value: 'DOCUMENTOS', label: 'Documentos', Icon: FileText },
  { value: 'OUTRO', label: 'Outro', Icon: Link2 },
]

const statusLabel = (v) => STATUS_COLS.find((o) => o.value === v)?.label || v
const formatLabel = (v) => FORMAT_OPTS.find((o) => o.value === v)?.label || v
const fmtDate = (iso) => {
  if (!iso) return '—'
  const [y, m, d] = String(iso).slice(0, 10).split('-')
  if (!y || !m || !d) return '—'
  return `${d}/${m}/${y}`
}
const fmtTime = (t) => (t ? String(t).slice(0, 5) : '')
const fmtDateTime = (p) => {
  const d = fmtDate(p.publish_date)
  const t = fmtTime(p.publish_time)
  if (d === '—' && !t) return 'Sem data'
  return t ? `${d} ${t}` : d
}
const postDateObj = (p) => {
  if (!p.publish_date) return null
  const d = new Date(`${String(p.publish_date).slice(0, 10)}T${String(p.publish_time || '00:00').slice(0, 5)}:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

function Campo({ label, children, required, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
    </label>
  )
}

function Modal({ title, subtitle, onClose, children, wide = false }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
      <div className={`panel relative my-6 w-full ${wide ? 'max-w-4xl' : 'max-w-2xl'} p-5 sm:p-6`}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            {subtitle && <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">{subtitle}</p>}
            <h2 className="text-[18px] font-bold">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone" aria-label="Fechar"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const emptyPost = () => ({
  title: '', caption: '', format: 'FEED', status: 'IDEIA',
  publish_date: '', publish_time: '', responsible: '', asset_url: '', event_id: '', sport_modality_id: '',
})
const emptyMedia = () => ({ name: '', category: 'DRIVE_FOTOS', url: '', description: '' })

function monthDays(year, month) {
  const first = new Date(year, month, 1)
  const start = new Date(first)
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7)) // Monday start
  const days = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    days.push(d)
  }
  return days
}

export default function Marketing() {
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [tab, setTab] = useState('posts')
  const [viewMode, setViewMode] = useState('kanban') // kanban | calendario
  const [posts, setPosts] = useState([])
  const [mediaLinks, setMediaLinks] = useState([])
  const [eventos, setEventos] = useState([])
  const [modalidades, setModalidades] = useState([])

  const [editPost, setEditPost] = useState(null)
  const [viewPost, setViewPost] = useState(null)
  const [savingPost, setSavingPost] = useState(false)
  const [editMedia, setEditMedia] = useState(null)
  const [savingMedia, setSavingMedia] = useState(false)

  const now = new Date()
  const [calMonth, setCalMonth] = useState(now.getMonth())
  const [calYear, setCalYear] = useState(now.getFullYear())

  const carregar = useCallback(async () => {
    setLoading(true); setErro('')
    try {
      const [p, m] = await Promise.all([listarPosts(), listarMediaLinks()])
      setPosts(p); setMediaLinks(m)
    } catch (e) { setErro(e?.message || 'Erro ao carregar Marketing.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { carregar() }, [carregar])
  useEffect(() => {
    let alive = true
    Promise.all([listarEventosVinculo(), listarModalidadesVinculo()]).then(([ev, mod]) => {
      if (!alive) return
      setEventos(ev); setModalidades(mod)
    })
    return () => { alive = false }
  }, [])

  const metricas = useMemo(() => {
    const today = new Date()
    const startWeek = new Date(today); startWeek.setDate(today.getDate() - 7)
    const month = today.getMonth(); const year = today.getFullYear()
    const inWeek = posts.filter((p) => { const d = postDateObj(p) || new Date(p.created_at); return !Number.isNaN(d.getTime()) && d >= startWeek })
    const inMonthPublished = posts.filter((p) => {
      if (p.status !== 'POSTADO') return false
      const d = postDateObj(p) || new Date(p.updated_at || p.created_at)
      return !Number.isNaN(d.getTime()) && d.getMonth() === month && d.getFullYear() === year
    })
    return {
      semana: inWeek.length,
      producao: posts.filter((p) => p.status === 'EM_PRODUCAO').length,
      aprovacao: posts.filter((p) => p.status === 'APROVACAO').length,
      publicadosMes: inMonthPublished.length,
    }
  }, [posts])

  const abrirNovoPost = () => setEditPost(emptyPost())
  const abrirEditarPost = (p) => setEditPost({
    ...p,
    publish_date: p.publish_date ? String(p.publish_date).slice(0, 10) : '',
    publish_time: p.publish_time ? String(p.publish_time).slice(0, 5) : '',
    event_id: p.event_id || '',
    sport_modality_id: p.sport_modality_id || '',
  })

  const onSalvarPost = async (e) => {
    e.preventDefault()
    setSavingPost(true)
    try {
      const saved = await salvarPost(editPost)
      setPosts((prev) => {
        const idx = prev.findIndex((p) => p.id === saved.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [saved, ...prev]
      })
      setEditPost(null)
      push(editPost.id ? 'Post atualizado.' : 'Post criado.')
    } catch (err) { push(err?.message || 'Erro ao salvar post.', 'erro') }
    finally { setSavingPost(false) }
  }

  const onMudarStatus = async (post, status) => {
    try {
      const saved = await atualizarStatusPost(post.id, status)
      setPosts((prev) => prev.map((p) => p.id === saved.id ? saved : p))
      setViewPost((v) => v?.id === saved.id ? saved : v)
      push(`Status: ${statusLabel(status)}.`)
    } catch (err) { push(err?.message || 'Erro ao atualizar status.', 'erro') }
  }

  const onExcluirPost = async (post) => {
    if (!window.confirm(`Excluir o post "${post.title}"?`)) return
    try {
      await excluirPost(post.id)
      setPosts((prev) => prev.filter((p) => p.id !== post.id))
      setViewPost(null); setEditPost(null)
      push('Post excluído.')
    } catch (err) { push(err?.message || 'Erro ao excluir post.', 'erro') }
  }

  const copiarLegenda = async (text) => {
    const value = String(text || '').trim()
    if (!value) return push('Este post não tem legenda.', 'erro')
    try { await navigator.clipboard.writeText(value); push('Legenda copiada!') }
    catch { push('Não foi possível copiar a legenda.', 'erro') }
  }

  const onSalvarMedia = async (e) => {
    e.preventDefault()
    setSavingMedia(true)
    try {
      const saved = await salvarMediaLink(editMedia)
      setMediaLinks((prev) => {
        const idx = prev.findIndex((m) => m.id === saved.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [saved, ...prev]
      })
      setEditMedia(null)
      push(editMedia.id ? 'Link atualizado.' : 'Link de mídia adicionado.')
    } catch (err) { push(err?.message || 'Erro ao salvar link.', 'erro') }
    finally { setSavingMedia(false) }
  }

  const onExcluirMedia = async (m) => {
    if (!window.confirm(`Excluir o link "${m.name}"?`)) return
    try { await excluirMediaLink(m.id); setMediaLinks((prev) => prev.filter((x) => x.id !== m.id)); push('Link removido.') }
    catch (err) { push(err?.message || 'Erro ao excluir link.', 'erro') }
  }

  const days = useMemo(() => monthDays(calYear, calMonth), [calYear, calMonth])
  const postsByDay = useMemo(() => {
    const map = new Map()
    for (const p of posts) {
      if (!p.publish_date) continue
      const key = String(p.publish_date).slice(0, 10)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(p)
    }
    return map
  }, [posts])

  const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · marketing</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Megaphone size={26} className="text-brand" /> Marketing
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Cronograma de posts, aprovação de conteúdo e central de mídia.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
          {tab === 'posts'
            ? <button type="button" onClick={abrirNovoPost} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Novo Post</button>
            : <button type="button" onClick={() => setEditMedia(emptyMedia())} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Novo Link de Mídia</button>}
        </div>
      </header>

      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 stagger-enter">
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Posts da Semana</p><CalendarDays size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-bone">{numero(metricas.semana)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Em Produção</p><Loader2 size={14} className="text-amber-300/80" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-amber-300">{numero(metricas.producao)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Aguardando Aprovação</p><Eye size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-brand">{numero(metricas.aprovacao)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Publicados no Mês</p><CheckCircle2 size={14} className="text-emerald-400/80" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-emerald-400">{numero(metricas.publicadosMes)}</p></div>
      </section>

      <div className="flex flex-wrap gap-2 border-b border-line/60 pb-3">
        <button type="button" onClick={() => setTab('posts')} className={`press px-3 py-2 text-[12px] font-semibold border ${tab === 'posts' ? 'border-brand/35 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>Cronograma</button>
        <button type="button" onClick={() => setTab('midia')} className={`press px-3 py-2 text-[12px] font-semibold border ${tab === 'midia' ? 'border-brand/35 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}>Central de Mídia</button>
      </div>

      {tab === 'posts' && (
        <section className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setViewMode('kanban')} className={`press px-3 py-2 text-[12px] font-semibold border inline-flex items-center gap-2 ${viewMode === 'kanban' ? 'border-brand/35 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}><LayoutGrid size={14} /> Quadro Trello</button>
            <button type="button" onClick={() => setViewMode('calendario')} className={`press px-3 py-2 text-[12px] font-semibold border inline-flex items-center gap-2 ${viewMode === 'calendario' ? 'border-brand/35 bg-brand/10 text-brand' : 'border-line text-muted hover:text-bone'}`}><CalendarIcon size={14} /> Calendário Mensal</button>
          </div>

          {viewMode === 'kanban' && (
            <div className="grid gap-3 xl:grid-cols-5 stagger-enter">
              {STATUS_COLS.map((col) => {
                const colPosts = posts.filter((p) => p.status === col.value)
                return (
                  <div key={col.value} className={`panel p-3 border-t-2 ${col.tone} min-h-[320px]`}>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-[12px] font-bold text-bone flex items-center gap-1.5"><span>{col.icon}</span> {col.label}</h3>
                      <span className="text-[10px] text-muted border border-line px-1.5 py-0.5 tnum">{colPosts.length}</span>
                    </div>
                    <div className="space-y-2.5">
                      {loading ? <p className="text-[11px] text-muted">Carregando...</p>
                      : colPosts.length === 0 ? <p className="text-[11px] text-muted border border-dashed border-line/60 px-2 py-3 text-center">Sem posts</p>
                      : colPosts.map((p) => {
                        const idx = STATUS_COLS.findIndex((s) => s.value === p.status)
                        const prev = STATUS_COLS[idx - 1]
                        const next = STATUS_COLS[idx + 1]
                        return (
                          <article key={p.id} className="border border-line/70 bg-ink/25 p-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <span className="inline-flex border border-brand/35 bg-brand/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-brand">{formatLabel(p.format)}</span>
                              <div className="flex gap-1">
                                <button type="button" onClick={() => setViewPost(p)} className="press text-muted hover:text-bone" title="Visualizar"><Eye size={13} /></button>
                                <button type="button" onClick={() => abrirEditarPost(p)} className="press text-muted hover:text-bone" title="Editar"><Pencil size={13} /></button>
                              </div>
                            </div>
                            <p className="text-[12px] font-semibold text-bone leading-snug">{p.title}</p>
                            <div className="text-[11px] text-muted space-y-0.5">
                              <p className="inline-flex items-center gap-1"><Clock3 size={11} /> {fmtDateTime(p)}</p>
                              <p>Resp.: <span className="text-bone/90">{p.responsible || '—'}</span></p>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <button type="button" onClick={() => copiarLegenda(p.caption)} className="press border border-brand/30 bg-brand/5 px-2 py-1 text-[10px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><Copy size={11} /> Copiar Legenda</button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {prev && <button type="button" onClick={() => onMudarStatus(p, prev.value)} className="press border border-line px-2 py-1 text-[10px] text-muted hover:text-bone">← {prev.label}</button>}
                              {next && <button type="button" onClick={() => onMudarStatus(p, next.value)} className="press border border-line px-2 py-1 text-[10px] text-muted hover:text-bone">{next.label} →</button>}
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {viewMode === 'calendario' && (
            <div className="panel p-4 sm:p-5">
              <div className="flex items-center justify-between mb-4 gap-3">
                <button type="button" onClick={() => { const d = new Date(calYear, calMonth - 1, 1); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()) }} className="press border border-line px-2.5 py-2 text-muted hover:text-bone"><ChevronLeft size={16} /></button>
                <h3 className="text-[14px] font-bold capitalize">{monthLabel}</h3>
                <button type="button" onClick={() => { const d = new Date(calYear, calMonth + 1, 1); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()) }} className="press border border-line px-2.5 py-2 text-muted hover:text-bone"><ChevronRight size={16} /></button>
              </div>
              <div className="grid grid-cols-7 gap-px bg-line/40 border border-line/40">
                {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => (
                  <div key={d} className="bg-[#0a1626] px-2 py-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted text-center">{d}</div>
                ))}
                {days.map((d) => {
                  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                  const inMonth = d.getMonth() === calMonth
                  const dayPosts = postsByDay.get(key) || []
                  const isToday = key === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
                  return (
                    <div key={key} className={`bg-[#081422] min-h-[110px] p-1.5 ${inMonth ? '' : 'opacity-40'}`}>
                      <div className={`text-[11px] mb-1 inline-grid size-6 place-items-center ${isToday ? 'bg-brand text-ink font-bold' : 'text-muted'}`}>{d.getDate()}</div>
                      <div className="space-y-1">
                        {dayPosts.slice(0, 3).map((p) => (
                          <button key={p.id} type="button" onClick={() => setViewPost(p)} className="press w-full text-left border border-brand/25 bg-brand/10 px-1.5 py-1 text-[10px] text-bone truncate" title={p.title}>
                            <span className="text-brand mr-1">{formatLabel(p.format).slice(0, 1)}</span>{p.title}
                          </button>
                        ))}
                        {dayPosts.length > 3 && <p className="text-[10px] text-muted px-1">+{dayPosts.length - 3} mais</p>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'midia' && (
        <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 stagger-enter">
            {MEDIA_CATS.filter((c) => c.value !== 'OUTRO').map((c) => {
              const Icon = c.Icon
              const count = mediaLinks.filter((m) => m.category === c.value).length
              return (
                <div key={c.value} className="panel p-4">
                  <div className="flex items-center justify-between"><p className="text-[11px] uppercase tracking-[0.14em] text-muted">{c.label}</p><Icon size={14} className="text-brand/70" /></div>
                  <p className="mt-1 text-[22px] font-extrabold tnum text-bone">{numero(count)}</p>
                  <p className="text-[11px] text-muted">links cadastrados</p>
                </div>
              )
            })}
          </div>
          <div className="panel p-4 sm:p-5">
            <div className="flex items-center justify-between mb-4"><h2 className="text-[14px] font-bold">Links de Mídia</h2><p className="text-[11px] text-muted">Artes, fotos, logos e documentos.</p></div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 stagger-enter">
              {loading ? <p className="text-[12px] text-muted">Carregando...</p>
              : mediaLinks.length === 0 ? <p className="text-[12px] text-muted">Nenhum link cadastrado.</p>
              : mediaLinks.map((m) => {
                const cat = MEDIA_CATS.find((c) => c.value === m.category) || MEDIA_CATS[3]
                const Icon = cat.Icon
                return (
                  <div key={m.id} className="border border-line/70 bg-ink/20 p-4">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-brand inline-flex items-center gap-1"><Icon size={12} /> {cat.label}</p>
                    <h3 className="text-[14px] font-bold text-bone mt-1 truncate">{m.name}</h3>
                    {m.description && <p className="text-[11px] text-muted mt-1 line-clamp-2">{m.description}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={m.url} target="_blank" rel="noreferrer" className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><ExternalLink size={12} /> Abrir link</a>
                      <button type="button" onClick={() => setEditMedia({ ...m })} className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Pencil size={12} /> Editar</button>
                      <button type="button" onClick={() => onExcluirMedia(m)} className="press border border-danger/30 px-2.5 py-1.5 text-[11px] text-danger hover:bg-danger/10 inline-flex items-center gap-1"><Trash2 size={12} /> Excluir</button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {viewPost && (
        <Modal title={viewPost.title} subtitle="Visualização de post" onClose={() => setViewPost(null)} wide>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="inline-flex border border-brand/35 bg-brand/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-brand">{formatLabel(viewPost.format)}</span>
              <span className="text-[11px] text-muted inline-flex items-center gap-1"><Clock3 size={12} /> {fmtDateTime(viewPost)}</span>
              <span className="text-[11px] text-muted">Status: <span className="text-bone">{statusLabel(viewPost.status)}</span></span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-[12px]">
              <div className="border border-line/60 bg-ink/20 p-3"><p className="text-muted text-[11px]">Responsável</p><p className="text-bone font-medium mt-0.5">{viewPost.responsible || '—'}</p></div>
              <div className="border border-line/60 bg-ink/20 p-3"><p className="text-muted text-[11px]">Arte / Drive / Canva</p>{viewPost.asset_url ? <a href={viewPost.asset_url} target="_blank" rel="noreferrer" className="text-brand hover:text-[#63d2ff] inline-flex items-center gap-1 mt-0.5"><ExternalLink size={12} /> Abrir link</a> : <p className="text-bone mt-0.5">—</p>}</div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-medium text-muted">Legenda (Copy)</p>
                <button type="button" onClick={() => copiarLegenda(viewPost.caption)} className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><Copy size={12} /> Copiar Legenda</button>
              </div>
              <pre className="whitespace-pre-wrap break-words border border-line/60 bg-[#081422] p-3 text-[12px] text-bone min-h-[120px] font-sans">{viewPost.caption || 'Sem legenda.'}</pre>
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              <button type="button" onClick={() => { setViewPost(null); abrirEditarPost(viewPost) }} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-1.5"><Pencil size={13} /> Editar</button>
              <button type="button" onClick={() => onExcluirPost(viewPost)} className="press border border-danger/30 px-3 py-2 text-[12px] text-danger hover:bg-danger/10 inline-flex items-center gap-1.5"><Trash2 size={13} /> Excluir</button>
            </div>
          </div>
        </Modal>
      )}

      {editPost && (
        <Modal title={editPost.id ? 'Editar post' : 'Novo Post'} subtitle="Marketing" onClose={() => !savingPost && setEditPost(null)} wide>
          <form onSubmit={onSalvarPost} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Título" required className="sm:col-span-2"><input value={editPost.title} onChange={(e) => setEditPost((p) => ({ ...p, title: e.target.value }))} className={inputCls} required /></Campo>
              <Campo label="Formato" required>
                <select value={editPost.format} onChange={(e) => setEditPost((p) => ({ ...p, format: e.target.value }))} className={inputCls}>
                  {FORMAT_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Campo>
              <Campo label="Status" required>
                <select value={editPost.status} onChange={(e) => setEditPost((p) => ({ ...p, status: e.target.value }))} className={inputCls}>
                  {STATUS_COLS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Campo>
              <Campo label="Data de publicação"><input type="date" value={editPost.publish_date || ''} onChange={(e) => setEditPost((p) => ({ ...p, publish_date: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Hora de publicação"><input type="time" value={editPost.publish_time || ''} onChange={(e) => setEditPost((p) => ({ ...p, publish_time: e.target.value }))} className={inputCls} /></Campo>
              <Campo label="Responsável" className="sm:col-span-2"><input value={editPost.responsible || ''} onChange={(e) => setEditPost((p) => ({ ...p, responsible: e.target.value }))} className={inputCls} placeholder="Nome do responsável" /></Campo>
              <Campo label="Link da arte (Drive/Canva)" className="sm:col-span-2"><input value={editPost.asset_url || ''} onChange={(e) => setEditPost((p) => ({ ...p, asset_url: e.target.value }))} className={inputCls} placeholder="https://..." /></Campo>
              <Campo label="Vínculo com evento (opcional)">
                <select value={editPost.event_id || ''} onChange={(e) => setEditPost((p) => ({ ...p, event_id: e.target.value }))} className={inputCls}>
                  <option value="">Sem vínculo</option>
                  {eventos.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
                </select>
              </Campo>
              <Campo label="Vínculo com modalidade (opcional)">
                <select value={editPost.sport_modality_id || ''} onChange={(e) => setEditPost((p) => ({ ...p, sport_modality_id: e.target.value }))} className={inputCls}>
                  <option value="">Sem vínculo</option>
                  {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </Campo>
              <Campo label="Legenda (Copy)" className="sm:col-span-2"><textarea value={editPost.caption || ''} onChange={(e) => setEditPost((p) => ({ ...p, caption: e.target.value }))} className={`${inputCls} min-h-[140px] resize-y`} placeholder="Escreva a legenda do post..." /></Campo>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setEditPost(null)} disabled={savingPost} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={savingPost} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {savingPost ? 'Salvando...' : 'Salvar post'}</button>
            </div>
          </form>
        </Modal>
      )}

      {editMedia && (
        <Modal title={editMedia.id ? 'Editar link de mídia' : 'Novo Link de Mídia'} subtitle="Central de Mídia" onClose={() => !savingMedia && setEditMedia(null)}>
          <form onSubmit={onSalvarMedia} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required className="sm:col-span-2"><input value={editMedia.name} onChange={(e) => setEditMedia((m) => ({ ...m, name: e.target.value }))} className={inputCls} required /></Campo>
              <Campo label="Categoria" required>
                <select value={editMedia.category} onChange={(e) => setEditMedia((m) => ({ ...m, category: e.target.value }))} className={inputCls}>
                  {MEDIA_CATS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </Campo>
              <Campo label="URL" required><input value={editMedia.url} onChange={(e) => setEditMedia((m) => ({ ...m, url: e.target.value }))} className={inputCls} placeholder="https://..." required /></Campo>
              <Campo label="Descrição" className="sm:col-span-2"><input value={editMedia.description || ''} onChange={(e) => setEditMedia((m) => ({ ...m, description: e.target.value }))} className={inputCls} placeholder="Opcional" /></Campo>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setEditMedia(null)} disabled={savingMedia} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={savingMedia} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {savingMedia ? 'Salvando...' : 'Salvar link'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
