import { supabase, isSupabaseConfigured } from './supabase'
import { TAMANHOS } from './demoData'
import { friendlyError } from './errors'

/* ------------------------------------------------------------------ */
/* Leitura                                                             */
/* ------------------------------------------------------------------ */

const ordemTamanho = (tamanho) => {
  const i = TAMANHOS.indexOf(tamanho)
  return i === -1 ? 99 : i
}

export async function buscarPerfil(userId) {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, role, email, primeiro_acesso')
    .eq('id', userId)
    .maybeSingle()
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar seu perfil. Tente novamente.',
      context: 'profiles.select',
    })
  }
  if (!data) return null
  return { ...data, nome: data.name ?? data.nome }
}

/**
 * Provisiona/cria ou atualiza perfil via RPC SECURITY DEFINER.
 * Somente presidência pode executar (validado no banco). Sem service_role.
 */
export async function provisionarPerfil({ userId, email, name, role }) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
  const payload = {
    p_user_id: userId,
    p_email: email ?? null,
    p_name: name ?? '',
    p_role: role ?? '',
  }
  const { data, error } = await supabase.rpc('provisionar_perfil', payload)
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível provisionar o perfil. Tente novamente.',
      permission: 'Somente a presidência pode criar ou atualizar perfis.',
      context: 'provisionar_perfil',
    })
  }
  const row = Array.isArray(data) ? data[0] : data
  return row ? { ...row, nome: row.name ?? row.nome } : null
}

export async function buscarProdutos({ incluirInativos = false } = {}) {
  console.log('[diagnóstico] Supabase configurado:', isSupabaseConfigured)
  if (!isSupabaseConfigured) throw new Error('Supabase não configurado.')

  // Consulta ampla para diagnóstico: evita falhar por coluna/relação ausente.
  let { data, error } = await supabase.from('products').select('*')

  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar os produtos. Tente novamente.',
      context: 'products.select',
    })
  }

  console.log('[diagnóstico] products retornados:', Array.isArray(data) ? data.length : 0)

  const ids = (data ?? []).map((p) => p.id).filter(Boolean)
  let variantesPorProduto = new Map()

  if (ids.length > 0) {
    const { data: variantes, error: erroVariantes } = await supabase
      .from('product_variants')
      .select('*')
      .in('product_id', ids)

    if (erroVariantes) {
      console.error('Erro detalhado Supabase [product_variants.select(*)]:', erroVariantes)
      // Não interrompe: exibe produtos mesmo sem variantes.
    } else {
      for (const v of variantes ?? []) {
        const lista = variantesPorProduto.get(v.product_id) ?? []
        lista.push(v)
        variantesPorProduto.set(v.product_id, lista)
      }
    }
  }

  const lista = (data ?? []).filter((p) => incluirInativos || p.ativo !== false)

  return lista
    .map((p) => {
      const custo = Number(p.cost_price ?? p.preco_custo ?? p.custo ?? p.cost ?? 0)
      const preco = Number(p.price ?? p.preco_venda ?? p.preco ?? 0)
      const margem =
        p.margem !== null && p.margem !== undefined && p.margem !== ''
          ? Number(p.margem)
          : custo > 0
            ? ((preco - custo) / custo) * 100
            : 0
      return {
        id: p.id,
        nome: p.nome ?? p.name ?? 'Produto',
        categoria: p.category ?? p.categoria ?? 'Outros',
        preco,
        custo,
        preco_custo: custo,
        preco_venda: preco,
        margem: Number(margem || 0),
        preco_minimo: Number(p.preco_minimo ?? 0),
        preco_recomendado: Number(p.preco_recomendado ?? 0),
        fornecedor_id: p.fornecedor_id ?? null,
        ativo: p.ativo !== false,
        variants: (variantesPorProduto.get(p.id) ?? [])
          .map((v) => ({
            id: v.id,
            product_id: v.product_id ?? p.id,
            tamanho: v.size ?? v.tamanho ?? 'Único',
            estoque: Number(v.stock_quantity ?? v.estoque ?? v.stock ?? v.quantity ?? 0),
          }))
          .sort((a, b) => ordemTamanho(a.tamanho) - ordemTamanho(b.tamanho)),
      }
    })
    .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome))
}

