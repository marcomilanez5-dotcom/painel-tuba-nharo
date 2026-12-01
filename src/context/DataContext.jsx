import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useAuth } from './AuthContext'
import {
  assinarMudancas,
  buscarProdutos,
  buscarVendas,
  registrarVenda,
} from '../lib/api'
import { carregarDemo, registrarVendaDemo } from '../lib/demoData'
import { DEMO_MODE } from '../lib/supabase'

const DataContext = createContext(null)

export function DataProvider({ children }) {
  const { profile } = useAuth()
  const perfil = profile
  const modoDemo = DEMO_MODE
  const [produtos, setProdutos] = useState([])
  const [vendas, setVendas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const demoRef = useRef(null)
  if (modoDemo && demoRef.current === null) {
    demoRef.current = carregarDemo()
  }

  const carregar = useCallback(
    async (silencioso = false) => {
      if (!perfil) {
        setProdutos([])
        setVendas([])
        setCarregando(false)
        return
      }

      console.log('[diagnóstico] modoDemo:', modoDemo, '| perfil:', perfil?.id)
      if (!silencioso) setCarregando(true)
      try {
        if (modoDemo) {
          console.warn('[diagnóstico] Usando DEMO MODE - Supabase real não está ativo. Verifique VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY no .env.')
          const dados = demoRef.current ?? carregarDemo()
          demoRef.current = dados
          setProdutos(dados.products)
          setVendas(dados.sales)
        } else {
          const [listaProdutos, listaVendas] = await Promise.all([
            buscarProdutos(),
            buscarVendas(120),
          ])
          console.log('[diagnóstico] produtos carregados:', listaProdutos.length)
          setProdutos(listaProdutos)
          setVendas(listaVendas)
        }
        setErro(null)
      } catch (e) {
        console.error('Erro detalhado Supabase [DataContext.carregar]:', e)
        setErro(e?.message || 'Não foi possível carregar o catálogo.')
      } finally {
        setCarregando(false)
      }
    },
    [perfil, modoDemo],
  )

  useEffect(() => {
    carregar()
  }, [carregar])

  useEffect(() => {
    if (!perfil || modoDemo) return
    return assinarMudancas(() => carregar(true))
  }, [perfil, modoDemo, carregar])

  const vender = useCallback(
    async ({ itens, formaPagamento, sellerName: sellerNamePin = null, cardType = null }) => {
      if (!perfil) throw new Error('Sessão expirada. Entre novamente.')

      const nomeEfetivo = String(sellerNamePin ?? perfil.nome ?? '').trim() || perfil.nome
      const formaNorm = String(formaPagamento ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const formaPagamentoSegura = formaNorm.includes('pix') ? 'pix' : formaNorm.includes('dinheiro') ? 'dinheiro' : 'cartao'
      const cardTypeNorm = String(cardType ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const cardTypeSeguro = cardTypeNorm.includes('credito') ? 'CREDITO' : cardTypeNorm.includes('debito') ? 'DEBITO' : null
      const detalhePagamento =
        formaPagamentoSegura === 'cartao'
          ? cardTypeSeguro === 'CREDITO'
            ? 'Cartão de Crédito'
            : cardTypeSeguro === 'DEBITO'
              ? 'Cartão de Débito'
              : null
          : null

      if (modoDemo) {
        const base = demoRef.current ?? carregarDemo()
        const { dados, venda } = registrarVendaDemo(base, {
          itens,
          formaPagamento: formaPagamentoSegura,
          vendedor: { id: perfil.id, nome: nomeEfetivo },
        })
        venda.detalhe_pagamento = detalhePagamento
        demoRef.current = dados
        setProdutos(dados.products)
        setVendas(dados.sales)
        return venda
      }

      const id = await registrarVenda({ itens, formaPagamento: formaPagamentoSegura, sellerName: nomeEfetivo, cardType: cardTypeSeguro })
      const venda = {
        id: id ?? `venda-${Date.now()}`,
        total: itens.reduce((soma, item) => soma + item.preco * item.quantidade, 0),
        forma_pagamento: formaPagamentoSegura,
        detalhe_pagamento: detalhePagamento,
        created_at: new Date().toISOString(),
        vendedor: { id: perfil.id, nome: nomeEfetivo },
        itens: itens.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          nome: item.nome,
          tamanho: item.tamanho,
          preco_unitario: item.preco,
          quantidade: item.quantidade,
        })),
      }
      await carregar(true)
      return venda
    },
    [perfil, modoDemo, carregar],
  )

  const valor = useMemo(
    () => ({ produtos, vendas, carregando, erro, recarregar: carregar, vender }),
    [produtos, vendas, carregando, erro, carregar, vender],
  )

  return <DataContext.Provider value={valor}>{children}</DataContext.Provider>
}

export function useDados() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useDados precisa estar dentro de DataProvider')
  return ctx
}
