import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Users, RefreshCw, Search, Upload, FileSpreadsheet, BadgeCheck, UserPlus, Repeat2,
  Wallet, Landmark, X, Save, Phone, ExternalLink, IdCard, ShieldCheck,
  FileText, Clock, MapPin, Link2, Printer, Eye, Plus, ClipboardList, Trash2,
} from 'lucide-react'
import Brasao from '../components/Brasao'
import { useToast } from '../context/ToastContext'
import { brl, numero } from '../lib/format'
import { listarSocios, upsertSociosNittio, normalizeWhatsapp, listarAtas, salvarAta, excluirAta, CARGOS_DIRETORIA, TIPOS_REUNIAO } from '../lib/secretariaApi'
import { listarContas, listarCategorias, criarLancamento } from '../lib/financeApi'

const inputCls = 'field !pl-3 py-2 text-[13px]'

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
      <div className={`panel relative my-6 w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} p-5 sm:p-6`}>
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

function parseCsvLine(line, delim) {
  const out = []; let cur = ''; let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ } else inQuotes = !inQuotes }
    else if (ch === delim && !inQuotes) { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}
function parseMoney(raw) {
  if (raw == null) return NaN
  let s = String(raw).trim().replace(/\s/g, '').replace(/^R\$/i, '')
  if (!s) return NaN
  const hasComma = s.includes(','), hasDot = s.includes('.')
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
  } else if (hasComma) s = s.replace(/\./g, '').replace(',', '.')
  else s = s.replace(/,/g, '')
  const n = Number(s); return Number.isFinite(n) ? n : NaN
}

function parseMembrosCsv(text, semesterDefault) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new Error('CSV vazio ou sem dados.')
  const delim = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ','
  const headers = parseCsvLine(lines[0], delim).map((h) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  const rows = lines.slice(1).map((l) => parseCsvLine(l, delim)).filter((r) => r.some((c) => c.trim()))
  const findCol = (...keys) => headers.findIndex((h) => keys.some((k) => h.includes(k)))
  const nomeCol = findCol('nome', 'name', 'aluno')
  const emailCol = findCol('email', 'e-mail')
  const telCol = findCol('telefone', 'celular', 'whatsapp', 'phone')
  const cpfCol = findCol('cpf', 'documento')
  const faseCol = findCol('fase', 'periodo', 'turma')
  const valorCol = findCol('valor', 'amount', 'preco', 'total')
  const tipoCol = findCol('tipo', 'associacao', 'reassociacao', 'membership')

  const out = []
  for (const row of rows) {
    const name = nomeCol >= 0 ? String(row[nomeCol] || '').trim() : ''
    const email = emailCol >= 0 ? String(row[emailCol] || '').trim() : ''
    if (!name || !email) continue
    const tipoRaw = tipoCol >= 0 ? String(row[tipoCol] || '').toLowerCase() : ''
    const membership_type = /reassoc/.test(tipoRaw) ? 'REASSOCIACAO' : 'ASSOCIACAO'
    const amount = valorCol >= 0 ? parseMoney(row[valorCol]) : 0
    out.push({
      full_name: name,
      email,
      phone: telCol >= 0 ? String(row[telCol] || '').trim() : '',
      cpf: cpfCol >= 0 ? String(row[cpfCol] || '').trim() : '',
      phase: faseCol >= 0 ? String(row[faseCol] || '').trim() : '',
      amount: Number.isFinite(amount) ? Math.max(0, amount) : 0,
      membership_type,
      status: 'ATIVO',
      semester: semesterDefault,
    })
  }
  if (out.length === 0) throw new Error('Nenhum sócio válido encontrado. Verifique colunas Nome e E-mail no CSV.')
  return out
}

