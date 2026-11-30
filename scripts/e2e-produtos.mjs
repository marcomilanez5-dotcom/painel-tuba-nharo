import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const envFile = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : ''
const getEnvFile = (k) => envFile.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const url = (process.env.VITE_SUPABASE_URL || getEnvFile('VITE_SUPABASE_URL') || '')
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '')
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || getEnvFile('VITE_SUPABASE_ANON_KEY') || ''
const E2E_EMAIL = process.env.E2E_EMAIL || ''
const E2E_PASSWORD = process.env.E2E_PASSWORD || ''

if (!url || !anonKey) {
  console.error('FALTANDO VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY')
  process.exit(1)
}
if (/service_role/i.test(anonKey) || /service_role/i.test(process.env.SUPABASE_SERVICE_ROLE_KEY || '')) {
  console.error('BLOQUEADO: service_role não permitido neste script.')
  process.exit(1)
}

const supabase = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const report = []
const rec = (test, status, detail = '') => {
  report.push({ test, status, detail })
  console.log(`${status} ${test}${detail ? ` — ${detail}` : ''}`)
}
const ok = (t, d) => rec(t, 'PASS', d)
const fail = (t, d) => rec(t, 'FAIL', d)
const info = (t, d) => rec(t, 'INFO', d)
const skip = (t, d) => rec(t, 'SKIP', d)

let createdProductId = null
let createdVariantId = null
let createdSaleId = null
let saleItemIds = []

async function cleanup() {
  console.log('\n--- CLEANUP ---')
  const results = []
  try {
    if (createdSaleId) {
      if (saleItemIds.length) {
        const { error } = await supabase.from('sale_items').delete().in('id', saleItemIds)
        results.push(`sale_items(in): ${error?.message || 'ok'}`)
      }
      const { error: eItems } = await supabase.from('sale_items').delete().eq('sale_id', createdSaleId)
      results.push(`sale_items(sale_id): ${eItems?.message || 'ok'}`)
      const { error: eSale } = await supabase.from('sales').delete().eq('id', createdSaleId)
      results.push(`sales: ${eSale?.message || 'ok'}`)
      if (eSale) fail('cleanup.sale', eSale.message)
      else ok('cleanup.sale', createdSaleId)
    } else {
      info('cleanup.sale', 'nenhuma venda de teste criada')
    }
  } catch (e) {
    fail('cleanup.sale.exception', e?.message || String(e))
  }

  try {
    if (createdVariantId) {
      const { error } = await supabase.from('product_variants').delete().eq('id', createdVariantId)
      results.push(`variant: ${error?.message || 'ok'}`)
      if (error) fail('cleanup.variant', error.message)
      else ok('cleanup.variant', createdVariantId)
    }
  } catch (e) {
    fail('cleanup.variant.exception', e?.message || String(e))
  }

  try {
    if (createdProductId) {
      await supabase.from('product_variants').delete().eq('product_id', createdProductId)
      const { error } = await supabase.from('products').delete().eq('id', createdProductId)
      results.push(`product.delete: ${error?.message || 'ok'}`)
      if (error) {
        const { error: eArch } = await supabase
          .from('products')
          .update({ ativo: false, name: 'TESTE_AUTOMATICO_EXCLUIR_ARQUIVADO' })
          .eq('id', createdProductId)
        results.push(`product.archive: ${eArch?.message || 'ok'}`)
        if (eArch) fail('cleanup.product', `${error.message} | archive: ${eArch.message}`)
        else ok('cleanup.product', `arquivado ${createdProductId}`)
      } else {
        ok('cleanup.product', createdProductId)
      }
    } else {
      info('cleanup.product', 'nenhum produto de teste criado')
    }
  } catch (e) {
    fail('cleanup.product.exception', e?.message || String(e))
  }

  console.log(results.join('\n'))
}