export async function buscarVendas(limite = 60) {
  if (!isSupabaseConfigured) throw new Error('Supabase não configurado.')
  const { data, error } = await supabase
    .from('sales')
    .select(
      `id, status, cancel_reason, total_amount, payment_method, card_type, created_at, seller_id, seller_name, customer_name,
       profiles:seller_id ( name ),
       sale_items ( quantity, unit_price, product_id, variant_id,
         products ( name ),
         product_variants ( size )
       )`,
    )
    .order('created_at', { ascending: false })
    .limit(limite)
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar as vendas. Tente novamente.',
      context: 'sales.select',
    })
  }

  return (data ?? []).map((v) => ({
    id: v.id,
    status: v.status ?? 'ATIVA',
    cancel_reason: v.cancel_reason ?? null,
    total: Number(v.total_amount ?? v.total ?? 0),
    forma_pagamento: String(v.payment_method ?? v.forma_pagamento ?? '').trim().toLowerCase(),
    detalhe_pagamento: v.customer_name ?? v.detalhe_pagamento ?? '',
    created_at: v.created_at,
    vendedor: {
      id: v.seller_id ?? v.vendedor_id,
      nome: v.profiles?.name ?? v.profiles?.nome ?? v.seller_name ?? 'Vendedor',
    },
    itens: (v.sale_items ?? []).map((i) => ({
      productId: i.product_id,
      variantId: i.variant_id,
      nome: i.products?.name ?? i.products?.nome ?? 'Peça',
      tamanho: i.product_variants?.size ?? i.product_variants?.tamanho ?? '—',
      preco_unitario: Number(i.unit_price ?? i.preco_unitario ?? 0),
      quantidade: Number(i.quantity ?? i.quantidade ?? 0),
    })),
  }))
}

/* ------------------------------------------------------------------ */
/* Escrita — sempre atômica via RPC (ver supabase/schema.sql)          */
/* ------------------------------------------------------------------ */

const PAYMENT_METHOD_DB = {
  pix: 'PIX',
  dinheiro: 'DINHEIRO',
  cartao: 'CARTAO',
  cartão: 'CARTAO',
}

function normalizarFormaPagamento(valor) {
  const raw = String(valor ?? '').trim()
  const chave = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const direto = PAYMENT_METHOD_DB[chave]
  if (direto) return direto

  // Defesa: qualquer variante de cartão (débito/crédito) deve persistir como CARTAO.
  if (chave.includes('cartao') || chave.includes('credito') || chave.includes('debito')) return 'CARTAO'
  if (chave.includes('pix')) return 'PIX'
  if (chave.includes('dinheiro')) return 'DINHEIRO'

  throw new Error('Forma de pagamento inválida. Use PIX, DINHEIRO ou CARTAO.')
}

