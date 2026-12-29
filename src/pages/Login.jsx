import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { destinoPorPerfil } from '../lib/rotas'
import { supabase } from '../lib/supabase'
import { friendlyAuthError, friendlyError } from '../lib/errors'
import { Lock, Mail, AlertCircle, Eye, EyeOff, X, CheckCircle2 } from 'lucide-react'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [recModal, setRecModal] = useState(false)
  const [recEmail, setRecEmail] = useState('')
  const [recLoading, setRecLoading] = useState(false)
  const [recMsg, setRecMsg] = useState({ type: '', text: '' })
  const { login } = useAuth()
  const navigate = useNavigate()

  const abrirRecuperacao = () => {
    setRecEmail(email.trim())
    setRecMsg({ type: '', text: '' })
    setRecModal(true)
  }

  const fecharRecuperacao = () => {
    if (recLoading) return
    setRecModal(false)
    setRecMsg({ type: '', text: '' })
  }

  const enviarRecuperacao = async (e) => {
    e.preventDefault()
    const alvo = String(recEmail || '').trim()
    if (!alvo) {
      setRecMsg({ type: 'erro', text: 'Informe o e-mail cadastrado.' })
      return
    }
    setRecLoading(true)
    setRecMsg({ type: '', text: '' })
    try {
      const { error: recError } = await supabase.auth.resetPasswordForEmail(alvo, {
        redirectTo: `${window.location.origin}/redefinir-senha`,
      })
      if (recError) throw recError
      setRecMsg({
        type: 'sucesso',
        text: 'Se o e-mail estiver cadastrado, você receberá um link de recuperação em instantes.',
      })
    } catch (err) {
      const amigavel = friendlyAuthError(err, 'Não foi possível enviar o link de recuperação.')
      setRecMsg({ type: 'erro', text: amigavel.message })
    } finally {
      setRecLoading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (typeof login !== 'function') {
      console.error('Erro detalhado:', new Error('login is not a function'))
      setError('Serviço de autenticação indisponível. Recarregue a página.')
      return
    }

    setLoading(true)
    try {
      const result = await login(email.trim(), password)
      const profile = result?.profile || { role: result?.role }
      navigate(destinoPorPerfil(profile), { replace: true })
    } catch (err) {
      const amigavel = friendlyError(err, { fallback: 'Erro ao conectar. Verifique seus dados.' })
      setError(amigavel.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="relative min-h-[100dvh] text-white flex items-center justify-center p-4 bg-cover bg-[position:62%_center] md:bg-center"
      style={{ backgroundImage: "url('/aaamctn-login-banner.png')" }}
    >
      <div className="absolute inset-0 bg-gradient-to-b from-[#060d17]/55 via-[#060d17]/65 to-[#060d17]/82 md:bg-gradient-to-r md:from-[#060d17]/82 md:via-[#060d17]/58 md:to-[#060d17]/72" />
      <div className="relative z-10 w-full max-w-4xl">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          {/* Lado Esquerdo: Identidade da Atlética */}
          <div className="flex flex-col items-center md:items-start text-center md:text-left space-y-4">
            <div className="w-36 h-36 md:w-48 md:h-48 flex items-center justify-center">
              <img src="/brasao-login.png" alt="Brasão AAAMCTN" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-4xl md:text-5xl font-black tracking-widest text-white mt-1">AAAMCTN</h1>
              <p className="mt-4 max-w-[22rem] text-[14px] leading-[1.75] tracking-[0.015em] text-slate-100/85 sm:text-[17px] sm:leading-[1.7]">
                Onde a medicina vira paixão, amizade e competição.
              </p>
            </div>
          </div>

          {/* Lado Direito: Formulário de Login */}
          <div className="bg-[#0c1b2e] border border-[#16324a] rounded-lg p-8 relative shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold text-white">Entrar no painel</h2>
                <p className="text-xs text-gray-400 mt-1">Acesso exclusivo da diretoria e atleticanos</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[#38b6ff]/10 border border-[#38b6ff]/25 flex items-center justify-center text-[#38b6ff]">
                <Lock className="w-5 h-5" />
              </div>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-red-400 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">E-mail</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@atletica.com"
                    className="w-full bg-[#060d17] border border-white/10 rounded-xl px-10 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38b6ff] focus:ring-1 focus:ring-[#38b6ff] transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1">Senha</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Sua senha"
                    className="w-full bg-[#060d17] border border-white/10 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#38b6ff] focus:ring-1 focus:ring-[#38b6ff] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3 text-gray-400 hover:text-white transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={abrirRecuperacao}
                    className="text-xs text-[#38b6ff] hover:text-[#63d2ff] transition font-medium"
                  >
                    Esqueceu a senha?
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 bg-[#38b6ff] hover:bg-[#63d2ff] text-black font-bold py-3 rounded-xl transition disabled:opacity-50 text-sm"
              >
                {loading ? 'Entrando...' : 'Entrar'}
              </button>
            </form>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-gray-400">
          <Link
            to="/termos"
            className="underline-offset-2 transition hover:text-[#38b6ff] hover:underline"
          >
            Termos de Uso e Privacidade (LGPD)
          </Link>
        </p>
      </div>

      {recModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060d17]/90 p-4" role="dialog" aria-modal="true" aria-label="Recuperar acesso">
          <div className="w-full max-w-md rounded-lg border border-[#16324a] bg-[#0c1b2e] p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#38b6ff]">Acesso</p>
                <h2 className="mt-1 text-xl font-bold text-white">Recuperar Acesso</h2>
                <p className="mt-1 text-xs text-gray-400">Informe seu e-mail cadastrado para receber o link de redefinição.</p>
              </div>
              <button
                type="button"
                onClick={fecharRecuperacao}
                className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
                aria-label="Fechar"
                disabled={recLoading}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {recMsg.text && (
              <div className={`mt-4 flex items-start gap-2 rounded-lg border p-3 text-xs ${
                recMsg.type === 'sucesso'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/30 bg-red-500/10 text-red-400'
              }`}>
                {recMsg.type === 'sucesso' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>{recMsg.text}</span>
              </div>
            )}

            <form onSubmit={enviarRecuperacao} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">E-mail cadastrado</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3.5 h-4 w-4 text-gray-400" />
                  <input
                    type="email"
                    required
                    value={recEmail}
                    onChange={(e) => setRecEmail(e.target.value)}
                    placeholder="voce@atletica.com"
                    className="w-full rounded-xl border border-white/10 bg-[#060d17] px-10 py-2.5 text-sm text-white placeholder-gray-500 transition focus:border-[#38b6ff] focus:outline-none focus:ring-1 focus:ring-[#38b6ff]"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={fecharRecuperacao}
                  disabled={recLoading}
                  className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-gray-300 transition hover:bg-white/5 hover:text-white disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={recLoading}
                  className="rounded-xl bg-[#38b6ff] px-4 py-2.5 text-sm font-bold text-black transition hover:bg-[#63d2ff] disabled:opacity-50"
                >
                  {recLoading ? 'Enviando...' : 'Enviar link de recuperação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
