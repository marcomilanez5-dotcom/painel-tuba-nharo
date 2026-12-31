import { useCallback, useEffect, useMemo, useState } from 'react'
import { Landmark, Plus, Pencil, Archive, RefreshCw, Wallet, X, Save, AlertTriangle } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { useConfirm } from '../components/ConfirmDialog'
import { brl } from '../lib/format'
import { listarContas, listarSaldosContas, salvarConta, arquivarConta, reativarConta } from '../lib/financeApi'

const KINDS = ['CAIXA', 'BANCO', 'PIX', 'CARTAO', 'RESERVA']
const hoje = () => new Date().toISOString().slice(0, 10)

const vazio = () => ({
  id: null, name: '', kind: 'CAIXA', opening_balance: 0, opening_date: hoje(),
  active: true, notes: '', sort_order: 0,
})

function Campo({ label, children, required = false, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">
        {label} {required && <span className="text-danger">*</span>}
      </span>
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

export default function FinanceiroContas() {
  const { push } = useToast()
  const confirmar = useConfirm()
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [contas, setContas] = useState([])
  const [saldos, setSaldos] = useState([])
  const [editando, setEditando] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [mostrarInativas, setMostrarInativas] = useState(false)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const [cs, ss] = await Promise.all([listarContas(), listarSaldosContas()])
      setContas(cs)
      setSaldos(ss)
    } catch (e) {
      setErro(e.message || 'Erro ao carregar contas.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])
  useEffect(() => {
    const onFinanceUpdated = () => { carregar() }
    window.addEventListener('finance:updated', onFinanceUpdated)
    return () => window.removeEventListener('finance:updated', onFinanceUpdated)
  }, [carregar])

  const saldoPorId = useMemo(() => new Map(saldos.map((s) => [s.account_id, s])), [saldos])

  const lista = useMemo(() => {
    const merged = contas.map((c) => ({ ...c, saldo: saldoPorId.get(c.id) }))
    return mostrarInativas ? merged : merged.filter((c) => c.active !== false)
  }, [contas, saldoPorId, mostrarInativas])

  const abrirNovo = () => setEditando(vazio())
  const abrirEditar = (c) => setEditando({ ...vazio(), ...c, opening_balance: Number(c.opening_balance ?? 0) })

  const salvar = async (e) => {
    e.preventDefault()
    if (!editando?.name?.trim()) return push('Nome da conta é obrigatório.', 'erro')
    setSalvando(true)
    try {
      await salvarConta(editando)
      push(editando.id ? 'Conta atualizada.' : 'Conta criada.')
      setEditando(null)
      await carregar()
    } catch (err) {
      push(err.message || 'Erro ao salvar conta.', 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const arquivar = async (conta) => {
    const ok = await confirmar({
      titulo: 'Arquivar conta',
      mensagem: `Arquivar a conta "${conta.name}"?`,
      detalhe: 'Contas com lançamentos não são excluídas; elas ficam inativas.',
      textoConfirmar: 'Arquivar',
    })
    if (!ok) return
    try {
      const res = await arquivarConta(conta.id)
      push(res?.hadEntries ? 'Conta arquivada (há lançamentos vinculados; histórico preservado).' : 'Conta arquivada.')
      await carregar()
    } catch (err) {
      push(err.message || 'Erro ao arquivar conta.', 'erro')
    }
  }

  const reativar = async (conta) => {
    try {
      await reativarConta(conta.id)
      push('Conta reativada.')
      await carregar()
    } catch (err) {
      push(err.message || 'Erro ao reativar conta.', 'erro')
    }
  }

  const set = (k, v) => setEditando((old) => ({ ...old, [k]: v }))

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Financeiro · contas</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Landmark size={26} className="text-brand" /> Contas
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Contas financeiras, saldos atuais e arquivamento seguro.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone" aria-label="Recarregar"><RefreshCw size={14} /></button>
          <button type="button" onClick={abrirNovo} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
            <span className="inline-flex items-center gap-2"><Plus size={14} /> Nova conta</span>
          </button>
        </div>
      </header>

      {erro && (
        <div className="flex items-start gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-[12px] text-[#ff8b96]" role="alert">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{erro}</span>
        </div>
      )}

      <div className="panel p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] font-bold">Contas <span className="font-normal text-muted">({lista.length})</span></p>
          <label className="flex items-center gap-2 text-[12px] text-muted">
            <input type="checkbox" checked={mostrarInativas} onChange={(e) => setMostrarInativas(e.target.checked)} />
            Mostrar arquivadas
          </label>
        </div>

        {carregando ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 animate-pulse bg-line/25" />)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-muted">
                  <th className="py-2 pr-3 font-medium">Conta</th>
                  <th className="px-3 py-2 font-medium">Tipo</th>
                  <th className="px-3 py-2 font-medium">Saldo atual</th>
                  <th className="px-3 py-2 font-medium">Abertura</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="py-2 pl-3 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => {
                  const saldo = Number(c.saldo?.balance ?? c.opening_balance ?? 0)
                  return (
                    <tr key={c.id} className="border-b border-line/40 hover:bg-white/[0.02]">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-bone flex items-center gap-2">
                          <Wallet size={14} className="text-brand/70" /> {c.name}
                        </p>
                        {c.notes && <p className="text-[11px] text-muted">{c.notes}</p>}
                      </td>
                      <td className="px-3 py-3 text-muted">{c.kind}</td>
                      <td className={`px-3 py-3 font-semibold tnum ${saldo < 0 ? 'text-[#ff8b96]' : 'text-gold'}`}>{brl(saldo)}</td>
                      <td className="px-3 py-3 tnum text-muted">{brl(c.opening_balance)} <span className="text-[10px]">({c.opening_date})</span></td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${c.active !== false ? 'border-brand/30 bg-brand/8 text-brand' : 'border-line bg-white/[0.03] text-muted'}`}>
                          {c.active !== false ? 'Ativa' : 'Arquivada'}
                        </span>
                      </td>
                      <td className="py-3 pl-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => abrirEditar(c)} className="press grid size-8 place-items-center border border-line text-muted hover:text-brand hover:border-brand/40" aria-label={`Editar ${c.name}`}><Pencil size={14} /></button>
                          {c.active !== false ? (
                            <button type="button" onClick={() => arquivar(c)} className="press grid size-8 place-items-center border border-line text-muted hover:text-gold hover:border-gold/40" aria-label={`Arquivar ${c.name}`}><Archive size={14} /></button>
                          ) : (
                            <button type="button" onClick={() => reativar(c)} className="press border border-brand/35 px-2.5 py-1.5 text-[11px] text-brand hover:bg-brand/10">Reativar</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!lista.length && <tr><td colSpan={6} className="py-10 text-center text-muted">Nenhuma conta encontrada.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editando && (
        <Modal titulo={editando.id ? `Editar conta` : 'Nova conta'} onClose={() => setEditando(null)}>
          <form onSubmit={salvar} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome" required className="sm:col-span-2"><input className={inputCls} value={editando.name} onChange={(e) => set('name', e.target.value)} required /></Campo>
              <Campo label="Tipo" required>
                <select className={inputCls} value={editando.kind} onChange={(e) => set('kind', e.target.value)}>
                  {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </Campo>
              <Campo label="Ordem"><input className={inputCls} type="number" value={editando.sort_order} onChange={(e) => set('sort_order', e.target.value)} /></Campo>
              <Campo label="Saldo de abertura (R$)"><input className={inputCls} type="number" step="0.01" value={editando.opening_balance} onChange={(e) => set('opening_balance', e.target.value)} /></Campo>
              <Campo label="Data de abertura"><input className={inputCls} type="date" value={editando.opening_date || hoje()} onChange={(e) => set('opening_date', e.target.value)} /></Campo>
              <Campo label="Observações" className="sm:col-span-2"><input className={inputCls} value={editando.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Campo>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={editando.active !== false} onChange={(e) => set('active', e.target.checked)} /> Conta ativa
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
