import { useEffect, useRef, useState } from 'react'

/** Números sobem uma vez ao entrar na tela e deslizam entre atualizações. */
export function useContagem(valor, ativo = true, duracao = 900) {
  const anterior = useRef(0)
  const [exibido, setExibido] = useState(ativo ? 0 : valor)

  useEffect(() => {
    if (!ativo) {
      setExibido(valor)
      anterior.current = valor
      return
    }

    const reduzido =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reduzido) {
      setExibido(valor)
      anterior.current = valor
      return
    }

    const de = anterior.current
    const inicio = performance.now()
    let raf = 0

    const passo = (agora) => {
      const progresso = Math.min(1, (agora - inicio) / duracao)
      const suave = 1 - Math.pow(1 - progresso, 3)
      setExibido(de + (valor - de) * suave)
      if (progresso < 1) {
        raf = requestAnimationFrame(passo)
      } else {
        anterior.current = valor
      }
    }

    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [valor, ativo, duracao])

  return exibido
}
