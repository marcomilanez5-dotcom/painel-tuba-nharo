const MAP = {
  PREVISTO: {
    label: 'Previsto',
    className: 'border-gold/35 bg-gold/10 text-gold',
  },
  CONFIRMADO: {
    label: 'Confirmado',
    className: 'border-brand/35 bg-brand/10 text-brand',
  },
  CANCELADO: {
    label: 'Cancelado',
    className: 'border-danger/35 bg-danger/10 text-[#ff8b96]',
  },
}

export default function StatusBadge({ status, className = '' }) {
  const key = String(status || '').toUpperCase()
  const cfg = MAP[key] || {
    label: status || '—',
    className: 'border-line bg-white/[0.03] text-muted',
  }
  return (
    <span
      className={`inline-flex items-center border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] ${cfg.className} ${className}`}
    >
      {cfg.label}
    </span>
  )
}
