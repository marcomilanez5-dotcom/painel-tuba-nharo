import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Save, Plus, FileText, Users, AlertTriangle } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { obterAta, atualizarAta, listarPessoasDiretorio, TIPOS_REUNIAO } from '../lib/secretariaApi'

const inputCls = 'field !pl-3 py-2.5 text-[13px]'

function Campo({ label, children, required, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[11px] font-medium text-muted">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
    </label>
  )
}

const STATUS_ATA = ['APROVADA', 'RASCUNHO', 'ARQUIVADA']

function pessoaParaParticipante(p) {
  const role = p.person_type === 'DIRETORIA' ? (p.position || 'Diretoria') : (p.position || 'Atleticano')
  return {
    person_id: p.id,
    participant_name: p.full_name,
    participant_role: role,
    status: 'PRESENTE',
    justification: '',
    isGuest: false,
  }
}

function participantesPorTipo(tipo, pessoas) {
  const ativos = (pessoas || []).filter((p) => p.active)
  const diretoria = ativos.filter((p) => p.person_type === 'DIRETORIA')
  const atleticanos = ativos.filter((p) => p.person_type === 'ATLETICANO')
  if (tipo === 'ASSEMBLEIA_GERAL') return [...diretoria, ...atleticanos].map(pessoaParaParticipante)
  if (tipo === 'EXTRAORDINARIA') return []
  return diretoria.map(pessoaParaParticipante)
}

