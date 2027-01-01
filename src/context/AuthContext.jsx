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

    const { data: authData, error: authError } = await supabase.auth.updateUser({ email, password })
    if (authError) {
      throw friendlyAuthError(authError, 'Não foi possível atualizar seu acesso. Tente novamente.')
    }

    const userId = authData?.user?.id || user?.id
    if (!userId) throw new Error('Sessão inválida. Faça login novamente.')

    const currentEmail = String(user?.email || profile?.email || '').trim().toLowerCase()
    const emailPendenteConfirmacao = !!(authData?.user?.new_email) || (email !== currentEmail && String(authData?.user?.email || '').toLowerCase() !== email)

    const profilePatch = emailPendenteConfirmacao
      ? { name, primeiro_acesso: false }
      : { name, email, primeiro_acesso: false }

    const { error: profileError } = await supabase
      .from('profiles')
      .update(profilePatch)
      .eq('id', userId)

    if (profileError) {
      throw friendlyError(profileError, {
        fallback: 'Não foi possível salvar seu perfil. Tente novamente.',
        permission: 'Você não tem permissão para atualizar seu perfil.',
        context: 'primeiro_acesso/profile',
      })
    }

    const { data: profileData, error: readError } = await supabase
      .from('profiles')
      .select('id, name, role, email, primeiro_acesso')
      .eq('id', userId)
      .maybeSingle()

    if (readError) {
      throw friendlyError(readError, {
        fallback: 'Perfil atualizado, mas não foi possível recarregar seus dados. Entre novamente.',
        context: 'primeiro_acesso/read',
      })
    }

    if (profileData) {
      const normalized = { ...profileData, nome: profileData.name ?? profileData.nome }
      setProfile(normalized)
    } else {
      setProfile((prev) => prev ? { ...prev, ...profilePatch, nome: name } : prev)
    }

    if (authData?.user) setUser(authData.user)

    if (emailPendenteConfirmacao) {
      return {
        success: false,
        pendingEmailConfirmation: true,
        message: 'Enviamos um link de confirmação para o novo e-mail. Confirme-o para concluir o primeiro acesso. Sua senha já foi atualizada.',
      }
    }

    return { success: true, profile: profileData ? { ...profileData, nome: profileData.name ?? profileData.nome } : null }
  }

  return (
    <AuthContext.Provider value={{ user, profile, role: profile?.role, login, logout, loading, concluirPrimeiroAcesso }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