export async function registrarVenda({ itens, formaPagamento, sellerName = null, customerName = null, cardType = null }) {
  if (!isSupabaseConfigured) throw new Error('Supabase não configurado.')

  const { data: authData, error: authError } = await supabase.auth.getUser()
  const userId = authData?.user?.id
  if (authError || !userId) {
    console.error('Venda bloqueada: usuário não autenticado', { hasUser: !!userId })
    throw new Error('Usuário não autenticado para registrar venda.')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, name, role')
    .eq('id', userId)
    .maybeSingle()

  if (profileError) {
    throw friendlyError(profileError, {
      fallback: 'Não foi possível carregar seu perfil. Tente novamente.',
      context: 'registrar_venda/perfil',
    })
  }

  // sellerName explícito vem do fluxo PIN validado por RPC (validar_vendedor_pin).
  // Nunca aceitar campo digitado livre no UI; a validação ocorre no backend.
  const resolvedName = String(sellerName ?? profile?.name ?? '').trim()
  const role = profile?.role ?? null
  console.info('Venda: perfil carregado', { userId, role, hasName: !!resolvedName, viaPin: !!String(sellerName ?? '').trim() })

  if (!profile) {
    throw new Error('Perfil não encontrado. Peça à presidência para liberar seu acesso antes de vender.')
  }
  if (!resolvedName) {
    throw new Error('Seu perfil está sem nome. Peça à presidência para corrigir o cadastro antes de vender.')
  }

  const paymentMethod = normalizarFormaPagamento(formaPagamento)
  if (!['PIX', 'DINHEIRO', 'CARTAO'].includes(paymentMethod)) {
    throw new Error('Forma de pagamento inválida. Use PIX, DINHEIRO ou CARTAO.')
  }

  // cardType é passado para a RPC e gravado na venda/financeiro (Item 4).
  const pCardType = String(cardType ?? '').trim().toUpperCase() || null

  const pItems = (Array.isArray(itens) ? itens : []).map((i) => {
    const quantity = Math.max(1, Math.floor(Number(i.quantidade ?? i.quantity ?? 0)))
    const unitPrice = Number(i.preco ?? i.preco_unitario ?? i.unit_price ?? 0)
    const subtotal = Number((quantity * unitPrice).toFixed(2))
    return {
      product_id: i.productId ?? i.product_id ?? null,
      variant_id: i.variantId ?? i.variant_id,
      product_name: i.nome ?? i.product_name ?? null,
      size: i.tamanho ?? i.size ?? null,
      quantity,
      unit_price: unitPrice,
      subtotal,
    }
  })

  const totalCalculado = Number(pItems.reduce((s, i) => s + (Number(i.subtotal) || 0), 0).toFixed(2))
  if (pItems.length === 0) throw new Error('Nenhum item na venda.')
  if (!Number.isFinite(totalCalculado) || totalCalculado <= 0) {
    throw new Error('Total da venda inválido. Verifique os itens antes de registrar.')
  }

  const payload = {
    p_seller_id: userId,
    p_seller_name: resolvedName,
    p_customer_name: customerName ? String(customerName).trim() || null : null,
    p_payment_method: paymentMethod,
    p_card_type: pCardType,
    p_items: pItems,
  }

  // Log temporário seguro (sem tokens/dados sensíveis)
  console.info('[PDV registrar_venda]', {
    payment_method: payload.p_payment_method,
    itens: payload.p_items.length,
    total_calculado: totalCalculado,
  })

  const { data, error } = await supabase.rpc('registrar_venda', payload)

  if (error) {
    const mensagem = String(error.message || '')
    console.error('Erro detalhado Supabase [registrar_venda]:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    })
    if (/estoque|stock/i.test(mensagem)) {
      throw new Error('O estoque mudou enquanto você vendia. Atualize o catálogo e tente de novo.')
    }
    throw friendlyError(error, {
      fallback: 'Não foi possível registrar a venda. Tente novamente.',
      permission: 'Você não tem permissão para registrar vendas.',
      context: 'registrar_venda',
      log: false,
    })
  }
  return data
}

/* ------------------------------------------------------------------ */
/* Tempo real                                                          */
/* ------------------------------------------------------------------ */

export function assinarMudancas(aoMudar) {
  if (!supabase) return () => {}

  const canal = supabase
    .channel('tuba-nharo-catalogo')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, aoMudar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, aoMudar)
    .subscribe()

  return () => {
    supabase.removeChannel(canal)
  }
}

/* ------------------------------------------------------------------ */
/* Derivados (puros)                                                   */
/* ------------------------------------------------------------------ */

export function calcularMetricas(vendas, produtos) {
  const porId = new Map(produtos.map((p) => [p.id, p]))
  let total = 0
  let pecas = 0
  let custo = 0

  const ativas = (vendas ?? []).filter((v) => v.status !== 'CANCELADO')
  for (const venda of ativas) {
    total += venda.total
    for (const item of venda.itens) {
      pecas += item.quantidade
      custo += (porId.get(item.productId)?.custo ?? 0) * item.quantidade
    }
  }

  return {
    total,
    vendas: ativas.length,
    pecas,
    custo,
    liquido: total - custo,
  }
}

export function serieUltimosDias(vendas, dias = 7) {
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)

  const pontos = Array.from({ length: dias }, (_, i) => {
    const data = new Date(hoje)
    data.setDate(hoje.getDate() - (dias - 1 - i))
    return { data, total: 0, vendas: 0 }
  })

  for (const venda of (vendas ?? []).filter((v) => v.status !== 'CANCELADO')) {
    const d = new Date(venda.created_at)
    d.setHours(0, 0, 0, 0)
    const ponto = pontos.find((p) => p.data.getTime() === d.getTime())
    if (ponto) {
      ponto.total += venda.total
      ponto.vendas += 1
    }
  }

  return pontos
}

