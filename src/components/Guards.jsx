import { Navigate, Outlet, Link, useParams } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import Brasao from './Brasao'
import { useAuth } from '../context/AuthContext'
import {
  destinoPorPerfil,
  normalizarRole,
  podeAcessarPDV,
  podeAcessarAdminMaster,
  podeAcessarDiretoria,
} from '../lib/rotas'

export function Boot({ texto = 'Abrindo o painel…' }) {
  return (
    <div className="grain grid min-h-dvh place-items-center bg-ink px-6">
      <div className="text-center">
        <Brasao size={104} className="anim-crest mx-auto" />
        <div className="mx-auto mt-7 h-px w-44 overflow-hidden bg-line">
          <div className="anim-load h-full w-1/3 bg-brand" />
        </div>
        <p className="mt-4 text-[12px] text-muted">{texto}</p>
      </div>
    </div>
  )
}

export function AcessoNegado({ titulo = 'Acesso negado', detalhe, destino = '/pdv', rotuloDestino = 'Ir para o início' }) {
  return (
    <div className="panel mx-auto max-w-xl p-8 text-center">
      <div className="mx-auto mb-4 grid size-14 place-items-center border border-danger/35 bg-danger/10">
        <ShieldAlert size={28} className="text-danger" />
      </div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-danger">Acesso negado</p>
      <h1 className="mt-2 text-2xl font-extrabold uppercase tracking-tight">{titulo}</h1>
      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        {detalhe || 'Sua conta não tem permissão para acessar esta área.'}
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link to={destino} className="press cut bg-brand px-4 py-2.5 text-[12px] font-bold text-ink hover:bg-[#4cc1ff]">
          {rotuloDestino}
        </Link>
      </div>
    </div>
  )
}

export function Protegida() {
  const { profile, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  return <Outlet />
}

export function SoPresidencia() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (!podeAcessarAdminMaster(r)) {
    return (
      <AcessoNegado
        titulo="Área restrita à presidência"
        detalhe="Seu perfil não tem permissão para acessar o painel master da presidência."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPDV() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (!podeAcessarPDV(r)) {
    return (
      <AcessoNegado
        titulo="PDV restrito"
        detalhe="Seu perfil não tem permissão para acessar o PDV. Use a área da sua diretoria."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoDiretoria() {
  const { profile, role, loading } = useAuth()
  const { slug } = useParams()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (!podeAcessarDiretoria(r, slug)) {
    return (
      <AcessoNegado
        titulo="Diretoria restrita"
        detalhe={`Seu perfil não tem permissão para acessar esta diretoria${slug ? ` (${slug})` : ''}.`}
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoFinanceiro() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'financeiro') {
    return (
      <AcessoNegado
        titulo="Financeiro restrito"
        detalhe="Seu perfil não tem permissão para acessar o módulo financeiro."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoProdutosConsulta() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'produtos') {
    return (
      <AcessoNegado
        titulo="Consulta restrita"
        detalhe="Seu perfil não tem permissão para acessar a consulta do PDV."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuProdutos() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'produtos') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar Equipe & Ranking."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuEsportes() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'esportes') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar a diretoria de Esportes."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuEventos() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'eventos') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar a diretoria de Eventos."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuPatrocinios() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'patrocinios') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar a diretoria de Patrocínios."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuSecretaria() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'secretaria') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar a diretoria de Secretaria."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuMarketing() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'marketing') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar a diretoria de Marketing."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function SoPresidenciaOuPatrimonio() {
  const { profile, role, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  const r = normalizarRole(role || profile?.role)
  if (r !== 'presidencia' && r !== 'patrimonio') {
    return (
      <AcessoNegado
        titulo="Área restrita"
        detalhe="Seu perfil não tem permissão para acessar o módulo de Patrimônio."
        destino={destinoPorPerfil(profile)}
        rotuloDestino="Ir para minha área"
      />
    )
  }
  return <Outlet />
}

export function Destino() {
  const { profile, loading } = useAuth()
  if (loading) return <Boot />
  if (!profile) return <Navigate to="/login" replace />
  return <Navigate to={destinoPorPerfil(profile)} replace />
}
