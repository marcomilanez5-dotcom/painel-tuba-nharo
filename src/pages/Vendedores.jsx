import { useCallback, useEffect, useMemo, useState } from 'react'
import { Trophy, Users, Plus, Pencil, Power, X, Medal, Crown, Award, RefreshCw, Eye, EyeOff, Copy } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { brl, numero } from '../lib/format'
import {
  listarSellersPin,
  criarSellerPin,
  atualizarSellerPin,
  alternarStatusSellerPin,
  buscarRankingVendas,
} from '../lib/api'

const PERIODOS = [
  { id: 'semana', label: 'Esta Semana' },
  { id: 'mes', label: 'Este Mês' },
  { id: 'ano', label: 'Este Ano' },
  { id: 'todo', label: 'Todo o Período' },
]

function rankMeta(pos) {
  if (pos === 0) return { label: '1º', cor: 'text-[#d4af37]', bg: 'bg-[#d4af37]/12 border-[#d4af37]/35', Icon: Crown, nome: 'Ouro' }
  if (pos === 1) return { label: '2º', cor: 'text-[#c0c7d1]', bg: 'bg-[#c0c7d1]/10 border-[#c0c7d1]/30', Icon: Medal, nome: 'Prata' }
  if (pos === 2) return { label: '3º', cor: 'text-[#cd7f32]', bg: 'bg-[#cd7f32]/10 border-[#cd7f32]/30', Icon: Award, nome: 'Bronze' }
  return { label: `${pos + 1}º`, cor: 'text-muted', bg: 'bg-panel/30 border-line/60', Icon: Trophy, nome: '' }
}

function Modal({ title, subtitle, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-2/90 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="panel w-full max-w-md p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">{subtitle}</p>
            <h2 className="mt-1 text-[20px] font-extrabold leading-tight">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone" aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function PinInput({ value, onChange, disabled }) {
  const setDigit = (i, v) => {
    const clean = String(v || '').replace(/\D/g, '').slice(-1)
    const chars = String(value || '').padEnd(4, ' ').slice(0, 4).split('')
    chars[i] = clean || ' '
    onChange(chars.join('').replace(/ /g, '').slice(0, 4))
    if (clean && i < 3) {
      const next = document.getElementById(`pin-digit-${i + 1}`)
      next?.focus?.()
    }
  }
  return (
    <div className="flex gap-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <input
          key={i}
          id={`pin-digit-${i}`}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={1}
          value={String(value || '')[i] || ''}
          onChange={(e) => setDigit(i, e.target.value)}
          disabled={disabled}
          className="field w-12 px-0 text-center text-[20px] font-bold"
          aria-label={`Dígito ${i + 1} do PIN`}
        />
      ))}
    </div>
  )
}

