import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Plus, Pencil, Trash2, X, Save, Calculator, Package, Truck, Quote,
  Search, RefreshCw, AlertTriangle, ChevronDown, ChevronUp, DollarSign, Archive, RotateCcw,
} from 'lucide-react'
import { useDados } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useConfirm } from '../components/ConfirmDialog'
import { DEMO_MODE, supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  listarFornecedores, salvarFornecedor, excluirFornecedor,
  listarCotacoes, salvarCotacao, excluirCotacao,
  buscarProdutos, salvarProduto, salvarVariantes, excluirProduto, reativarProduto,
} from '../lib/api'
import { CATEGORIAS, TAMANHOS } from '../lib/demoData'
import { brl } from '../lib/format'

const vazioProduto = () => ({
  id: null, nome: '', categoria: 'Camisetas', ativo: true,
  preco_custo: 0, custo: 0, preco_venda: 0, preco: 0,
  margem: 0, preco_minimo: 0, preco_recomendado: 0,
  fornecedor_id: '', variants: [{ tamanho: 'Único', estoque: 0 }],
})

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
const moeda = (v) => brl(num(v))
const pct = (v) => `${Number(num(v)).toFixed(1)}%`

function calcMargem(custo, venda) {
  const c = num(custo), v = num(venda)
  if (c <= 0) return 0
  return ((v - c) / c) * 100
}
function calcVendaPorMargem(custo, margem) {
  const c = num(custo), m = num(margem)
  return c * (1 + m / 100)
}
function calcMinimo(custo, margemMin = 20) {
  return calcVendaPorMargem(custo, margemMin)
}

function Campo({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">{label}</span>
      {children}
    </label>
  )
}

function Input(props) {
  return (
    <input
      {...props}
      className={`field !pl-3 py-2 text-[13px] ${props.className || ''}`}
    />
  )
}

function Modal({ titulo, onClose, children, wide = false }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-2/90 p-4" role="dialog" aria-modal="true">
      <div className={`panel relative my-6 w-full ${wide ? 'max-w-5xl' : 'max-w-2xl'} p-5 sm:p-6`}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-[18px] font-bold">{titulo}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function CalculadoraPrecificacao({ valores, onAplicar }) {
  const [custo, setCusto] = useState(valores.custo ?? 0)
  const [margemAlvo, setMargemAlvo] = useState(60)
  const [impostos, setImpostos] = useState(0)
  const [taxas, setTaxas] = useState(0)
  const [despesas, setDespesas] = useState(0)

  useEffect(() => { setCusto(valores.custo ?? 0) }, [valores.custo])

  const custoTotal = num(custo) + num(despesas)
  const base = custoTotal / Math.max(0.01, 1 - (num(impostos) + num(taxas)) / 100)
  const recomendado = calcVendaPorMargem(base, margemAlvo)
  const minimo = calcVendaPorMargem(base, 20)
  const margemReal = calcMargem(custoTotal, recomendado)
  const lucro = recomendado - custoTotal - recomendado * ((num(impostos) + num(taxas)) / 100)

  return (
    <div className="panel p-4">
      <p className="flex items-center gap-2 text-[13px] font-bold">
        <Calculator size={15} className="text-gold" /> Calculadora de precificação
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Campo label="Custo base (R$)"><Input type="number" min="0" step="0.01" value={custo} onChange={(e) => setCusto(e.target.value)} /></Campo>
        <Campo label="Margem alvo (%)"><Input type="number" min="0" step="0.1" value={margemAlvo} onChange={(e) => setMargemAlvo(e.target.value)} /></Campo>
        <Campo label="Impostos (%)"><Input type="number" min="0" step="0.1" value={impostos} onChange={(e) => setImpostos(e.target.value)} /></Campo>
        <Campo label="Taxas (%)"><Input type="number" min="0" step="0.1" value={taxas} onChange={(e) => setTaxas(e.target.value)} /></Campo>
        <Campo label="Outras despesas (R$)"><Input type="number" min="0" step="0.01" value={despesas} onChange={(e) => setDespesas(e.target.value)} /></Campo>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <div className="border border-line/70 bg-ink/30 px-3 py-2"><p className="text-[10px] text-muted">Custo total</p><p className="font-bold tnum">{moeda(custoTotal)}</p></div>
        <div className="border border-line/70 bg-ink/30 px-3 py-2"><p className="text-[10px] text-muted">Preço mínimo (20%)</p><p className="font-bold tnum">{moeda(minimo)}</p></div>
        <div className="border border-brand/30 bg-brand/8 px-3 py-2"><p className="text-[10px] text-muted">Preço recomendado</p><p className="font-bold text-brand tnum">{moeda(recomendado)}</p></div>
        <div className="border border-gold/30 bg-gold/8 px-3 py-2"><p className="text-[10px] text-muted">Lucro estimado</p><p className="font-bold text-gold tnum">{moeda(lucro)} <span className="text-[10px] text-muted">({pct(margemReal)})</span></p></div>
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={() => onAplicar({ preco_minimo: minimo, preco_recomendado: recomendado, margem: margemReal, preco_venda: recomendado, preco: recomendado })}
          className="press border border-gold/40 bg-gold/10 px-3 py-2 text-[11.5px] font-semibold text-gold hover:bg-gold/16"
        >
          Aplicar ao produto
        </button>
      </div>
    </div>
  )
}

