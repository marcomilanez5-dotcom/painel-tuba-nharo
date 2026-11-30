import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { CheckCircle2, AlertTriangle, X } from 'lucide-react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const timer = useRef(null)

  const push = useCallback((mensagem, tom = 'ok') => {
    if (timer.current) clearTimeout(timer.current)
    setToast({ mensagem, tom, id: Date.now() })
    timer.current = setTimeout(() => setToast(null), 2800)
  }, [])

  const fechar = () => {
    if (timer.current) clearTimeout(timer.current)
    setToast(null)
  }

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-[95] flex justify-center sm:inset-x-auto sm:bottom-6 sm:right-6 sm:justify-end"
      >
        {toast && (
          <div
            key={toast.id}
            className={`anim-toast pointer-events-auto flex w-full max-w-sm items-center gap-3 border px-4 py-3 shadow-[0_18px_40px_-18px_rgba(0,0,0,.9)] ${
              toast.tom === 'erro'
                ? 'border-danger/50 bg-[#1c0f18]'
                : 'border-brand/40 bg-[#0a1a2a]'
            }`}
          >
            {toast.tom === 'erro' ? (
              <AlertTriangle size={18} className="shrink-0 text-danger" />
            ) : (
              <CheckCircle2 size={18} className="shrink-0 text-brand" />
            )}
            <p className="flex-1 text-[13px] leading-snug text-bone">{toast.mensagem}</p>
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar aviso"
              className="press -mr-1 grid size-7 place-items-center text-muted hover:text-bone"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast precisa estar dentro de ToastProvider')
  return ctx
}
