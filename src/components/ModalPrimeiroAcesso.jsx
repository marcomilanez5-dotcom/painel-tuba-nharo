import { useState } from 'react'
import { Eye, EyeOff, Lock, Mail, UserRound, ShieldCheck } from 'lucide-react'
import Brasao from './Brasao'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

export default function ModalPrimeiroAcesso() {
  const { profile, concluirPrimeiroAcesso } = useAuth()
  const { push } = useToast()
  const [nome, setNome] = useState(String(profile?.name ?? profile?.nome ?? '').trim())
  const [novoEmail, setNovoEmail] = useState(String(profile?.email ?? '').trim())
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmarSenha, setConfirmarSenha] = useState('')
  const [showSenha, setShowSenha] = useState(false)
  const [showConfirmar, setShowConfirmar] = useState(false)
  const [aceitouTermos, setAceitouTermos] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [info, setInfo] = useState('')

  if (!profile?.primeiro_acesso) return null

  const onSubmit = async (e) => {
    e.preventDefault()
    setErro('')
    setInfo('')

    const nomeLimpo = String(nome || '').trim()
    const emailLimpo = String(novoEmail || '').trim().toLowerCase()
    if (!nomeLimpo) return setErro('Informe seu nome completo.')
    if (!emailLimpo) return setErro('Informe seu e-mail pessoal.')
    if (novaSenha.length < 6) return setErro('A nova senha deve ter pelo menos 6 caracteres.')
    if (novaSenha !== confirmarSenha) return setErro('As senhas não coincidem.')
    if (!aceitouTermos) return setErro('Você precisa aceitar os Termos de Uso e Política de Privacidade para continuar.')

    setSalvando(true)
    try {
      const result = await concluirPrimeiroAcesso({ nome: nomeLimpo, novoEmail: emailLimpo, novaSenha })
      if (result?.success) {
        // RPC confirmou primeiro_acesso=false -> fecha modal e mostra toast
        push('Acesso ativado com sucesso! Bem-vindo(a) à gestão da Tubá-Nharô.')
        // O componente <Outlet/> ou o pai tratará o fechamento,
        // mas como o modal verifica profile?.primeiro_acesso, ele sumirá automaticamente.
        // Se precisar forçar o fechamento imediato, poderia chamar um callback,
        // mas o pattern do projeto é confiar no profile state update.
        return
      }
      // Se o RPC retornou error ou dados inválidos, mostrar erro
      setErro(result?.message || 'Não foi possível ativar seu acesso. Tente novamente.')
    } catch (err) {
      console.error('Erro no primeiro acesso:', err)
      setErro(err?.message || 'Não foi possível ativar seu acesso. Tente novamente.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#060d17]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Primeiro acesso"
    >
      <div className="panel w-full max-w-lg border-brand/25 bg-[#0c1b2e]/95 p-5 shadow-2xl sm:p-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 grid place-items-center rounded-full border border-brand/35 bg-brand/10 p-2">
            <Brasao size={72} className="rounded-full" />
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-brand">Primeiro acesso</p>
          <h2 className="mt-2 text-[24px] font-extrabold leading-tight text-bone sm:text-[28px]">
            Bem-vindo(a) à Gestão da Tubá-Nharô!
          </h2>
          <p className="mt-2 max-w-md text-[13px] leading-relaxed text-muted">
            Para sua segurança e autonomia, vincule seus dados definitivos de acesso.
          </p>
        </div>

        {erro && (
          <div className="mt-4 border border-danger/35 bg-danger/10 px-3 py-2.5 text-[12px] text-danger">
            {erro}
          </div>
        )}
        {info && (
          <div className="mt-4 border border-brand/35 bg-brand/10 px-3 py-2.5 text-[12px] text-brand">
            {info}
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Seu Nome Completo</span>
            <div className="relative">
              <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="field pl-9"
                placeholder="ex: Carolina Silva"
                autoComplete="name"
                required
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Seu E-mail Pessoal (Gmail, Hotmail, etc.)</span>
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
              <input
                type="email"
                value={novoEmail}
                onChange={(e) => setNovoEmail(e.target.value)}
                className="field pl-9"
                placeholder="seuemail@gmail.com"
                autoComplete="email"
                required
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Sua Nova Senha Definitiva</span>
            <div className="relative">
              <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
              <input
                type={showSenha ? 'text' : 'password'}
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                className="field pl-9 pr-10"
                placeholder="Mínimo 6 caracteres"
                autoComplete="new-password"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowSenha((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-bone"
                aria-label={showSenha ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showSenha ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Confirmar Nova Senha</span>
            <div className="relative">
              <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70" />
              <input
                type={showConfirmar ? 'text' : 'password'}
                value={confirmarSenha}
                onChange={(e) => setConfirmarSenha(e.target.value)}
                className="field pl-9 pr-10"
                placeholder="Repita a nova senha"
                autoComplete="new-password"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowConfirmar((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-bone"
                aria-label={showConfirmar ? 'Ocultar confirmação' : 'Mostrar confirmação'}
              >
                {showConfirmar ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <div className="border border-line/70 bg-ink/30 px-3 py-2.5 text-[11px] text-muted flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand" />
            <span>Após salvar, seu e-mail e senha serão atualizados e este aviso não aparecerá novamente.</span>
          </div>

          <label className="flex cursor-pointer items-start gap-3 border border-line/70 bg-ink/20 px-3 py-3 text-[12px] text-muted">
            <input
              type="checkbox"
              checked={aceitouTermos}
              onChange={(e) => setAceitouTermos(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#38b6ff]"
              required
            />
            <span className="leading-relaxed">
              Li e concordo com os{' '}
              <a
                href="/termos"
                target="_blank"
                rel="noreferrer noopener"
                className="font-medium text-brand underline-offset-2 hover:underline"
              >
                Termos de Uso e Política de Privacidade da AAAMCTN
              </a>{' '}
              (link abrindo em nova aba).
            </span>
          </label>

          <button
            type="submit"
            disabled={salvando || !aceitouTermos}
            className="press cut w-full bg-brand px-4 py-3 text-[13px] font-bold text-ink hover:bg-[#4cc1ff] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {salvando ? 'Salvando...' : 'Salvar e Ativar Meu Acesso'}
          </button>
        </form>
      </div>
    </div>
  )
}