function FormProduto({ inicial, fornecedores, onSalvar, onCancelar, salvando }) {
  const [p, setP] = useState(() => JSON.parse(JSON.stringify(inicial || vazioProduto())))

  const set = (k, v) => setP((old) => {
    const next = { ...old, [k]: v }
    if (k === 'preco_custo' || k === 'custo') { next.custo = num(v); next.preco_custo = num(v) }
    if (k === 'preco_venda' || k === 'preco') { next.preco = num(v); next.preco_venda = num(v) }
    if (['preco_custo','custo','preco_venda','preco'].includes(k)) {
      next.margem = calcMargem(next.preco_custo, next.preco_venda)
    }
    if (k === 'margem') {
      const venda = calcVendaPorMargem(next.preco_custo, v)
      next.preco_venda = venda; next.preco = venda
    }
    return next
  })

  const setVar = (i, k, v) => setP((old) => {
    const variants = old.variants.map((x, idx) => idx === i ? { ...x, [k]: k === 'estoque' ? Math.max(0, Math.floor(num(v))) : v } : x)
    return { ...old, variants }
  })
  const addVar = () => setP((old) => ({ ...old, variants: [...old.variants, { tamanho: 'P', estoque: 0 }] }))
  const rmVar = (i) => setP((old) => ({ ...old, variants: old.variants.filter((_, idx) => idx !== i) }))

  const margem = calcMargem(p.preco_custo, p.preco_venda)

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Nome do produto" className="lg:col-span-2"><Input value={p.nome} onChange={(e) => set('nome', e.target.value)} placeholder="Ex.: Camiseta Cacique" /></Campo>
        <Campo label="Categoria">
          <select className="field !pl-3 py-2 text-[13px]" value={p.categoria} onChange={(e) => set('categoria', e.target.value)}>
            {[...new Set([...CATEGORIAS, p.categoria].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Campo>
        <Campo label="Preço de custo (R$)"><Input type="number" min="0" step="0.01" value={p.preco_custo} onChange={(e) => set('preco_custo', e.target.value)} /></Campo>
        <Campo label="Preço de venda (R$)"><Input type="number" min="0" step="0.01" value={p.preco_venda} onChange={(e) => set('preco_venda', e.target.value)} /></Campo>
        <Campo label="Margem (%)"><Input type="number" step="0.1" value={Number(margem).toFixed(1)} onChange={(e) => set('margem', e.target.value)} /></Campo>
        <Campo label="Preço mínimo (R$)"><Input type="number" min="0" step="0.01" value={p.preco_minimo} onChange={(e) => set('preco_minimo', e.target.value)} /></Campo>
        <Campo label="Preço recomendado (R$)"><Input type="number" min="0" step="0.01" value={p.preco_recomendado} onChange={(e) => set('preco_recomendado', e.target.value)} /></Campo>
        <Campo label="Fornecedor">
          <select className="field !pl-3 py-2 text-[13px]" value={p.fornecedor_id || ''} onChange={(e) => set('fornecedor_id', e.target.value)}>
            <option value="">Sem fornecedor</option>
            {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.name || f.nome}</option>)}
          </select>
        </Campo>
      </div>

      <CalculadoraPrecificacao valores={p} onAplicar={(vals) => setP((old) => ({ ...old, ...vals }))} />

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[13px] font-bold flex items-center gap-2"><Package size={14} className="text-brand" /> Variantes / estoque por tamanho</p>
          <button type="button" onClick={addVar} className="press border border-line px-2.5 py-1.5 text-[11px] text-muted hover:text-bone hover:border-brand/40">+ Tamanho</button>
        </div>
        <div className="space-y-2">
          {p.variants.map((v, i) => (
            <div key={v.id || i} className="grid grid-cols-[1fr_120px_40px] gap-2">
              <select className="field !pl-3 py-2 text-[13px]" value={v.tamanho} onChange={(e) => setVar(i, 'tamanho', e.target.value)}>
                {[...new Set([...TAMANHOS, v.tamanho])].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <Input type="number" min="0" step="1" value={v.estoque} onChange={(e) => setVar(i, 'estoque', e.target.value)} placeholder="Estoque" />
              <button type="button" onClick={() => rmVar(i)} className="press grid place-items-center border border-line text-muted hover:text-danger hover:border-danger/40" aria-label="Remover variante">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
        <label className="flex items-center gap-2 text-[12px] text-muted">
          <input type="checkbox" checked={p.ativo !== false} onChange={(e) => set('ativo', e.target.checked)} />
          Produto ativo no catálogo
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={onCancelar} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">Cancelar</button>
          <button type="button" disabled={salvando} onClick={() => onSalvar(p)} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60">
            <span className="inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar produto'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function FornecedoresPanel({ fornecedores, onChanged }) {
  const { push } = useToast()
  const confirmar = useConfirm()
  const [aberto, setAberto] = useState(false)
  const [form, setForm] = useState({ name: '', contato: '', telefone: '', email: '', observacoes: '' })
  const [salvando, setSalvando] = useState(false)

  const salvar = async () => {
    if (!form.name.trim()) return push('Informe o nome do fornecedor.', 'erro')
    setSalvando(true)
    try {
      await salvarFornecedor(form)
      setForm({ name: '', contato: '', telefone: '', email: '', observacoes: '' })
      push('Fornecedor salvo.')
      onChanged()
    } catch (e) { console.error(e); push(e.message || 'Erro ao salvar fornecedor.', 'erro') }
    finally { setSalvando(false) }
  }

  const remover = async (id) => {
    const ok = await confirmar({ titulo: 'Excluir fornecedor', mensagem: 'Excluir este fornecedor?' })
    if (!ok) return
    try { await excluirFornecedor(id); push('Fornecedor excluído.'); onChanged() }
    catch (e) { console.error(e); push(e.message || 'Erro ao excluir fornecedor.', 'erro') }
  }

  return (
    <div className="panel p-4">
      <button type="button" onClick={() => setAberto((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left">
        <p className="flex items-center gap-2 text-[13px] font-bold"><Truck size={15} className="text-brand" /> Fornecedores <span className="text-[11px] font-normal text-muted">({fornecedores.length})</span></p>
        {aberto ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}
      </button>
      {aberto && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input placeholder="Nome *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input placeholder="Contato" value={form.contato} onChange={(e) => setForm({ ...form, contato: e.target.value })} />
            <Input placeholder="Telefone" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} />
            <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <button type="button" disabled={salvando} onClick={salvar} className="press border border-brand/40 bg-brand/10 px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand/16 disabled:opacity-60">{salvando ? 'Salvando...' : 'Adicionar'}</button>
          </div>
          <div className="space-y-1.5">
            {fornecedores.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-3 border border-line/60 bg-ink/20 px-3 py-2 text-[12px]">
                <div className="min-w-0"><span className="font-medium">{f.name || f.nome}</span>{f.contato && <span className="text-muted"> · {f.contato}</span>}{f.telefone && <span className="text-muted"> · {f.telefone}</span>}</div>
                <button type="button" onClick={() => remover(f.id)} className="press text-muted hover:text-danger"><Trash2 size={14} /></button>
              </div>
            ))}
            {!fornecedores.length && <p className="text-[11px] text-muted">Nenhum fornecedor cadastrado.</p>}
          </div>
        </div>
      )}
    </div>
  )
}

function CotacoesPanel({ produto, fornecedores, onChanged }) {
  const { push } = useToast()
  const [cotacoes, setCotacoes] = useState([])
  const [carregando, setCarregando] = useState(false)
  const [form, setForm] = useState({
    supplier_id: '',
    unit_cost: '',
    shipping_cost: '',
    minimum_quantity: '',
    delivery_days: '',
    source_url: '',
    observacoes: '', // campo interno da UI; API envia como notes
  })

  const carregar = async () => {
    if (!produto?.id || DEMO_MODE) { setCotacoes([]); return }
    setCarregando(true)
    try { setCotacoes(await listarCotacoes(produto.id)) }
    catch (e) { console.error(e); push(e.message || 'Erro ao carregar cotações.', 'erro') }
    finally { setCarregando(false) }
  }

  useEffect(() => { carregar() }, [produto?.id])

  const salvar = async () => {
    if (!produto?.id) return push('Salve o produto antes de adicionar cotações.', 'erro')
    if (form.unit_cost === '' || form.unit_cost == null) return push('Informe o custo unitário da cotação.', 'erro')
    try {
      await salvarCotacao({
        product_id: produto.id,
        supplier_id: form.supplier_id || null,
        unit_cost: num(form.unit_cost),
        shipping_cost: form.shipping_cost === '' ? 0 : num(form.shipping_cost),
        minimum_quantity: form.minimum_quantity === '' ? null : Number(form.minimum_quantity),
        delivery_days: form.delivery_days === '' ? null : Number(form.delivery_days),
        source_url: form.source_url?.trim() || null,
        notes: form.observacoes?.trim() || null,
        quoted_at: new Date().toISOString(),
      })
      setForm({ supplier_id: '', unit_cost: '', shipping_cost: '', minimum_quantity: '', delivery_days: '', source_url: '', observacoes: '' })
      push('Cotação salva.')
      carregar(); onChanged?.()
    } catch (e) { console.error(e); push(e.message || 'Erro ao salvar cotação.', 'erro') }
  }

  const remover = async (id) => {
    if (!confirm('Excluir esta cotação?')) return
    try { await excluirCotacao(id); push('Cotação excluída.'); carregar(); onChanged?.() }
    catch (e) { console.error(e); push(e.message || 'Erro ao excluir cotação.', 'erro') }
  }

  return (
    <div className="panel p-4">
      <p className="flex items-center gap-2 text-[13px] font-bold"><Quote size={15} className="text-gold" /> Cotações do produto</p>
      {DEMO_MODE && <p className="mt-2 text-[11px] text-muted">Cotações ficam disponíveis com Supabase real configurado.</p>}
      {!DEMO_MODE && (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select className="field !pl-3 py-2 text-[13px]" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
              <option value="">Fornecedor</option>
              {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.name || f.nome}</option>)}
            </select>
            <Input type="number" min="0" step="0.01" placeholder="Custo unitário (R$)" value={form.unit_cost} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} />
            <Input type="number" min="0" step="0.01" placeholder="Frete (R$)" value={form.shipping_cost} onChange={(e) => setForm({ ...form, shipping_cost: e.target.value })} />
            <Input type="number" min="0" step="1" placeholder="Qtd. mínima" value={form.minimum_quantity} onChange={(e) => setForm({ ...form, minimum_quantity: e.target.value })} />
            <Input type="number" min="0" step="1" placeholder="Prazo (dias)" value={form.delivery_days} onChange={(e) => setForm({ ...form, delivery_days: e.target.value })} />
            <Input placeholder="URL origem" value={form.source_url} onChange={(e) => setForm({ ...form, source_url: e.target.value })} />
            <Input placeholder="Observações" value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} />
            <button type="button" onClick={salvar} className="press border border-gold/40 bg-gold/10 px-3 py-2 text-[12px] font-semibold text-gold hover:bg-gold/16">Adicionar cotação</button>
          </div>
          <div className="mt-3 space-y-1.5">
            {carregando && <p className="text-[11px] text-muted">Carregando...</p>}
            {!carregando && cotacoes.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 border border-line/60 bg-ink/20 px-3 py-2 text-[12px]">
                <div className="min-w-0">
                  <span className="font-semibold text-gold tnum">{moeda(c.unit_cost ?? c.preco)}</span>
                  <span className="text-muted"> · {c.fornecedor_nome || 'Fornecedor'}</span>
                  {c.shipping_cost ? <span className="text-muted"> · frete {moeda(c.shipping_cost)}</span> : null}
                  {c.minimum_quantity !== '' && c.minimum_quantity != null && <span className="text-muted"> · mín {c.minimum_quantity}</span>}
                  {c.delivery_days !== '' && c.delivery_days != null && <span className="text-muted"> · {c.delivery_days}d</span>}
                  {(c.notes || c.observacoes) && <span className="text-muted"> · {c.notes || c.observacoes}</span>}
                </div>
                <button type="button" onClick={() => remover(c.id)} className="press text-muted hover:text-danger"><Trash2 size={14} /></button>
              </div>
            ))}
            {!carregando && !cotacoes.length && <p className="text-[11px] text-muted">Nenhuma cotação registrada.</p>}
          </div>
        </>
      )}
    </div>
  )
}