export function variantesComEstoqueBaixo(produtos, limite = 5) {
  return produtos
    .flatMap((p) =>
      p.variants.map((v) => ({
        productId: p.id,
        productNome: p.nome,
        categoria: p.categoria,
        variantId: v.id,
        tamanho: v.tamanho,
        estoque: v.estoque,
      })),
    )
    .filter((v) => v.estoque < limite)
    .sort((a, b) => a.estoque - b.estoque || a.productNome.localeCompare(b.productNome))
}

export const totalPecas = (venda) =>
  venda.itens.reduce((soma, item) => soma + item.quantidade, 0)

/* ------------------------------------------------------------------ */
/* Diretoria Produtos — CRUD (RLS no Supabase)                         */
/* ------------------------------------------------------------------ */

function garantirSupabase() {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')
}

function tabelaAusente(error, tabela) {
  const msg = String(error?.message || '').toLowerCase()
  const code = String(error?.code || '')
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes(`could not find the table public.${tabela}`.toLowerCase()) ||
    (msg.includes('relation') && msg.includes(tabela.toLowerCase()) && msg.includes('does not exist'))
  )
}

function normalizarProduto(p) {
  const custo = Number(p.cost_price ?? p.preco_custo ?? p.custo ?? 0)
  const preco = Number(p.price ?? p.preco_venda ?? p.preco ?? 0)
  const margem =
    p.margem !== null && p.margem !== undefined && p.margem !== ''
      ? Number(p.margem)
      : custo > 0
        ? ((preco - custo) / custo) * 100
        : 0
  return {
    id: p.id,
    nome: p.name ?? p.nome ?? '',
    categoria: p.category ?? p.categoria ?? 'Outros',
    preco,
    custo,
    preco_custo: custo,
    preco_venda: preco,
    margem: Number(margem || 0),
    preco_minimo: Number(p.preco_minimo ?? 0),
    preco_recomendado: Number(p.preco_recomendado ?? 0),
    fornecedor_id: p.fornecedor_id ?? null,
    ativo: p.ativo !== false,
  }
}

export async function listarFornecedores() {
  garantirSupabase()
  const { data, error } = await supabase.from('suppliers').select('*').order('name', { ascending: true })
  if (error) {
    if (tabelaAusente(error, 'suppliers')) {
      console.warn('[Produtos] Tabela public.suppliers ausente no ambiente atual.')
      return []
    }
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar os fornecedores. Tente novamente.',
      context: 'suppliers.select',
    })
  }
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name ?? s.nome ?? '',
    nome: s.name ?? s.nome ?? '',
    contato: s.contato ?? '',
    telefone: s.telefone ?? '',
    email: s.email ?? '',
    observacoes: s.notes ?? s.observacoes ?? '',
    notes: s.notes ?? s.observacoes ?? '',
  }))
}

