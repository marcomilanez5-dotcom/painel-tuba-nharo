import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, RefreshCw, Search, ShoppingBag, X, LogOut, UserRound, ShieldCheck, Delete, CircleX, CheckCircle2, Copy, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import Cart from '../components/Cart'
import ProductCard from '../components/ProductCard'
import { useDados } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useAuth } from '../context/AuthContext'
import { CATEGORIAS } from '../lib/demoData'
import { brl, iniciais, rotuloPagamento } from '../lib/format'
import { validarVendedorPin } from '../lib/api'
import { gerarPixPayload, NOME_COMPLETO_EXIBICAO } from '../lib/pixUtils'

function Estado({ titulo, texto, onAcao, rotuloAcao }) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <span className="hatch grid size-12 place-items-center border border-line">
        <AlertTriangle size={20} className="text-brand/70" strokeWidth={1.6} />
      </span>
      <div>
        <p className="text-[13px] font-semibold">{titulo}</p>
        <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted">{texto}</p>
      </div>
      {onAcao && (
        <button
          type="button"
          onClick={onAcao}
          className="press mt-1 inline-flex items-center gap-2 border border-brand/40 bg-brand/10 px-4 py-2 text-[12px] font-semibold text-brand hover:bg-brand/16"
        >
          <RefreshCw size={14} />
          {rotuloAcao}
        </button>
      )}
    </div>
  )
}