export default function Produtos() {
  const { produtos, recarregar } = useDados()
  const { push } = useToast()
  const confirmar = useConfirm()
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('ativos')
  const [catalogo, setCatalogo] = useState([])
  const [editando, setEditando] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [fornecedores, setFornecedores] = useState([])

  const carregarFornecedores = async () => {
    if (DEMO_MODE) { setFornecedores([]); return }
    try { setFornecedores(await listarFornecedores()) }
    catch (e) { console.error(e); push(e.message || 'Erro ao carregar fornecedores.', 'erro') }
  }

  useEffect(() => { carregarFornecedores() }, [])

  // A tela de gestão lista também os inativos; o catálogo global (PDV) segue só ativos.
  const carregarCatalogo = useCallback(async () => {
    if (DEMO_MODE) { setCatalogo(produtos || []); return }
    try {
      setCatalogo(await buscarProdutos({ incluirInativos: true }))
    } catch (e) {
      console.error('Erro detalhado Supabase [Produtos.carregarCatalogo]:', e)
      push(e.message || 'Não foi possível carregar os produtos. Tente novamente.', 'erro')
    }
  }, [produtos, push])

  useEffect(() => { carregarCatalogo() }, [carregarCatalogo])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return (catalogo || []).filter((p) => {
      if (filtroStatus === 'ativos' && p.ativo === false) return false
      if (filtroStatus === 'inativos' && p.ativo !== false) return false
      return !q || p.nome.toLowerCase().includes(q) || (p.categoria || '').toLowerCase().includes(q)
    })
  }, [catalogo, busca, filtroStatus])

  const contInativos = (catalogo || []).filter((p) => p.ativo === false).length

  const abrirNovo = () => setEditando(vazioProduto())
  const abrirEditar = (p) => setEditando({
    ...vazioProduto(), ...p,
    preco_custo: p.preco_custo ?? p.custo ?? 0, custo: p.custo ?? p.preco_custo ?? 0,
    preco_venda: p.preco_venda ?? p.preco ?? 0, preco: p.preco ?? p.preco_venda ?? 0,
    fornecedor_id: p.fornecedor_id || '',
    variants: (p.variants?.length ? p.variants : [{ tamanho: 'Único', estoque: 0 }]).map((v) => ({ ...v })),
  })

  const salvar = async (produto) => {
    if (DEMO_MODE) return push('Configure o Supabase para criar/editar produtos reais.', 'erro')
    if (!produto.nome?.trim()) return push('Nome do produto é obrigatório.', 'erro')
    setSalvando(true)
    try {
      const salvo = await salvarProduto(produto)
      await salvarVariantes(salvo.id, produto.variants)
      push(produto.id ? 'Produto atualizado.' : 'Produto criado.')
      setEditando(null)
      await Promise.all([carregarCatalogo(), recarregar(true)])
    } catch (e) { console.error('Erro detalhado Supabase [Produtos.salvar]:', e); push(e.message || 'Erro ao salvar produto.', 'erro') }
    finally { setSalvando(false) }
  }

  const remover = async (produto) => {
    if (DEMO_MODE) return push('Configure o Supabase para arquivar produtos.', 'erro')
    const ok = await confirmar({
      titulo: 'Arquivar produto',
      mensagem: `Arquivar "${produto.nome}"?`,
      detalhe: 'Ele sairá do catálogo, mas o histórico será preservado e você poderá reativá-lo na aba Inativos.',
      textoConfirmar: 'Arquivar',
    })
    if (!ok) return
    try {
      await excluirProduto(produto.id)
      push('Produto arquivado/oculto. Reative na aba Inativos.')
      await Promise.all([carregarCatalogo(), recarregar(true)])
    } catch (e) { console.error(e); push(e.message || 'Erro ao arquivar produto.', 'erro') }
  }

  const reativar = async (produto) => {
    if (DEMO_MODE) return push('Configure o Supabase para reativar produtos.', 'erro')
    try {
      await reativarProduto(produto.id)
      push(`"${produto.nome}" reativado no catálogo.`)
      await Promise.all([carregarCatalogo(), recarregar(true)])
    } catch (e) { console.error('Erro detalhado Supabase [Produtos.reativar]:', e); push(e.message || 'Erro ao reativar produto.', 'erro') }
  }

  const totalEstoque = (p) => (p.variants || []).reduce((s, v) => s + Number(v.estoque || 0), 0)

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Presidência · diretoria</p>
          <h1 className="mt-1 flex items-center gap-2 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
            <Package size={26} className="text-brand" /> Produtos
          </h1>
          <p className="mt-1.5 text-[12px] text-muted">Catálogo, precificação, variantes, estoque, fornecedores e cotações.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => recarregar(true)} className="press border border-line px-3 py-2 text-[12px] text-muted hover:text-bone"><RefreshCw size={14} /></button>
          <button type="button" onClick={abrirNovo} className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
            <span className="inline-flex items-center gap-2"><Plus size={14} /> Novo produto</span>
          </button>
        </div>
      </header>

      {DEMO_MODE && (
        <div className="flex items-start gap-2 border border-gold/30 bg-gold/8 px-4 py-3 text-[12px] text-gold">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>Modo demonstração ativo. Para listar/criar/editar os produtos reais do Supabase, configure o <code>.env</code> e aplique <code>supabase/produtos.sql</code> (RLS e tabelas de fornecedores/cotações).</span>
        </div>
      )}

      <FornecedoresPanel fornecedores={fornecedores} onChanged={carregarFornecedores} />

      <div className="panel p-4">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[13px] font-bold">Produtos cadastrados <span className="text-muted font-normal">({filtrados.length})</span></p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar produtos por status">
              {[
                { id: 'ativos', label: 'Ativos', count: (catalogo || []).length - contInativos },
                { id: 'inativos', label: 'Inativos', count: contInativos },
                { id: 'todos', label: 'Todos', count: (catalogo || []).length },
              ].map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => setFiltroStatus(op.id)}
                  aria-pressed={filtroStatus === op.id}
                  className={`press border px-2.5 py-1 text-[11px] font-medium ${
                    filtroStatus === op.id
                      ? 'border-brand/50 bg-brand/12 text-brand'
                      : 'border-line text-muted hover:border-brand/30 hover:text-bone'
                  }`}
                >
                  {op.label} ({op.count})
                </button>
              ))}
            </div>
          </div>
          <div className="relative w-full sm:w-72">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
            <input className="field py-2 text-[13px]" placeholder="Buscar produto ou categoria..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-line/70 text-muted">
                <th className="py-2 pr-3 font-medium">Produto</th>
                <th className="px-3 py-2 font-medium">Custo</th>
                <th className="px-3 py-2 font-medium">Venda</th>
                <th className="px-3 py-2 font-medium">Margem</th>
                <th className="px-3 py-2 font-medium">Mín / Rec.</th>
                <th className="px-3 py-2 font-medium">Estoque</th>
                <th className="px-3 py-2 font-medium">Variantes</th>
                <th className="py-2 pl-3 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="stagger-enter">
              {filtrados.map((p) => {
                const custo = num(p.preco_custo ?? p.custo)
                const venda = num(p.preco_venda ?? p.preco)
                const margem = calcMargem(custo, venda)
                const estoque = totalEstoque(p)
                return (
                  <tr key={p.id} className="border-b border-line/40 align-top hover:bg-white/[0.02]">
                    <td className="py-3 pr-3">
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold text-bone">
                        {p.nome}
                        {p.ativo === false && (
                          <span className="border border-gold/35 bg-gold/10 px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-gold">INATIVO</span>
                        )}
                      </p>
                      <p className="text-[11px] text-muted">{p.categoria}</p>
                    </td>
                    <td className="px-3 py-3 tnum">{moeda(custo)}</td>
                    <td className="px-3 py-3 font-semibold text-gold tnum">{moeda(venda)}</td>
                    <td className="px-3 py-3"><span className={`tnum ${margem < 20 ? 'text-danger' : margem < 40 ? 'text-gold' : 'text-brand'}`}>{pct(margem)}</span></td>
                    <td className="px-3 py-3 tnum text-muted"><span>{moeda(p.preco_minimo)}</span><span className="mx-1">/</span><span className="text-bone/80">{moeda(p.preco_recomendado)}</span></td>
                    <td className="px-3 py-3"><span className={`tnum font-semibold ${estoque < 5 ? 'text-danger' : 'text-bone'}`}>{estoque}</span></td>
                    <td className="px-3 py-3 text-muted">{(p.variants || []).map((v) => `${v.tamanho}:${v.estoque}`).join(' · ') || '—'}</td>
                    <td className="py-3 pl-3">
                      <div className="flex justify-end gap-1.5">
                        {p.ativo === false ? (
                          <button type="button" onClick={() => reativar(p)} className="press inline-flex items-center gap-1.5 border border-brand/40 bg-brand/10 px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand/16" aria-label={`Reativar ${p.nome}`}>
                            <RotateCcw size={13} /> Reativar
                          </button>
                        ) : (
                          <button type="button" onClick={() => remover(p)} className="press grid size-8 place-items-center border border-line text-muted hover:text-gold hover:border-gold/40" aria-label={`Arquivar ${p.nome}`}><Archive size={14} /></button>
                        )}
                        <button type="button" onClick={() => abrirEditar(p)} className="press grid size-8 place-items-center border border-line text-muted hover:text-brand hover:border-brand/40" aria-label={`Editar ${p.nome}`}><Pencil size={14} /></button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!filtrados.length && (
                <tr><td colSpan={8} className="py-10 text-center text-muted">Nenhum produto encontrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editando && (
        <Modal titulo={editando.id ? `Editar: ${editando.nome || 'produto'}` : 'Novo produto'} onClose={() => setEditando(null)} wide>
          <div className="space-y-5">
            <FormProduto inicial={editando} fornecedores={fornecedores} onSalvar={salvar} onCancelar={() => setEditando(null)} salvando={salvando} />
            <CotacoesPanel produto={editando} fornecedores={fornecedores} onChanged={carregarFornecedores} />
          </div>
        </Modal>
      )}
    </div>
  )
}