export default function Vendedores() {
  const { role } = useAuth()
  const { push } = useToast()
  const isPresidencia = String(role || '').toLowerCase() === 'presidencia'
  const isProdutos = String(role || '').toLowerCase() === 'produtos'
  const pode = isPresidencia || isProdutos

  const [vendedores, setVendedores] = useState([])
  const [carregandoVend, setCarregandoVend] = useState(true)
  const [erroVend, setErroVend] = useState('')

  const [periodo, setPeriodo] = useState('mes')
  const [ranking, setRanking] = useState([])
  const [carregandoRank, setCarregandoRank] = useState(true)
  const [erroRank, setErroRank] = useState('')

  const [modalNovo, setModalNovo] = useState(false)
  const [modalPin, setModalPin] = useState(null) // seller object
  const [nomeNovo, setNomeNovo] = useState('')
  const [pinNovo, setPinNovo] = useState('')
  const [pinEdit, setPinEdit] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [pinsVisiveis, setPinsVisiveis] = useState(() => new Set())

  const carregarVendedores = useCallback(async () => {
    setCarregandoVend(true)
    setErroVend('')
    try {
      const data = await listarSellersPin()
      setVendedores(Array.isArray(data) ? data : [])
    } catch (e) {
      setErroVend(e?.message || 'Não foi possível carregar vendedores.')
    } finally {
      setCarregandoVend(false)
    }
  }, [])

  const carregarRanking = useCallback(async () => {
    setCarregandoRank(true)
    setErroRank('')
    try {
      const data = await buscarRankingVendas(periodo)
      setRanking(Array.isArray(data) ? data : [])
    } catch (e) {
      setErroRank(e?.message || 'Não foi possível carregar ranking.')
      setRanking([])
    } finally {
      setCarregandoRank(false)
    }
  }, [periodo])

  useEffect(() => { if (pode) carregarVendedores() }, [pode, carregarVendedores])
  useEffect(() => { if (pode) carregarRanking() }, [pode, carregarRanking])

  const totalFaturado = useMemo(() => ranking.reduce((s, r) => s + Number(r.total || 0), 0), [ranking])
  const totalPecas = useMemo(() => ranking.reduce((s, r) => s + Number(r.pecas || 0), 0), [ranking])

  const abrirNovo = () => { setNomeNovo(''); setPinNovo(''); setModalNovo(true) }
  const abrirEditarPin = (s) => { setPinEdit(String(s?.pin ?? '').replace(/\D/g, '').slice(0, 4)); setModalPin(s) }

  const alternarVisibilidadePin = (id) => {
    setPinsVisiveis((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const copiarPin = async (pin) => {
    const valor = String(pin ?? '').replace(/\D/g, '').slice(0, 4)
    if (!valor) return
    try {
      await navigator.clipboard.writeText(valor)
      push('PIN copiado.')
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = valor
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.focus()
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
        push('PIN copiado.')
      } catch {
        push('Não foi possível copiar o PIN.', 'erro')
      }
    }
  }

  const salvarNovo = async () => {
    const name = String(nomeNovo || '').trim()
    const pin = String(pinNovo || '').replace(/\D/g, '').slice(0, 4)
    if (!name) return push('Informe o nome do vendedor.', 'erro')
    if (pin.length !== 4) return push('O PIN deve ter 4 dígitos.', 'erro')
    setSalvando(true)
    try {
      await criarSellerPin({ name, pin })
      push('Vendedor criado.')
      setModalNovo(false)
      await carregarVendedores()
    } catch (e) {
      push(e?.message || 'Não foi possível criar vendedor.', 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const salvarPin = async () => {
    if (!modalPin?.id) return
    const pin = String(pinEdit || '').replace(/\D/g, '').slice(0, 4)
    if (pin.length !== 4) return push('O PIN deve ter 4 dígitos.', 'erro')
    setSalvando(true)
    try {
      await atualizarSellerPin(modalPin.id, { pin })
      push('PIN atualizado.')
      setModalPin(null)
      await carregarVendedores()
    } catch (e) {
      push(e?.message || 'Não foi possível atualizar PIN.', 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const toggleStatus = async (seller) => {
    try {
      await alternarStatusSellerPin(seller.id, !seller.active)
      push(seller.active ? 'Vendedor inativado.' : 'Vendedor ativado.')
      await carregarVendedores()
    } catch (e) {
      push(e?.message || 'Não foi possível alterar status.', 'erro')
    }
  }

  if (!pode) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">Equipe</p>
          <h1 className="mt-1 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            Vendedores & Ranking
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Gerencie PINs da salinha e acompanhe o desempenho de vendas.</p>
        </div>
        <button type="button" onClick={abrirNovo} className="press cut inline-flex items-center gap-2 bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
          <Plus size={15} /> Novo Vendedor
        </button>
      </div>

      <section className="panel p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-brand" />
            <h2 className="text-[14px] font-bold">Gestão de Vendedores</h2>
          </div>
          <button type="button" onClick={carregarVendedores} className="press text-muted hover:text-bone" aria-label="Recarregar vendedores"><RefreshCw size={15} /></button>
        </div>

        {erroVend && <p className="mb-3 text-[12px] text-danger">{erroVend}</p>}

        {carregandoVend ? (
          <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-14 animate-pulse bg-panel/40 border border-line/50" />)}</div>
        ) : vendedores.length === 0 ? (
          <p className="text-[12px] text-muted">Nenhum vendedor cadastrado em <code className="text-bone/80">sellers_pin</code>.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-line/70 text-muted">
                  <th className="py-2 pr-3 font-semibold">Nome</th>
                  <th className="py-2 pr-3 font-semibold">PIN</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody>
                {vendedores.map((s) => (
                  <tr key={s.id} className="border-b border-line/40 last:border-0">
                    <td className="py-2.5 pr-3 font-medium text-bone">{s.name}</td>
                    <td className="py-2.5 pr-3">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="tnum text-bone min-w-[3.5rem] font-medium tracking-[0.08em]">
                          {s.pin ? (pinsVisiveis.has(s.id) ? String(s.pin) : '••••') : '—'}
                        </span>
                        {s.pin && (
                          <>
                            <button
                              type="button"
                              onClick={() => alternarVisibilidadePin(s.id)}
                              className="press grid size-7 place-items-center border border-line/70 text-muted hover:border-brand/40 hover:text-brand"
                              aria-label={pinsVisiveis.has(s.id) ? `Ocultar PIN de ${s.name}` : `Mostrar PIN de ${s.name}`}
                              title={pinsVisiveis.has(s.id) ? 'Ocultar PIN' : 'Mostrar PIN'}
                            >
                              {pinsVisiveis.has(s.id) ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => copiarPin(s.pin)}
                              className="press grid size-7 place-items-center border border-line/70 text-muted hover:border-brand/40 hover:text-brand"
                              aria-label={`Copiar PIN de ${s.name}`}
                              title="Copiar PIN"
                            >
                              <Copy size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className={`inline-flex border px-2 py-0.5 text-[10.5px] font-semibold ${s.active ? 'border-ok/35 bg-ok/10 text-ok' : 'border-line bg-panel/30 text-muted'}`}>
                        {s.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="py-2.5">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => abrirEditarPin(s)} className="press inline-flex items-center gap-1 border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone">
                          <Pencil size={12} /> Editar PIN
                        </button>
                        <button type="button" onClick={() => toggleStatus(s)} className={`press inline-flex items-center gap-1 border px-2.5 py-1.5 text-[11px] ${s.active ? 'border-danger/35 text-danger hover:bg-danger/10' : 'border-ok/35 text-ok hover:bg-ok/10'}`}>
                          <Power size={12} /> {s.active ? 'Inativar' : 'Ativar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Trophy size={16} className="text-gold" />
            <h2 className="text-[14px] font-bold">Ranking de Vendas</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodo(p.id)}
                className={`press border px-3 py-1.5 text-[11px] font-medium transition-colors ${periodo === p.id ? 'border-brand/60 bg-brand/12 text-brand' : 'border-line bg-panel/30 text-muted hover:text-bone'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy={carregandoRank || undefined}>
          {carregandoRank ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="border border-line/70 bg-ink/30 px-3 py-2.5" aria-hidden="true">
                <div className="h-2.5 w-20 animate-pulse bg-line/25" />
                <div className="mt-2.5 h-5 w-16 animate-pulse bg-line/25" />
              </div>
            ))
          ) : (
            <>
              <div className="border border-line/70 bg-ink/30 px-3 py-2.5">
                <p className="text-[10.5px] text-muted uppercase tracking-[0.12em]">Faturado</p>
                <p className="mt-1 text-[18px] font-extrabold text-gold tnum">{brl(totalFaturado)}</p>
              </div>
              <div className="border border-line/70 bg-ink/30 px-3 py-2.5">
                <p className="text-[10.5px] text-muted uppercase tracking-[0.12em]">Peças vendidas</p>
                <p className="mt-1 text-[18px] font-extrabold text-bone tnum">{numero(totalPecas)}</p>
              </div>
              <div className="border border-line/70 bg-ink/30 px-3 py-2.5 col-span-2 sm:col-span-1">
                <p className="text-[10.5px] text-muted uppercase tracking-[0.12em]">Vendedores no período</p>
                <p className="mt-1 text-[18px] font-extrabold text-bone tnum">{numero(ranking.length)}</p>
              </div>
            </>
          )}
        </div>

        {erroRank && <p className="mb-3 text-[12px] text-danger">{erroRank}</p>}

        {carregandoRank ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-16 animate-pulse bg-panel/40 border border-line/50" />)}</div>
        ) : ranking.length === 0 ? (
          <p className="text-[12px] text-muted">Sem vendas no período selecionado.</p>
        ) : (
          <div className="space-y-2 stagger-enter">
            {ranking.map((r, idx) => {
              const meta = rankMeta(idx)
              const Icon = meta.Icon
              const top3 = idx < 3
              return (
                <div key={`${r.seller_name}-${idx}`} className={`flex items-center gap-3 border px-3 py-3 sm:px-4 ${meta.bg} ${top3 ? 'shadow-[inset_0_1px_0_rgba(255,255,255,.03)]' : ''}`}>
                  <div className={`grid size-10 shrink-0 place-items-center border ${top3 ? meta.bg : 'border-line/60 bg-ink/20'} ${meta.cor}`}>
                    <Icon size={top3 ? 20 : 16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-bold ${meta.cor}`}>{meta.label}</span>
                      {top3 && <span className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${meta.cor}`}>{meta.nome}</span>}
                    </div>
                    <p className="truncate text-[14px] font-bold text-bone">{r.seller_name}</p>
                    <p className="text-[11px] text-muted">{numero(r.vendas)} {r.vendas === 1 ? 'venda' : 'vendas'}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-[16px] font-extrabold tnum ${top3 ? 'text-gold' : 'text-bone'}`}>{brl(r.total)}</p>
                    <p className="text-[11px] text-muted tnum">{numero(r.pecas)} peças</p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {modalNovo && (
        <Modal title="Novo Vendedor" subtitle="Equipe" onClose={() => !salvando && setModalNovo(false)}>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-muted">Nome</span>
              <input value={nomeNovo} onChange={(e) => setNomeNovo(e.target.value)} className="field" placeholder="Nome do vendedor" maxLength={80} />
            </label>
            <div>
              <span className="mb-1 block text-[12px] font-medium text-muted">PIN (4 dígitos)</span>
              <PinInput value={pinNovo} onChange={setPinNovo} disabled={salvando} />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setModalNovo(false)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="button" onClick={salvarNovo} disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">{salvando ? 'Salvando...' : 'Criar vendedor'}</button>
            </div>
          </div>
        </Modal>
      )}

      {modalPin && (
        <Modal title={`Editar PIN — ${modalPin.name}`} subtitle="Equipe" onClose={() => !salvando && setModalPin(null)}>
          <div className="mt-4 space-y-4">
            <div className="border border-brand/25 bg-brand/5 px-3 py-2.5 text-[12px]">
              <p className="text-muted">PIN atual</p>
              <p className="mt-0.5 font-bold tracking-[0.2em] text-brand tnum">{String(modalPin.pin || '----')}</p>
            </div>
            <div>
              <span className="mb-1 block text-[12px] font-medium text-muted">PIN (4 dígitos)</span>
              <PinInput value={pinEdit} onChange={setPinEdit} disabled={salvando} />
              <p className="mt-1.5 text-[11px] text-muted">O PIN atual já vem preenchido para ajuste rápido.</p>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setModalPin(null)} disabled={salvando} className="press border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">Cancelar</button>
              <button type="button" onClick={salvarPin} disabled={salvando} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">{salvando ? 'Salvando...' : 'Salvar PIN'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
