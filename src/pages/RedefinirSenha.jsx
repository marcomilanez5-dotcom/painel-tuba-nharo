import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Lock, AlertCircle, CheckCircle2, Eye, EyeOff, ArrowLeft } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { friendlyAuthError } from '../lib/errors'

export default function RedefinirSenha() {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [hasSession, setHasSession] = useState(false)
  const [msg, setMsg] = useState({ type: '', text: '' })

  useEffect(() => {
    let active = true

    const check = async () => {
      try {
        const { data } = await supabase.auth.getSession()
        if (!active) return
        setHasSession(!!data?.session)
      } catch {
        if (!active) return
        setHasSession(false)
      } finally {
        if (active) setChecking(false)
      }
    }

    check()

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setHasSession(!!session)
      setChecking(false)
    })

    return () => {
      active = false
      sub?.subscription?.unsubscribe?.()
    }
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMsg({ type: '', text: '' })

    if (password.length < 6) {
      setMsg({ type: 'erro', text: 'A nova senha deve ter pelo menos 6 caracteres.' })
      return
    }
    if (password !== confirm) {
      setMsg({ type: 'erro', text: 'As senhas não coincidem.' })
      return
    }

    setLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setMsg({ type: 'sucesso', text: 'Senha redefinida com sucesso! Redirecionando para o login...' })
      setPassword('')
      setConfirm('')
      // Encerra sessão de recuperação para forçar login limpo com a nova senha.
      try { await supabase.auth.signOut() } catch {}
      setTimeout(() => navigate('/login', { replace: true }), 1800)
    } catch (err) {
      const amigavel = friendlyAuthError(err, 'Não foi possível redefinir a senha. O link pode ter expirado.')
      setMsg({ type: 'erro', text: amigavel.message })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#060d17] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full border border-[#38b6ff]/35 bg-[#0c1b2e] p-1">
            <img src="/brasao.jpg" alt="Cacique Tubá-Nharô" className="h-full w-full rounded-full object-contain" />
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#38b6ff]">AAAMCTN</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight">Redefinir Senha</h1>
          <p className="mt-2 text-sm text-gray-400">Crie uma nova senha para acessar o painel.</p>
        </div>

        <div className="bg-[#0c1b2e] border border-[#16324a] rounded-lg p-8">
          {msg.text && (
            <div className={`mb-4 flex items-start gap-2 rounded-lg border p-3 text-xs ${
              msg.type === 'sucesso'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-400'
            }`}>
              {msg.type === 'sucesso' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{msg.text}</span>
            </div>
          )}

          {checking ? (
            <p className="text-sm text-gray-400 text-center py-4">Validando link de recuperação...</p>
          ) : !hasSession ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-red-500/30 bg-red-500/10">
                <AlertCircle className="h-6 w-6 text-red-400" />
              </div>
              <p className="text-sm text-gray-300">Link inválido, expirado ou sessão de recuperação não encontrada.</p>
              <p className="text-xs text-gray-400">Solicite um novo link na tela de login.</p>
              <Link to="/login" className="inline-flex items-center gap-2 rounded-xl bg-[#38b6ff] px-4 py-2.5 text-sm font-bold text-black transition hover:bg-[#63d2ff]">
                <ArrowLeft className="h-4 w-4" /> Voltar para o login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">Nova senha</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite a nova senha"
                    className="w-full bg-[#060d17] border border-white/10 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38b6ff] focus:ring-1 focus:ring-[#38b6ff] transition"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-3 text-gray-400 hover:text-white transition"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">Confirmar senha</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repita a nova senha"
                    className="w-full bg-[#060d17] border border-white/10 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38b6ff] focus:ring-1 focus:ring-[#38b6ff] transition"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="absolute right-3 top-3 text-gray-400 hover:text-white transition"
                    aria-label={showConfirm ? 'Ocultar confirmação' : 'Mostrar confirmação'}
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 bg-[#38b6ff] hover:bg-[#63d2ff] text-black font-bold py-3 rounded-xl transition disabled:opacity-50 text-sm"
              >
                {loading ? 'Salvando...' : 'Redefinir senha'}
              </button>

              <div className="pt-1 text-center">
                <Link to="/login" className="text-xs text-[#38b6ff] hover:text-[#63d2ff] transition font-medium inline-flex items-center gap-1">
                  <ArrowLeft className="h-3.5 w-3.5" /> Voltar para o login
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}