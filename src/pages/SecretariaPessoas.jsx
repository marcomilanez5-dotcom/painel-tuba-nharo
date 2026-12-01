import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Search, Users, Pencil, UserCheck, UserX, X, Save } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { listarPessoasDiretorio, salvarPessoaDiretorio, alternarAtivoPessoaDiretorio, TIPOS_PESSOA } from '../lib/secretariaApi'

const inputCls = 'field !pl-3 py-2.5 text-[13px]'

function Campo({ label, children, required, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[11px] font-medium text-muted">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
    </label>
  )
}

const VAZIO = { full_name: '', person_type: 'DIRETORIA', position: '', email: '', phone: '', active: true }

export default function SecretariaPessoas() {
  const navigate = useNavigate()
  const { push } = useToast()
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [pessoas, setPessoas] = useState([])
  const [busca, setBusca] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('TODOS')
  const [filtroAtivo, setFiltroAtivo] = useState('TODOS')
  const [modal, setModal] = useState(null) // null | { ...pessoa }
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro('')
    try {
      const data = await listarPessoasDiretorio()
      setPessoas(data)
    } catch (e) {
      setErro(e?.message || 'Erro ao carregar base de pessoas.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const filtradas = useMemo(() => {
    const term = busca.trim().toLowerCase()
    return pessoas.filter((p) => {
      if (filtroTipo !== 'TODOS' && p.person_type !== filtroTipo) return false
      if (filtroAtivo === 'ATIVOS' && !p.active) return false
      if (filtroAtivo === 'INATIVOS' && p.active) return false
      if (!term) return true
      return [p.full_name, p.position, p.email, p.phone, p.person_type].join(' ').toLowerCase().includes(term)
    })
  }, [pessoas, busca, filtroTipo, filtroAtivo])

  const abrirNovo = () => setModal({ ...VAZIO })
  const abrirEditar = (p) => setModal({ ...p })

  const salvar = async (e) => {
    e.preventDefault()
    if (!modal?.full_name?.trim()) return push('Nome é obrigatório.', 'erro')
    setSalvando(true)
    try {
      const saved = await salvarPessoaDiretorio(modal)
      setPessoas((prev) => {
        const idx = prev.findIndex((x) => x.id === saved.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [saved, ...prev].sort((a, b) => a.full_name.localeCompare(b.full_name, 'pt-BR'))
      })
      push(modal.id ? 'Pessoa atualizada.' : 'Pessoa cadastrada.')
      setModal(null)
    } catch (err) {
      push(err?.message || 'Erro ao salvar pessoa.', 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const toggleAtivo = async (p) => {
    try {
      const saved = await alternarAtivoPessoaDiretorio(p.id, !p.active)
      setPessoas((prev) => prev.map((x) => x.id === saved.id ? saved : x))
      push(saved.active ? 'Pessoa ativada.' : 'Pessoa inativada.')
    } catch (err) {
      push(err?.message || 'Erro ao atualizar status.', 'erro')
    }
  }

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <button type="button" onClick={() => navigate('/admin/d/secretaria')} className="press inline-flex items-center gap-2 text-[12px] text-muted hover:text-bone mb-3">
            <ArrowLeft size={14} /> Voltar para Secretaria
          </button>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Diretoria · secretaria</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[36px]">
            <Users size={28} className="text-brand" /> Base de Pessoas
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Cadastro central de diretoria e atleticanos para atas e secretaria.</p>
        </div>
        <button type="button" onClick={abrirNovo} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] inline-flex items-center gap-2">
          <Plus size={14} /> Cadastrar pessoa
        </button>
      </header>

      <section className="panel p-4 sm:p-5 space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_180px]">
          <label className="relative block">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} className="field !pl-9 py-2.5 text-[13px]" placeholder="Buscar por nome, cargo, e-mail..." />
          </label>
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={inputCls}>
            <option value="TODOS">Todos os tipos</option>
            {TIPOS_PESSOA.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select value={filtroAtivo} onChange={(e) => setFiltroAtivo(e.target.value)} className={inputCls}>
            <option value="TODOS">Ativos e inativos</option>
            <option value="ATIVOS">Somente ativos</option>
            <option value="INATIVOS">Somente inativos</option>
          </select>
        </div>

        {erro && <div className="border border-danger/30 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]">{erro}</div>}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[12px]">
            <thead>
              <tr className="border-b border-line/60 text-left text-muted uppercase tracking-[0.08em] text-[10px]">
                <th className="py-2 pr-3">Nome</th>
                <th className="py-2 pr-3">Tipo</th>
                <th className="py-2 pr-3">Cargo/Posição</th>
                <th className="py-2 pr-3">Contato</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="py-8 text-center text-muted">Carregando...</td></tr>
              ) : filtradas.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-muted">Nenhuma pessoa encontrada.</td></tr>
              ) : filtradas.map((p) => (
                <tr key={p.id} className="border-b border-line/30 last:border-0 align-top">
                  <td className="py-3 pr-3 font-semibold text-bone">{p.full_name}</td>
                  <td className="py-3 pr-3">
                    <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${p.person_type === 'DIRETORIA' ? 'border-brand/35 text-brand bg-brand/10' : 'border-gold/35 text-gold bg-gold/10'}`}>
                      {p.person_type === 'DIRETORIA' ? 'Diretoria' : 'Atleticano'}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-muted">{p.position || '—'}</td>
                  <td className="py-3 pr-3 text-muted">
                    <div>{p.email || '—'}</div>
                    {p.phone && <div className="text-[11px]">{p.phone}</div>}
                  </td>
                  <td className="py-3 pr-3">
                    <span className={`inline-flex border px-2 py-0.5 text-[10px] font-semibold ${p.active ? 'border-emerald-400/35 text-emerald-400 bg-emerald-400/10' : 'border-line text-muted bg-white/5'}`}>
                      {p.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="py-3">
                    <div className="flex justify-end gap-2 flex-wrap">
                      <button type="button" onClick={() => abrirEditar(p)} className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone inline-flex items-center gap-1"><Pencil size={12} /> Editar</button>
                      <button type="button" onClick={() => toggleAtivo(p)} className={`press border px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1 ${p.active ? 'border-danger/30 text-danger hover:bg-danger/10' : 'border-emerald-400/35 text-emerald-400 hover:bg-emerald-400/10'}`}>
                        {p.active ? <><UserX size={12} /> Inativar</> : <><UserCheck size={12} /> Ativar</>}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-lg bg-[#0c1b2e] border border-white/10 rounded-2xl p-6 relative shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-[18px] font-bold text-bone">{modal.id ? 'Editar pessoa' : 'Cadastrar pessoa'}</h2>
              <button type="button" onClick={() => setModal(null)} className="press text-muted hover:text-bone"><X size={18} /></button>
            </div>
            <form onSubmit={salvar} className="space-y-4">
              <Campo label="Nome completo" required>
                <input value={modal.full_name} onChange={(e) => setModal((m) => ({ ...m, full_name: e.target.value }))} className={inputCls} required />
              </Campo>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="Tipo" required>
                  <select value={modal.person_type} onChange={(e) => setModal((m) => ({ ...m, person_type: e.target.value }))} className={inputCls}>
                    {TIPOS_PESSOA.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Campo>
                <Campo label="Cargo/Posição">
                  <input value={modal.position || ''} onChange={(e) => setModal((m) => ({ ...m, position: e.target.value }))} className={inputCls} placeholder={modal.person_type === 'DIRETORIA' ? 'Ex.: Presidência' : 'Opcional'} />
                </Campo>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="E-mail">
                  <input type="email" value={modal.email || ''} onChange={(e) => setModal((m) => ({ ...m, email: e.target.value }))} className={inputCls} />
                </Campo>
                <Campo label="Telefone">
                  <input value={modal.phone || ''} onChange={(e) => setModal((m) => ({ ...m, phone: e.target.value }))} className={inputCls} />
                </Campo>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-muted">
                <input type="checkbox" checked={modal.active !== false} onChange={(e) => setModal((m) => ({ ...m, active: e.target.checked }))} />
                Pessoa ativa
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={salvando} className="press cut bg-brand px-5 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60 inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
