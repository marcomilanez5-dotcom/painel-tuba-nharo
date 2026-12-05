#!/usr/bin/env node
/**
 * Notificação de alerta crítico via Telegram (AAAMCTN / Guardião-Consertador).
 *
 * Lê credenciais de:
 *   - process.env.TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID
 *   - .env local (fallback, sem sobrescrever env já definido)
 *
 * Uso:
 *   node scripts/notify-telegram.mjs "mensagem"
 *   echo "mensagem" | node scripts/notify-telegram.mjs
 *
 * Nunca imprime tokens/segredos.
 */

import fs from 'node:fs'
import path from 'node:path'

function loadDotEnvFallback() {
  try {
    const envPath = path.resolve(process.cwd(), '.env')
    if (!fs.existsSync(envPath)) return
    const raw = fs.readFileSync(envPath, 'utf8')
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (!m) continue
      const key = m[1]
      let val = m[2] ?? ''
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      if (!process.env[key]) process.env[key] = val
    }
  } catch {
    // fallback silencioso: notificação não deve quebrar fluxo principal
  }
}

async function readStdin() {
  if (process.stdin.isTTY) return ''
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8').trim()
}

async function main() {
  loadDotEnvFallback()

  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim()
  const chatId = String(process.env.TELEGRAM_CHAT_ID || '').trim()
  const argMsg = process.argv.slice(2).join(' ').trim()
  const msg = argMsg || (await readStdin())

  if (!msg) {
    console.error('[telegram] Mensagem vazia. Nada enviado.')
    process.exit(2)
  }

  if (!token || !chatId) {
    console.error('[telegram] Credenciais ausentes (TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID). Alerta não enviado.')
    console.error('[telegram] Mensagem (local):', msg)
    process.exit(3)
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: msg,
      disable_web_page_preview: true,
    }),
  })

  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body?.ok) {
    console.error('[telegram] Falha ao enviar alerta.', { status: res.status, ok: body?.ok })
    process.exit(1)
  }

  console.log('[telegram] Alerta enviado com sucesso.')
}

main().catch((err) => {
  console.error('[telegram] Erro inesperado:', err?.message || err)
  process.exit(1)
})