export async function salvarFornecedor(fornecedor) {
  garantirSupabase()
  const payload = {
    name: fornecedor.name?.trim(),
    contato: fornecedor.contato?.trim() || null,
    telefone: fornecedor.telefone?.trim() || null,
    email: fornecedor.email?.trim() || null,
    notes: (fornecedor.notes ?? fornecedor.observacoes)?.trim() || null,
  }
  const query = fornecedor.id
    ? supabase.from('suppliers').update(payload).eq('id', fornecedor.id).select('*').single()
    : supabase.from('suppliers').insert(payload).select('*').single()
  const { data, error } = await query
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível salvar o fornecedor. Tente novamente.',
      permission: 'Sem permissão para gerenciar fornecedores.',
      context: 'salvarFornecedor',
    })
  }
  return data
}

export async function excluirFornecedor(id) {
  garantirSupabase()
  const { error } = await supabase.from('suppliers').delete().eq('id', id)
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível excluir o fornecedor. Tente novamente.',
      permission: 'Sem permissão para gerenciar fornecedores.',
      foreignKey: 'Não é possível excluir o fornecedor porque há produtos ou cotações vinculados.',
      context: 'excluirFornecedor',
    })
  }
}

export async function listarCotacoes(productId) {
  garantirSupabase()
  let query = supabase
    .from('product_quotes')
    .select('*, suppliers ( id, name )')
    .order('quoted_at', { ascending: false })
  if (productId) query = query.eq('product_id', productId)
  const { data, error } = await query
  if (error) {
    if (tabelaAusente(error, 'product_quotes') || tabelaAusente(error, 'suppliers')) {
      console.warn('[Produtos] Tabela de cotações/fornecedores ausente no ambiente atual.')
      return []
    }
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar as cotações. Tente novamente.',
      context: 'product_quotes.select',
    })
  }
  return (data ?? []).map((c) => ({
    id: c.id,
    product_id: c.product_id,
    supplier_id: c.supplier_id,
    fornecedor_nome: c.suppliers?.name ?? c.suppliers?.nome ?? '',
    unit_cost: Number(c.unit_cost ?? c.preco ?? 0),
    shipping_cost: Number(c.shipping_cost ?? 0),
    minimum_quantity: c.minimum_quantity == null ? '' : Number(c.minimum_quantity),
    delivery_days: c.delivery_days == null ? '' : Number(c.delivery_days),
    source_url: c.source_url ?? '',
    notes: c.notes ?? c.observacoes ?? '',
    quoted_at: c.quoted_at ?? c.created_at ?? null,
    // Campos internos de UI legados
    preco: Number(c.unit_cost ?? c.preco ?? 0),
    prazo_entrega: c.delivery_days == null ? (c.prazo_entrega ?? '') : String(c.delivery_days),
    observacoes: c.notes ?? c.observacoes ?? '',
  }))
}

export async function salvarCotacao(cotacao) {
  garantirSupabase()
  const payload = {
    product_id: cotacao.product_id,
    supplier_id: cotacao.supplier_id || null,
    unit_cost: Number(cotacao.unit_cost ?? cotacao.preco ?? 0),
    shipping_cost: cotacao.shipping_cost === '' || cotacao.shipping_cost == null ? 0 : Number(cotacao.shipping_cost),
    minimum_quantity: cotacao.minimum_quantity === '' || cotacao.minimum_quantity == null ? null : Number(cotacao.minimum_quantity),
    delivery_days: cotacao.delivery_days === '' || cotacao.delivery_days == null ? null : Number(cotacao.delivery_days),
    source_url: cotacao.source_url?.trim() || null,
    notes: (cotacao.notes ?? cotacao.observacoes)?.trim() || null,
    quoted_at: cotacao.quoted_at || new Date().toISOString(),
  }
  const query = cotacao.id
    ? supabase.from('product_quotes').update(payload).eq('id', cotacao.id).select('*').single()
    : supabase.from('product_quotes').insert(payload).select('*').single()
  const { data, error } = await query
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível salvar a cotação. Tente novamente.',
      permission: 'Sem permissão para gerenciar cotações.',
      context: 'salvarCotacao',
    })
  }
  return data
}