function dedupeAttendance(list) {
  const seen = new Set()
  const out = []
  for (const a of list) {
    const key = a.person_id ? `id:${a.person_id}` : `name:${String(a.participant_name || '').toLowerCase()}::${String(a.participant_role || '').toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(a)
  }
  return out
}

export default function EditarAta() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [novoMembro, setNovoMembro] = useState('')
  const [form, setForm] = useState(null)
  const [pessoas, setPessoas] = useState([])
  const ataCarregadaRef = useRef(false)
  const ultimoTipoRef = useRef('')

  useEffect(() => {
    let alive = true
    ;(async () => {
      setLoading(true)
      setErro('')
      try {
        const [ata, pessoasAtivas] = await Promise.all([
          obterAta(id),
          listarPessoasDiretorio({ active: true }).catch(() => []),
        ])
        if (!alive) return
        setPessoas(pessoasAtivas || [])
        if (!ata) {
          setErro('Ata não encontrada.')
          setForm(null)
          return
        }
        ultimoTipoRef.current = ata.meeting_type || 'DIRETORIA'
        ataCarregadaRef.current = true
        setForm({
          id: ata.id,
          title: ata.title || '',
          meeting_type: ata.meeting_type || 'DIRETORIA',
          meeting_date: ata.meeting_date || '',
          meeting_time: ata.meeting_time || '',
          location: ata.location || '',
          google_drive_url: ata.google_drive_url || '',
          topics: ata.topics || '',
          decisions: ata.decisions || '',
          status: ata.status || 'APROVADA',
          attendance: Array.isArray(ata.attendance) ? ata.attendance.map((a) => ({
            id: a.id,
            participant_name: a.participant_name || '',
            participant_role: a.participant_role || 'Membro',
            status: a.status || 'PRESENTE',
            justification: a.justification || '',
            isGuest: false,
          })) : [],
        })
      } catch (e) {
        if (!alive) return
        setErro(e?.message || 'Erro ao carregar ata.')
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [id])

  useEffect(() => {
    if (!ataCarregadaRef.current || !form) return
    if (form.meeting_type === ultimoTipoRef.current) return
    ultimoTipoRef.current = form.meeting_type
    setForm((o) => {
      if (!o) return o
      const guests = (o.attendance || []).filter((a) => a.isGuest)
      const auto = participantesPorTipo(o.meeting_type, pessoas)
      return { ...o, attendance: dedupeAttendance([...auto, ...guests]) }
    })
  }, [form?.meeting_type, pessoas])

  const set = (k, v) => setForm((o) => ({ ...o, [k]: v }))
  const setAtt = (idx, patch) => setForm((o) => ({
    ...o,
    attendance: (o.attendance || []).map((a, i) => i === idx ? { ...a, ...patch } : a),
  }))

  const puxarDiretores = () => {
    const diretoria = (pessoas || []).filter((p) => p.active && p.person_type === 'DIRETORIA').map(pessoaParaParticipante)
    setForm((o) => ({ ...o, attendance: dedupeAttendance([...(o.attendance || []), ...diretoria]) }))
  }

  const adicionarMembro = () => {
    const nome = novoMembro.trim()
    if (!nome) return
    setForm((o) => ({
      ...o,
      attendance: dedupeAttendance([...(o.attendance || []), { participant_name: nome, participant_role: 'Convidado', status: 'PRESENTE', justification: '', isGuest: true }]),
    }))
    setNovoMembro('')
  }

  const removerParticipante = (idx) => {
    setForm((o) => ({ ...o, attendance: (o.attendance || []).filter((_, i) => i !== idx) }))
  }

  const salvar = async (e) => {
    e.preventDefault()
    if (!form?.title?.trim()) return push('Título da reunião é obrigatório.', 'erro')
    if (!form?.meeting_date) return push('Data da reunião é obrigatória.', 'erro')
    setSalvando(true)
    try {
      await atualizarAta(id, form)
      push('Ata atualizada com sucesso.')
      navigate('/admin/d/secretaria', { state: { tab: 'atas' } })
    } catch (err) {
      push(err?.message || 'Erro ao salvar alterações da ata.', 'erro')
    } finally {
      setSalvando(false)
    }
  }

  if (loading) {
    return <div className="panel p-6 text-[13px] text-muted">Carregando ata...</div>
  }

  if (erro || !form) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => navigate('/admin/d/secretaria', { state: { tab: 'atas' } })} className="press inline-flex items-center gap-2 text-[12px] text-muted hover:text-bone">
          <ArrowLeft size={14} /> Voltar para Secretaria
        </button>
        <div className="panel p-6">
          <div className="flex items-start gap-3 text-[#ff8b96]">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Não foi possível abrir a ata</p>
              <p className="text-[13px] mt-1">{erro || 'Ata inexistente.'}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5 pb-28">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <button type="button" onClick={() => navigate('/admin/d/secretaria', { state: { tab: 'atas' } })} className="press inline-flex items-center gap-2 text-[12px] text-muted hover:text-bone mb-3">
            <ArrowLeft size={14} /> Voltar para Secretaria
          </button>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · secretaria</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[36px]">
            <FileText size={28} className="text-brand" /> Editar Ata Oficial
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Livro ata da AAAMCTN</p>
        </div>
      </header>

      <form onSubmit={salvar} className="space-y-5">
        <section className="panel p-5 sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand mb-4">Bloco 1 · Dados Gerais</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Campo label="Título da Reunião" required className="md:col-span-2 xl:col-span-2">
              <input value={form.title} onChange={(e) => set('title', e.target.value)} className={inputCls} required />
            </Campo>
            <Campo label="Tipo de Reunião" required>
              <select value={form.meeting_type} onChange={(e) => set('meeting_type', e.target.value)} className={inputCls}>
                {TIPOS_REUNIAO.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Campo>
            <Campo label="Data" required>
              <input type="date" value={form.meeting_date || ''} onChange={(e) => set('meeting_date', e.target.value)} className={inputCls} required />
            </Campo>
            <Campo label="Horário">
              <input type="time" value={form.meeting_time || ''} onChange={(e) => set('meeting_time', e.target.value)} className={inputCls} />
            </Campo>
            <Campo label="Status">
              <select value={form.status || 'APROVADA'} onChange={(e) => set('status', e.target.value)} className={inputCls}>
                {STATUS_ATA.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Campo>
            <Campo label="Local">
              <input value={form.location || ''} onChange={(e) => set('location', e.target.value)} className={inputCls} placeholder="Salinha da Atlética" />
            </Campo>
            <Campo label="Link do Google Drive/Docs" className="md:col-span-2 xl:col-span-3">
              <input value={form.google_drive_url || ''} onChange={(e) => set('google_drive_url', e.target.value)} className={inputCls} placeholder="https://drive.google.com/..." />
            </Campo>
          </div>
        </section>

        <section className="panel p-5 sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand mb-4">Bloco 2 · Redação da Ata</p>
          <div className="grid gap-5 xl:grid-cols-2">
            <Campo label="Pautas Discutidas">
              <textarea value={form.topics || ''} onChange={(e) => set('topics', e.target.value)} className={`${inputCls} min-h-[260px] resize-y leading-relaxed`} />
            </Campo>
            <Campo label="Decisões e Deliberações">
              <textarea value={form.decisions || ''} onChange={(e) => set('decisions', e.target.value)} className={`${inputCls} min-h-[260px] resize-y leading-relaxed`} />
            </Campo>
          </div>
        </section>

        <section className="panel p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Bloco 3 · Chamada de Participantes Dinâmica</p>
              <p className="text-[12px] text-muted mt-1">
                {form.meeting_type === 'DIRETORIA' && 'Diretoria ativa carregada automaticamente.'}
                {form.meeting_type === 'ASSEMBLEIA_GERAL' && 'Diretoria e atleticanos ativos carregados automaticamente.'}
                {form.meeting_type === 'EXTRAORDINARIA' && 'Seleção manual: adicione os participantes desta reunião.'}
                {' '}Total: {(form.attendance || []).length}.
              </p>
            </div>
            <button type="button" onClick={puxarDiretores} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2"><Users size={14} /> Puxar Diretores</button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row mb-4">
            <input value={novoMembro} onChange={(e) => setNovoMembro(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarMembro() } }} className={`${inputCls} flex-1`} placeholder="Nome do convidado/membro avulso..." />
            <button type="button" onClick={adicionarMembro} className="press border border-line px-3 py-2.5 text-[12px] font-semibold text-muted hover:text-bone inline-flex items-center gap-2"><Plus size={14} /> Adicionar Convidado</button>
          </div>

          <div className="space-y-2">
            {(form.attendance || []).length === 0 ? (
              <p className="text-[12px] text-muted border border-line/50 bg-ink/20 px-4 py-6 text-center">Nenhum participante adicionado.</p>
            ) : form.attendance.map((a, idx) => (
              <div key={a.id || a.person_id || `${a.participant_role || 'p'}-${idx}`} className="border border-line/60 bg-ink/20 p-3 sm:p-4">
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                  <div className="grid gap-2 sm:grid-cols-2 flex-1">
                    <input value={a.participant_name || ''} onChange={(e) => setAtt(idx, { participant_name: e.target.value })} className={inputCls} placeholder="Nome do participante" />
                    <input value={a.participant_role || ''} onChange={(e) => setAtt(idx, { participant_role: e.target.value })} className={inputCls} placeholder="Vínculo / Cargo" />
                  </div>
                  <div className="flex flex-wrap gap-2 xl:ml-3">
                    {['PRESENTE', 'FALTA', 'JUSTIFICADA'].map((st) => (
                      <button key={st} type="button" onClick={() => setAtt(idx, { status: st })} className={`press px-3 py-2 text-[11px] font-semibold border ${a.status === st ? (st === 'PRESENTE' ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-400' : st === 'JUSTIFICADA' ? 'border-gold/50 bg-gold/15 text-gold' : 'border-rose-400/50 bg-rose-400/15 text-rose-400') : 'border-line text-muted hover:text-bone'}`}>
                        {st === 'PRESENTE' ? 'Presente' : st === 'FALTA' ? 'Falta' : 'Justificada'}
                      </button>
                    ))}
                    <button type="button" onClick={() => removerParticipante(idx)} className="press border border-danger/30 px-3 py-2 text-[11px] text-danger hover:bg-danger/10">Remover</button>
                  </div>
                </div>
                {a.status === 'JUSTIFICADA' && (
                  <input value={a.justification || ''} onChange={(e) => setAtt(idx, { justification: e.target.value })} className={`${inputCls} mt-3`} placeholder="Justificativa..." />
                )}
              </div>
            ))}
          </div>
        </section>

        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-[#060d17]/95 backdrop-blur-sm">
          <div className="mx-auto max-w-[1600px] px-4 sm:px-6 py-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => navigate('/admin/d/secretaria', { state: { tab: 'atas' } })} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={salvando} className="press cut bg-brand px-5 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center justify-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar alterações'}</button>
          </div>
        </div>
      </form>
    </div>
  )
}
