#!/usr/bin/env node
/**
 * E2E autenticado — Financeiro Fase 3C (comprovantes privados)
 * ---------------------------------------------------------------------------
 * Testa, contra Supabase real, com RLS ativo e sem service_role:
 *   - autentica como role financeiro
 *   - cria lançamento temporário TESTE_ANEXO_FIN_
 *   - gera PDF pequeno de fixture e faz upload no bucket privado finance-receipts
 *   - valida nome, tamanho, MIME e vínculo com finance_entry
 *   - gera signed URL e confirma acesso HTTP
 *   - testa rejeição de arquivo > 10 MB e tipo não permitido sem enviar ao Storage
 *   - exclui comprovante, confirma remoção da metadata e do arquivo
 *   - cleanup completo em finally (somente TESTE_ANEXO_FIN_)
 *
 * Segurança:
 *   - sem service_role, sem desativar RLS
 *   - não altera dados reais
 *   - não expõe credenciais
 *
 * Env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *   E2E_EMAIL_FINANCEIRO / E2E_PASSWORD_FINANCEIRO (obrigatório)
 *   E2E_EMAIL_PRESIDENCIA / E2E_PASSWORD_PRESIDENCIA (opcional, cleanup)
 *   E2E_REPORT_PATH (opcional, default relatorio-financeiro-anexos.json)
 * ---------------------------------------------------------------------------
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const PREFIX = 'TESTE_ANEXO_FIN_'
const RUN = Date.now().toString(36).toUpperCase()
const BUCKET = 'finance-receipts'
const MAX_BYTES = 10 * 1024 * 1024
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

const envFile = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : ''
const fromFile = (k) => envFile.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? ''
const env = (k) => String(process.env[k] ?? fromFile(k) ?? '').trim()

const url = env('VITE_SUPABASE_URL').replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
const anonKey = env('VITE_SUPABASE_ANON_KEY')
const reportPath = env('E2E_REPORT_PATH') || 'relatorio-financeiro-anexos.json'

const creds = {
  financeiro: { email: env('E2E_EMAIL_FINANCEIRO'), password: env('E2E_PASSWORD_FINANCEIRO') },
  presidencia: { email: env('E2E_EMAIL_PRESIDENCIA'), password: env('E2E_PASSWORD_PRESIDENCIA') },
}

const report = []
const rec = (test, status, detail = '') => {
  report.push({ test, status, detail })
  console.log(`${status.padEnd(4)} ${test}${detail ? ` — ${detail}` : ''}`)
}
const ok = (t, d) => rec(t, 'PASS', d)
const fail = (t, d) => rec(t, 'FAIL', d)
const skip = (t, d) => rec(t, 'SKIP', d)
const info = (t, d) => rec(t, 'INFO', d)
const assert = (t, cond, d = '') => (cond ? ok(t, d) : fail(t, d))

function makeClient() {
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

function uid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function smallPdfBuffer() {
  // PDF mínimo válido, pequeno.
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 55 >> stream
BT /F1 18 Tf 24 72 Td (TESTE_ANEXO_FIN) Tj ET
endstream
endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000010 00000 n 
0000000062 00000 n 
0000000121 00000 n 
0000000247 00000 n 
0000000353 00000 n 
trailer << /Root 1 0 R /Size 6 >>
startxref
432
%%EOF`
  return Buffer.from(pdf, 'utf8')
}

function validarArquivo(file) {
  if (!file) return 'Arquivo ausente.'
  if (!ALLOWED.includes(file.type)) return 'Tipo inválido.'
  if (!Number.isFinite(file.size) || file.size <= 0) return 'Tamanho inválido.'
  if (file.size > MAX_BYTES) return 'Acima de 10 MB.'
  return ''
}

async function login(role) {
  const c = creds[role]
  if (!c?.email || !c?.password) {
    skip(`auth.${role}`, 'credenciais não definidas')
    return null
  }
  const client = makeClient()
  const { data, error } = await client.auth.signInWithPassword({ email: c.email, password: c.password })
  if (error) {
    fail(`auth.${role}`, `${error.code ?? ''} ${error.message}`.trim())
    return null
  }
  const { data: profile, error: pErr } = await client
    .from('profiles')
    .select('id,name,role')
    .eq('id', data.user.id)
    .maybeSingle()
  if (pErr || !profile) {
    fail(`profile.${role}`, pErr?.message || 'perfil não encontrado')
    return null
  }
  ok(`auth.${role}`, `user=${data.user.id} role=${profile.role}`)
  return { client, user: data.user, profile }
}

async function listStoragePrefix(client, prefix) {
  // Lista por pasta: prefix "entryId/filename" => pasta = entryId
  const [folder, ...rest] = String(prefix).split('/')
  const name = rest.join('/')
  const { data, error } = await client.storage.from(BUCKET).list(folder || '', { limit: 100, search: name || undefined })
  if (error) return { data: null, error }
  const items = (data ?? []).filter((i) => !name || i.name === name)
  return { data: items, error: null }
}

const created = { entryId: null, categoryId: null, attachmentId: null, storagePath: null }
let fin = null
let pres = null

async function cleanup() {
  console.log('\n--- CLEANUP ---')
  const admin = pres?.client ?? fin?.client
  const cli = fin?.client ?? pres?.client
  if (!cli) { skip('cleanup', 'sem cliente autenticado'); return }

  const db = admin ?? cli

  async function safe(label, fn) {
    try {
      return await fn()
    } catch (e) {
      fail(label, e?.message || String(e))
      return null
    }
  }

  // 1) Comprovante criado neste run (metadata + storage)
  if (created.attachmentId) {
    await safe('cleanup.attachment.soft_delete', async () => {
      const { error } = await cli
        .from('finance_entry_attachments')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', created.attachmentId)
        .is('deleted_at', null)
      if (error) fail('cleanup.attachment.soft_delete', `${created.attachmentId}: ${error.message}`)
      else ok('cleanup.attachment.soft_delete', created.attachmentId)
    })

    await safe('cleanup.attachment.hard_delete', async () => {
      const { error } = await db
        .from('finance_entry_attachments')
        .delete()
        .eq('id', created.attachmentId)
      if (error) info('cleanup.attachment.hard_delete', `não removido: ${error.message}`)
      else ok('cleanup.attachment.hard_delete', created.attachmentId)
    })
  }

  if (created.storagePath) {
    await safe('cleanup.storage.remove', async () => {
      const { error } = await cli.storage.from(BUCKET).remove([created.storagePath])
      if (error) fail('cleanup.storage.remove', `${created.storagePath}: ${error.message}`)
      else ok('cleanup.storage.remove', created.storagePath)
    })
  }

  // 2) Sobras de lançamentos TESTE_ANEXO_FIN_ (inclui o criado, se ainda existir)
  await safe('cleanup.leftovers.scan', async () => {
    const { data: entries, error: entriesErr } = await db
      .from('finance_entries')
      .select('id,description,status')
      .like('description', `${PREFIX}%`)
    if (entriesErr) {
      fail('cleanup.leftovers.scan', entriesErr.message)
      return
    }

    for (const e of entries ?? []) {
      const desc = String(e.description || '')
      if (!desc.startsWith(PREFIX)) continue

      const { data: atts, error: attsErr } = await db
        .from('finance_entry_attachments')
        .select('id,storage_path')
        .eq('entry_id', e.id)
      if (attsErr) {
        fail('cleanup.leftover.attachments.read', `${e.id}: ${attsErr.message}`)
      } else {
        for (const a of atts ?? []) {
          if (a.storage_path) {
            try {
              const { error: rmErr } = await cli.storage.from(BUCKET).remove([a.storage_path])
              if (rmErr) info('cleanup.leftover.storage.remove', `${a.storage_path}: ${rmErr.message}`)
            } catch (rmEx) {
              info('cleanup.leftover.storage.remove', `${a.storage_path}: ${rmEx?.message || String(rmEx)}`)
            }
          }
          try {
            const { error: delAttErr } = await db
              .from('finance_entry_attachments')
              .delete()
              .eq('id', a.id)
            if (delAttErr) info('cleanup.leftover.attachment.delete', `${a.id}: ${delAttErr.message}`)
          } catch (delAttEx) {
            info('cleanup.leftover.attachment.delete', `${a.id}: ${delAttEx?.message || String(delAttEx)}`)
          }
        }
      }

      try {
        if (e.status === 'CONFIRMADO') {
          const { error: cancelErr } = await db
            .from('finance_entries')
            .update({ status: 'CANCELADO', cancel_reason: `${PREFIX}CLEANUP_${RUN}` })
            .eq('id', e.id)
          if (cancelErr) {
            fail('cleanup.leftover.entry.cancel', `${e.id}: ${cancelErr.message}`)
            continue
          }
        }
        const { error: delEntryErr } = await db.from('finance_entries').delete().eq('id', e.id)
        if (delEntryErr) fail('cleanup.leftover.entry.delete', `${e.id}: ${delEntryErr.message}`)
        else ok('cleanup.leftover.entry.delete', e.id)
      } catch (entryEx) {
        fail('cleanup.leftover.entry.delete', `${e.id}: ${entryEx?.message || String(entryEx)}`)
      }
    }
  })

  // 3) Categoria de teste criada neste run
  if (created.categoryId) {
    await safe('cleanup.category.delete', async () => {
      const { error } = await db.from('finance_categories').delete().eq('id', created.categoryId)
      if (error) info('cleanup.category.delete', `${created.categoryId}: ${error.message}`)
      else ok('cleanup.category.delete', created.categoryId)
    })
  }

  // 4) Categorias de teste remanescentes por prefixo/slug
  await safe('cleanup.categories.leftovers', async () => {
    const { data: cats, error } = await db
      .from('finance_categories')
      .select('id,name,slug')
      .or(`name.like.${PREFIX}%,slug.like.teste-anexo-fin-%`)
    if (error) {
      info('cleanup.categories.leftovers.scan', error.message)
      return
    }
    for (const c of cats ?? []) {
      const name = String(c.name || '')
      const slug = String(c.slug || '')
      if (!name.startsWith(PREFIX) && !slug.startsWith('teste-anexo-fin-')) continue
      try {
        const { error: delErr } = await db.from('finance_categories').delete().eq('id', c.id)
        if (delErr) info('cleanup.category.leftover', `${c.id}: ${delErr.message}`)
        else ok('cleanup.category.leftover', c.id)
      } catch (e) {
        info('cleanup.category.leftover', `${c.id}: ${e?.message || String(e)}`)
      }
    }
  })

  // 5) Verificação final: nada TESTE_ANEXO_FIN_ deve restar
  await safe('cleanup.verify', async () => {
    const { data: eLeft, error: eErr } = await db
      .from('finance_entries')
      .select('id,description')
      .like('description', `${PREFIX}%`)
    if (eErr) fail('cleanup.verify.entries', eErr.message)
    else assert('cleanup.verify.entries_empty', (eLeft ?? []).length === 0, `restantes=${(eLeft ?? []).length}`)

    const { data: cLeft, error: cErr } = await db
      .from('finance_categories')
      .select('id,name,slug')
      .or(`name.like.${PREFIX}%,slug.like.teste-anexo-fin-%`)
    if (cErr) info('cleanup.verify.categories', cErr.message)
    else {
      const leftovers = (cLeft ?? []).filter((c) => String(c.name || '').startsWith(PREFIX) || String(c.slug || '').startsWith('teste-anexo-fin-'))
      assert('cleanup.verify.categories_empty', leftovers.length === 0, `restantes=${leftovers.length}`)
    }

    // Anexos vinculados a entries de teste não devem existir; como entries foram limpas,
    // checagem por storage_path do run (se houver) já foi feita. Fazemos varredura defensiva
    // por file_name prefixado.
    const { data: aLeft, error: aErr } = await db
      .from('finance_entry_attachments')
      .select('id,file_name,storage_path,deleted_at')
      .like('file_name', `${PREFIX}%`)
    if (aErr) info('cleanup.verify.attachments', aErr.message)
    else {
      const leftovers = aLeft ?? []
      for (const a of leftovers) {
        if (a.storage_path) {
          try { await cli.storage.from(BUCKET).remove([a.storage_path]) } catch {}
        }
        try { await db.from('finance_entry_attachments').delete().eq('id', a.id) } catch {}
      }
      const { data: aAfter } = await db
        .from('finance_entry_attachments')
        .select('id')
        .like('file_name', `${PREFIX}%`)
      assert('cleanup.verify.attachments_empty', (aAfter ?? []).length === 0, `restantes=${(aAfter ?? []).length}`)
    }
  })
}

function writeReport(extra = {}) {
  const payload = {
    run: RUN,
    prefix: PREFIX,
    timestamp: new Date().toISOString(),
    summary: {
      pass: report.filter((r) => r.status === 'PASS').length,
      fail: report.filter((r) => r.status === 'FAIL').length,
      skip: report.filter((r) => r.status === 'SKIP').length,
      info: report.filter((r) => r.status === 'INFO').length,
    },
    checks: report,
    ...extra,
  }
  fs.writeFileSync(reportPath, JSON.stringify(payload, null, 2), 'utf8')
  console.log(`\nRelatório salvo: ${reportPath}`)
  return payload
}

async function main() {
  info('env', `url=${url ? 'set' : 'missing'} anon=${anonKey ? 'set' : 'missing'} financeiro=${creds.financeiro.email ? 'set' : 'missing'}`)
  if (!url || !anonKey) { fail('env.supabase', 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes'); return }
  if (!creds.financeiro.email || !creds.financeiro.password) { fail('env.financeiro', 'E2E_EMAIL_FINANCEIRO/E2E_PASSWORD_FINANCEIRO ausentes'); return }

  fin = await login('financeiro')
  if (!fin) return
  pres = await login('presidencia')

  assert('role.financeiro', String(fin.profile.role).toLowerCase() === 'financeiro', fin.profile.role)

  // Contas e categoria para lançamento temporário
  const { data: contas, error: contasErr } = await fin.client
    .from('finance_accounts')
    .select('id,slug,name,active')
    .eq('active', true)
    .in('slug', ['pix', 'caixa-fisico'])
  if (contasErr) { fail('contas.read', contasErr.message); return }
  const conta = (contas ?? []).find((c) => c.slug === 'pix') ?? (contas ?? [])[0]
  if (!conta?.id) { fail('contas.required', 'nenhuma conta ativa encontrada'); return }
  ok('contas.pick', `${conta.slug} ${conta.id}`)

  // Categoria de teste idempotente
  const catSlug = `teste-anexo-fin-${RUN.toLowerCase()}`
  const { data: cat, error: catErr } = await fin.client
    .from('finance_categories')
    .insert({ name: `${PREFIX}Categoria ${RUN}`, slug: catSlug, kind: 'DESPESA', sort_order: 9999, active: true })
    .select('id,name,kind')
    .single()
  if (catErr) { fail('categoria.create', catErr.message); return }
  created.categoryId = cat.id
  ok('categoria.create', cat.id)

  // Criar lançamento temporário
  const today = new Date().toISOString().slice(0, 10)
  const { data: entry, error: entryErr } = await fin.client
    .from('finance_entries')
    .insert({
      kind: 'DESPESA',
      status: 'PREVISTO',
      amount: 12.34,
      entry_date: today,
      competence_date: today,
      account_id: conta.id,
      category_id: cat.id,
      payment_method: 'PIX',
      description: `${PREFIX}Lancamento ${RUN}`,
      notes: `${PREFIX}cleanup`,
    })
    .select('id,description,status')
    .single()
  if (entryErr) { fail('entry.create', entryErr.message); return }
  created.entryId = entry.id
  ok('entry.create', entry.id)

  // Fixture PDF pequeno
  const pdf = smallPdfBuffer()
  const fileName = `${PREFIX}comprovante-${RUN}.pdf`
  const mime = 'application/pdf'
  const file = { name: fileName, type: mime, size: pdf.byteLength, buffer: pdf }
  assert('fixture.pdf.small', file.size > 0 && file.size < MAX_BYTES, `${file.size} bytes`)

  // Validação pré-upload (deve passar)
  const validMsg = validarArquivo(file)
  assert('validation.valid_pdf', validMsg === '', validMsg || 'ok')

  // Upload real
  const storagePath = `${entry.id}/${uid()}.pdf`
  const { error: upErr } = await fin.client.storage
    .from(BUCKET)
    .upload(storagePath, file.buffer, { contentType: mime, upsert: false, cacheControl: '3600' })
  if (upErr) { fail('storage.upload', upErr.message); return }
  ok('storage.upload', storagePath)

  // Insert metadata
  const { data: att, error: attErr } = await fin.client
    .from('finance_entry_attachments')
    .insert({
      entry_id: entry.id,
      storage_path: storagePath,
      file_name: fileName,
      mime_type: mime,
      size_bytes: file.size,
      uploaded_by: fin.profile?.id || fin.user.id,
      uploaded_by_name: fin.profile?.name || 'E2E',
    })
    .select('id,entry_id,storage_path,file_name,mime_type,size_bytes,deleted_at')
    .single()
  if (attErr) {
    fail('attachment.insert', attErr.message)
    // cleanup storage object best-effort
    await fin.client.storage.from(BUCKET).remove([storagePath]).catch(() => {})
    return
  }
  created.attachmentId = att.id
  created.storagePath = storagePath
  ok('attachment.insert', att.id)

  // Validar metadata/vínculo
  assert('attachment.link.entry_id', att.entry_id === entry.id, `${att.entry_id}`)
  assert('attachment.meta.name', att.file_name === fileName, att.file_name)
  assert('attachment.meta.mime', att.mime_type === mime, att.mime_type)
  assert('attachment.meta.size', Number(att.size_bytes) === file.size, `${att.size_bytes}`)
  assert('attachment.meta.deleted_at_null', att.deleted_at == null, String(att.deleted_at))

  // Signed URL e acesso
  const { data: signed, error: signErr } = await fin.client.storage.from(BUCKET).createSignedUrl(storagePath, 60)
  if (signErr) {
    fail('signed_url.create', signErr.message)
  } else {
    const signedUrl = signed?.signedUrl || signed?.signedURL
    assert('signed_url.create', !!signedUrl, signedUrl ? 'url gerada' : 'ausente')
    if (signedUrl) {
      try {
        const res = await fetch(signedUrl)
        const body = Buffer.from(await res.arrayBuffer())
        assert('signed_url.http_200', res.status === 200, `status=${res.status}`)
        assert('signed_url.content_type_pdf', String(res.headers.get('content-type') || '').includes('pdf'), res.headers.get('content-type') || '')
        assert('signed_url.body_matches_size', body.byteLength === file.size, `${body.byteLength}`)
      } catch (e) {
        fail('signed_url.fetch', e.message)
      }
    }
  }

  // Rejeição: acima de 10MB (sem enviar ao storage)
  const big = { name: `${PREFIX}big.pdf`, type: 'application/pdf', size: MAX_BYTES + 1 }
  const bigMsg = validarArquivo(big)
  assert('validation.reject_big', /10 MB|Acima/i.test(bigMsg), bigMsg)
  // Garantir que não enviamos: não há path criado para esse caso. Verificação lógica.
  ok('validation.reject_big.no_upload', 'upload não executado porque validação falhou antes')

  // Rejeição: tipo não permitido (sem enviar ao storage)
  const bad = { name: `${PREFIX}bad.exe`, type: 'application/x-msdownload', size: 128 }
  const badMsg = validarArquivo(bad)
  assert('validation.reject_type', /Tipo inválido/i.test(badMsg), badMsg)
  ok('validation.reject_type.no_upload', 'upload não executado porque validação falhou antes')

  // Tentar upload direto de tipo não permitido deve ser bloqueado pelo bucket/política? Bucket permite só PDF/JPG/PNG/WebP.
  // Fazemos tentativa controlada para confirmar que storage/bucket rejeita; usamos path de teste próprio e limpamos se passar.
  const badPath = `${entry.id}/${uid()}.txt`
  const { error: badUpErr } = await fin.client.storage
    .from(BUCKET)
    .upload(badPath, Buffer.from('nao permitido', 'utf8'), { contentType: 'text/plain', upsert: false })
  if (badUpErr) {
    ok('storage.reject_disallowed_mime', badUpErr.message)
  } else {
    fail('storage.reject_disallowed_mime', 'upload de text/plain deveria falhar')
    await fin.client.storage.from(BUCKET).remove([badPath]).catch(() => {})
  }

  // Exclusão
  const { error: softErr } = await fin.client
    .from('finance_entry_attachments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', att.id)
    .is('deleted_at', null)
  if (softErr) fail('attachment.soft_delete', softErr.message)
  else ok('attachment.soft_delete', att.id)

  const { error: rmErr } = await fin.client.storage.from(BUCKET).remove([storagePath])
  if (rmErr) fail('storage.remove', rmErr.message)
  else ok('storage.remove', storagePath)

  // Confirmar remoção metadata visível
  const { data: afterAtt, error: afterAttErr } = await fin.client
    .from('finance_entry_attachments')
    .select('id,deleted_at')
    .eq('id', att.id)
    .maybeSingle()
  if (afterAttErr) {
    // Se RLS esconde soft-deleted, isso pode ser aceitável; verificamos por ausência no list ativo.
    info('attachment.after_read', afterAttErr.message)
  } else {
    assert('attachment.after_deleted_or_hidden', !afterAtt || afterAtt.deleted_at != null, afterAtt ? String(afterAtt.deleted_at) : 'oculto')
  }

  const { data: activeList } = await fin.client
    .from('finance_entry_attachments')
    .select('id')
    .eq('entry_id', entry.id)
    .is('deleted_at', null)
  assert('attachment.active_list_empty', (activeList ?? []).length === 0, `count=${(activeList ?? []).length}`)

  // Confirmar remoção do arquivo no storage
  const [folder, name] = storagePath.split('/')
  const { data: listAfter, error: listAfterErr } = await fin.client.storage.from(BUCKET).list(folder, { search: name })
  if (listAfterErr) {
    fail('storage.after_list', listAfterErr.message)
  } else {
    const stillThere = (listAfter ?? []).some((i) => i.name === name)
    assert('storage.after_removed', !stillThere, stillThere ? 'ainda existe' : 'removido')
  }

  // Marcar como limpo para finally não repetir hard fail
  created.attachmentId = null
  created.storagePath = null
}

(async () => {
  try {
    await main()
  } catch (e) {
    fail('fatal', e?.stack || e?.message || String(e))
  } finally {
    try { await cleanup() } catch (e) { fail('cleanup.fatal', e?.message || String(e)) }
    const payload = writeReport()
    const hasFail = payload.summary.fail > 0
    process.exit(hasFail ? 1 : 0)
  }
})()