export async function excluirCotacao(id) {
  garantirSupabase()
  const { error } = await supabase.from('product_quotes').delete().eq('id', id)
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível excluir a cotação. Tente novamente.',
      permission: 'Sem permissão para gerenciar cotações.',
      context: 'excluirCotacao',
    })
  }
}

export async function salvarProduto(produto) {
  garantirSupabase()
  const costPrice = Number(produto.preco_custo ?? produto.custo ?? produto.cost_price ?? 0)
  const price = Number(produto.preco_venda ?? produto.preco ?? produto.price ?? 0)

  const payload = {
    name: produto.nome?.trim(),
    category: produto.categoria?.trim() || 'Outros',
    price,
    cost_price: costPrice,
    description: produto.description?.trim() || null,
    image_url: produto.image_url?.trim() || null,
    fornecedor_id: produto.fornecedor_id || null,
    ativo: produto.ativo !== false,
  }

  const query = produto.id
    ? supabase.from('products').update(payload).eq('id', produto.id).select('*').single()
    : supabase.from('products').insert(payload).select('*').single()
  const { data, error } = await query

  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível salvar o produto. Tente novamente.',
      permission: 'Sem permissão para gerenciar produtos.',
      context: 'salvarProduto',
    })
  }

  return normalizarProduto(data)
}

export async function salvarVariantes(productId, variantes) {
  garantirSupabase()
  const desejadas = (variantes ?? [])
    .filter((v) => String(v.tamanho || '').trim())
    .map((v) => ({
      id: v.id || undefined,
      product_id: productId,
      tamanho: String(v.tamanho).trim(),
      estoque: Math.max(0, Number(v.estoque ?? 0)),
    }))

  const { data: existentes, error: erroExistentes } = await supabase
    .from('product_variants')
    .select('id')
    .eq('product_id', productId)
  if (erroExistentes) {
    throw friendlyError(erroExistentes, {
      fallback: 'Não foi possível carregar as variantes do produto. Tente novamente.',
      permission: 'Sem permissão para gerenciar produtos.',
      context: 'variants.select',
    })
  }

  const idsDesejados = new Set(desejadas.filter((v) => v.id).map((v) => v.id))
  const paraRemover = (existentes ?? []).filter((v) => !idsDesejados.has(v.id)).map((v) => v.id)
  if (paraRemover.length) {
    const { error } = await supabase.from('product_variants').delete().in('id', paraRemover)
    if (error) {
      throw friendlyError(error, {
        fallback: 'Não foi possível remover as variantes do produto. Tente novamente.',
        permission: 'Sem permissão para gerenciar produtos.',
        foreignKey: 'Não é possível remover esta variante porque ela já foi usada em vendas.',
        context: 'variants.delete',
      })
    }
  }

  for (const v of desejadas) {
    const payload = { product_id: productId, size: v.tamanho, stock_quantity: v.estoque }
    const query = v.id
      ? supabase.from('product_variants').update(payload).eq('id', v.id)
      : supabase.from('product_variants').insert(payload)
    const { error } = await query
    if (error) {
      throw friendlyError(error, {
        fallback: 'Não foi possível salvar as variantes do produto. Tente novamente.',
        permission: 'Sem permissão para gerenciar produtos.',
        context: 'salvarVariante',
      })
    }
  }
}

export async function excluirProduto(productId) {
  garantirSupabase()
  // Não remove do banco: arquiva/oculta para preservar histórico de vendas.
  const { error } = await supabase.from('products').update({ ativo: false }).eq('id', productId)
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível arquivar o produto. Tente novamente.',
      permission: 'Sem permissão para gerenciar produtos.',
      context: 'arquivarProduto',
    })
  }
}

export async function reativarProduto(productId) {
  garantirSupabase()
  if (!productId) throw new Error('Produto inválido.')
  const { error } = await supabase.from('products').update({ ativo: true }).eq('id', productId)
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível reativar o produto. Tente novamente.',
      permission: 'Sem permissão para gerenciar produtos.',
      context: 'reativarProduto',
    })
  }
}


