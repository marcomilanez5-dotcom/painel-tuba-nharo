export default function Brasao({ size = 44, className = '', brilho = true, fluido = false }) {
  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center rounded-full ${
        brilho ? 'shadow-[0_0_0_1px_rgba(56,182,255,.28),0_10px_28px_-10px_rgba(56,182,255,.45)]' : ''
      } ${fluido ? 'size-full' : ''} ${className}`}
      style={fluido ? undefined : { width: size, height: size }}
    >
      <img
        src="/brasao.jpg"
        alt="Brasão da A.A.A.M.C. Medicina Cacique Tubá-Nharô"
        width={size}
        height={size}
        className="size-full rounded-full object-cover"
        style={{ filter: 'saturate(1.05) contrast(1.04)' }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-brand/30"
      />
    </span>
  )
}
