import React, { createContext, useContext, useState, useEffect } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { friendlyError, friendlyAuthError } from '../lib/errors'

const AuthContext = createContext({})

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        fetchProfile(session.user.id)
      } else {
        setLoading(false)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        fetchProfile(session.user.id)
      } else {
        setProfile(null)
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const fetchProfile = async (userId) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

      if (!error && data) {
        const normalized = { ...data, nome: data.nome ?? data.name }
        setProfile(normalized)
        return normalized
      }

      console.error('Erro detalhado Supabase [profiles.select(*)]:', error)
      setProfile(null)
      return null
    } catch (e) {
      console.error('Erro detalhado:', e)
      return null
    } finally {
      setLoading(false)
    }
  }

  const login = async (email, password) => {
    if (!isSupabaseConfigured) {
      const role = email.toLowerCase().includes('presid') ? 'presidencia' : 'vendedor'
      const demoProfile = {
        id: `demo-${role}`,
        role,
        nome: role === 'presidencia' ? 'Marina Alves' : 'Rafael Lima',
        email,
      }
      setProfile(demoProfile)
      setUser({ email })
      return { success: true, profile: demoProfile, role }
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      throw friendlyAuthError(error, 'Não foi possível entrar. Verifique seus dados e tente novamente.')
    }

    let nextProfile = profile
    if (data?.user) {
      nextProfile = await fetchProfile(data.user.id)
      setUser(data.user)
    }

    if (!nextProfile) {
      throw new Error('Perfil não encontrado ou sem permissão. Contate a presidência.')
    }

    return { success: true, profile: nextProfile, role: nextProfile?.role }
  }

  const logout = async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut()
    }
    setUser(null)
    setProfile(null)
  }

  const concluirPrimeiroAcesso = async ({ nome, novoEmail, novaSenha }) => {
    const name = String(nome ?? '').trim()
    const email = String(novoEmail ?? '').trim().toLowerCase()
    const password = String(novaSenha ?? '')

    if (!name) throw new Error('Informe seu nome completo.')
    if (!email) throw new Error('Informe seu e-mail pessoal.')
    if (password.length < 6) throw new Error('A nova senha deve ter pelo menos 6 caracteres.')

    if (!isSupabaseConfigured) {
      setProfile((prev) => prev ? { ...prev, nome: name, name, email, primeiro_acesso: false } : prev)
      return { success: true }
    }

    // 1) Atualiza credenciais no auth.users (e-mail + senha definitivos).
    const { data: authData, error: authError } = await supabase.auth.updateUser({ email, password })
    if (authError) {
      console.error('[primeiro_acesso] auth.updateUser erro bruto:', authError)
      throw friendlyAuthError(authError, 'Não foi possível atualizar seu acesso. Tente novamente.')
    }

    const userId = authData?.user?.id || user?.id
    if (!userId) throw new Error('Sessão inválida. Faça login novamente.')

    const currentEmail = String(user?.email || profile?.email || '').trim().toLowerCase()
    const emailPendenteConfirmacao = !!(authData?.user?.new_email) || (email !== currentEmail && String(authData?.user?.email || '').toLowerCase() !== email)

    // 2) RPC SECURITY DEFINER (contorna RLS): atualiza auth.uid() e retorna a linha.
    //    Envia o e-mail atual quando a troca está pendente de confirmação.
    const emailParaPerfil = emailPendenteConfirmacao ? currentEmail : email

    const { data, error } = await supabase.rpc('concluir_primeiro_acesso', {
      p_name: name,
      p_email: emailParaPerfil,
    })

    if (error) {
      // Erro REAL no console — não mascarado sem registro.
      console.error('[primeiro_acesso] RPC concluir_primeiro_acesso erro bruto:', {
        code: error?.code,
        status: error?.status,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
      })
      // Falha de migração ausente no remoto: mensagem específica, não genérica.
      const code = String(error?.code || '')
      if (['PGRST202', 'PGRST204', 'PGRST205', '42883', '42P01', '42703'].includes(code) || /does not exist|could not find/i.test(String(error?.message || ''))) {
        throw new Error('A função concluir_primeiro_acesso não existe no banco. Aplique a migração supabase/migrations/20270101_02_concluir_primeiro_acesso_rpc.sql no Supabase e tente novamente.')
      }
      throw friendlyError(error, {
        fallback: 'Não foi possível concluir o primeiro acesso. Tente novamente.',
        permission: 'Você não tem permissão para atualizar seu perfil.',
        context: 'primeiro_acesso/rpc',
      })
    }

    // 3) Só sucesso se o retorno do RPC confirmar primeiro_acesso=false.
    if (!data || data.primeiro_acesso !== false) {
      console.error('[primeiro_acesso] RPC retorno sem confirmação:', data)
      throw new Error('Não foi possível ativar o acesso: retorno do banco não confirma a atualização.')
    }

    const normalized = { ...data, nome: data.name ?? data.nome }
    setProfile(normalized)
    if (authData?.user) setUser(authData.user)

    if (emailPendenteConfirmacao) {
      return {
        success: true,
        pendingEmailConfirmation: true,
        message: 'Enviamos um link de confirmação para o novo e-mail. Confirme-o para concluir a atualização. Sua senha já foi atualizada.',
      }
    }

    return { success: true, profile: normalized }
  }

  return (
    <AuthContext.Provider value={{ user, profile, role: profile?.role, login, logout, loading, concluirPrimeiroAcesso }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