/* ------------------------------------------------------------------ */
/* Vendedores PIN + Ranking                                            */
/* ------------------------------------------------------------------ */

export async function validarVendedorPin(pin) {
  garantirSupabase()
  const clean = String(pin ?? '').replace(/\D/g, '').slice(0, 4)
  if (clean.length !== 4) throw new Error('Informe o PIN de 4 dígitos.')
  const { data, error } = await supabase.rpc('validar_vendedor_pin', { p_pin: clean })
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível validar o PIN. Tente novamente.',
      permission: 'Sem permissão para validar PIN de vendedor.',
      context: 'validar_vendedor_pin',
    })
  }
  // Contrato flexível: pode retornar {id,name,active,...} ou array/table.
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return null
  const name = String(row.name ?? row.nome ?? row.seller_name ?? row.vendedor_nome ?? '').trim()
  const active = row.active ?? row.ativo ?? row.is_active
  const id = row.id ?? row.seller_id ?? null
  if (!name) return null
  if (active === false) return { ...row, id, name, active: false }
  return { ...row, id, name, active: active !== false }
}

export async function listarSellersPin() {
  garantirSupabase()
  const { data, error } = await supabase
    .from('sellers_pin')
    .select('*')
    .order('name', { ascending: true })
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar os vendedores. Tente novamente.',
      permission: 'Sem permissão para acessar vendedores.',
      context: 'listarSellersPin',
    })
  }
  return (data ?? []).map((r) => ({
    ...r,
    id: r.id,
    name: String(r.name ?? r.nome ?? '').trim(),
    pin: String(r.pin ?? '').trim(),
    active: r.active ?? r.ativo ?? true,
  }))
}

export async function criarSellerPin({ name, pin }) {
  garantirSupabase()
  const payload = {
    name: String(name ?? '').trim(),
    pin: String(pin ?? '').replace(/\D/g, '').slice(0, 4),
    active: true,
  }
  if (!payload.name) throw new Error('Nome é obrigatório.')
  if (payload.pin.length !== 4) throw new Error('PIN deve ter 4 dígitos.')
  const { data, error } = await supabase.from('sellers_pin').insert(payload).select('*').single()
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível criar o vendedor. Tente novamente.',
      permission: 'Sem permissão para gerenciar vendedores.',
      unique: 'Já existe um vendedor cadastrado com esse PIN.',
      context: 'criarSellerPin',
    })
  }
  return data
}

export async function atualizarSellerPin(id, { name, pin, active }) {
  garantirSupabase()
  const payload = {}
  if (name !== undefined) payload.name = String(name ?? '').trim()
  if (pin !== undefined) {
    const clean = String(pin ?? '').replace(/\D/g, '').slice(0, 4)
    if (clean.length !== 4) throw new Error('PIN deve ter 4 dígitos.')
    payload.pin = clean
  }
  if (active !== undefined) payload.active = !!active
  const { data, error } = await supabase.from('sellers_pin').update(payload).eq('id', id).select('*').single()
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível atualizar o vendedor. Tente novamente.',
      permission: 'Sem permissão para gerenciar vendedores.',
      unique: 'Já existe um vendedor cadastrado com esse PIN.',
      notFound: 'Vendedor não encontrado.',
      context: 'atualizarSellerPin',
    })
  }
  return data
}

export async function alternarStatusSellerPin(id, active) {
  return atualizarSellerPin(id, { active })
}

/* -------------------------------------------------------------------------- */
/* Cancelamento de venda                                                      */
/* -------------------------------------------------------------------------- */

