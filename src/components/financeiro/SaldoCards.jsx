import { Wallet, Landmark, QrCode, CreditCard, PiggyBank } from 'lucide-react'
import { brl } from '../../lib/format'

const ICONS = {
  CAIXA: Wallet,
  BANCO: Landmark,
  PIX: QrCode,
  CARTAO: CreditCard,
  RESERVA: PiggyBank,
}

function Card({ title, value, detail, tone = 'brand', Icon = Wallet }) {
  const tones = {
    brand: 'text-brand border-brand/25 bg-brand/8',
    gold: 'text-gold border-gold/25 bg-gold/8',
    bone: 'text-bone border-line bg-white/[0.03]',
    danger: 'text-[#ff8b96] border-danger/30 bg-danger/8',
  }
  const t = tones[tone] || tones.brand
  return (
    <article className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-medium text-muted">{title}</p>
        <span className={`grid size-8 shrink-0 place-items-center border ${t}`}>
          <Icon size={15} strokeWidth={1.8} />
        </span>
      </div>
      <p className={`mt-3 text-[26px] font-extrabold leading-none tracking-tight tnum ${tone === 'gold' ? 'text-gold' : tone === 'danger' ? 'text-[#ff8b96]' : 'text-bone'}`}>
        {brl(value)}
      </p>
      {detail && <p className="mt-2 text-[11px] leading-snug text-muted">{detail}</p>}
    </article>
  )
}

export default function SaldoCards({ saldos = [], resumoMes }) {
  const saldoGeral = saldos.reduce((s, c) => s + Number(c.balance || 0), 0)
  const contasAtivas = saldos.filter((c) => c.active !== false)

  return (
    <div className="space-y-4">
      <section aria-label="Indicadores financeiros" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          title="Saldo geral"
          value={saldoGeral}
          detail="Soma dos saldos confirmados em todas as contas"
          tone="brand"
          Icon={Wallet}
        />
        <Card
          title="Receitas confirmadas (mês)"
          value={resumoMes?.receitas ?? 0}
          detail="Entradas confirmadas no mês atual"
          tone="bone"
          Icon={QrCode}
        />
        <Card
          title="Despesas confirmadas (mês)"
          value={resumoMes?.despesas ?? 0}
          detail="Saídas confirmadas no mês atual"
          tone="danger"
          Icon={CreditCard}
        />
        <Card
          title="Resultado do mês"
          value={resumoMes?.resultado ?? 0}
          detail="Receitas menos despesas confirmadas"
          tone="gold"
          Icon={Landmark}
        />
      </section>

      <section className="panel p-4 sm:p-5" aria-label="Saldo por conta">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-bold">Saldo por conta</p>
            <p className="mt-0.5 text-[11px] text-muted">Movimentação confirmada; transferências movem saldo sem afetar resultado.</p>
          </div>
          <span className="text-[11px] text-muted">{contasAtivas.length} conta(s)</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {contasAtivas.map((c) => {
            const Icon = ICONS[c.kind] || Wallet
            return (
              <div key={c.account_id} className="flex items-center justify-between gap-3 border border-line/70 bg-ink/25 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center border border-brand/20 bg-brand/8 text-brand">
                    <Icon size={14} strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-bone">{c.name}</p>
                    <p className="text-[10.5px] text-muted">{c.kind}</p>
                  </div>
                </div>
                <p className={`shrink-0 text-[13px] font-bold tnum ${Number(c.balance) < 0 ? 'text-[#ff8b96]' : 'text-gold'}`}>
                  {brl(c.balance)}
                </p>
              </div>
            )
          })}
          {!contasAtivas.length && (
            <p className="text-[12px] text-muted">Nenhuma conta encontrada.</p>
          )}
        </div>
      </section>
    </div>
  )
}