function StatusBadge({ status }) {
  const s = String(status || '').toUpperCase()
  const cls = s === 'ATIVO' ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10'
    : s === 'PENDENTE' ? 'border-gold/35 text-gold bg-gold/10'
    : 'border-rose-400/35 text-rose-400 bg-rose-400/10'
  return <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${cls}`}>{s}</span>
}

export default function Secretaria() {
  const { push } = useToast()
  const fileRef = useRef(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [socios, setSocios] = useState([])
  const [busca, setBusca] = useState('')
  const [semester, setSemester] = useState('2026.1')
  const [dragOver, setDragOver] = useState(false)
  const [importing, setImporting] = useState(false)
  const [cardSocio, setCardSocio] = useState(null)

  const [financeOpen, setFinanceOpen] = useState(false)
  const [accounts, setAccounts] = useState([])
  const [categoryId, setCategoryId] = useState('')
  const [financeLoading, setFinanceLoading] = useState(false)
  const [financeSaving, setFinanceSaving] = useState(false)
  const [financeForm, setFinanceForm] = useState({ account_id: '', amount: 0, payment_method: 'PIX', entry_date: new Date().toISOString().slice(0, 10) })

  const [tab, setTab] = useState('socios')
  const [atas, setAtas] = useState([])
  const [loadingAtas, setLoadingAtas] = useState(false)
  const [ataEdit, setAtaEdit] = useState(null)
  const [ataView, setAtaView] = useState(null)
  const [salvandoAta, setSalvandoAta] = useState(false)
  const [atasSubTab, setAtasSubTab] = useState('atas')
  const [presencaFiltro, setPresencaFiltro] = useState('TODAS')

  const ataVazia = (meetingType = 'DIRETORIA') => ({
    id: null,
    title: '',
    meeting_type: meetingType,
    meeting_date: new Date().toISOString().slice(0, 10),
    meeting_time: '',
    location: 'Salinha da Atlética',
    google_drive_url: '',
    agenda: '',
    decisions: '',
    attendance: CARGOS_DIRETORIA.map((role) => ({ participant_name: role, participant_role: role, status: 'PRESENTE', justification: '' })),
  })

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const data = await listarSocios({ semester })
      setSocios(data)
    } catch (e) { setErro(e?.message || 'Erro ao carregar sócios.') }
    finally { setLoading(false) }
  }, [semester])

  useEffect(() => { carregar() }, [carregar])

  const carregarAtas = useCallback(async () => {
    setLoadingAtas(true)
    try {
      const data = await listarAtas()
      setAtas(Array.isArray(data) ? data : [])
    } catch (e) { push(e?.message || 'Erro ao carregar atas.', 'erro') }
    finally { setLoadingAtas(false) }
  }, [push])

  useEffect(() => { if (tab === 'atas') carregarAtas() }, [tab, carregarAtas])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return socios
    return socios.filter((s) => [s.full_name, s.email, s.cpf, s.phone].some((v) => String(v || '').toLowerCase().includes(q)))
  }, [socios, busca])

  const metricas = useMemo(() => {
    const ativos = socios.filter((s) => String(s.status).toUpperCase() === 'ATIVO')
    return {
      totalAtivos: ativos.length,
      arrecadacao: socios.reduce((sum, s) => sum + Number(s.amount || 0), 0),
      novas: socios.filter((s) => String(s.membership_type).toUpperCase() === 'ASSOCIACAO').length,
      reassociacoes: socios.filter((s) => String(s.membership_type).toUpperCase() === 'REASSOCIACAO').length,
    }
  }, [socios])

  const importarCsv = async (file) => {
    if (!file) return
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { push('Selecione um arquivo .csv exportado da Nittio.', 'erro'); return }
    setImporting(true)
    try {
      const text = await file.text()
      const rows = parseMembrosCsv(text, semester)
      const res = await upsertSociosNittio(rows)
      push(`${numero(res.inserted)} sócio(s) cadastrado(s), ${numero(res.updated)} atualizado(s).`)
      await carregar()
    } catch (err) { push(err?.message || 'Erro ao importar CSV.', 'erro') }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = '' }
  }
  const onDrop = async (e) => { e.preventDefault(); setDragOver(false); await importarCsv(e.dataTransfer?.files?.[0]) }

  const abrirFinanceiro = async () => {
    setFinanceOpen(true)
    setFinanceForm({ account_id: '', amount: metricas.arrecadacao, payment_method: 'PIX', entry_date: new Date().toISOString().slice(0, 10) })
    setFinanceLoading(true)
    try {
      const [contas, categorias] = await Promise.all([listarContas(), listarCategorias({ activeOnly: true })])
      const ativas = (contas || []).filter((c) => c.active !== false)
      setAccounts(ativas)
      const cat = (categorias || []).find((c) => /repasses?-?socios?|semest|socio/i.test(String(c.slug || '')) || /repasses?.*socio|semestr|s[oó]cio/i.test(String(c.name || '')))
      setCategoryId(cat?.id || '')
      setFinanceForm((f) => ({ ...f, account_id: ativas[0]?.id || '' }))
    } catch (err) { push(err?.message || 'Erro ao carregar financeiro.', 'erro') }
    finally { setFinanceLoading(false) }
  }

  const confirmarFinanceiro = async (e) => {
    e.preventDefault()
    if (!financeForm.account_id) return push('Selecione a conta.', 'erro')
    if (!categoryId) return push('Categoria de repasses de sócios não encontrada no Financeiro.', 'erro')
    const amount = Number(financeForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) return push('Informe um valor válido.', 'erro')
    setFinanceSaving(true)
    try {
      await criarLancamento({
        kind: 'RECEITA', status: 'CONFIRMADO', amount, account_id: financeForm.account_id, category_id: categoryId,
        description: `Semestralidades Sócios - ${semester}`, payment_method: financeForm.payment_method, entry_date: financeForm.entry_date,
      })
      push('Lançamento financeiro das semestralidades registrado com sucesso!')
      setFinanceOpen(false)
    } catch (err) { push(err?.message || 'Erro ao lançar no Financeiro.', 'erro') }
    finally { setFinanceSaving(false) }
  }

  const resumoPresenca = (ata) => {
    const att = ata?.attendance || []
    const presentes = att.filter((a) => String(a.status).toUpperCase() === 'PRESENTE').length
    const faltas = att.filter((a) => String(a.status).toUpperCase() === 'FALTA').length
    const justificadas = att.filter((a) => String(a.status).toUpperCase() === 'JUSTIFICADA').length
    return { presentes, faltas, justificadas, total: att.length }
  }

  const setAta = (k, v) => setAtaEdit((o) => ({ ...o, [k]: v }))
  const setAtaAtt = (idx, patch) => setAtaEdit((o) => ({
    ...o,
    attendance: (o?.attendance || []).map((a, i) => i === idx ? { ...a, ...patch } : a),
  }))

  const carregarDiretoresNaAta = () => {
    setAtaEdit((o) => {
      const cur = o?.attendance || []
      const existing = new Set(cur.map((a) => String(a.participant_role || a.role || '').toLowerCase()))
      const novos = CARGOS_DIRETORIA
        .filter((role) => !existing.has(role.toLowerCase()))
        .map((role) => ({ participant_name: role, participant_role: role, status: 'PRESENTE', justification: '' }))
      return { ...o, attendance: [...cur, ...novos] }
    })
  }

  const adicionarParticipanteNaAta = () => {
    setAtaEdit((o) => ({
      ...o,
      attendance: [...(o?.attendance || []), { participant_name: '', participant_role: 'Membro', status: 'PRESENTE', justification: '' }],
    }))
  }

  const removerParticipanteDaAta = (idx) => {
    setAtaEdit((o) => ({ ...o, attendance: (o?.attendance || []).filter((_, i) => i !== idx) }))
  }

  const salvarAtaForm = async (e) => {
    e.preventDefault()
    if (!ataEdit?.title?.trim()) return push('Título da reunião é obrigatório.', 'erro')
    if (!ataEdit?.meeting_date) return push('Data da reunião é obrigatória.', 'erro')
    setSalvandoAta(true)
    try {
      await salvarAta(ataEdit)
      push(ataEdit.id ? 'Ata atualizada.' : 'Ata criada.')
      setAtaEdit(null)
      await carregarAtas()
    } catch (err) { push(err?.message || 'Erro ao salvar ata.', 'erro') }
    finally { setSalvandoAta(false) }
  }

  const removerAta = async (ata) => {
    if (!confirm(`Excluir a ata "${ata.title}"?`)) return
    try {
      await excluirAta(ata.id)
      push('Ata excluída.')
      if (ataView?.id === ata.id) setAtaView(null)
      await carregarAtas()
    } catch (err) { push(err?.message || 'Erro ao excluir ata.', 'erro') }
  }

  const imprimirAta = (ata) => {
    const r = resumoPresenca(ata)
    const dataFmt = ata.meeting_date ? new Date(`${ata.meeting_date}T00:00:00`).toLocaleDateString('pt-BR') : '—'
    const horaFmt = ata.meeting_time ? String(ata.meeting_time).slice(0, 5) : '—'
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const attRows = (ata.attendance || []).map((a) => `
      <tr>
        <td style="padding:8px;border:1px solid #cfd8e3;">${esc(a.participant_role || a.role || '')}</td>
        <td style="padding:8px;border:1px solid #cfd8e3;">${esc(a.participant_name || a.director_name || a.role || '')}</td>
        <td style="padding:8px;border:1px solid #cfd8e3;">${esc(a.status || '')}</td>
        <td style="padding:8px;border:1px solid #cfd8e3;">${esc(a.justification || '—')}</td>
        <td style="padding:8px;border:1px solid #cfd8e3;height:34px;"></td>
      </tr>`).join('')
    const tipoLabel = ata.meeting_type === 'ASSEMBLEIA' ? 'ASSEMBLEIA GERAL DA ATLÉTICA' : 'REUNIÃO DA DIRETORIA'
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ata - ${esc(ata.title)}</title>
      <style>
        body{font-family:Arial,Helvetica,sans-serif;color:#0c1b2e;margin:40px;line-height:1.45}
        .header{text-align:center;border-bottom:2px solid #0c1b2e;padding-bottom:16px;margin-bottom:24px}
        .header h1{margin:0;font-size:22px;letter-spacing:0.03em}
        .header p{margin:4px 0 0;color:#334155;font-size:12px}
        .meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 24px;margin-bottom:20px;font-size:13px}
        .box{margin-bottom:18px}
        .box h2{font-size:13px;text-transform:uppercase;letter-spacing:0.12em;margin:0 0 8px;color:#0c1b2e}
        .content{border:1px solid #cfd8e3;padding:12px;min-height:56px;white-space:pre-wrap;font-size:13px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        th{background:#f1f5f9;text-align:left;padding:8px;border:1px solid #cfd8e3}
        .footer{margin-top:28px;font-size:11px;color:#475569}
        @media print{body{margin:20mm}}
      </style></head><body>
      <div class="header">
        <p>ASSOCIAÇÃO ATLÉTICA ACADÊMICA DE MEDICINA CACIQUE TUBÁ-NHARÔ</p>
        <h1>ATA DE ${esc(tipoLabel)}</h1>
        <p>Livro Ata Oficial · AAAMCTN</p>
      </div>
      <div class="meta">
        <div><strong>Título:</strong> ${esc(ata.title)}</div>
        <div><strong>Data:</strong> ${dataFmt}</div>
        <div><strong>Horário:</strong> ${horaFmt}</div>
        <div><strong>Local:</strong> ${esc(ata.location || '—')}</div>
      </div>
      <div class="box"><h2>Pautas Discutidas</h2><div class="content">${esc(ata.agenda || '—')}</div></div>
      <div class="box"><h2>Decisões e Deliberações</h2><div class="content">${esc(ata.decisions || '—')}</div></div>
      <div class="box"><h2>Lista de Chamada / Assinaturas</h2>
        <table><thead><tr><th>Cargo/Vínculo</th><th>Participante</th><th>Status</th><th>Justificativa</th><th>Assinatura</th></tr></thead><tbody>${attRows || '<tr><td colspan="5" style="padding:10px;border:1px solid #cfd8e3;">Sem registro de chamada.</td></tr>'}</tbody></table>
        <p style="margin-top:8px;font-size:12px;color:#334155;">Resumo: ${r.presentes} presente(s), ${r.faltas} falta(s), ${r.justificadas} justificada(s).</p>
      </div>
      <div class="footer">Documento gerado pelo Painel AAAMCTN em ${new Date().toLocaleString('pt-BR')}.</div>
      </body></html>`
    const w = window.open('', '_blank')
    if (!w) { push('Permita pop-ups para imprimir a ata.', 'erro'); return }
    w.document.write(html)
    w.document.close()
    w.focus()
    setTimeout(() => w.print(), 250)
  }

  const relatorioPresenca = useMemo(() => {
    const atasFiltradas = atas.filter((a) => {
      if (presencaFiltro === 'DIRETORIA') return String(a.meeting_type || 'DIRETORIA').toUpperCase() !== 'ASSEMBLEIA'
      if (presencaFiltro === 'ASSEMBLEIA') return String(a.meeting_type || '').toUpperCase() === 'ASSEMBLEIA'
      return true
    })
    const map = new Map()
    for (const ata of atasFiltradas) {
      for (const att of (ata.attendance || [])) {
        const nome = String(att.participant_name || att.director_name || att.role || '').trim()
        if (!nome) continue
        const key = nome.toLowerCase()
        if (!map.has(key)) map.set(key, { nome, vinculo: '', total: 0, presentes: 0, faltas: 0, justificadas: 0 })
        const row = map.get(key)
        const role = String(att.participant_role || att.role || '').trim()
        const isDiretor = CARGOS_DIRETORIA.some((c) => c.toLowerCase() === role.toLowerCase())
        if (!row.vinculo) row.vinculo = isDiretor ? 'Diretor' : 'Membro'
        else if (isDiretor) row.vinculo = 'Diretor'
        row.total += 1
        const st = String(att.status || '').toUpperCase()
        if (st === 'PRESENTE') row.presentes += 1
        else if (st === 'JUSTIFICADA') row.justificadas += 1
        else row.faltas += 1
      }
    }
    return Array.from(map.values()).map((r) => {
      const taxa = r.total ? (r.presentes / r.total) * 100 : 0
      return { ...r, taxa }
    }).sort((a, b) => b.taxa - a.taxa || a.nome.localeCompare(b.nome))
  }, [atas, presencaFiltro])

  const exportarPresencaCSV = () => {
    const header = ['Nome', 'Vínculo', 'Total de Reuniões', 'Presenças', 'Faltas', 'Justificadas', 'Taxa de Assiduidade (%)']
    const lines = relatorioPresenca.map((r) => [r.nome, r.vinculo, r.total, r.presentes, r.faltas, r.justificadas, r.taxa.toFixed(1)])
    const csv = [header, ...lines].map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relacao-presenca-reunioes-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · secretaria</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            {tab === 'atas' ? <FileText size={26} className="text-brand" /> : <Users size={26} className="text-brand" />}
            {tab === 'atas' ? 'Secretaria & Atas' : 'Secretaria & Sócios'}
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">
            {tab === 'atas' ? 'Livro ata oficial, controle de presença e arquivo no Google Drive.' : 'Gestão de sócios-torcedores, semestralidades e carteirinha digital.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={tab === 'atas' ? carregarAtas : carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><RefreshCw size={14} /> Atualizar</button>
          {tab === 'socios' && <button type="button" onClick={abrirFinanceiro} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Landmark size={14} /> Lançar no Financeiro</button>}
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('socios')} className={`press px-4 py-2.5 text-[12px] font-bold border inline-flex items-center gap-2 ${tab === 'socios' ? 'border-[#38b6ff]/60 bg-[#38b6ff]/12 text-[#38b6ff]' : 'border-line text-muted hover:text-bone'}`}>🪪 Sócios-Torcedores</button>
        <button type="button" onClick={() => setTab('atas')} className={`press px-4 py-2.5 text-[12px] font-bold border inline-flex items-center gap-2 ${tab === 'atas' ? 'border-[#38b6ff]/60 bg-[#38b6ff]/12 text-[#38b6ff]' : 'border-line text-muted hover:text-bone'}`}>📜 Atas &amp; Reuniões</button>
      </div>

      {tab === 'socios' && (
        <>
      {erro && <div className="border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">{erro}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Sócios Ativos</p><BadgeCheck size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-emerald-400">{numero(metricas.totalAtivos)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Arrecadação Semestral</p><Wallet size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-gold">{brl(metricas.arrecadacao)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Novas Associações</p><UserPlus size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-brand">{numero(metricas.novas)}</p></div>
        <div className="panel p-4"><div className="flex items-center justify-between"><p className="text-[10.5px] uppercase tracking-[0.14em] text-muted">Reassociações</p><Repeat2 size={14} className="text-brand/70" /></div><p className="mt-1 text-[24px] font-extrabold tnum text-bone">{numero(metricas.reassociacoes)}</p></div>
      </section>

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-[14px] font-bold flex items-center gap-2"><FileSpreadsheet size={16} className="text-brand" /> Importador Nittio (Membros CSV)</h2><p className="text-[11px] text-muted mt-0.5">Upsert seguro por e-mail + semestre ({semester}).</p></div>
          <Campo label="Semestre"><input value={semester} onChange={(e) => setSemester(e.target.value)} className={`${inputCls} w-32`} placeholder="2026.1" /></Campo>
        </div>
        <div onDragOver={(e) => { e.preventDefault(); setDragOver(true) }} onDragLeave={() => setDragOver(false)} onDrop={onDrop} className={`mt-3 border border-dashed px-4 py-6 text-center transition-colors ${dragOver ? 'border-brand bg-brand/10' : 'border-line/80 bg-ink/20'}`}>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => importarCsv(e.target.files?.[0])} />
          <Upload size={22} className="mx-auto text-brand/80" />
          <p className="mt-2 text-[13px] font-semibold text-bone">Importar CSV de Membros (Nittio)</p>
          <p className="mt-1 text-[11px] text-muted">Nome, E-mail, Telefone, CPF, Fase, Valor, Tipo (Associação/Reassociação)</p>
          <button type="button" disabled={importing} onClick={() => fileRef.current?.click()} className="press mt-3 border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-50">{importing ? 'Importando...' : 'Selecionar CSV'}</button>
        </div>
      </section>

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <h2 className="text-[14px] font-bold">Lista Geral de Sócios</h2>
          <div className="relative w-full sm:w-96">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por Nome, E-mail ou CPF..." className={`${inputCls} !pl-9`} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-[12px]">
            <thead><tr className="border-b border-line/70 text-muted">
              <th className="py-2.5 pr-3">Nome</th><th className="py-2.5 pr-3">Fase</th><th className="py-2.5 pr-3">Contato</th><th className="py-2.5 pr-3">Tipo</th><th className="py-2.5 pr-3">Status</th><th className="py-2.5 pr-3">Semestre</th><th className="py-2.5 text-right">Ação</th>
            </tr></thead>
            <tbody className="stagger-enter">
              {loading ? <tr><td colSpan={7} className="py-8 text-center text-muted">Carregando...</td></tr>
              : filtrados.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-muted">Nenhum sócio encontrado.</td></tr>
              : filtrados.map((s) => {
                const wa = normalizeWhatsapp(s.phone)
                return (
                  <tr key={s.id} className="border-b border-line/30 last:border-0">
                    <td className="py-3 pr-3"><p className="font-semibold text-bone">{s.full_name}</p><p className="text-[11px] text-muted">{s.email || '—'}</p></td>
                    <td className="py-3 pr-3 text-muted">{s.phase || '—'}</td>
                    <td className="py-3 pr-3 text-muted">
                      {s.phone ? <p className="flex items-center gap-1"><Phone size={11} /> {s.phone}</p> : <p>—</p>}
                      {wa && <a href={wa} target="_blank" rel="noreferrer" className="press inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 mt-0.5"><ExternalLink size={11} /> WhatsApp</a>}
                    </td>
                    <td className="py-3 pr-3 text-muted">{String(s.membership_type) === 'REASSOCIACAO' ? 'Reassociação' : 'Associação'}</td>
                    <td className="py-3 pr-3"><StatusBadge status={s.status} /></td>
                    <td className="py-3 pr-3 text-muted">{s.semester || '—'}</td>
                    <td className="py-3 text-right"><button type="button" onClick={() => setCardSocio(s)} className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><IdCard size={12} /> Ver Carteirinha</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}

      {tab === 'atas' && (
        <section className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-[18px] font-bold text-bone">Atas de Reunião da Diretoria</h2>
                <p className="text-[12px] text-muted mt-1">Livro ata oficial, controle de presença e arquivo no Google Drive</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setAtasSubTab('atas')} className={`press px-3 py-2 text-[12px] font-semibold border ${atasSubTab === 'atas' ? 'border-[#38b6ff]/60 bg-[#38b6ff]/12 text-[#38b6ff]' : 'border-line text-muted hover:text-bone'}`}>📋 Atas</button>
                <button type="button" onClick={() => setAtasSubTab('presenca')} className={`press px-3 py-2 text-[12px] font-semibold border ${atasSubTab === 'presenca' ? 'border-[#38b6ff]/60 bg-[#38b6ff]/12 text-[#38b6ff]' : 'border-line text-muted hover:text-bone'}`}>📊 Relação de Presença em Reuniões</button>
              </div>
            </div>
          </div>

          {atasSubTab === 'atas' ? (
            <div className="panel p-4 sm:p-5">
              <div className="flex justify-end mb-4">
                <button type="button" onClick={() => setAtaEdit(ataVazia())} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2"><Plus size={14} /> Nova Ata</button>
              </div>
              {loadingAtas ? (
                <p className="text-[12px] text-muted">Carregando atas...</p>
              ) : atas.length === 0 ? (
                <p className="text-[13px] text-muted border border-line/50 bg-ink/20 px-4 py-8 text-center">Nenhuma ata registrada.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1040px] text-left text-[12px]">
                    <thead><tr className="border-b border-line/70 text-muted">
                      <th className="py-2.5 pr-3">Data / Horário</th><th className="py-2.5 pr-3">Tipo</th><th className="py-2.5 pr-3">Título</th><th className="py-2.5 pr-3">Local</th><th className="py-2.5 pr-3">Presença</th><th className="py-2.5 text-right">Ações</th>
                    </tr></thead>
                    <tbody>
                      {atas.map((ata) => {
                        const r = resumoPresenca(ata)
                        const dataFmt = ata.meeting_date ? new Date(`${ata.meeting_date}T00:00:00`).toLocaleDateString('pt-BR') : '—'
                        const horaFmt = ata.meeting_time ? String(ata.meeting_time).slice(0, 5) : ''
                        const tipoLabel = ata.meeting_type === 'ASSEMBLEIA' ? 'Assembleia Geral' : 'Diretoria'
                        return (
                          <tr key={ata.id} className="border-b border-line/30 last:border-0 align-top">
                            <td className="py-3 pr-3 text-muted whitespace-nowrap"><p>{dataFmt}</p>{horaFmt && <p className="text-[11px]">{horaFmt}</p>}</td>
                            <td className="py-3 pr-3"><span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${ata.meeting_type === 'ASSEMBLEIA' ? 'border-gold/35 text-gold bg-gold/10' : 'border-brand/35 text-brand bg-brand/10'}`}>{tipoLabel}</span></td>
                            <td className="py-3 pr-3"><p className="font-semibold text-bone">{ata.title}</p></td>
                            <td className="py-3 pr-3 text-muted">{ata.location || '—'}</td>
                            <td className="py-3 pr-3"><span className="inline-flex border border-brand/30 bg-brand/8 px-2 py-0.5 text-[11px] font-semibold text-brand">{r.presentes} Presentes / {r.faltas} Falta{r.faltas !== 1 ? 's' : ''}</span></td>
                            <td className="py-3">
                              <div className="flex justify-end gap-2 flex-wrap">
                                {ata.google_drive_url && <a href={ata.google_drive_url} target="_blank" rel="noreferrer" className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Link2 size={12} /> 📁 Abrir no Drive</a>}
                                <button type="button" onClick={() => setAtaView(ata)} className="press border border-brand/35 bg-brand/5 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><Eye size={12} /> 👁️ Ver Ata</button>
                                <button type="button" onClick={() => imprimirAta(ata)} className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Printer size={12} /> 🖨️ Imprimir Ata</button>
                                <button type="button" onClick={() => removerAta(ata)} className="press border border-danger/30 px-2.5 py-1.5 text-[11px] text-danger hover:bg-danger/10 inline-flex items-center gap-1"><Trash2 size={12} /> Excluir</button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Campo label="Filtro" className="sm:w-64">
                    <select value={presencaFiltro} onChange={(e) => setPresencaFiltro(e.target.value)} className={inputCls}>
                      <option value="TODAS">Todas as Reuniões</option>
                      <option value="DIRETORIA">Apenas Diretoria</option>
                      <option value="ASSEMBLEIA">Apenas Assembleias Gerais</option>
                    </select>
                  </Campo>
                </div>
                <button type="button" onClick={exportarPresencaCSV} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2"><FileSpreadsheet size={14} /> Exportar Relatório CSV</button>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="border border-emerald-400/35 bg-emerald-400/10 px-2 py-1 text-emerald-400">≥ 80% Destaque</span>
                <span className="border border-rose-400/35 bg-rose-400/10 px-2 py-1 text-rose-400">&lt; 60% Alerta de Faltas</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-[12px]">
                  <thead><tr className="border-b border-line/70 text-muted">
                    <th className="py-2.5 pr-3">Nome</th><th className="py-2.5 pr-3">Vínculo</th><th className="py-2.5 pr-3">Reuniões Convocado</th><th className="py-2.5 pr-3">Presenças</th><th className="py-2.5 pr-3">Faltas</th><th className="py-2.5 pr-3">Justificadas</th><th className="py-2.5 pr-3">Taxa de Assiduidade</th>
                  </tr></thead>
                  <tbody>
                    {relatorioPresenca.length === 0 ? (
                      <tr><td colSpan={7} className="py-8 text-center text-muted">Nenhum registro de presença encontrado.</td></tr>
                    ) : relatorioPresenca.map((r) => (
                      <tr key={r.nome.toLowerCase()} className="border-b border-line/30 last:border-0">
                        <td className="py-3 pr-3 font-medium text-bone">{r.nome}</td>
                        <td className="py-3 pr-3"><span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${r.vinculo === 'Diretor' ? 'border-brand/35 text-brand bg-brand/10' : 'border-line/70 text-muted'}`}>{r.vinculo}</span></td>
                        <td className="py-3 pr-3 tnum text-muted">{r.total}</td>
                        <td className="py-3 pr-3"><span className="inline-flex border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 tnum">{r.presentes}</span></td>
                        <td className="py-3 pr-3"><span className="inline-flex border border-rose-400/35 bg-rose-400/10 px-2 py-0.5 text-[11px] font-semibold text-rose-400 tnum">{r.faltas}</span></td>
                        <td className="py-3 pr-3"><span className="inline-flex border border-gold/35 bg-gold/10 px-2 py-0.5 text-[11px] font-semibold text-gold tnum">{r.justificadas}</span></td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2 min-w-[170px]">
                            <div className="h-2 flex-1 bg-line/60 overflow-hidden"><div className={`h-full ${r.taxa >= 80 ? 'bg-emerald-400' : r.taxa < 60 ? 'bg-rose-400' : 'bg-gold'}`} style={{ width: `${Math.max(0, Math.min(100, r.taxa))}%` }} /></div>
                            <span className="text-[11px] font-semibold tnum text-bone w-12 text-right">{r.taxa.toFixed(0)}%</span>
                            {r.taxa >= 80 ? <span className="text-[10px] text-emerald-400">Destaque</span> : r.taxa < 60 ? <span className="text-[10px] text-rose-400">Alerta</span> : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {cardSocio && (
        <Modal title="Carteirinha Digital" subtitle="AAAMCTN" onClose={() => setCardSocio(null)}>
          <div className="mx-auto max-w-md">
            <div className="relative overflow-hidden border border-gold/35 bg-[#060d17] p-6">
              <div className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'repeating-linear-gradient(135deg,#38b6ff 0 1px,transparent 1px 10px)' }} />
              <div className="relative">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Brasao size={58} className="shrink-0" />
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.22em] text-brand font-semibold">AAAMCTN</p>
                      <p className="text-[18px] font-extrabold text-bone leading-tight">Carteirinha de Sócio</p>
                      <p className="text-[10px] text-muted uppercase tracking-[0.14em]">Atlética de Medicina Cacique Tuba-Nharô</p>
                    </div>
                  </div>
                  {String(cardSocio.status).toUpperCase() === 'ATIVO' && (
                    <div className="shrink-0 border border-gold/45 bg-gold/10 px-2 py-1 text-center">
                      <ShieldCheck size={16} className="text-gold mx-auto" />
                      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-gold mt-0.5">Sócio Ativo</p>
                    </div>
                  )}
                </div>

                <div className="mt-6 border-t border-line/60 pt-4 space-y-3">
                  <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Nome do Aluno</p><p className="text-[20px] font-extrabold text-bone">{cardSocio.full_name}</p></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Fase</p><p className="text-[14px] font-semibold text-bone">{cardSocio.phase || '—'}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Semestre</p><p className="text-[14px] font-semibold text-bone">{cardSocio.semester || '—'}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Validade</p><p className="text-[14px] font-semibold text-gold">{cardSocio.semester || '—'}</p></div>
                    <div><p className="text-[10px] uppercase tracking-[0.14em] text-muted">Status</p><StatusBadge status={cardSocio.status} /></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {financeOpen && (
        <Modal title="Lançar Semestralidades no Financeiro" subtitle="Secretaria" onClose={() => !financeSaving && setFinanceOpen(false)}>
          {financeLoading ? <p className="text-[12px] text-muted">Carregando dados financeiros...</p> : (
            <form onSubmit={confirmarFinanceiro} className="space-y-4">
              <div className="border border-line/70 bg-ink/30 px-3 py-3 text-[12px]">
                <p><span className="text-muted">Semestre:</span> <span className="text-bone font-medium">{semester}</span></p>
                <p className="mt-1"><span className="text-muted">Arrecadação calculada:</span> <span className="text-gold font-semibold tnum">{brl(metricas.arrecadacao)}</span></p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Conta" required className="sm:col-span-2">
                  <select value={financeForm.account_id} onChange={(e) => setFinanceForm((f) => ({ ...f, account_id: e.target.value }))} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {accounts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Campo>
                <Campo label="Valor (R$)" required><input type="number" min="0.01" step="0.01" value={financeForm.amount} onChange={(e) => setFinanceForm((f) => ({ ...f, amount: e.target.value }))} className={inputCls} required /></Campo>
                <Campo label="Data" required><input type="date" value={financeForm.entry_date} onChange={(e) => setFinanceForm((f) => ({ ...f, entry_date: e.target.value }))} className={inputCls} required /></Campo>
                <Campo label="Forma de pagamento" className="sm:col-span-2">
                  <select value={financeForm.payment_method} onChange={(e) => setFinanceForm((f) => ({ ...f, payment_method: e.target.value }))} className={inputCls}>
                    <option value="PIX">PIX</option>
                    <option value="DINHEIRO">DINHEIRO</option>
                    <option value="TRANSFERENCIA">TRANSFERÊNCIA</option>
                  </select>
                </Campo>
              </div>
              {!categoryId && <p className="text-[11px] text-danger">Categoria de repasses de sócios não encontrada no Financeiro. Cadastre/ative para lançar.</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setFinanceOpen(false)} disabled={financeSaving} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={financeSaving || !categoryId} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Landmark size={14} /> {financeSaving ? 'Lançando...' : 'Confirmar lançamento'}</button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {ataView && (
        <Modal title={ataView.title || 'Ata de Reunião'} subtitle="Livro Ata Oficial" onClose={() => setAtaView(null)} wide>
          {(() => {
            const r = resumoPresenca(ataView)
            const dataFmt = ataView.meeting_date ? new Date(`${ataView.meeting_date}T00:00:00`).toLocaleDateString('pt-BR') : '—'
            const horaFmt = ataView.meeting_time ? String(ataView.meeting_time).slice(0, 5) : '—'
            return (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 text-[12px] border border-line/60 bg-ink/20 p-4">
                  <p><span className="text-muted">Tipo:</span> <span className="text-bone font-medium">{ataView.meeting_type === 'ASSEMBLEIA' ? 'Assembleia Geral da Atlética' : 'Reunião de Diretoria'}</span></p>
                  <p><span className="text-muted">Presença:</span> <span className="text-brand font-semibold">{r.presentes} Presentes / {r.faltas} Falta{r.faltas !== 1 ? 's' : ''}{r.justificadas ? ` / ${r.justificadas} Just.` : ''}</span></p>
                  <p><span className="text-muted">Data:</span> <span className="text-bone font-medium">{dataFmt}</span></p>
                  <p><span className="text-muted">Horário:</span> <span className="text-bone font-medium">{horaFmt}</span></p>
                  <p className="sm:col-span-2"><span className="text-muted">Local:</span> <span className="text-bone font-medium">{ataView.location || '—'}</span></p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted mb-2">Pautas Discutidas</p>
                  <div className="border border-line/60 bg-ink/20 p-3 text-[13px] text-bone whitespace-pre-wrap min-h-[60px]">{ataView.agenda || '—'}</div>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted mb-2">Decisões e Deliberações</p>
                  <div className="border border-line/60 bg-ink/20 p-3 text-[13px] text-bone whitespace-pre-wrap min-h-[60px]">{ataView.decisions || '—'}</div>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted mb-2">Lista de Chamada</p>
                  <div className="overflow-x-auto border border-line/60">
                    <table className="w-full min-w-[560px] text-left text-[12px]">
                      <thead><tr className="border-b border-line/70 text-muted bg-ink/30"><th className="py-2 px-3">Participante</th><th className="py-2 px-3">Vínculo</th><th className="py-2 px-3">Status</th><th className="py-2 px-3">Justificativa</th></tr></thead>
                      <tbody>
                        {(ataView.attendance || []).map((a, i) => (
                          <tr key={a.id || i} className="border-b border-line/30 last:border-0">
                            <td className="py-2 px-3 text-bone">{a.participant_name || a.director_name || a.role || '—'}</td>
                            <td className="py-2 px-3 text-muted">{a.participant_role || a.role || '—'}</td>
                            <td className="py-2 px-3">
                              <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${a.status === 'PRESENTE' ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10' : a.status === 'JUSTIFICADA' ? 'border-gold/35 text-gold bg-gold/10' : 'border-rose-400/35 text-rose-400 bg-rose-400/10'}`}>{a.status}</span>
                            </td>
                            <td className="py-2 px-3 text-muted">{a.justification || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  {ataView.google_drive_url && <a href={ataView.google_drive_url} target="_blank" rel="noreferrer" className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone inline-flex items-center gap-2"><Link2 size={14} /> Abrir no Drive</a>}
                  <button type="button" onClick={() => imprimirAta(ataView)} className="press border border-brand/35 bg-brand/5 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-2"><Printer size={14} /> Imprimir Ata</button>
                </div>
              </div>
            )
          })()}
        </Modal>
      )}

      {ataEdit && (
        <Modal title={ataEdit.id ? 'Editar Ata de Reunião' : 'Nova Ata de Reunião'} subtitle="Secretaria · Livro Ata" onClose={() => !salvandoAta && setAtaEdit(null)} wide>
          <form onSubmit={salvarAtaForm} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Tipo de Reunião" required>
                <select value={ataEdit.meeting_type || 'DIRETORIA'} onChange={(e) => setAta('meeting_type', e.target.value)} className={inputCls}>
                  {TIPOS_REUNIAO.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </Campo>
              <Campo label="Título da Reunião" required><input value={ataEdit.title} onChange={(e) => setAta('title', e.target.value)} className={inputCls} placeholder='Ex: "Reunião Geral #05"' required /></Campo>
              <Campo label="Data" required><input type="date" value={ataEdit.meeting_date || ''} onChange={(e) => setAta('meeting_date', e.target.value)} className={inputCls} required /></Campo>
              <Campo label="Horário"><input type="time" value={ataEdit.meeting_time || ''} onChange={(e) => setAta('meeting_time', e.target.value)} className={inputCls} /></Campo>
              <Campo label="Local"><input value={ataEdit.location || ''} onChange={(e) => setAta('location', e.target.value)} className={inputCls} placeholder="Salinha da Atlética" /></Campo>
              <Campo label="Link do Google Drive/Docs"><input value={ataEdit.google_drive_url || ''} onChange={(e) => setAta('google_drive_url', e.target.value)} className={inputCls} placeholder="https://drive.google.com/..." /></Campo>
            </div>

            <Campo label="Pautas Discutidas">
              <textarea value={ataEdit.agenda || ''} onChange={(e) => setAta('agenda', e.target.value)} className={`${inputCls} min-h-[110px] resize-y`} placeholder="Descreva as pautas discutidas..." />
            </Campo>
            <Campo label="Decisões e Deliberações">
              <textarea value={ataEdit.decisions || ''} onChange={(e) => setAta('decisions', e.target.value)} className={`${inputCls} min-h-[110px] resize-y`} placeholder="Registre as decisões e deliberações..." />
            </Campo>

            <div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Lista de Chamada</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={carregarDiretoresNaAta} className="press border border-brand/35 bg-brand/5 px-3 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center gap-1"><Plus size={12} /> Carregar Diretores</button>
                  <button type="button" onClick={adicionarParticipanteNaAta} className="press border border-line px-3 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Plus size={12} /> Adicionar Participante</button>
                </div>
              </div>
              <div className="space-y-2">
                {(ataEdit.attendance || []).length === 0 ? (
                  <p className="text-[12px] text-muted border border-line/50 bg-ink/20 px-3 py-4 text-center">Nenhum participante adicionado.</p>
                ) : (ataEdit.attendance || []).map((a, idx) => (
                  <div key={`${a.participant_role || 'p'}-${idx}`} className="border border-line/60 bg-ink/20 p-3">
                    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                      <div className="grid gap-2 sm:grid-cols-2 flex-1">
                        <input value={a.participant_name || ''} onChange={(e) => setAtaAtt(idx, { participant_name: e.target.value })} className={inputCls} placeholder="Nome do participante" />
                        <input value={a.participant_role || ''} onChange={(e) => setAtaAtt(idx, { participant_role: e.target.value })} className={inputCls} placeholder="Vínculo / Cargo" />
                      </div>
                      <div className="flex flex-wrap gap-2 lg:ml-3">
                        {['PRESENTE', 'FALTA', 'JUSTIFICADA'].map((st) => (
                          <button key={st} type="button" onClick={() => setAtaAtt(idx, { status: st })} className={`press px-2.5 py-1.5 text-[11px] font-semibold border ${a.status === st ? (st === 'PRESENTE' ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-400' : st === 'JUSTIFICADA' ? 'border-gold/50 bg-gold/15 text-gold' : 'border-rose-400/50 bg-rose-400/15 text-rose-400') : 'border-line text-muted hover:text-bone'}`}>
                            {st === 'PRESENTE' ? 'Presente' : st === 'FALTA' ? 'Falta' : 'Justificada'}
                          </button>
                        ))}
                        <button type="button" onClick={() => removerParticipanteDaAta(idx)} className="press border border-danger/30 px-2.5 py-1.5 text-[11px] text-danger hover:bg-danger/10">Remover</button>
                      </div>
                    </div>
                    {a.status === 'JUSTIFICADA' && (
                      <input value={a.justification || ''} onChange={(e) => setAtaAtt(idx, { justification: e.target.value })} className={`${inputCls} mt-2`} placeholder="Justificativa..." />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setAtaEdit(null)} disabled={salvandoAta} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={salvandoAta} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvandoAta ? 'Salvando...' : 'Salvar ata'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
