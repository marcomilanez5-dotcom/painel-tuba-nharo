import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'

/* ------------------------------------------------------------------ */
/* Confirmação in-app (substitui window.confirm)                       */
/*                                                                    */
/* O confirm() nativo do navegador é bloqueado silenciosamente em      */
/* iframes/webviews sem "allow-modals" (retorna false sem abrir nada), */
/* o que fazia botões destrutivos "não responderem". Esta modal       */
/* garante confirmação visível em qualquer ambiente.                   */
/* ------------------------------------------------------------------ */

const ConfirmContext = createContext(null)

export function ConfirmProvider({ children }) {
  const [pedido, setPedido] = useState(null)
  const [texto, setTexto] = useState('')
  const resolverRef = useRef(null)
  const confirmarBtnRef = useRef(null)
  const campoRef = useRef(null)

  const fechar = useCallback((resultado) => {
    if (resolverRef.current) {
      resolverRef.current(resultado)
      resolverRef.current = null
    }
    setPedido(null)
    setTexto('')
  }, [])

  const confirmar = useCallback((opcoes = {}) => {
    const opts = typeof opcoes === 'string' ? { mensagem: opcoes } : (opcoes || {})
    return new Promise((resolve) => {
      // Só um diálogo por vez: um pedido novo cancela o anterior.
      if (resolverRef.current) resolverRef.current(false)
      resolverRef.current = resolve
      setTexto('')
      setPedido({
        titulo: opts.titulo || 'Confirmar ação',
        mensagem: opts.mensagem || '',
        detalhe: opts.detalhe || '',
        textoConfirmar: opts.textoConfirmar || 'Confirmar',
        textoCancelar: opts.textoCancelar || 'Cancelar',
        perigo: opts.perigo !== false,
        campoTexto: opts.campoTexto || null,
      })
    })
  }, [])

  useEffect(() => {
    if (!pedido) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (e.key === 'Escape') fechar(false)
    }
    window.addEventListener('keydown', onKey)
    if (pedido.campoTexto) campoRef.current?.focus()
    else confirmarBtnRef.current?.focus()
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [pedido, fechar])

  return (
    <ConfirmContext.Provider value={{ confirmar }}>
      {children}
      {pedido && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-ink-2/90 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-titulo"
        >
          <div className="panel relative w-full max-w-md p-5">
            <button
              type="button"
              onClick={() => fechar(false)}
              aria-label="Fechar"
              className="press absolute right-3 top-3 grid size-8 place-items-center text-muted hover:text-bone"
            >
              <X size={18} />
            </button>
            <div className="flex items-start gap-3">
              <span className={`grid size-10 shrink-0 place-items-center border ${pedido.perigo ? 'border-danger/40 bg-danger/10 text-danger' : 'border-brand/40 bg-brand/10 text-brand'}`}>
                <AlertTriangle size={19} strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1 pr-8">
                <h2 id="confirm-dialog-titulo" className="text-[16px] font-bold leading-snug">{pedido.titulo}</h2>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{pedido.mensagem}</p>
                {pedido.detalhe && <p className="mt-1 text-[11.5px] leading-relaxed text-muted/80">{pedido.detalhe}</p>}
              </div>
            </div>
            {pedido.campoTexto && (
              <div className="mt-4">
                <label
                  htmlFor="confirm-dialog-texto"
                  className="block text-[11px] font-semibold text-muted"
                >
                  {pedido.campoTexto.rotulo || 'Informe um motivo'}
                  {pedido.campoTexto.obrigatorio !== false && (
                    <span className="ml-1 text-danger">*</span>
                  )}
                </label>
                <input
                  ref={campoRef}
                  id="confirm-dialog-texto"
                  type="text"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && texto.trim() && pedido.campoTexto.obrigatorio !== false) {
                      fechar(texto.trim())
                    }
                  }}
                  placeholder={pedido.campoTexto.placeholder || ''}
                  className="field mt-1.5 py-2 text-[12.5px]"
                />
                {pedido.campoTexto.obrigatorio !== false && !texto.trim() && (
                  <p className="mt-1 text-[10.5px] text-muted/80">
                    Preencha o campo para continuar.
                  </p>
                )}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => fechar(false)}
                className="press border border-line px-4 py-2 text-[12px] font-semibold text-muted hover:text-bone"
              >
                {pedido.textoCancelar}
              </button>
              <button
                ref={confirmarBtnRef}
                type="button"
                disabled={!!pedido.campoTexto && pedido.campoTexto.obrigatorio !== false && !texto.trim()}
                onClick={() => fechar(pedido.campoTexto ? texto.trim() : true)}
                className={`press px-4 py-2 text-[12px] font-bold disabled:cursor-not-allowed disabled:opacity-45 ${
                  pedido.perigo
                    ? 'border border-danger/60 bg-danger/15 text-[#ff8b96] hover:bg-danger/25'
                    : 'cut bg-brand text-ink hover:bg-[#4cc1ff]'
                }`}
              >
                {pedido.textoConfirmar}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm precisa estar dentro de ConfirmProvider')
  return ctx.confirmar
}
