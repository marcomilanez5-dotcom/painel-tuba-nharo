import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Trophy, Users, Dumbbell, CalendarCheck, Plus, Pencil, Trash2, Search,
  X, Save, RefreshCw, Phone, MapPin, Clock, UserCheck, Percent, DollarSign, Calculator, Banknote,
  BarChart3, Medal, Copy, Download, Printer,
} from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { useConfirm } from '../components/ConfirmDialog'
import { brl, numero } from '../lib/format'
import {
  FASES, DISCOUNT_TYPES, COST_TYPES, calcularIntermed,
  listarModalidades, salvarModalidade, excluirModalidade,
  listarAtletas, salvarAtleta, salvarAtletaModalidades, excluirAtleta, atualizarConvocacaoModalidade, convocarAtletaModalidade,
  listarSessoesTreino, criarSessaoTreino, excluirSessaoTreino,
  listarPresencasSessao, upsertPresenca, listarTaxasPresencaPorModalidade, listarPresencasPorModalidade,
} from '../lib/sportsApi'
import { listarContas, listarCategorias, criarLancamento } from '../lib/financeApi'

const TABS = [
  { id: 'atletas', label: 'Atletas & Intermed', Icon: Users },
  { id: 'modalidades', label: 'Modalidades & Custos', Icon: Dumbbell },
  { id: 'presenca', label: 'Chamada & Presença', Icon: CalendarCheck },
  { id: 'relatorio', label: 'Relatório de Frequência', Icon: BarChart3 },
  { id: 'convocacao', label: 'Convocação & Elencos', Icon: Medal },
]

const inputCls = 'field !pl-3 py-2 text-[13px]'
const hoje = () => new Date().toISOString().slice(0, 10)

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
      <div className={`panel relative my-6 w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} p-5 sm:p-6`}>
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

function emptyAthlete() {
  return { id: null, name: '', phase: '', phone: '', status: 'ATIVO', discount_type: 'NENHUM', discount_value: 0, discount_reason: '', notes: '', modalities: [] }
}
function emptyModality() {
  return { id: null, name: '', coach_name: '', coach_phone: '', coach_cost_type: 'VOLUNTARIO', coach_cost_amount: 0, training_schedule: '', training_location: '', active: true }
}

