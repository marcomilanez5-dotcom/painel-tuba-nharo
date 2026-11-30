import fs from 'node:fs'
import path from 'node:path'

const base = process.cwd()
const files = [
  'supabase/migrations/20261127_01_financeiro_core.sql',
  'supabase/migrations/20261127_02_financeiro_views.sql',
  'supabase/migrations/20261127_03_financeiro_sales.sql',
  'supabase/migrations/20261127_04_financeiro_storage.sql',
]

const results = []
const rec = (file, name, ok, detail = '') => {
  results.push({ file, name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} [${file}] ${name}${detail ? ` — ${detail}` : ''}`)
}

for (const rel of files) {
  const full = path.join(base, rel)
  if (!fs.existsSync(full)) {
    rec(rel, 'arquivo existe', false, 'não encontrado')
    continue
  }
  const sql = fs.readFileSync(full, 'utf8')
  rec(rel, 'arquivo existe', true)

  // Dollar-quote balance
  const dollars = sql.match(/\$[a-zA-Z_]*\$/g) || []
  rec(rel, 'dollar-quotes balanceados', dollars.length % 2 === 0, `${dollars.length} delimitadores`)

  // Idempotência de DDL
  rec(rel, 'create table sempre com IF NOT EXISTS', !/create\s+table\s+(?!if\s+not\s+exists)/i.test(sql))
  rec(rel, 'create index sempre com IF NOT EXISTS', !/create\s+(?:unique\s+)?index\s+(?!if\s+not\s+exists)/i.test(sql))
  rec(rel, 'create function/view com OR REPLACE', !/create\s+(?!or\s+replace)(?:function|view)\s+/i.test(sql))

  // Policies idempotentes
  const policyNames = [...sql.matchAll(/create\s+policy\s+"([^"]+)"/gi)].map((m) => m[1])
  const missingPolicyDrops = policyNames.filter((n) => !sql.includes(`drop policy if exists "${n}"`))
  rec(rel, 'policies têm DROP IF EXISTS correspondente', missingPolicyDrops.length === 0, missingPolicyDrops.join(', '))

  // Triggers idempotentes
  const triggerNames = [...sql.matchAll(/create\s+trigger\s+([a-zA-Z0-9_]+)/gi)].map((m) => m[1])
  const missingTriggerDrops = triggerNames.filter((n) => !sql.includes(`drop trigger if exists ${n}`))
  rec(rel, 'triggers têm DROP IF EXISTS correspondente', missingTriggerDrops.length === 0, missingTriggerDrops.join(', '))

  // Security definer sempre com search_path
  const fnBlocks = [...sql.matchAll(/create\s+or\s+replace\s+function[\s\S]*?\$\$[\s\S]*?\$\$\s*;/gi)].map((m) => m[0])
  const badDefiner = fnBlocks.filter((b) => /security\s+definer/i.test(b) && !/set\s+search_path/i.test(b))
  rec(rel, 'security definer com SET search_path', badDefiner.length === 0, `${badDefiner.length} função(ões) sem search_path`)

  // Proibições
  rec(rel, 'sem service_role', !/service_role/i.test(sql))
  rec(rel, 'sem DROP TABLE/TRUNCATE/DELETE de dados', !/(drop\s+table|truncate\s+|delete\s+from\s+public\.)/i.test(sql))
  const policyBlocks = [...sql.matchAll(/create\s+policy[\s\S]*?;/gi)].map((m) => m[0])
  const badPolicyTargets = policyBlocks.filter((b) => /\bto\s+(anon|public)\b/i.test(b))
  rec(rel, 'sem policy para anon/public', badPolicyTargets.length === 0, `${badPolicyTargets.length} policy(ies)`)
  rec(rel, 'notify pgrst presente', /notify\s+pgrst\s*,\s*'reload schema'/i.test(sql))
}

// Checks agregados do core
const core = fs.readFileSync(path.join(base, files[0]), 'utf8')
const tables = [...core.matchAll(/create\s+table\s+if\s+not\s+exists\s+public\.(finance_[a-z_]+)/gi)].map((m) => m[1])
const expected = [
  'finance_categories',
  'finance_accounts',
  'finance_events',
  'finance_entries',
  'finance_entry_attachments',
  'finance_closings',
  'finance_audit_log',
]
rec(files[0], 'todas as 7 tabelas da Fase 1', expected.every((t) => tables.includes(t)), tables.join(', '))

for (const t of expected) {
  rec(files[0], `RLS habilitada em ${t}`, core.includes(`alter table public.${t} enable row level security`))
  rec(files[0], `policy em ${t}`, new RegExp(`on\\s+public\\.${t}\\s+for\\s+`).test(core))
}

rec(files[0], 'finance_entries.sale_id UNIQUE', /sale_id\s+uuid\s+unique/i.test(core))
rec(files[0], 'profiles.role inclui financeiro', /financeiro/.test(core) && /v_needed/.test(core))
rec(files[0], 'seed de contas idempotente', /on\s+conflict\s*\(slug\)\s+do\s+nothing/i.test(core))
rec(files[0], 'auditoria só leitura (sem policy de escrita)', !/finance_audit_log\s+for\s+(insert|update|delete)/i.test(core))
rec(files[0], 'bloqueio de período fechado', /status\s*=\s*'FECHADO'/i.test(core))
rec(files[0], 'reabertura exige presidência', /is_presidencia\(\)/i.test(core))

const sales = fs.readFileSync(path.join(base, files[2]), 'utf8')
rec(files[2], 'trigger AFTER INSERT em sales', /after\s+insert\s+on\s+public\.sales/i.test(sales))
rec(files[2], 'idempotência por sale_id', /on\s+conflict\s*\(sale_id\)\s+do\s+nothing/i.test(sales))
rec(files[2], 'falha do financeiro não derruba venda', /exception\s+when\s+others/i.test(sales) && /raise\s+warning/i.test(sales))

const views = fs.readFileSync(path.join(base, files[1]), 'utf8')
const viewNames = [...views.matchAll(/create\s+or\s+replace\s+view\s+public\.([a-z_]+)/gi)].map((m) => m[1])
rec(files[1], '5 views de relatório', viewNames.length === 5, viewNames.join(', '))
const viewsWithoutInvoker = viewNames.filter((name) => {
  const block = views.match(new RegExp(`create\\s+or\\s+replace\\s+view\\s+public\\.${name}[\\s\\S]*?;`, 'i'))?.[0] || ''
  return !/security_invoker\s*=\s*true/i.test(block)
})
rec(files[1], 'views com security_invoker', viewsWithoutInvoker.length === 0, viewsWithoutInvoker.join(', '))

const storage = fs.readFileSync(path.join(base, files[3]), 'utf8')
rec(files[3], 'bucket privado finance-receipts', /'finance-receipts'/.test(storage) && /false/.test(storage))
rec(files[3], 'limite 10 MB', /10485760/.test(storage))
rec(files[3], 'tipos PDF/JPG/PNG/WebP', ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].every((m) => storage.includes(m)))
rec(files[3], 'policies de storage condicionadas a is_financeiro', /is_financeiro\(\)/.test(storage))
rec(files[3], 'guardas to_regclass para storage', /to_regclass\('storage\.objects'\)/.test(storage))

const failed = results.filter((r) => !r.ok)
console.log(`\nSUMMARY PASS=${results.length - failed.length} FAIL=${failed.length}`)
if (failed.length) {
  console.log('\nFALHAS:')
  for (const f of failed) console.log(`- [${f.file}] ${f.name}${f.detail ? `: ${f.detail}` : ''}`)
  process.exitCode = 1
}
