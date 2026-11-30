import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { destinoPorPerfil, podeAcessarAdminMaster, podeAcessarDiretoria, podeAcessarPDV } from '../src/lib/rotas.js'

const envFile = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : ''
const getEnvFile = (k) => envFile.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const url = (process.env.VITE_SUPABASE_URL || getEnvFile('VITE_SUPABASE_URL') || '').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || getEnvFile('VITE_SUPABASE_ANON_KEY') || ''
const E2E_EMAIL = process.env.E2E_EMAIL?.trim() || ''
const E2E_PASSWORD = process.env.E2E_PASSWORD || ''

const supabase = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
const report = []
const rec = (test, status, detail = '') => { report.push({ test, status, detail }); console.log(`${status} ${test}${detail ? ` — ${detail}` : ''}`) }
const ok = (t, d) => rec(t, 'PASS', d)
const fail = (t, d) => rec(t, 'FAIL', d)
const info = (t, d) => rec(t, 'INFO', d)
const skip = (t, d) => rec(t, 'SKIP', d)

let createdProductId = null
let createdVariantId = null
let createdSupplierId = null
let createdQuoteId = null

async function cleanup() {
  console.log('\n--- CLEANUP ---')
  try {
    if (createdQuoteId) {
      const { error } = await supabase.from('product_quotes').delete().eq('id', createdQuoteId)
      if (error) fail('cleanup.quote', error.message); else ok('cleanup.quote', createdQuoteId)
    }
  } catch (e) { fail('cleanup.quote.exception', e.message) }
  try {
    if (createdSupplierId) {
      const { error } = await supabase.from('suppliers').delete().eq('id', createdSupplierId)
      if (error) fail('cleanup.supplier', error.message); else ok('cleanup.supplier', createdSupplierId)
    }
  } catch (e) { fail('cleanup.supplier.exception', e.message) }
  try {
    if (createdProductId) {
      await supabase.from('product_variants').delete().eq('product_id', createdProductId)
      const { error } = await supabase.from('products').delete().eq('id', createdProductId)
      if (error) {
        const { error: e2 } = await supabase.from('products').update({ ativo: false, name: 'TESTE_PRODUTOS_ROLE_ARQUIVADO' }).eq('id', createdProductId)
        if (e2) fail('cleanup.product', `${error.message} | ${e2.message}`)
        else ok('cleanup.product', `arquivado ${createdProductId}`)
      } else ok('cleanup.product', createdProductId)
    }
  } catch (e) { fail('cleanup.product.exception', e.message) }
}