export default function PDV() {
  const { produtos, carregando, erro, recarregar, vender } = useDados()
  const { push } = useToast()
  const { profile, loading: authLoading, logout, role } = useAuth()
  const nomeVendedor = String(profile?.name ?? profile?.nome ?? '').trim()
  const roleLabel = String(role || profile?.role || '').trim().toLowerCase()
  const vendedorId = profile?.id || null
  const bloqueioVenda = authLoading
    ? 'Carregando seu perfil...'
    : !profile || !vendedorId
      ? 'Sessão inválida. Entre novamente.'
      : !nomeVendedor
        ? 'Seu perfil está sem nome. Peça à presidência para corrigir o cadastro antes de vender.'
        : ''

  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('Todas')
  const [itens, setItens] = useState([])
  const [pagamento, setPagamento] = useState('pix')
  const [cartaoTipo, setCartaoTipo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [recibo, setRecibo] = useState(null)
  const [gavetaAberta, setGavetaAberta] = useState(false)
  const [boasVindasAberto, setBoasVindasAberto] = useState(false)
  const [pinModalAberto, setPinModalAberto] = useState(false)
  const [pin, setPin] = useState('')
  const [pinErro, setPinErro] = useState('')
  const [pinShake, setPinShake] = useState(false)
  const [pinValidando, setPinValidando] = useState(false)
  const [vendedorPin, setVendedorPin] = useState(null)
  const [pixModalAberto, setPixModalAberto] = useState(false)
  const [pixPayload, setPixPayload] = useState('')
  const [pixVendorName, setPixVendorName] = useState('')
  const [desconto, setDesconto] = useState(0)
  const [valorRecebido, setValorRecebido] = useState(0)

  useEffect(() => {
    if (authLoading) return
    if (!profile?.id || !nomeVendedor) return
    const key = `pdv-boas-vindas-${profile.id}`
    try {
      if (!sessionStorage.getItem(key)) setBoasVindasAberto(true)
    } catch {
      setBoasVindasAberto(true)
    }
  }, [authLoading, profile?.id, nomeVendedor])

  useEffect(() => {
    const modalAberto = gavetaAberta || pinModalAberto || boasVindasAberto || pixModalAberto
    if (!modalAberto) return
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const aoTeclar = (e) => {
      if (e.key !== 'Escape') return
      if (pixModalAberto && !enviando) {
        setPixModalAberto(false)
        setPixPayload('')
        setPixVendorName('')
        setVendedorPin(null)
      } else if (pinModalAberto && !enviando && !pinValidando) {
        setPinModalAberto(false)
        setPin('')
        setPinErro('')
        setPinShake(false)
        setVendedorPin(null)
      } else if (gavetaAberta) setGavetaAberta(false)
    }
    window.addEventListener('keydown', aoTeclar)
    return () => {
      document.body.style.overflow = anterior
      window.removeEventListener('keydown', aoTeclar)
    }
  }, [gavetaAberta, pinModalAberto, boasVindasAberto, pixModalAberto, enviando, pinValidando])

  const fecharBoasVindas = () => {
    if (profile?.id) {
      try { sessionStorage.setItem(`pdv-boas-vindas-${profile.id}`, '1') } catch {}
    }
    setBoasVindasAberto(false)
  }

  const sairOuTrocar = async () => {
    try { sessionStorage.removeItem(`pdv-boas-vindas-${profile?.id}`) } catch {}
    setBoasVindasAberto(false)
    await logout()
  }

  const categorias = useMemo(() => {
    const presentes = new Set(produtos.map((p) => p.categoria).filter(Boolean))
    // Categorias reais do catálogo: conhecidas na ordem fixa + extras (ex. Acessórios, Vestuário) em ordem alfabética.
    const extras = [...presentes].filter((c) => !CATEGORIAS.includes(c)).sort((a, b) => a.localeCompare(b))
    return ['Todas', ...CATEGORIAS.filter((c) => presentes.has(c)), ...extras]
  }, [produtos])

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return produtos.filter((p) => {
      if (categoria !== 'Todas' && p.categoria !== categoria) return false
      if (termo && !p.nome.toLowerCase().includes(termo)) return false
      return true
    })
  }, [produtos, busca, categoria])

  const reservado = useMemo(() => {
    const mapa = {}
    for (const item of itens) mapa[item.variantId] = (mapa[item.variantId] ?? 0) + item.quantidade
    return mapa
  }, [itens])

  const total = itens.reduce((soma, i) => soma + i.preco * i.quantidade, 0)
  const pecas = itens.reduce((soma, i) => soma + i.quantidade, 0)
  const subtotal = total

  const adicionar = (produto, variant) => {
    if (recibo) setRecibo(null)
    // Estoque só é descontado no checkout (vender), não ao adicionar ao carrinho.
    // O cálculo de disponibilidade usa o estoque real menos o já reservado no carrinho.
    const noCarrinho = reservado[variant.id] ?? 0
    const disponivel = variant.estoque - noCarrinho
    // Avisa se não há estoque livre, MAS permite adicionar para o usuário decidir (ex.: comprar lote futuro).
    if (disponivel <= 0) {
      const faltando = -disponivel
      const unidadeTxt = faltando > 1 ? 'unidades' : 'unidade'
      const msg = `Atenção: estoque insuficiente de ${produto.nome} (${variant.tamanho}). Só ${faltando} ${unidadeTxt} faltando no carrinho.`
      push(msg, 'alerta')
    }

    setItens((atuais) => {
      const existe = atuais.find((i) => i.variantId === variant.id)
      if (existe) {
        return atuais.map((i) =>
          i.variantId === variant.id ? { ...i, quantidade: i.quantidade + 1 } : i,
        )
      }
      return [
        ...atuais,
        {
          productId: produto.id,
          variantId: variant.id,
          nome: produto.nome,
          categoria: produto.categoria,
          tamanho: variant.tamanho,
          preco: produto.preco,
          quantidade: 1,
          // estoque aqui é apenas informativo; o real será computed no registrarVenda
          estoque: variant.estoque,
        },
      ]
    })
    return true
  }

  const mudarQtd = (variantId, quantidade) => {
    setItens((atuais) =>
      atuais.map((i) => {
        if (i.variantId !== variantId) return i
        const limite = Math.max(1, Math.min(i.estoque, quantidade))
        return { ...i, quantidade: limite }
      }),
    )
  }

  const remover = (variantId) => setItens((atuais) => atuais.filter((i) => i.variantId !== variantId))

  const fecharPinModal = () => {
    if (enviando || pinValidando) return
    setPinModalAberto(false)
    setPin('')
    setPinErro('')
    setPinShake(false)
    setVendedorPin(null)
  }

  const fecharPixModal = () => {
    if (enviando) return
    setPixModalAberto(false)
    setPixPayload('')
    setPixVendorName('')
    setVendedorPin(null)
  }

  const copiarPix = async () => {
    if (!pixPayload) return
    try {
      await navigator.clipboard.writeText(pixPayload)
      push('Código PIX copiado!')
    } catch {
      push('Não foi possível copiar o código PIX.', 'erro')
    }
  }

  const confirmarPagamentoPix = async () => {
    if (enviando) return
    const nome = pixVendorName || vendedorPin?.name || ''
    if (!nome) { push('Vendedor não identificado. Volte e valide o PIN.', 'erro'); return }
    await registrarComPin(nome)
  }

  const abrirPinModal = () => {
    if (!itens.length || enviando) return
    if (bloqueioVenda) {
      push(bloqueioVenda, 'erro')
      return
    }
    if (pagamento === 'cartao' && !cartaoTipo) {
      push('Selecione Cartão de Débito ou Cartão de Crédito antes de continuar.', 'erro')
      return
    }
    setPin('')
    setPinErro('')
    setPinShake(false)
    setVendedorPin(null)
    setPinModalAberto(true)
  }

  const finalizar = abrirPinModal

  const feedbackPinInvalido = (msg = 'PIN inválido. Tente novamente.') => {
    setPinErro(msg)
    setPinShake(true)
    try { navigator?.vibrate?.([80, 40, 80]) } catch {}
    window.setTimeout(() => setPinShake(false), 450)
    setPin('')
  }

  const registrarComPin = async (nomePin) => {
    if (!itens.length || enviando) return
    if (bloqueioVenda) {
      push(bloqueioVenda, 'erro')
      fecharPinModal()
      return
    }
    if (pagamento === 'cartao' && !cartaoTipo) {
      push('Selecione Cartão de Débito ou Cartão de Crédito antes de continuar.', 'erro')
      return
    }
    setEnviando(true)
    try {
      const venda = await vender({
        itens,
        formaPagamento: pagamento,
        sellerName: nomePin,
        cardType: pagamento === 'cartao' ? cartaoTipo : null,
        desconto,
      })
      setRecibo(venda)
      setItens([])
      setGavetaAberta(false)
      setPinModalAberto(false)
      setPixModalAberto(false)
      setPixPayload('')
      setPixVendorName('')
      setPin('')
      setPinErro('')
      setVendedorPin(null)
      setValorRecebido(0)
      push('Venda registrada e estoque atualizado.')
    } catch (e) {
      push(e?.message || 'Não foi possível registrar a venda.', 'erro')
      setPinErro(e?.message || 'Não foi possível registrar a venda.')
      recarregar(true)
    } finally {
      setEnviando(false)
    }
  }

  const submeterPin = async (pinAtual = pin) => {
    const clean = String(pinAtual ?? '').replace(/\D/g, '').slice(0, 4)
    if (clean.length !== 4 || pinValidando || enviando) return
    setPinValidando(true)
    setPinErro('')
    try {
      const vendedor = await validarVendedorPin(clean)
      if (!vendedor?.name || vendedor.active === false) {
        feedbackPinInvalido(vendedor?.active === false ? 'Vendedor inativo. Use outro PIN.' : 'PIN inválido. Tente novamente.')
        return
      }
      setVendedorPin(vendedor)
      if (pagamento === 'pix') {
        const txid = `PDV${Date.now().toString(36).toUpperCase()}`.slice(0, 25)
        const payload = gerarPixPayload({ valor: total, txid })
        setPixVendorName(vendedor.name)
        setPixPayload(payload)
        setPinModalAberto(false)
        setPin('')
        setPinErro('')
        setPixModalAberto(true)
      } else {
        // Registra imediatamente após identificação válida.
        await registrarComPin(vendedor.name)
      }
    } catch (e) {
      feedbackPinInvalido(e?.message || 'PIN inválido. Tente novamente.')
    } finally {
      setPinValidando(false)
    }
  }

  const digitarPin = (d) => {
    if (pinValidando || enviando) return
    setPinErro('')
    setPin((prev) => {
      const next = (prev + String(d)).replace(/\D/g, '').slice(0, 4)
      if (next.length === 4) {
        // agenda validação após render/state
        setTimeout(() => submeterPin(next), 0)
      }
      return next
    })
  }

  const apagarPin = () => {
    if (pinValidando || enviando) return
    setPinErro('')
    setPin((p) => p.slice(0, -1))
  }

  const limparPin = () => {
    if (pinValidando || enviando) return
    setPinErro('')
    setPin('')
  }

  const novaVenda = () => {
    setRecibo(null)
    setPagamento('pix')
    setCartaoTipo('')
  }

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">
              Ponto de venda
            </p>
            <h1 className="mt-1 text-[28px] font-extrabold uppercase leading-none tracking-tight [font-stretch:108%] sm:text-[34px]">
              Catálogo
            </h1>
            <p className="mt-1.5 text-[12px] text-muted">
              Toque no tamanho para lançar a peça. O estoque baixa na confirmação.
            </p>
            <div className="mt-3 inline-flex items-center gap-2.5 border border-line/70 bg-panel/40 px-3 py-2">
              <span className="grid size-8 place-items-center border border-brand/35 bg-brand/10 text-[11px] font-bold text-brand" aria-hidden="true">
                {iniciais(nomeVendedor || 'Vendedor')}
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-bone truncate">{nomeVendedor || 'Carregando vendedor...'}</p>
                <p className="text-[10.5px] text-muted uppercase tracking-[0.12em]">{roleLabel || '—'}</p>
              </div>
            </div>
          </div>
          <div className="relative w-full sm:w-60">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70"
            />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar peça…"
              aria-label="Buscar peça no catálogo"
              className="field py-2.5 text-[13px]"
            />
          </div>
        </div>

        <div className="no-scrollbar -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {categorias.map((cat) => {
            const ativa = categoria === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoria(cat)}
                aria-pressed={ativa}
                className={`press shrink-0 border px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
                  ativa
                    ? 'border-brand/60 bg-brand/12 text-brand'
                    : 'border-line bg-panel/30 text-muted hover:border-brand/35 hover:text-bone'
                }`}
              >
                {cat}
              </button>
            )
          })}
        </div>

        {erro && !produtos.length ? (
          <Estado
            titulo="Não deu para carregar o catálogo"
            texto={erro}
            onAcao={() => recarregar()}
            rotuloAcao="Tentar de novo"
          />
        ) : carregando && !produtos.length ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="panel h-[170px] animate-pulse bg-panel/40" />
            ))}
          </div>
        ) : filtrados.length === 0 ? (
          <Estado
            titulo="Nenhuma peça encontrada"
            texto="Tente outro nome ou limpe o filtro de categoria."
            onAcao={() => {
              setBusca('')
              setCategoria('Todas')
            }}
            rotuloAcao="Limpar filtros"
          />
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {filtrados.map((produto) => (
              <ProductCard
                key={produto.id}
                produto={produto}
                reservado={reservado}
                onAdicionar={adicionar}
              />
            ))}
          </div>
        )}
      </section>

      <aside className="hidden lg:block">
        <div className="panel sticky top-[74px] overflow-hidden">
          <Cart
            itens={itens}
            onQtd={mudarQtd}
            onRemover={remover}
            pagamento={pagamento}
            setPagamento={setPagamento}
            cartaoTipo={cartaoTipo}
            setCartaoTipo={setCartaoTipo}
            total={total}
            pecas={pecas}
            onFinalizar={finalizar}
            enviando={enviando}
            recibo={recibo}
            onNovaVenda={novaVenda}
            bloqueioVenda={bloqueioVenda}
            desconto={desconto}
            setDesconto={setDesconto}
            valorRecebido={valorRecebido}
            setValorRecebido={setValorRecebido}
          />
        </div>
      </aside>

      {!gavetaAberta && (
        <button
          type="button"
          onClick={() => setGavetaAberta(true)}
          className="press fixed bottom-[calc(env(safe-area-inset-bottom)+16px)] right-4 z-30 flex items-center gap-2.5 border border-brand/50 bg-ink/95 px-4 py-3 text-[13px] font-bold shadow-[0_14px_36px_-14px_rgba(56,182,255,.55)] lg:hidden"
          aria-label={`Abrir carrinho, ${pecas} peças, total ${brl(total)}`}
        >
          <span className="relative">
            <ShoppingBag size={18} className="text-brand" strokeWidth={1.8} />
            {pecas > 0 && (
              <span
                key={pecas}
                className="anim-pop absolute -right-2 -top-2 grid min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[9px] font-extrabold leading-[18px] text-ink"
              >
                {pecas}
              </span>
            )}
          </span>
          <span className="text-bone">Carrinho</span>
          <span className="text-gold tnum">{brl(total)}</span>
        </button>
      )}

      {gavetaAberta && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Carrinho">
          <button
            type="button"
            aria-label="Fechar carrinho"
            onClick={() => setGavetaAberta(false)}
            className="absolute inset-0 bg-ink-2/85"
          />
          <div className="anim-sheet absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto border-t border-brand/25 bg-panel pb-[env(safe-area-inset-bottom)] shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line/70 bg-panel/96 px-4 py-3">
              <div className="flex items-center gap-2">
                <ShoppingBag size={15} className="text-brand" strokeWidth={1.8} />
                <h2 className="text-[13.5px] font-bold">Carrinho</h2>
                <span className="text-[10.5px] text-muted tnum">
                  {pecas} {pecas === 1 ? 'peça' : 'peças'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGavetaAberta(false)}
                aria-label="Fechar carrinho"
                className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone"
              >
                <X size={18} />
              </button>
            </div>
            <Cart
              itens={itens}
              onQtd={mudarQtd}
              onRemover={remover}
              pagamento={pagamento}
              setPagamento={setPagamento}
              cartaoTipo={cartaoTipo}
              setCartaoTipo={setCartaoTipo}
              total={total}
              pecas={pecas}
              onFinalizar={finalizar}
              enviando={enviando}
              recibo={recibo}
              onNovaVenda={novaVenda}
              bloqueioVenda={bloqueioVenda}
              desconto={desconto}
              setDesconto={setDesconto}
              valorRecebido={valorRecebido}
              setValorRecebido={setValorRecebido}
              compacto
            />
          </div>
        </div>
      )}

      {boasVindasAberto && profile && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-2/90 p-4" role="dialog" aria-modal="true" aria-label="Boas-vindas ao PDV">
          <div className="panel w-full max-w-md p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-12 shrink-0 place-items-center border border-brand/35 bg-brand/10 text-[14px] font-bold text-brand">
                {iniciais(nomeVendedor || 'Vendedor')}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">PDV móvel</p>
                <h2 className="mt-1 text-[22px] font-extrabold leading-tight">Boas-vindas, {nomeVendedor || 'vendedor'}!</h2>
                <p className="mt-1 text-[12px] text-muted">
                  Sessão autenticada como <span className="text-bone font-semibold">{nomeVendedor}</span> ({roleLabel || 'role não identificada'}).
                </p>
              </div>
            </div>

            <div className="mt-4 border border-line/70 bg-ink/30 px-3 py-3 text-[12px] text-muted">
              <p className="flex items-center gap-2"><UserRound size={14} className="text-brand" /> Vendedor: <span className="text-bone font-medium">{nomeVendedor}</span></p>
              <p className="mt-1 flex items-center gap-2"><ShieldCheck size={14} className="text-brand" /> Perfil: <span className="text-bone font-medium uppercase">{roleLabel}</span></p>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={sairOuTrocar}
                className="press inline-flex items-center justify-center gap-2 border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone"
              >
                <LogOut size={14} /> Sair / Trocar usuário
              </button>
              <button
                type="button"
                onClick={fecharBoasVindas}
                className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]"
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}

      {pinModalAberto && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-2/90 p-4" role="dialog" aria-modal="true" aria-label="Confirmar venda com PIN">
          <style>{`@keyframes pin-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}`}</style>
          <div className="panel w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">Confirmar venda</p>
                <h2 className="mt-1 text-[20px] font-extrabold leading-tight">PIN do vendedor</h2>
                <p className="mt-1 text-[12px] text-muted">Digite seu PIN de 4 dígitos para identificar e registrar a venda.</p>
              </div>
              <button type="button" onClick={fecharPinModal} disabled={enviando || pinValidando} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone disabled:opacity-40" aria-label="Fechar">
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 border border-line/70 bg-ink/30 px-3 py-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Total</span>
                <span className="font-extrabold text-gold tnum text-[18px] leading-tight">{brl(total)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3 text-muted">
                <span>{pecas} {pecas === 1 ? 'peça' : 'peças'} · {pagamento === 'cartao' && cartaoTipo ? (cartaoTipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito') : (rotuloPagamento[pagamento] || pagamento)}</span>
              </div>
            </div>

            <div className="mt-4">
              <div className={`flex justify-center gap-3 ${pinShake ? 'motion-safe:[animation:pin-shake_.4s_ease-in-out]' : ''}`} aria-label="Dígitos do PIN">
                {Array.from({ length: 4 }).map((_, i) => {
                  const filled = i < pin.length
                  const erro = !!pinErro
                  return (
                    <div
                      key={i}
                      className={`grid size-12 place-items-center border text-[20px] font-bold transition-colors ${
                        erro
                          ? 'border-danger/70 bg-danger/10 text-danger'
                          : filled
                            ? 'border-brand/60 bg-brand/10 text-brand'
                            : 'border-line/80 bg-ink/40 text-muted'
                      }`}
                    >
                      {filled ? '•' : ''}
                    </div>
                  )
                })}
              </div>

              <div className="mt-3 min-h-[24px] text-center text-[12px]" aria-live="polite">
                {pinValidando && <span className="text-brand">Validando PIN...</span>}
                {!pinValidando && enviando && vendedorPin?.name && (
                  <span className="inline-flex items-center gap-1.5 text-ok"><CheckCircle2 size={14} /> Vendedor identificado: <strong>{vendedorPin.name}</strong>. Registrando...</span>
                )}
                {!pinValidando && !enviando && vendedorPin?.name && !pinErro && (
                  <span className="inline-flex items-center gap-1.5 text-ok"><CheckCircle2 size={14} /> Vendedor identificado: <strong>{vendedorPin.name}</strong></span>
                )}
                {!pinValidando && !enviando && pinErro && (
                  <span className="text-danger font-medium">{pinErro}</span>
                )}
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => digitarPin(n)}
                    disabled={pinValidando || enviando}
                    className="press border border-line/80 bg-panel/40 py-3 text-[18px] font-bold text-bone hover:border-brand/45 hover:bg-brand/8 disabled:opacity-40"
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={limparPin}
                  disabled={pinValidando || enviando}
                  className="press border border-line/80 bg-panel/20 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted hover:text-bone disabled:opacity-40"
                  aria-label="Limpar PIN"
                >
                  <span className="inline-flex items-center justify-center gap-1"><CircleX size={14} /> Limpar</span>
                </button>
                <button
                  type="button"
                  onClick={() => digitarPin(0)}
                  disabled={pinValidando || enviando}
                  className="press border border-line/80 bg-panel/40 py-3 text-[18px] font-bold text-bone hover:border-brand/45 hover:bg-brand/8 disabled:opacity-40"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={apagarPin}
                  disabled={pinValidando || enviando}
                  className="press border border-line/80 bg-panel/20 py-3 text-muted hover:text-bone disabled:opacity-40"
                  aria-label="Apagar dígito"
                >
                  <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em]"><Delete size={15} /> Apagar</span>
                </button>
              </div>

              <p className="mt-3 text-center text-[10.5px] text-muted">
                O vendedor é identificado pelo PIN validado no sistema. O ID da sessão autenticada é usado como responsável da venda.
              </p>
            </div>
          </div>
        </div>
      )}

      {pixModalAberto && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink-2/90 p-4" role="dialog" aria-modal="true" aria-label="Cobrança PIX">
          <div className="panel w-full max-w-lg max-h-[92dvh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">Pagamento</p>
                <h2 className="mt-1 text-[22px] font-extrabold leading-tight flex items-center gap-2"><QrCode size={20} className="text-brand" /> Cobrança PIX</h2>
                <p className="mt-1 text-[12px] text-muted">Escaneie o QR Code ou copie o código Pix Copia e Cola.</p>
              </div>
              <button type="button" onClick={fecharPixModal} disabled={enviando} className="press -mr-1 grid size-8 place-items-center text-muted hover:text-bone disabled:opacity-40" aria-label="Fechar">
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <div className="bg-white p-3 border border-line/40 shadow-sm">
                <QRCodeSVG value={pixPayload || ' '} size={200} level="M" includeMargin={false} bgColor="#FFFFFF" fgColor="#060d17" />
              </div>

              <div className="mt-4 text-center">
                <p className="text-[11px] uppercase tracking-[0.14em] text-muted">Valor a pagar</p>
                <p className="text-[34px] leading-none mt-1 font-extrabold tnum text-gold">{brl(total)}</p>
                <p className="mt-2 text-[13px] font-semibold text-bone">{NOME_COMPLETO_EXIBICAO}</p>
                <p className="text-[11px] text-muted">Banco Unicred · Chave PIX: contato.aaamctn@gmail.com</p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              <button type="button" onClick={copiarPix} className="press w-full border border-brand/35 bg-brand/5 px-4 py-3 text-[13px] font-semibold text-brand hover:bg-brand/10 inline-flex items-center justify-center gap-2">
                <Copy size={16} /> Copiar Código Pix (Copia e Cola)
              </button>
              <button type="button" onClick={confirmarPagamentoPix} disabled={enviando} className="press w-full border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-[13px] font-bold text-emerald-400 hover:bg-emerald-500/25 disabled:opacity-50 inline-flex items-center justify-center gap-2">
                <CheckCircle2 size={16} /> {enviando ? 'Registrando venda...' : 'Pagamento Confirmado'}
              </button>
              <button type="button" onClick={fecharPixModal} disabled={enviando} className="press w-full border border-line px-4 py-2.5 text-[12px] font-semibold text-muted hover:text-bone disabled:opacity-50">
                Cancelar / Voltar
              </button>
            </div>

            <p className="mt-3 text-center text-[10.5px] text-muted">
              Confirme o recebimento no app do banco antes de finalizar. A venda só será registrada ao clicar em "Pagamento Confirmado".
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