async function main() {
  const email = process.env.E2E_EMAIL?.trim() || ''
  const password = process.env.E2E_PASSWORD || ''

  info('env', `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'} E2E_EMAIL=${email ? 'set' : 'missing'} E2E_PASSWORD=${password ? 'set' : 'missing'}`)

  if (!email || !password) {
    fail('auth.credentials', 'Defina E2E_EMAIL e E2E_PASSWORD no ambiente para executar o E2E completo.')
    return
  }

  const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  if (authErr) {
    console.error('Erro detalhado auth.signIn:', { code: authErr.code, message: authErr.message, status: authErr.status, name: authErr.name })
    fail('auth.signIn', `${authErr.code || ''} ${authErr.message}`)
    return
  }
  if (!authData?.session) {
    console.error('Erro detalhado auth.session:', { hasUser: !!authData?.user, hasSession: !!authData?.session })
    fail('auth.session', 'Login não retornou sessão. Abortando antes de criar produto de teste.')
    return
  }

  ok('auth.signIn', `user=${authData.user?.id} session=${authData.session ? 'ok' : 'missing'}`)

  // 1) Criar produto de teste
  const productPayload = {
    name: 'TESTE_AUTOMATICO_EXCLUIR',
    category: 'Teste',
    price: 10,
    cost_price: 5,
    description: 'Produto temporário E2E - remover automaticamente',
    image_url: null,
    ativo: true,
  }
  const { data: prod, error: prodErr } = await supabase.from('products').insert(productPayload).select('*').single()
  if (prodErr) {
    fail('product.create', `${prodErr.code || ''} ${prodErr.message}`)
    return
  }
  createdProductId = prod.id
  ok('product.create', `id=${prod.id}`)

  // 2) Criar variante M com estoque 7
  const variantPayload = { product_id: createdProductId, size: 'M', stock_quantity: 7 }
  const { data: variant, error: varErr } = await supabase.from('product_variants').insert(variantPayload).select('*').single()
  if (varErr) {
    fail('variant.create', `${varErr.code || ''} ${varErr.message}`)
    return
  }
  createdVariantId = variant.id
  ok('variant.create', `id=${variant.id} stock_quantity=${variant.stock_quantity}`)

  // 3) Ler produto
  const { data: readBack, error: rbErr } = await supabase.from('products').select('*, product_variants(*)').eq('id', createdProductId).single()
  if (rbErr) {
    fail('product.read', rbErr.message)
  } else {
    const v = (readBack.product_variants || []).find((x) => x.id === createdVariantId)
    if (v?.stock_quantity === 7) ok('product.read', 'stock_quantity=7')
    else fail('product.read', `esperado 7, obtido ${v?.stock_quantity}`)
  }

  // 4) Atualizar estoque para 9
  const { error: upErr } = await supabase.from('product_variants').update({ stock_quantity: 9 }).eq('id', createdVariantId).select('id,stock_quantity').single()
  if (upErr) {
    fail('variant.update', `${upErr.code || ''} ${upErr.message}`)
  } else {
    const { data: v2, error: v2Err } = await supabase.from('product_variants').select('stock_quantity').eq('id', createdVariantId).single()
    if (v2Err) fail('variant.update.verify', v2Err.message)
    else if (v2.stock_quantity === 9) ok('variant.update', 'stock_quantity=9')
    else fail('variant.update.verify', `esperado 9, obtido ${v2.stock_quantity}`)
  }

  // 5) Registrar venda controlada baixando para 8
  const rpcPayload = {
    p_seller_id: authData.user.id,
    p_seller_name: 'E2E Teste',
    p_customer_name: 'Cliente Teste',
    p_payment_method: 'PIX',
    p_items: [{
      product_id: createdProductId,
      variant_id: createdVariantId,
      product_name: 'TESTE_AUTOMATICO_EXCLUIR',
      size: 'M',
      quantity: 1,
      unit_price: 10,
      subtotal: 10,
    }],
  }
  console.log('RPC payload keys:', Object.keys(rpcPayload))
  const { data: rpcData, error: rpcErr } = await supabase.rpc('registrar_venda', rpcPayload)
  if (rpcErr) {
    fail('sale.rpc', `${rpcErr.code || ''} ${rpcErr.message}`)
    info('sale.rpc.hint', 'Verifique RPC registrar_venda, RLS e colunas reais sales/sale_items/product_variants.')
  } else {
    createdSaleId = rpcData
    ok('sale.rpc', `sale_id=${rpcData}`)
    const { data: items, error: itemsErr } = await supabase.from('sale_items').select('id').eq('sale_id', rpcData)
    if (itemsErr) fail('sale.items.read', itemsErr.message)
    else saleItemIds = (items || []).map((i) => i.id)
  }

  // 6) Verificar estoque após venda
  const { data: v3, error: v3Err } = await supabase.from('product_variants').select('stock_quantity').eq('id', createdVariantId).single()
  if (v3Err) fail('stock.after_sale', v3Err.message)
  else if (v3.stock_quantity === 8) ok('stock.after_sale', 'stock_quantity=8')
  else fail('stock.after_sale', `esperado 8, obtido ${v3.stock_quantity}`)
}

try {
  await main()
} catch (e) {
  fail('script.exception', e?.message || String(e))
} finally {
  await cleanup()
  console.log('\n--- REPORT JSON ---')
  console.log(JSON.stringify(report, null, 2))
  const passed = report.filter((r) => r.status === 'PASS').length
  const failed = report.filter((r) => r.status === 'FAIL').length
  const skipped = report.filter((r) => r.status === 'SKIP').length
  console.log(`\nSUMMARY PASS=${passed} FAIL=${failed} SKIP=${skipped}`)
  if (failed > 0) process.exitCode = 1
}