async function main() {
  info('env', `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'} E2E_EMAIL=${E2E_EMAIL ? 'set' : 'missing'} E2E_PASSWORD=${E2E_PASSWORD ? 'set' : 'missing'}`)
  if (!E2E_EMAIL || !E2E_PASSWORD) { fail('auth.credentials', 'Defina E2E_EMAIL e E2E_PASSWORD'); return }

  const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({ email: E2E_EMAIL, password: E2E_PASSWORD })
  if (authErr) { fail('auth.signIn', `${authErr.code || ''} ${authErr.message}`); return }
  if (!authData?.session) { fail('auth.session', 'Sem sessão'); return }
  ok('auth.signIn', `user=${authData.user.id}`)

  const { data: profile, error: pErr } = await supabase.from('profiles').select('id,name,role').eq('id', authData.user.id).maybeSingle()
  if (pErr) { fail('profile.read', pErr.message); return }
  if (!profile) { fail('profile.read', 'perfil não encontrado'); return }
  info('profile', `role=${profile.role} name=${profile.name ? 'set' : 'missing'}`)

  if (String(profile.role).toLowerCase() === 'produtos') ok('rbac.role', 'role=produtos')
  else fail('rbac.role', `esperado produtos, obtido ${profile.role}`)

  const destino = destinoPorPerfil(profile)
  if (destino === '/admin/d/produtos') ok('rbac.destino', destino)
  else fail('rbac.destino', `esperado /admin/d/produtos, obtido ${destino}`)

  if (podeAcessarDiretoria(profile.role, 'produtos')) ok('rbac.acesso.produtos', 'permitido')
  else fail('rbac.acesso.produtos', 'bloqueado incorretamente')

  if (!podeAcessarAdminMaster(profile.role)) ok('rbac.bloqueio.admin', '/admin bloqueado')
  else fail('rbac.bloqueio.admin', '/admin permitido incorretamente')

  if (!podeAcessarDiretoria(profile.role, 'financeiro')) ok('rbac.bloqueio.financeiro', '/admin/d/financeiro bloqueado')
  else fail('rbac.bloqueio.financeiro', 'financeiro permitido incorretamente')

  if (!podeAcessarPDV(profile.role)) ok('rbac.bloqueio.pdv', '/pdv bloqueado para role produtos')
  else info('rbac.pdv', 'pdv permitido por regra atual')

  // CRUD products
  const { data: prod, error: prodErr } = await supabase.from('products').insert({
    name: 'TESTE_PRODUTOS_ROLE', category: 'Teste', price: 20, cost_price: 10, ativo: true,
    description: 'temp e2e role produtos', image_url: null,
  }).select('*').single()
  if (prodErr) { fail('product.create', `${prodErr.code || ''} ${prodErr.message}`); return }
  createdProductId = prod.id
  ok('product.create', `id=${prod.id}`)

  const { data: variant, error: vErr } = await supabase.from('product_variants').insert({
    product_id: createdProductId, size: 'M', stock_quantity: 5,
  }).select('*').single()
  if (vErr) { fail('variant.create', vErr.message); return }
  createdVariantId = variant.id
  ok('variant.create', `id=${variant.id} stock_quantity=${variant.stock_quantity}`)

  const { error: upErr } = await supabase.from('product_variants').update({ stock_quantity: 8 }).eq('id', createdVariantId)
  if (upErr) fail('variant.update', upErr.message)
  else ok('variant.update', 'stock_quantity=8')

  const { data: readBack, error: rbErr } = await supabase.from('products').select('*, product_variants(*)').eq('id', createdProductId).single()
  if (rbErr) fail('product.read', rbErr.message)
  else {
    const v = (readBack.product_variants || []).find((x) => x.id === createdVariantId)
    const checks = readBack.name === 'TESTE_PRODUTOS_ROLE' && readBack.category === 'Teste' && Number(readBack.price) === 20 && Number(readBack.cost_price) === 10 && v?.stock_quantity === 8
    if (checks) ok('product.read', 'dados confirmados')
    else fail('product.read', JSON.stringify({ name: readBack.name, category: readBack.category, price: readBack.price, cost_price: readBack.cost_price, stock: v?.stock_quantity }))
  }

  // suppliers/quotes optional
  const { data: sup, error: supErr } = await supabase.from('suppliers').insert({ name: 'Fornecedor Teste E2E Role' }).select('*').single()
  if (supErr) {
    if (/schema cache|does not exist|relation/i.test(supErr.message)) skip('suppliers.create', `tabela ausente: ${supErr.message}`)
    else fail('suppliers.create', supErr.message)
  } else {
    createdSupplierId = sup.id
    ok('suppliers.create', sup.id)
    const quotePayload = {
      product_id: createdProductId,
      supplier_id: createdSupplierId,
      unit_cost: 9.5,
      shipping_cost: 0,
      minimum_quantity: 1,
      delivery_days: 7,
      source_url: 'https://example.com/e2e',
      notes: 'e2e',
      quoted_at: new Date().toISOString(),
    }
    const { data: quote, error: qErr } = await supabase.from('product_quotes').insert(quotePayload).select('*').single()
    if (qErr) fail('quotes.create', `${qErr.code || ''} ${qErr.message}`.trim())
    else { createdQuoteId = quote.id; ok('quotes.create', quote.id) }
  }
}

try { await main() }
catch (e) { fail('script.exception', e?.message || String(e)) }
finally {
  await cleanup()
  console.log('\n--- REPORT JSON ---')
  console.log(JSON.stringify(report, null, 2))
  const passed = report.filter(r=>r.status==='PASS').length
  const failed = report.filter(r=>r.status==='FAIL').length
  const skipped = report.filter(r=>r.status==='SKIP').length
  console.log(`\nSUMMARY PASS=${passed} FAIL=${failed} SKIP=${skipped}`)
  if (failed > 0) process.exitCode = 1
}