export default function Esportes() {
  const { push } = useToast()
  const confirmar = useConfirm()
  const [tab, setTab] = useState('atletas')
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')

  const [modalidades, setModalidades] = useState([])
  const [atletas, setAtletas] = useState([])

  // filtros atletas
  const [buscaAtleta, setBuscaAtleta] = useState('')
  const [filtroMod, setFiltroMod] = useState('')
  const [baseIntermed, setBaseIntermed] = useState(850)

  // modais
  const [editAtleta, setEditAtleta] = useState(null)
  const [editMod, setEditMod] = useState(null)
  const [salvando, setSalvando] = useState(false)

  // pagamento treinador
  const [payMod, setPayMod] = useState(null)
  const [payAccounts, setPayAccounts] = useState([])
  const [payCategoryId, setPayCategoryId] = useState('')
  const [payForm, setPayForm] = useState({ amount: 0, account_id: '', entry_date: hoje(), status: 'CONFIRMADO', payment_method: 'PIX' })
  const [payLoading, setPayLoading] = useState(false)
  const [paySaving, setPaySaving] = useState(false)

  // presença
  const [modPresenca, setModPresenca] = useState('')
  const [sessoes, setSessoes] = useState([])
  const [sessaoSel, setSessaoSel] = useState('')
  const [novaData, setNovaData] = useState(hoje())
  const [presencas, setPresencas] = useState([])
  const [taxas, setTaxas] = useState({ totalSessions: 0, rates: {} })
  const [loadingPresenca, setLoadingPresenca] = useState(false)

  // relatório / convocação
  const [relFiltroMod, setRelFiltroMod] = useState('')
  const [relTaxas, setRelTaxas] = useState({}) // { [modalityId]: { totalSessions, rates } }
  const [loadingRel, setLoadingRel] = useState(false)
  const [convTipo, setConvTipo] = useState('INTERMED')
  const [convMod, setConvMod] = useState('')
  const [convModalOpen, setConvModalOpen] = useState(false)
  const [convBusca, setConvBusca] = useState('')
  const [convSaving, setConvSaving] = useState(false)
  const [convNovoOpen, setConvNovoOpen] = useState(false)
  const [convNovo, setConvNovo] = useState({ name: '', phase: '', phone: '' })

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const [mods, ats] = await Promise.all([listarModalidades(), listarAtletas()])
      setModalidades(mods)
      setAtletas(ats)
    } catch (e) {
      setErro(e?.message || 'Erro ao carregar módulo de esportes.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const atletasFiltrados = useMemo(() => {
    const b = buscaAtleta.trim().toLowerCase()
    return atletas.filter((a) => {
      if (filtroMod && !a.modalities?.some((m) => m.modality_id === filtroMod)) return false
      if (b) {
        const hay = `${a.name || ''} ${a.phase || ''}`.toLowerCase()
        if (!hay.includes(b)) return false
      }
      return true
    })
  }, [atletas, buscaAtleta, filtroMod])

  const gastoMensalTreinadores = useMemo(() => {
    return modalidades.filter((m) => m.active !== false).reduce((s, m) => {
      const tipo = String(m.coach_cost_type || 'VOLUNTARIO').toUpperCase()
      const valor = Number(m.coach_cost_amount || 0)
      if (tipo === 'MENSAL') return s + valor
      if (tipo === 'POR_TREINO') return s + valor * 8 // estimativa 8 treinos/mês
      return s
    }, 0)
  }, [modalidades])

  const salvarAtletaHandler = async (e) => {
    e.preventDefault()
    if (!editAtleta?.name?.trim()) return push('Nome do atleta é obrigatório.', 'erro')
    setSalvando(true)
    try {
      const saved = await salvarAtleta(editAtleta)
      await salvarAtletaModalidades(saved.id, editAtleta.modalities || [])
      push(editAtleta.id ? 'Atleta atualizado.' : 'Atleta cadastrado.')
      setEditAtleta(null)
      await carregar()
    } catch (err) { push(err?.message || 'Erro ao salvar atleta.', 'erro') }
    finally { setSalvando(false) }
  }

  const removerAtleta = async (a) => {
    if (!confirm(`Excluir atleta "${a.name}"?`)) return
    try { await excluirAtleta(a.id); push('Atleta excluído.'); await carregar() }
    catch (err) { push(err?.message || 'Erro ao excluir atleta.', 'erro') }
  }

  const toggleConvocacao = async (athleteId, linkId, field, currentValue) => {
    const next = !currentValue
    setAtletas((prev) => prev.map((a) => a.id !== athleteId ? a : {
      ...a,
      modalities: (a.modalities || []).map((m) => m.id === linkId ? { ...m, [field]: next } : m),
    }))
    try {
      await atualizarConvocacaoModalidade(linkId, { [field]: next })
    } catch (err) {
      setAtletas((prev) => prev.map((a) => a.id !== athleteId ? a : {
        ...a,
        modalities: (a.modalities || []).map((m) => m.id === linkId ? { ...m, [field]: !next } : m),
      }))
      push(err?.message || 'Erro ao atualizar convocação.', 'erro')
    }
  }

  const salvarModHandler = async (e) => {
    e.preventDefault()
    if (!editMod?.name?.trim()) return push('Nome da modalidade é obrigatório.', 'erro')
    setSalvando(true)
    try {
      await salvarModalidade(editMod)
      push(editMod.id ? 'Modalidade atualizada.' : 'Modalidade criada.')
      setEditMod(null)
      await carregar()
    } catch (err) { push(err?.message || 'Erro ao salvar modalidade.', 'erro') }
    finally { setSalvando(false) }
  }

  const removerMod = async (m) => {
    const ok = await confirmar({
      titulo: 'Excluir modalidade',
      mensagem: `Excluir a modalidade "${m.name}"?`,
      detalhe: 'Atletas vinculados a ela deixam de tê-la no perfil.',
      textoConfirmar: 'Excluir',
    })
    if (!ok) return
    try { await excluirModalidade(m.id); push('Modalidade excluída.'); await carregar() }
    catch (err) { push(err?.message || 'Erro ao excluir modalidade.', 'erro') }
  }

  const abrirPagamentoTreinador = async (m) => {
    const valorSugerido = Math.max(0, Number(m.coach_cost_amount || 0))
    setPayMod(m)
    setPayForm({
      amount: valorSugerido,
      account_id: '',
      entry_date: hoje(),
      status: 'CONFIRMADO',
      payment_method: 'PIX',
    })
    setPayLoading(true)
    try {
      const [contas, categorias] = await Promise.all([listarContas(), listarCategorias({ activeOnly: true })])
      const ativas = (contas || []).filter((c) => c.active !== false)
      setPayAccounts(ativas)
      const cat = (categorias || []).find((c) => String(c.slug || '').toLowerCase() === 'arbitragem-treinadores')
        || (categorias || []).find((c) => /arbitragem|treinador/i.test(String(c.name || '')))
        || (categorias || []).find((c) => String(c.kind || '').toUpperCase() === 'DESPESA')
      setPayCategoryId(cat?.id || '')
      setPayForm((f) => ({ ...f, account_id: ativas[0]?.id || '' }))
    } catch (err) {
      push(err?.message || 'Erro ao carregar dados financeiros.', 'erro')
    } finally {
      setPayLoading(false)
    }
  }

  const confirmarPagamentoTreinador = async (e) => {
    e.preventDefault()
    if (!payMod) return
    if (!payForm.account_id) return push('Selecione a conta de saída.', 'erro')
    if (!payCategoryId) return push('Categoria financeira "arbitragem-treinadores" não encontrada.', 'erro')
    const amount = Number(payForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) return push('Informe um valor válido.', 'erro')
    setPaySaving(true)
    try {
      await criarLancamento({
        kind: 'DESPESA',
        status: payForm.status,
        amount,
        account_id: payForm.account_id,
        category_id: payCategoryId,
        description: `Treinador: ${payMod.coach_name || 'Não informado'} - ${payMod.name}`,
        payment_method: payForm.payment_method,
        entry_date: payForm.entry_date || hoje(),
      })
      push('Pagamento registrado no Financeiro com sucesso!')
      setPayMod(null)
    } catch (err) {
      push(err?.message || 'Erro ao registrar pagamento.', 'erro')
    } finally {
      setPaySaving(false)
    }
  }

  // Presença
  const carregarPresenca = useCallback(async (modId) => {
    if (!modId) { setSessoes([]); setSessaoSel(''); setPresencas([]); setTaxas({ totalSessions: 0, rates: {} }); return }
    setLoadingPresenca(true)
    try {
      const [ss, tx] = await Promise.all([listarSessoesTreino(modId), listarTaxasPresencaPorModalidade(modId)])
      setSessoes(ss)
      setTaxas(tx)
      if (ss.length && !ss.find((s) => s.id === sessaoSel)) setSessaoSel(ss[0].id)
      if (!ss.length) setSessaoSel('')
    } catch (err) { push(err?.message || 'Erro ao carregar presença.', 'erro') }
    finally { setLoadingPresenca(false) }
  }, [push, sessaoSel])

  useEffect(() => { if (tab === 'presenca') carregarPresenca(modPresenca) }, [tab, modPresenca]) // eslint-disable-line

  const carregarRelatorio = useCallback(async () => {
    if (!modalidades.length) { setRelTaxas({}); return }
    setLoadingRel(true)
    try {
      const entries = await Promise.all(modalidades.map(async (m) => [m.id, await listarTaxasPresencaPorModalidade(m.id)]))
      setRelTaxas(Object.fromEntries(entries))
    } catch (err) {
      push(err?.message || 'Erro ao carregar relatório de frequência.', 'erro')
    } finally {
      setLoadingRel(false)
    }
  }, [modalidades, push])

  useEffect(() => { if (tab === 'relatorio' || tab === 'convocacao') carregarRelatorio() }, [tab, carregarRelatorio])
  useEffect(() => { if (!convMod && modalidades.length) setConvMod(modalidades[0].id) }, [convMod, modalidades])

  useEffect(() => {
    if (!sessaoSel) { setPresencas([]); return }
    listarPresencasSessao(sessaoSel).then(setPresencas).catch((e) => push(e?.message || 'Erro ao carregar presenças.', 'erro'))
  }, [sessaoSel, push])

  const atletasDaModalidade = useMemo(() => {
    if (!modPresenca) return []
    return atletas.filter((a) => a.modalities?.some((m) => m.modality_id === modPresenca))
  }, [atletas, modPresenca])

  const statusPresenca = (athleteId) => {
    const p = presencas.find((x) => x.athlete_id === athleteId)
    return p ? p.present === true : null
  }

  const marcarPresenca = async (athleteId, present) => {
    if (!sessaoSel) return
    try {
      const saved = await upsertPresenca({ session_id: sessaoSel, athlete_id: athleteId, present: !!present })
      setPresencas((prev) => {
        const idx = prev.findIndex((p) => p.athlete_id === athleteId)
        if (idx >= 0) { const n = [...prev]; n[idx] = saved; return n }
        return [...prev, saved]
      })
      const tx = await listarTaxasPresencaPorModalidade(modPresenca)
      setTaxas(tx)
    } catch (err) { push(err?.message || 'Erro ao marcar presença.', 'erro') }
  }

  const criarSessao = async () => {
    if (!modPresenca) return push('Selecione uma modalidade.', 'erro')
    if (!novaData) return push('Informe a data do treino.', 'erro')
    try {
      const s = await criarSessaoTreino({ modality_id: modPresenca, training_date: novaData })
      setSessoes((prev) => [s, ...prev])
      setSessaoSel(s.id)
      push('Sessão de treino criada.')
    } catch (err) { push(err?.message || 'Erro ao criar sessão.', 'erro') }
  }

  const removerSessao = async (id) => {
    const ok = await confirmar({
      titulo: 'Excluir sessão de chamada',
      mensagem: 'Excluir esta sessão de treino?',
      detalhe: 'As presenças marcadas nela também serão removidas.',
      textoConfirmar: 'Excluir',
    })
    if (!ok) return
    try {
      await excluirSessaoTreino(id)
      setSessoes((prev) => prev.filter((s) => s.id !== id))
      if (sessaoSel === id) setSessaoSel('')
      const tx = await listarTaxasPresencaPorModalidade(modPresenca)
      setTaxas(tx)
      push('Sessão excluída.')
    } catch (err) { push(err?.message || 'Erro ao excluir sessão.', 'erro') }
  }

  const setA = (k, v) => setEditAtleta((o) => ({ ...o, [k]: v }))
  const setM = (k, v) => setEditMod((o) => ({ ...o, [k]: v }))

  const relatorioRows = useMemo(() => {
    const rows = []
    for (const a of atletas) {
      for (const am of (a.modalities || [])) {
        if (relFiltroMod && am.modality_id !== relFiltroMod) continue
        const mod = modalidades.find((m) => m.id === am.modality_id)
        const tx = relTaxas[am.modality_id]
        const rate = tx?.rates?.[a.id]
        const total = tx?.totalSessions ?? 0
        const present = rate?.present ?? 0
        const faltas = Math.max(0, total - present)
        const pct = total ? (present / total) * 100 : 0
        const classificacao = pct >= 80 ? 'Destaque Bolsa' : pct >= 60 ? 'Regular' : 'Alerta de Falta'
        rows.push({
          athleteId: a.id,
          athleteName: a.name,
          modalityId: am.modality_id,
          modalityName: mod?.name || am.name || '—',
          linkId: am.id,
          total,
          present,
          faltas,
          pct,
          classificacao,
          selected_intermed: !!am.selected_intermed,
          selected_jumed: !!am.selected_jumed,
        })
      }
    }
    return rows.sort((a, b) => b.pct - a.pct || a.athleteName.localeCompare(b.athleteName))
  }, [atletas, modalidades, relFiltroMod, relTaxas])

  const exportarRelatorioCSV = () => {
    const header = ['Atleta', 'Modalidade', 'Treinos Totais', 'Presenças', 'Faltas', 'Taxa (%)', 'Classificação']
    const lines = relatorioRows.map((r) => [r.athleteName, r.modalityName, r.total, r.present, r.faltas, r.pct.toFixed(1), r.classificacao])
    const csv = [header, ...lines].map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-frequencia-${hoje()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const convField = convTipo === 'JUMED' ? 'selected_jumed' : 'selected_intermed'
  const convModObj = modalidades.find((m) => m.id === convMod) || null

  const convocadosModalidade = useMemo(() => {
    if (!convMod) return []
    return atletas
      .map((a) => ({ athlete: a, link: (a.modalities || []).find((m) => m.modality_id === convMod) }))
      .filter((x) => x.link?.[convField])
      .sort((a, b) => (b.link?.is_captain ? 1 : 0) - (a.link?.is_captain ? 1 : 0) || a.athlete.name.localeCompare(b.athlete.name))
  }, [atletas, convMod, convField])

  const convCandidatos = useMemo(() => {
    const b = convBusca.trim().toLowerCase()
    return atletas.filter((a) => {
      const link = (a.modalities || []).find((m) => m.modality_id === convMod)
      if (link?.[convField]) return false
      if (!b) return true
      return `${a.name} ${a.phase || ''} ${a.phone || ''}`.toLowerCase().includes(b)
    })
  }, [atletas, convBusca, convMod, convField])

  const adicionarConvocado = async (athlete) => {
    if (!convMod) return
    setConvSaving(true)
    try {
      const saved = await convocarAtletaModalidade({ athlete_id: athlete.id, modality_id: convMod, tipo: convTipo })
      setAtletas((prev) => prev.map((a) => {
        if (a.id !== athlete.id) return a
        const mods = a.modalities || []
        const idx = mods.findIndex((m) => m.modality_id === convMod)
        if (idx >= 0) {
          const nextMods = [...mods]
          nextMods[idx] = { ...nextMods[idx], ...saved }
          return { ...a, modalities: nextMods }
        }
        return { ...a, modalities: [...mods, { id: saved.id, modality_id: convMod, is_captain: !!saved.is_captain, selected_intermed: !!saved.selected_intermed, selected_jumed: !!saved.selected_jumed, name: convModObj?.name || '' }] }
      }))
      push(`${athlete.name} convocado para ${convTipo}.`)
    } catch (err) {
      push(err?.message || 'Erro ao convocar atleta.', 'erro')
    } finally {
      setConvSaving(false)
    }
  }

  const removerConvocado = async (athleteId, link) => {
    if (!link?.id) return
    await toggleConvocacao(athleteId, link.id, convField, true)
  }

  const copiarSumulaWhatsApp = async () => {
    const titulo = convTipo === 'JUMED' ? `🏆 SÚMULA JUMED - ${convModObj?.name || ''}` : `🏅 SÚMULA INTERMED - ${convModObj?.name || ''}`
    const linhas = [titulo.trim(), '']
    convocadosModalidade.forEach((x, i) => {
      const cap = x.link?.is_captain ? ' (C)' : ''
      linhas.push(`${i + 1}. ${x.athlete.name}${cap}`)
    })
    linhas.push('')
    linhas.push(`Total: ${convocadosModalidade.length} atleta(s) convocado(s)`)
    try {
      await navigator.clipboard.writeText(linhas.join('\n').trim())
      push('Súmula copiada para WhatsApp!')
    } catch {
      push('Não foi possível copiar a súmula.', 'erro')
    }
  }

  const criarEConvocarAtleta = async (e) => {
    e.preventDefault()
    if (!convMod) return
    const name = String(convNovo.name || '').trim()
    if (!name) { push('Informe o nome do atleta.', 'erro'); return }
    setConvSaving(true)
    try {
      const payload = { ...emptyAthlete(), name, phase: convNovo.phase || '', phone: convNovo.phone || '', status: 'ATIVO' }
      const savedAthlete = await salvarAtleta(payload)
      const link = await convocarAtletaModalidade({ athlete_id: savedAthlete.id, modality_id: convMod, tipo: convTipo })
      const newAthlete = {
        ...savedAthlete,
        discount_value: Number(savedAthlete.discount_value ?? 0),
        status: String(savedAthlete.status ?? 'ATIVO').toUpperCase(),
        modalities: [{ id: link.id, modality_id: convMod, is_captain: !!link.is_captain, selected_intermed: !!link.selected_intermed, selected_jumed: !!link.selected_jumed, name: convModObj?.name || '' }],
      }
      setAtletas((prev) => [...prev, newAthlete].sort((a, b) => a.name.localeCompare(b.name)))
      setConvNovo({ name: '', phase: '', phone: '' })
      setConvNovoOpen(false)
      push(`${name} cadastrado e convocado para ${convTipo}.`)
    } catch (err) {
      push(err?.message || 'Erro ao cadastrar e convocar atleta.', 'erro')
    } finally {
      setConvSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · esportes</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Trophy size={26} className="text-brand" /> Esportes
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Atletas, modalidades, custos de treinador e presença em treinos.</p>
        </div>
        <button type="button" onClick={carregar} className="press self-start border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
      </header>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const Icon = t.Icon
          return (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`press border px-3 py-2 text-[12px] font-medium inline-flex items-center gap-2 ${tab === t.id ? 'border-brand/60 bg-brand/12 text-brand' : 'border-line bg-panel/30 text-muted hover:text-bone'}`}>
              <Icon size={14} /> {t.label}
            </button>
          )
        })}
      </div>

      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}
      {loading ? (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-16 animate-pulse border border-line/50 bg-panel/30" />)}</div>
      ) : (
        <>
          {tab === 'atletas' && (
            <div className="space-y-4">
              <section className="panel p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand flex items-center gap-1.5"><Calculator size={13} /> Simulador Intermed</p>
                    <p className="mt-1 text-[12px] text-muted">Insira o valor base do pacote e veja o valor líquido por atleta.</p>
                  </div>
                  <Campo label="Valor base do pacote (R$)">
                    <input type="number" min="0" step="0.01" value={baseIntermed} onChange={(e) => setBaseIntermed(e.target.value)} className={`${inputCls} w-40`} />
                  </Campo>
                </div>
              </section>

              <section className="panel p-4 sm:p-5">
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
                      <input value={buscaAtleta} onChange={(e) => setBuscaAtleta(e.target.value)} placeholder="Buscar por nome ou fase..." className={`${inputCls} !pl-9`} />
                    </div>
                    <select value={filtroMod} onChange={(e) => setFiltroMod(e.target.value)} className={`${inputCls} sm:w-56`}>
                      <option value="">Todas modalidades</option>
                      {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <button type="button" onClick={() => setEditAtleta(emptyAthlete())} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Novo atleta</button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-[12px]">
                    <thead><tr className="border-b border-line/70 text-muted">
                      <th className="py-2 pr-3">Atleta</th><th className="py-2 pr-3">Fase</th><th className="py-2 pr-3">Modalidades</th><th className="py-2 pr-3">Desconto</th><th className="py-2 pr-3">Líquido Intermed</th><th className="py-2 text-right">Ações</th>
                    </tr></thead>
                    <tbody>
                      {atletasFiltrados.length === 0 ? (
                        <tr><td colSpan={6} className="py-6 text-center text-muted">Nenhum atleta encontrado.</td></tr>
                      ) : atletasFiltrados.map((a) => {
                        const calc = calcularIntermed(baseIntermed, a)
                        return (
                          <tr key={a.id} className="border-b border-line/30 last:border-0">
                            <td className="py-2.5 pr-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-medium text-bone">{a.name}</p>
                                  {a.status && a.status !== 'ATIVO' && (
                                    <span className={`border px-1.5 py-0.5 text-[10px] font-semibold ${a.status === 'LESIONADO' ? 'border-amber-400/35 text-amber-300' : 'border-rose-400/35 text-rose-300'}`}>{a.status}</span>
                                  )}
                                </div>
                                {a.phone && <p className="text-[11px] text-muted">{a.phone}</p>}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 text-muted">{a.phase || '—'}</td>
                            <td className="py-2.5 pr-3">
                              <div className="flex flex-col gap-1.5">
                                {(a.modalities || []).length === 0 ? <span className="text-muted">—</span> : (a.modalities || []).map((m) => (
                                  <div key={m.id || m.modality_id} className="flex flex-wrap items-center gap-2">
                                    <span className={`border px-1.5 py-0.5 text-[10px] ${m.is_captain ? 'border-gold/40 text-gold' : 'border-line/70 text-muted'}`}>
                                      {m.name}{m.is_captain ? ' (C)' : ''}
                                    </span>
                                    <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#38b6ff] cursor-pointer select-none">
                                      <input type="checkbox" checked={!!m.selected_intermed} onChange={() => toggleConvocacao(a.id, m.id, 'selected_intermed', m.selected_intermed)} className="accent-[#38b6ff]" />
                                      INTERMED
                                    </label>
                                    <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#ffb700] cursor-pointer select-none">
                                      <input type="checkbox" checked={!!m.selected_jumed} onChange={() => toggleConvocacao(a.id, m.id, 'selected_jumed', m.selected_jumed)} className="accent-[#ffb700]" />
                                      JUMED
                                    </label>
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 text-muted">
                              {a.discount_type === 'NENHUM' ? '—' : (
                                <div>
                                  <p className="text-bone/90">{DISCOUNT_TYPES.find((d) => d.value === a.discount_type)?.label}</p>
                                  {a.discount_value ? <p className="text-[11px]">{a.discount_type === 'DESCONTO_PCT' ? `${a.discount_value}%` : brl(a.discount_value)}</p> : null}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 tnum font-semibold text-gold">{brl(calc.final)}</td>
                            <td className="py-2.5">
                              <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setEditAtleta({ ...emptyAthlete(), ...a, phone: a.phone ?? a.whatsapp ?? '', status: a.status ?? 'ATIVO', notes: a.notes ?? '', modalities: a.modalities || [] })} className="press border border-line px-2 py-1.5 text-muted hover:text-bone"><Pencil size={13} /></button>
                                <button type="button" onClick={() => removerAtleta(a)} className="press border border-danger/30 px-2 py-1.5 text-danger hover:bg-danger/10"><Trash2 size={13} /></button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === 'modalidades' && (
            <div className="space-y-4">
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="panel p-4"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Modalidades</p><p className="mt-1 text-[24px] font-extrabold tnum text-bone">{numero(modalidades.length)}</p></div>
                <div className="panel p-4 sm:col-span-2 xl:col-span-3"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Gasto Estimado Mensal com Treinadores</p><p className="mt-1 text-[24px] font-extrabold tnum text-gold">{brl(gastoMensalTreinadores)}</p><p className="text-[11px] text-muted mt-1">Mensal: valor integral. Por treino: estimativa de 8 treinos/mês. Voluntário: R$ 0.</p></div>
              </section>

              <div className="flex justify-end">
                <button type="button" onClick={() => setEditMod(emptyModality())} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Nova modalidade</button>
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {modalidades.map((m) => (
                  <div key={m.id} className="panel p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-[16px] font-bold text-bone">{m.name}</h3>
                        <p className="text-[11px] text-muted">{String(m.coach_cost_type) === 'VOLUNTARIO' ? 'Voluntário' : `${COST_TYPES.find((c) => c.value === m.coach_cost_type)?.label || m.coach_cost_type} · ${brl(m.coach_cost_amount)}`}</p>
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setEditMod({ ...emptyModality(), ...m })} className="press border border-line px-2 py-1.5 text-muted hover:text-bone"><Pencil size={13} /></button>
                        <button type="button" onClick={() => removerMod(m)} className="press border border-danger/30 px-2 py-1.5 text-danger hover:bg-danger/10"><Trash2 size={13} /></button>
                      </div>
                    </div>
                    <div className="mt-3 space-y-1.5 text-[12px] text-muted">
                      {m.coach_name && <p className="flex items-center gap-2"><UserCheck size={13} className="text-brand" /> {m.coach_name}</p>}
                      {m.coach_phone && <p className="flex items-center gap-2"><Phone size={13} className="text-brand" /> {m.coach_phone}</p>}
                      {m.training_location && <p className="flex items-center gap-2"><MapPin size={13} className="text-brand" /> {m.training_location}</p>}
                      {m.training_schedule && <p className="flex items-center gap-2"><Clock size={13} className="text-brand" /> {m.training_schedule}</p>}
                    </div>
                    <div className="mt-4 pt-3 border-t border-line/50">
                      <button
                        type="button"
                        onClick={() => abrirPagamentoTreinador(m)}
                        disabled={String(m.coach_cost_type) === 'VOLUNTARIO' || Number(m.coach_cost_amount || 0) <= 0}
                        className="press w-full inline-flex items-center justify-center gap-2 border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={String(m.coach_cost_type) === 'VOLUNTARIO' || Number(m.coach_cost_amount || 0) <= 0 ? 'Indisponível para voluntário ou valor zerado' : 'Lançar pagamento no Financeiro'}
                      >
                        <Banknote size={14} /> Lançar Pagamento
                      </button>
                    </div>
                  </div>
                ))}
                {modalidades.length === 0 && <p className="text-[12px] text-muted">Nenhuma modalidade cadastrada.</p>}
              </div>
            </div>
          )}

          {tab === 'presenca' && (
            <div className="space-y-4">
              <section className="panel p-4 sm:p-5">
                <div className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto] md:items-end">
                  <Campo label="Modalidade">
                    <select value={modPresenca} onChange={(e) => { setModPresenca(e.target.value); setSessaoSel('') }} className={inputCls}>
                      <option value="">Selecione...</option>
                      {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </Campo>
                  <Campo label="Data do treino">
                    <input type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} className={inputCls} />
                  </Campo>
                  <button type="button" onClick={criarSessao} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Criar sessão</button>
                  {sessaoSel && <button type="button" onClick={() => removerSessao(sessaoSel)} className="press border border-danger/30 px-4 py-2.5 text-[12px] text-danger hover:bg-danger/10 inline-flex items-center gap-2"><Trash2 size={14} /> Excluir sessão</button>}
                </div>
              </section>

              {modPresenca && (
                <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
                  <section className="panel p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted mb-3">Sessões</p>
                    <div className="space-y-1.5 max-h-[420px] overflow-auto">
                      {loadingPresenca ? <p className="text-[12px] text-muted">Carregando...</p> : sessoes.length === 0 ? <p className="text-[12px] text-muted">Nenhuma sessão.</p> : sessoes.map((s) => (
                        <button key={s.id} type="button" onClick={() => setSessaoSel(s.id)} className={`w-full text-left border px-3 py-2 text-[12px] ${sessaoSel === s.id ? 'border-brand/60 bg-brand/10 text-brand' : 'border-line/60 text-muted hover:text-bone'}`}>
                          {new Date(`${s.training_date}T00:00:00`).toLocaleDateString('pt-BR')}
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="panel p-4 sm:p-5">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Chamada rápida</p>
                      <p className="text-[11px] text-muted">Sessões registradas: <span className="text-bone font-semibold">{numero(taxas.totalSessions)}</span></p>
                    </div>
                    {!sessaoSel ? <p className="text-[12px] text-muted">Crie ou selecione uma sessão.</p> : atletasDaModalidade.length === 0 ? <p className="text-[12px] text-muted">Nenhum atleta vinculado a esta modalidade.</p> : (
                      <div className="space-y-2">
                        {atletasDaModalidade.map((a) => {
                          const st = statusPresenca(a.id)
                          const rate = taxas.rates[a.id]?.rate ?? 0
                          const link = (a.modalities || []).find((m) => m.modality_id === modPresenca)
                          return (
                            <div key={a.id} className="flex flex-col gap-2 border border-line/50 bg-ink/20 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <p className="text-[13px] font-medium text-bone">{a.name} {link?.is_captain ? <span className="text-gold text-[11px]">(Capitão)</span> : null}</p>
                                  {link && (
                                    <div className="flex items-center gap-2">
                                      <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#38b6ff] cursor-pointer select-none">
                                        <input type="checkbox" checked={!!link.selected_intermed} onChange={() => toggleConvocacao(a.id, link.id, 'selected_intermed', link.selected_intermed)} className="accent-[#38b6ff]" />
                                        INTERMED
                                      </label>
                                      <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#ffb700] cursor-pointer select-none">
                                        <input type="checkbox" checked={!!link.selected_jumed} onChange={() => toggleConvocacao(a.id, link.id, 'selected_jumed', link.selected_jumed)} className="accent-[#ffb700]" />
                                        JUMED
                                      </label>
                                    </div>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted">Presença: <span className={rate >= 75 ? 'text-emerald-400' : rate >= 50 ? 'text-gold' : 'text-rose-400'}>{rate.toFixed(0)}%</span></p>
                              </div>
                              <div className="flex gap-2">
                                <button type="button" onClick={() => marcarPresenca(a.id, true)} className={`press border px-3 py-1.5 text-[11px] font-semibold ${st === true ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-400' : 'border-line text-muted hover:text-bone'}`}>Presente</button>
                                <button type="button" onClick={() => marcarPresenca(a.id, false)} className={`press border px-3 py-1.5 text-[11px] font-semibold ${st === false ? 'border-rose-400/50 bg-rose-400/15 text-rose-400' : 'border-line text-muted hover:text-bone'}`}>Falta</button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          )}

          {tab === 'relatorio' && (
            <div className="space-y-4">
              <section className="panel p-4 sm:p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                    <Campo label="Filtrar por modalidade" className="sm:w-64">
                      <select value={relFiltroMod} onChange={(e) => setRelFiltroMod(e.target.value)} className={inputCls}>
                        <option value="">Todas modalidades</option>
                        {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </Campo>
                  </div>
                  <button type="button" onClick={exportarRelatorioCSV} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2"><Download size={14} /> Exportar Relatório CSV</button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <span className="border border-emerald-400/35 bg-emerald-400/10 px-2 py-1 text-emerald-400">≥ 80% Destaque Bolsa</span>
                  <span className="border border-gold/35 bg-gold/10 px-2 py-1 text-gold">60–79% Regular</span>
                  <span className="border border-rose-400/35 bg-rose-400/10 px-2 py-1 text-rose-400">&lt; 60% Alerta de Falta</span>
                </div>
              </section>

              <section className="panel p-4 sm:p-5">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-left text-[12px]">
                    <thead><tr className="border-b border-line/70 text-muted">
                      <th className="py-2 pr-3">Atleta</th><th className="py-2 pr-3">Modalidade</th><th className="py-2 pr-3">Treinos Totais</th><th className="py-2 pr-3">Presenças</th><th className="py-2 pr-3">Faltas</th><th className="py-2 pr-3">Taxa de Presença</th><th className="py-2 pr-3">Classificação</th>
                    </tr></thead>
                    <tbody>
                      {loadingRel ? (
                        <tr><td colSpan={7} className="py-6 text-center text-muted">Carregando relatório...</td></tr>
                      ) : relatorioRows.length === 0 ? (
                        <tr><td colSpan={7} className="py-6 text-center text-muted">Nenhum dado de frequência encontrado.</td></tr>
                      ) : relatorioRows.map((r) => (
                        <tr key={`${r.athleteId}-${r.modalityId}`} className="border-b border-line/30 last:border-0">
                          <td className="py-2.5 pr-3">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-medium text-bone">{r.athleteName}</span>
                              <div className="flex items-center gap-2">
                                <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#38b6ff] cursor-pointer select-none">
                                  <input type="checkbox" checked={!!r.selected_intermed} onChange={() => toggleConvocacao(r.athleteId, r.linkId, 'selected_intermed', r.selected_intermed)} className="accent-[#38b6ff]" />
                                  INTERMED
                                </label>
                                <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#ffb700] cursor-pointer select-none">
                                  <input type="checkbox" checked={!!r.selected_jumed} onChange={() => toggleConvocacao(r.athleteId, r.linkId, 'selected_jumed', r.selected_jumed)} className="accent-[#ffb700]" />
                                  JUMED
                                </label>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-muted">{r.modalityName}</td>
                          <td className="py-2.5 pr-3 tnum text-bone">{r.total}</td>
                          <td className="py-2.5 pr-3"><span className="inline-flex border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 tnum">{r.present}</span></td>
                          <td className="py-2.5 pr-3"><span className="inline-flex border border-rose-400/35 bg-rose-400/10 px-2 py-0.5 text-[11px] font-semibold text-rose-400 tnum">{r.faltas}</span></td>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2 min-w-[160px]">
                              <div className="h-2 flex-1 bg-line/60 overflow-hidden"><div className={`h-full ${r.pct >= 80 ? 'bg-emerald-400' : r.pct >= 60 ? 'bg-gold' : 'bg-rose-400'}`} style={{ width: `${Math.max(0, Math.min(100, r.pct))}%` }} /></div>
                              <span className="text-[11px] font-semibold tnum text-bone w-12 text-right">{r.pct.toFixed(0)}%</span>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${r.classificacao === 'Destaque Bolsa' ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10' : r.classificacao === 'Regular' ? 'border-gold/35 text-gold bg-gold/10' : 'border-rose-400/35 text-rose-400 bg-rose-400/10'}`}>{r.classificacao}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === 'convocacao' && (
            <div className="space-y-4">
              <section className="panel p-4 sm:p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setConvTipo('INTERMED')} className={`press px-4 py-2.5 text-[12px] font-bold border inline-flex items-center gap-2 ${convTipo === 'INTERMED' ? 'border-[#38b6ff]/60 bg-[#38b6ff]/12 text-[#38b6ff]' : 'border-line text-muted hover:text-bone'}`}>🏅 INTERMED</button>
                    <button type="button" onClick={() => setConvTipo('JUMED')} className={`press px-4 py-2.5 text-[12px] font-bold border inline-flex items-center gap-2 ${convTipo === 'JUMED' ? 'border-[#ffb700]/60 bg-[#ffb700]/12 text-[#ffb700]' : 'border-line text-muted hover:text-bone'}`}>🏆 JUMED</button>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <Campo label="Modalidade" className="sm:w-64">
                      <select value={convMod} onChange={(e) => setConvMod(e.target.value)} className={inputCls}>
                        <option value="">Selecione...</option>
                        {modalidades.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </Campo>
                    <button type="button" onClick={copiarSumulaWhatsApp} disabled={!convMod} className="press border border-brand/35 bg-brand/5 px-3 py-2.5 text-[12px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-50 inline-flex items-center gap-2"><Copy size={14} /> 📋 Copiar Súmula para WhatsApp</button>
                  </div>
                </div>
              </section>

              {!convMod ? (
                <section className="panel p-6 text-center text-[13px] text-muted">Selecione uma modalidade para montar o elenco.</section>
              ) : (
                <section className="panel p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
                    <div>
                      <h3 className="text-[16px] font-bold text-bone">{convModObj?.name || 'Modalidade'}</h3>
                      <p className="text-[12px] text-muted mt-0.5">
                        <span className={`font-bold ${convTipo === 'JUMED' ? 'text-[#ffb700]' : 'text-[#38b6ff]'}`}>{convocadosModalidade.length}</span> Atleta(s) Convocado(s) para {convTipo}
                      </p>
                    </div>
                    <button type="button" onClick={() => { setConvBusca(''); setConvNovo({ name: '', phase: '', phone: '' }); setConvNovoOpen(false); setConvModalOpen(true) }} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Convocar Atleta para este Time</button>
                  </div>

                  {convocadosModalidade.length === 0 ? (
                    <p className="text-[13px] text-muted border border-line/50 bg-ink/20 px-4 py-6 text-center">Nenhum atleta convocado para {convTipo} nesta modalidade.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-[12px]">
                        <thead><tr className="border-b border-line/70 text-muted">
                          <th className="py-2 pr-3">#</th><th className="py-2 pr-3">Atleta</th><th className="py-2 pr-3">Fase</th><th className="py-2 pr-3">WhatsApp</th><th className="py-2 pr-3">Capitão</th><th className="py-2 text-right">Ação</th>
                        </tr></thead>
                        <tbody>
                          {convocadosModalidade.map(({ athlete: a, link }, idx) => (
                            <tr key={a.id} className="border-b border-line/30 last:border-0">
                              <td className="py-2.5 pr-3 text-muted tnum">{idx + 1}</td>
                              <td className="py-2.5 pr-3 font-medium text-bone">{a.name}</td>
                              <td className="py-2.5 pr-3 text-muted">{a.phase || '—'}</td>
                              <td className="py-2.5 pr-3 text-muted">{a.phone || '—'}</td>
                              <td className="py-2.5 pr-3">{link?.is_captain ? <span className="border border-gold/40 text-gold px-1.5 py-0.5 text-[10px] font-semibold">Capitão</span> : <span className="text-muted">—</span>}</td>
                              <td className="py-2.5 text-right">
                                <button type="button" onClick={() => removerConvocado(a.id, link)} className="press border border-danger/30 px-2.5 py-1.5 text-[11px] text-danger hover:bg-danger/10 inline-flex items-center gap-1"><X size={12} /> Remover</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}

      {editAtleta && (
        <Modal title={editAtleta.id ? 'Editar atleta' : 'Novo atleta'} subtitle="Esportes" onClose={() => !salvando && setEditAtleta(null)} wide>
          <form onSubmit={salvarAtletaHandler} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required><input value={editAtleta.name} onChange={(e) => setA('name', e.target.value)} className={inputCls} required /></Campo>
              <Campo label="Fase">
                <select value={editAtleta.phase || ''} onChange={(e) => setA('phase', e.target.value)} className={inputCls}>
                  <option value="">Selecione...</option>
                  {FASES.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </Campo>
              <Campo label="Telefone"><input value={editAtleta.phone || ''} onChange={(e) => setA('phone', e.target.value)} className={inputCls} placeholder="(00) 00000-0000" /></Campo>
              <Campo label="Status">
                <select value={editAtleta.status || 'ATIVO'} onChange={(e) => setA('status', e.target.value)} className={inputCls}>
                  <option value="ATIVO">ATIVO</option>
                  <option value="LESIONADO">LESIONADO</option>
                  <option value="AFASTADO">AFASTADO</option>
                </select>
              </Campo>
              <Campo label="Tipo de desconto Intermed">
                <select value={editAtleta.discount_type || 'NENHUM'} onChange={(e) => setA('discount_type', e.target.value)} className={inputCls}>
                  {DISCOUNT_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </Campo>
              <Campo label="Valor do desconto / valor final"><input type="number" min="0" step="0.01" value={editAtleta.discount_value ?? 0} onChange={(e) => setA('discount_value', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Motivo do desconto"><input value={editAtleta.discount_reason || ''} onChange={(e) => setA('discount_reason', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Observações"><input value={editAtleta.notes || ''} onChange={(e) => setA('notes', e.target.value)} className={inputCls} placeholder="Opcional" /></Campo>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-medium text-muted">Modalidades vinculadas (capitão)</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {modalidades.map((m) => {
                  const linked = (editAtleta.modalities || []).find((x) => x.modality_id === m.id)
                  return (
                    <div key={m.id} className={`border px-3 py-2 ${linked ? 'border-brand/40 bg-brand/5' : 'border-line/60'}`}>
                      <label className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="flex items-center gap-2">
                          <input type="checkbox" checked={!!linked} onChange={(e) => {
                            const checked = e.target.checked
                            setEditAtleta((o) => {
                              const cur = o.modalities || []
                              if (checked) return { ...o, modalities: [...cur, { modality_id: m.id, is_captain: false }] }
                              return { ...o, modalities: cur.filter((x) => x.modality_id !== m.id) }
                            })
                          }} />
                          {m.name}
                        </span>
                        {linked && (
                          <span className="flex items-center gap-1 text-[11px] text-muted">
                            Capitão
                            <input type="checkbox" checked={!!linked.is_captain} onChange={(e) => {
                              const checked = e.target.checked
                              setEditAtleta((o) => ({ ...o, modalities: (o.modalities || []).map((x) => x.modality_id === m.id ? { ...x, is_captain: checked } : x) }))
                            }} />
                          </span>
                        )}
                      </label>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setEditAtleta(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar atleta'}</button>
            </div>
          </form>
        </Modal>
      )}

      {editMod && (
        <Modal title={editMod.id ? 'Editar modalidade' : 'Nova modalidade'} subtitle="Esportes" onClose={() => !salvando && setEditMod(null)}>
          <form onSubmit={salvarModHandler} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required className="sm:col-span-2"><input value={editMod.name} onChange={(e) => setM('name', e.target.value)} className={inputCls} required /></Campo>
              <Campo label="Técnico"><input value={editMod.coach_name || ''} onChange={(e) => setM('coach_name', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Telefone/WhatsApp do técnico"><input value={editMod.coach_phone || ''} onChange={(e) => setM('coach_phone', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Local do treino"><input value={editMod.training_location || ''} onChange={(e) => setM('training_location', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Horários de treino"><input value={editMod.training_schedule || ''} onChange={(e) => setM('training_schedule', e.target.value)} className={inputCls} placeholder="Ex: Ter/Qui 19h" /></Campo>
              <Campo label="Tipo de custo do técnico">
                <select value={editMod.coach_cost_type || 'VOLUNTARIO'} onChange={(e) => setM('coach_cost_type', e.target.value)} className={inputCls}>
                  {COST_TYPES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </Campo>
              <Campo label="Valor do técnico (R$)"><input type="number" min="0" step="0.01" value={editMod.coach_cost_amount ?? 0} onChange={(e) => setM('coach_cost_amount', e.target.value)} className={inputCls} /></Campo>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setEditMod(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar modalidade'}</button>
            </div>
          </form>
        </Modal>
      )}

      {payMod && (
        <Modal title={`Pagamento de Treinador - ${payMod.name}`} subtitle="Financeiro" onClose={() => !paySaving && setPayMod(null)}>
          {payLoading ? (
            <p className="text-[12px] text-muted">Carregando dados financeiros...</p>
          ) : (
            <form onSubmit={confirmarPagamentoTreinador} className="space-y-4">
              <div className="border border-line/70 bg-ink/30 px-3 py-3 text-[12px] space-y-1.5">
                <p><span className="text-muted">Treinador:</span> <span className="text-bone font-medium">{payMod.coach_name || 'Não informado'}</span></p>
                <p><span className="text-muted">Tipo de custo:</span> <span className="text-bone font-medium">{COST_TYPES.find((c) => c.value === payMod.coach_cost_type)?.label || payMod.coach_cost_type}</span></p>
                <p><span className="text-muted">Valor sugerido:</span> <span className="text-gold font-semibold tnum">{brl(payMod.coach_cost_amount)}</span></p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Conta de saída" required className="sm:col-span-2">
                  <select value={payForm.account_id} onChange={(e) => setPayForm((f) => ({ ...f, account_id: e.target.value }))} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {payAccounts.map((c) => <option key={c.id} value={c.id}>{c.name} {c.kind ? `(${c.kind})` : ''}</option>)}
                  </select>
                </Campo>
                <Campo label="Valor (R$)" required>
                  <input type="number" min="0.01" step="0.01" value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} className={inputCls} required />
                </Campo>
                <Campo label="Data do pagamento" required>
                  <input type="date" value={payForm.entry_date} onChange={(e) => setPayForm((f) => ({ ...f, entry_date: e.target.value }))} className={inputCls} required />
                </Campo>
                <Campo label="Status do lançamento">
                  <select value={payForm.status} onChange={(e) => setPayForm((f) => ({ ...f, status: e.target.value }))} className={inputCls}>
                    <option value="CONFIRMADO">CONFIRMADO (pago agora)</option>
                    <option value="PREVISTO">PREVISTO (conta a pagar)</option>
                  </select>
                </Campo>
                <Campo label="Forma de pagamento">
                  <select value={payForm.payment_method} onChange={(e) => setPayForm((f) => ({ ...f, payment_method: e.target.value }))} className={inputCls}>
                    <option value="PIX">PIX</option>
                    <option value="DINHEIRO">DINHEIRO</option>
                  </select>
                </Campo>
              </div>

              {!payCategoryId && (
                <p className="text-[11px] text-danger">Categoria "arbitragem-treinadores" não encontrada. Cadastre/ative no Financeiro para lançar.</p>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setPayMod(null)} disabled={paySaving} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={paySaving || !payCategoryId} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2">
                  <Banknote size={14} /> {paySaving ? 'Registrando...' : 'Confirmar lançamento'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {convModalOpen && (
        <Modal title={`Convocar para ${convModObj?.name || 'modalidade'}`} subtitle={`${convTipo} · AAAMCTN`} onClose={() => { if (!convSaving) { setConvModalOpen(false); setConvNovoOpen(false) } }} wide>
          <div className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
                <input value={convBusca} onChange={(e) => setConvBusca(e.target.value)} placeholder="Buscar atleta por nome, fase ou WhatsApp..." className={`${inputCls} !pl-9`} />
              </div>
              <button type="button" onClick={() => setConvNovoOpen((v) => !v)} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2">
                <Plus size={14} /> {convNovoOpen ? 'Fechar cadastro' : 'Cadastrar novo aluno'}
              </button>
            </div>

            {convNovoOpen && (
              <form onSubmit={criarEConvocarAtleta} className="border border-brand/25 bg-brand/[0.04] p-3 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">Cadastrar e convocar direto</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Campo label="Nome" required><input value={convNovo.name} onChange={(e) => setConvNovo((o) => ({ ...o, name: e.target.value }))} className={inputCls} required /></Campo>
                  <Campo label="Fase">
                    <select value={convNovo.phase} onChange={(e) => setConvNovo((o) => ({ ...o, phase: e.target.value }))} className={inputCls}>
                      <option value="">Selecione...</option>
                      {FASES.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </Campo>
                  <Campo label="WhatsApp"><input value={convNovo.phone} onChange={(e) => setConvNovo((o) => ({ ...o, phone: e.target.value }))} className={inputCls} placeholder="(00) 00000-0000" /></Campo>
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={convSaving} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {convSaving ? 'Salvando...' : 'Cadastrar e convocar'}</button>
                </div>
              </form>
            )}

            <div className="max-h-[420px] overflow-auto border border-line/50">
              <table className="w-full min-w-[560px] text-left text-[12px]">
                <thead className="sticky top-0 bg-panel"><tr className="border-b border-line/70 text-muted">
                  <th className="py-2 px-3">Atleta</th><th className="py-2 px-3">Fase</th><th className="py-2 px-3">WhatsApp</th><th className="py-2 px-3 text-right">Ação</th>
                </tr></thead>
                <tbody>
                  {convCandidatos.length === 0 ? (
                    <tr><td colSpan={4} className="py-6 px-3 text-center text-muted">Nenhum atleta disponível para convocação.</td></tr>
                  ) : convCandidatos.map((a) => (
                    <tr key={a.id} className="border-b border-line/30 last:border-0">
                      <td className="py-2.5 px-3 font-medium text-bone">{a.name}</td>
                      <td className="py-2.5 px-3 text-muted">{a.phase || '—'}</td>
                      <td className="py-2.5 px-3 text-muted">{a.phone || '—'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button type="button" disabled={convSaving} onClick={() => adicionarConvocado(a)} className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-50 inline-flex items-center gap-1">
                          <Plus size={12} /> Convocar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}