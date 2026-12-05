#!/usr/bin/env node
/**
 * Sincroniza o log de aprendizados para o cofre Obsidian (HP 2000 / Tailscale).
 * Tenta Z:\ e UNC \\100.109.159.106\cerebro; mantém fallback local.
 */
import fs from 'node:fs'
import path from 'node:path'

const src = path.resolve(process.cwd(), 'docs/seguranca/APRENDIZADOS_SISTEMA.md')
const targets = [
  'Z:/seguranca/APRENDIZADOS_SISTEMA.md',
  '//100.109.159.106/cerebro/seguranca/APRENDIZADOS_SISTEMA.md',
]

if (!fs.existsSync(src)) {
  console.error('[obsidian-sync] Fonte local não encontrada:', src)
  process.exit(1)
}

const content = fs.readFileSync(src, 'utf8')
let ok = 0
for (const t of targets) {
  try {
    fs.mkdirSync(path.dirname(t), { recursive: true })
    fs.writeFileSync(t, content, 'utf8')
    console.log('[obsidian-sync] OK:', t)
    ok++
  } catch (e) {
    console.warn('[obsidian-sync] FALHA:', t, '-', e.message)
  }
}

if (ok === 0) {
  console.error('[obsidian-sync] Nenhum destino remoto disponível. Fallback local preservado:', src)
  process.exit(2)
}
console.log(`[obsidian-sync] Sincronizado em ${ok} destino(s). Fallback local: ${src}`)
