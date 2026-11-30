/**
 * Base de demonstração — usada quando o .env ainda não aponta para o Supabase.
 * Fica no localStorage para que o estoque e as vendas sobrevivam ao recarregar.
 */

export const TAMANHOS = ['P', 'M', 'G', 'GG', 'Único']

export const CATEGORIAS = [
  'Canecas',
  'Tirantes',
  'Camisetas',
  'Moletons',
  'Regatas',
  'Tatuagens',
]

const CHAVE = 'tuba-nharo:demo:data:v1'

const produto = (id, nome, categoria, preco, custo, estoques) => ({
  id,
  nome,
  categoria,
  preco,
  custo,
  ativo: true,
  variants: Object.entries(estoques).map(([tamanho, estoque]) => ({
    id: `${id}--${tamanho}`,
    tamanho,
    estoque,
  })),
})

export const produtosDemo = [
  produto('caneca-tribal', 'Caneca Tribal', 'Canecas', 45, 18, { Único: 12 }),
  produto('caneca-cacique', 'Caneca Cacique', 'Canecas', 55, 22, { Único: 3 }),
  produto('tirante-medicina', 'Tirante Medicina', 'Tirantes', 25, 8, { Único: 28 }),
  produto('tirante-tuba', 'Tirante Tubá-Nharô', 'Tirantes', 30, 9, { Único: 2 }),
  produto('camiseta-torcida', 'Camiseta Torcida', 'Camisetas', 89, 38, {
    P: 4,
    M: 8,
    G: 6,
    GG: 2,
  }),
  produto('camiseta-atletica', 'Camiseta Atlética', 'Camisetas', 99, 42, {
    P: 2,
    M: 5,
    G: 3,
    GG: 0,
  }),
  produto('camiseta-oversized', 'Camiseta Oversized', 'Camisetas', 109, 46, {
    M: 7,
    G: 5,
    GG: 3,
  }),
  produto('moletom-cacique', 'Moletom Cacique', 'Moletons', 189, 85, {
    P: 1,
    M: 3,
    G: 4,
    GG: 1,
  }),
  produto('moletom-medicina', 'Moletom Medicina', 'Moletons', 199, 92, {
    P: 0,
    M: 2,
    G: 3,
    GG: 1,
  }),
  produto('regata-treino', 'Regata Treino', 'Regatas', 69, 26, { P: 6, M: 9, G: 4 }),
  produto('tatuagem-flash', 'Tatuagem Flash', 'Tatuagens', 15, 4, { Único: 40 }),
  produto('tatuagem-autor', 'Tatuagem do Autor', 'Tatuagens', 35, 10, { Único: 8 }),
]

const VENDEDORES = [
  { id: 'demo-ana', nome: 'Ana Beatriz' },
  { id: 'demo-lucas', nome: 'Lucas Prado' },
  { id: 'demo-bia', nome: 'Bia Nunes' },
  { id: 'demo-pedro', nome: 'Pedro Sá' },
]

const PAGAMENTOS = ['pix', 'pix', 'pix', 'dinheiro', 'cartao', 'cartao']

/* Gerador determinístico: o mesmo histórico em toda apresentação. */
function rng(semente) {
  let a = semente
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gerarHistorico(products) {
  const random = rng(20261126)
  const variantes = products.flatMap((p) =>
    p.variants.filter((v) => v.estoque > 0).map((v) => ({ product: p, variant: v })),
  )
  const plano = [
    [0, 3],
    [1, 4],
    [2, 2],
    [3, 5],
    [4, 3],
    [5, 6],
    [6, 2],
    [7, 3],
    [9, 3],
    [11, 2],
  ]
  const sales = []
  const agora = new Date()

  plano.forEach(([diasAtras, quantidade]) => {
    for (let i = 0; i < quantidade; i += 1) {
      const data = new Date(agora)
      data.setDate(agora.getDate() - diasAtras)
      if (diasAtras === 0) {
        data.setTime(agora.getTime() - (i * 47 + 18) * 60 * 1000)
      } else {
        data.setHours(18 + Math.floor(random() * 5), Math.floor(random() * 60), 0, 0)
      }

      const itens = []
      const usados = new Set()
      const quantosItens = 1 + Math.floor(random() * 3)
      for (let j = 0; j < quantosItens; j += 1) {
        const escolha = variantes[Math.floor(random() * variantes.length)]
        if (usados.has(escolha.variant.id)) continue
        usados.add(escolha.variant.id)
        const qtd = random() > 0.82 ? 2 : 1
        itens.push({
          productId: escolha.product.id,
          variantId: escolha.variant.id,
          nome: escolha.product.nome,
          tamanho: escolha.variant.tamanho,
          preco_unitario: escolha.product.preco,
          quantidade: qtd,
        })
      }
      if (!itens.length) continue

      const vendedor = VENDEDORES[Math.floor(random() * VENDEDORES.length)]
      const total = itens.reduce((soma, item) => soma + item.preco_unitario * item.quantidade, 0)
      sales.push({
        id: `seed-${diasAtras}-${i}`,
        total,
        forma_pagamento: PAGAMENTOS[Math.floor(random() * PAGAMENTOS.length)],
        created_at: data.toISOString(),
        vendedor: { id: vendedor.id, nome: vendedor.nome },
        itens,
      })
    }
  })

  return sales.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
}

function estadoInicial() {
  const products = JSON.parse(JSON.stringify(produtosDemo))
  return { products, sales: gerarHistorico(products) }
}

export function carregarDemo() {
  try {
    const bruto = localStorage.getItem(CHAVE)
    if (bruto) {
      const dados = JSON.parse(bruto)
      if (dados?.products?.length) return dados
    }
  } catch {
    /* localStorage indisponível: segue em memória */
  }
  const inicial = estadoInicial()
  salvarDemo(inicial)
  return inicial
}

export function salvarDemo(dados) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(dados))
  } catch {
    /* modo privado / cota cheia: a sessão continua em memória */
  }
}

export function resetarDemo() {
  const inicial = estadoInicial()
  salvarDemo(inicial)
  return inicial
}

export function registrarVendaDemo(dados, { itens, formaPagamento, vendedor }) {
  const products = JSON.parse(JSON.stringify(dados.products))
  const vendaItens = []

  for (const item of itens) {
    const product = products.find((p) => p.id === item.productId)
    const variant = product?.variants.find((v) => v.id === item.variantId)
    if (!product || !variant) throw new Error('Peça não encontrada no catálogo.')
    if (variant.estoque < item.quantidade) {
      throw new Error(`Estoque insuficiente em ${product.nome} (${variant.tamanho}).`)
    }
  }

  for (const item of itens) {
    const product = products.find((p) => p.id === item.productId)
    const variant = product.variants.find((v) => v.id === item.variantId)
    variant.estoque -= item.quantidade
    vendaItens.push({
      productId: product.id,
      variantId: variant.id,
      nome: product.nome,
      tamanho: variant.tamanho,
      preco_unitario: product.preco,
      quantidade: item.quantidade,
    })
  }

  const total = vendaItens.reduce((soma, i) => soma + i.preco_unitario * i.quantidade, 0)
  const venda = {
    id: `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    total,
    forma_pagamento: formaPagamento,
    created_at: new Date().toISOString(),
    vendedor: { id: vendedor.id, nome: vendedor.nome },
    itens: vendaItens,
  }

  const proximo = { products, sales: [venda, ...dados.sales] }
  salvarDemo(proximo)
  return { dados: proximo, venda }
}

export const estoqueTotal = (product) =>
  product.variants.reduce((soma, v) => soma + v.estoque, 0)
