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

    // Usa RPC security definer para contornar RLS e garantir update
    const { data, error } = await supabase.rpc('concluir_primeiro_acesso', {
      p_name: name,
      p_email: email,
    })
    if (error) {
      throw friendlyError(error, {
        fallback: 'Não foi possível concluir o primeiro acesso. Tente novamente.',
        permission: 'Somente a presidência pode executar esta operação.',
        context: 'primeiro_acesso/rpc',
      })
    }

    // O retorno deve conter o perfil atualizado com primeiro_acesso=false
    if (data && data.primeiro_acesso === false) {
      setProfile(data)
      return { success: true, profile: data }
    }

    // Se o retorno não confirmar primeiro_acesso=false, falha
    throw new Error('Não foi possível ativar o acesso: retorno do RPC não confirma atualização.')
  }

  return (
    <AuthContext.Provider value={{ user, profile, role: profile?.role, login, logout, loading, concluirPrimeiroAcesso }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