export async function cancelVenda(saleId, cancelReason = null) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase não configurado.')

  const { data: authData, error: authError } = await supabase.auth.getUser()
  const userId = authData?.user?.id
  if (authError || !userId) {
    console.error('[cancelVenda] falha de autenticação antes da RPC:', authError ?? 'usuário sem id')
    throw friendlyError(authError || new Error('Usuário não autenticado para cancelar venda.'), {
      fallback: 'Sua sessão expirou. Faça login novamente.',
      context: 'cancelVenda/auth',
      log: false,
    })
  }

  const cleanedReason = String(cancelReason ?? '').trim() || 'Cancelamento via interface'

  // Assinatura aplicada em produção:
  // cancel_venda(p_sale_id uuid, p_cancel_reason text, p_canceled_by uuid)
  // returns table (success, sale_id, sale_status, finance_status, finance_id, message)
  const { data: result, error } = await supabase
    .rpc('cancel_venda', {
      p_sale_id: saleId,
      p_cancel_reason: cleanedReason,
      p_canceled_by: userId,
    })

  if (error) {
    // Erro real do Supabase sempre visível no console; o toast segue amigável.
    console.error('[cancelVenda] erro real do Supabase (RPC cancel_venda):', error)
    console.error('[cancelVenda] argumentos enviados:', {
      p_sale_id: saleId,
      p_cancel_reason: cleanedReason,
      p_canceled_by_presente: Boolean(userId),
    })
    throw friendlyError(error, {
      fallback: 'Não foi possível cancelar a venda. Tente novamente.',
      permission: 'Sem permissão para cancelar vendas.',
      context: 'cancelVenda',
      log: true,
    })
  }

  // A RPC retorna uma tabela (array de linhas); a primeira linha é o resultado.
  const linha = Array.isArray(result) ? (result[0] ?? null) : result
  if (linha && linha.success === false) {
    console.error('[cancelVenda] RPC retornou success=false:', linha)
    throw friendlyError(new Error(String(linha.message || 'Venda não encontrada.')), {
      fallback: 'Não foi possível cancelar a venda. Tente novamente.',
      context: 'cancelVenda/result',
      log: false,
    })
  }
  return linha
}

function inicioPeriodoRanking(periodo) {
  const now = new Date()
  if (periodo === 'semana') {
    const d = new Date(now)
    const day = d.getDay() // 0 dom
    const diff = (day === 0 ? 6 : day - 1) // segunda-feira
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - diff)
    return d.toISOString()
  }
  if (periodo === 'mes') {
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  }
  if (periodo === 'ano') {
    return new Date(now.getFullYear(), 0, 1).toISOString()
  }
  return null // todo
}

export async function buscarRankingVendas(periodo = 'mes') {
  garantirSupabase()
  const inicio = inicioPeriodoRanking(periodo)
  let q = supabase
    .from('sales')
    .select('id, status, seller_name, total_amount, created_at, sale_items(quantity)')
  if (inicio) q = q.gte('created_at', inicio)
  let { data, error } = await q
  if (error) {
    console.warn('[buscarRankingVendas] fallback sem sale_items:', error.message)
    let q2 = supabase.from('sales').select('id, status, seller_name, total_amount, created_at')
    if (inicio) q2 = q2.gte('created_at', inicio)
    const res2 = await q2
    data = res2.data
    error = res2.error
  }
  if (error) {
    throw friendlyError(error, {
      fallback: 'Não foi possível carregar o ranking. Tente novamente.',
      permission: 'Sem permissão para acessar o ranking.',
      context: 'buscarRankingVendas',
    })
  }

  const map = new Map()
  for (const sale of (data ?? []).filter((s) => s.status !== 'CANCELADO')) {
    const name = String(sale.seller_name ?? '').trim() || 'Sem vendedor'
    const prev = map.get(name) || { seller_name: name, total: 0, vendas: 0, pecas: 0 }
    prev.total += Number(sale.total_amount ?? 0)
    prev.vendas += 1
    const pecas = (sale.sale_items ?? []).reduce((s, it) => s + Number(it.quantity ?? 0), 0)
    prev.pecas += pecas
    map.set(name, prev)
  }

  return Array.from(map.values()).sort((a, b) => b.total - a.total || b.pecas - a.pecas || a.seller_name.localeCompare(b.seller_name))
}
