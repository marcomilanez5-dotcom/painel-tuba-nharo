import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  LogOut,
  Menu,
  ScanLine,
  ReceiptText,
  X,
  ShieldCheck,
  Tag,
  FlaskConical,
  Landmark,
  Tags,
  CalendarDays,
  Wallet,
  Lock,
  Eye,
  Trophy,
  BarChart3,
  Palette,
} from 'lucide-react'
import Brasao from './Brasao'
import ModalPrimeiroAcesso from './ModalPrimeiroAcesso'
import { useAuth } from '../context/AuthContext'
import { DIRETORIAS } from '../lib/diretorias'
import { iniciais } from '../lib/format'
import { DEMO_MODE } from '../lib/supabase'
import { normalizarRole, podeAcessarPDV, podeAcessarAdminMaster } from '../lib/rotas'

function Grupo({ titulo, children, className = '' }) {
  return (
    <div className={className}>
      <p className="mb-1.5 px-2.5 text-[11px] font-semibold text-muted/70">{titulo}</p>
      <div className="space-y-0.5">{children}</div>
    </div>
  )
}

function ItemNav({ to, Icon, label, end = false, aoNavegar }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={aoNavegar}
      className={({ isActive }) =>
        `group relative flex items-center gap-2.5 rounded-[2px] px-2.5 py-[7px] text-[13px] transition-colors duration-150 ${
          isActive
            ? 'bg-brand/10 text-bone'
            : 'text-muted hover:bg-white/[0.035] hover:text-bone'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 bg-brand" />
          )}
          <Icon
            size={16}
            strokeWidth={1.8}
            className={isActive ? 'text-brand' : 'text-muted/80 group-hover:text-brand/80'}
          />
          <span>{label}</span>
        </>
      )}
    </NavLink>
  )
}

function rotuloRole(role) {
  const r = normalizarRole(role)
  if (r === 'presidencia') return 'Presidência'
  if (r === 'vendedor') return 'Vendedor'
  if (r === 'financeiro') return 'Financeiro'
  if (!r) return 'Usuário'
  return r.charAt(0).toUpperCase() + r.slice(1)
}

function NavConteudo({ aoNavegar }) {
  const { profile: perfil, logout: sair } = useAuth()
  const role = normalizarRole(perfil?.role)
  const isPresidencia = role === 'presidencia'
  const isVendedor = role === 'vendedor'
  const diretoriasVisiveis = isPresidencia ? DIRETORIAS : DIRETORIAS.filter((d) => d.slug === role)

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line/70 px-4">
        <Brasao size={38} />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold uppercase tracking-[0.12em] text-[#38b6ff]">
            AAAMCTN
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <Grupo titulo="Operação">
          {podeAcessarPDV(role) && <ItemNav to="/pdv" Icon={ScanLine} label="PDV móvel" aoNavegar={aoNavegar} />}
          {podeAcessarAdminMaster(role) && (
            <>
              <ItemNav to="/admin" Icon={LayoutDashboard} label="Painel master" end aoNavegar={aoNavegar} />
              <ItemNav to="/admin/vendas" Icon={ReceiptText} label="Histórico de vendas" aoNavegar={aoNavegar} />
            </>
          )}
          {(isPresidencia || role === 'produtos') && (
            <ItemNav to="/admin/vendedores" Icon={Trophy} label="Equipe & Ranking" aoNavegar={aoNavegar} />
          )}
          {!isPresidencia && !isVendedor && diretoriasVisiveis.length === 0 && role !== 'produtos' && (
            <p className="px-2.5 py-2 text-[12px] text-muted">Nenhuma área disponível.</p>
          )}
        </Grupo>

        {diretoriasVisiveis.length > 0 && (
          <Grupo titulo={isPresidencia ? 'Diretorias' : 'Minha diretoria'} className="mt-6">
            {diretoriasVisiveis.map((d) => (
              <div key={d.slug}>
                <ItemNav
                  to={`/admin/d/${d.slug}`}
                  Icon={d.Icon}
                  label={d.nome}
                  end={d.slug === 'financeiro'}
                  aoNavegar={aoNavegar}
                />
                {d.slug === 'financeiro' && (isPresidencia || role === 'financeiro') && (
                  <div className="ml-4 mt-0.5 space-y-0.5 border-l border-line/60 pl-2">
                    <ItemNav to="/admin/d/financeiro/contas" Icon={Landmark} label="Contas" aoNavegar={aoNavegar} />
                    <ItemNav to="/admin/d/financeiro/categorias" Icon={Tags} label="Categorias" aoNavegar={aoNavegar} />
                    <ItemNav to="/admin/d/financeiro/eventos" Icon={CalendarDays} label="Eventos" aoNavegar={aoNavegar} />
                    <ItemNav to="/admin/d/financeiro/fechamentos" Icon={Lock} label="Fechamentos" aoNavegar={aoNavegar} />
                    <ItemNav to="/admin/d/financeiro/relatorios" Icon={BarChart3} label="Relatórios" aoNavegar={aoNavegar} />
                  </div>
                )}
                {d.slug === 'produtos' && (isPresidencia || role === 'produtos') && (
                  <div className="ml-4 mt-0.5 space-y-0.5 border-l border-line/60 pl-2">
                    <ItemNav to="/admin/d/produtos/pdv-consulta" Icon={Eye} label="PDV móvel — Consulta" aoNavegar={aoNavegar} />
                    <ItemNav to="/admin/d/produtos/estudio-3d" Icon={Palette} label="Estúdio 3D de Mockups" aoNavegar={aoNavegar} />
                  </div>
                )}
              </div>
            ))}
          </Grupo>
        )}
      </nav>

      <div className="shrink-0 border-t border-line/70 p-3">
        <div className="flex items-center gap-2.5 px-1 pb-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-brand/25 bg-brand/10 text-[11px] font-bold text-brand">
            {iniciais(perfil?.nome)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-semibold leading-tight">{perfil?.nome}</p>
            <p className="truncate text-[10.5px] text-muted">{rotuloRole(role)}</p>
          </div>
          <button
            type="button"
            onClick={sair}
            title="Sair da conta"
            aria-label="Sair da conta"
            className="press grid size-8 place-items-center rounded-[2px] border border-line text-muted transition-colors hover:border-danger/40 hover:text-danger"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}

function TopBar({ comSidebar, onAbrirMenu }) {
  const { profile: perfil, logout: sair, role } = useAuth()
  const modoDemo = DEMO_MODE
  const r = normalizarRole(role || perfil?.role)
  const presidencia = r === 'presidencia'

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink">
      <div className="flex h-[58px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {comSidebar && (
            <button
              type="button"
              onClick={onAbrirMenu}
              aria-label="Abrir menu"
              className="press -ml-1 grid size-9 place-items-center rounded-[2px] border border-line text-muted hover:text-bone lg:hidden"
            >
              <Menu size={18} />
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <Brasao size={28} />
            <div className="leading-none">
              <p className="text-[13.5px] font-bold uppercase tracking-[0.1em] text-[#38b6ff]">
                AAAMCTN
              </p>
            </div>
          </div>
          <span className="hidden h-4 w-px bg-line sm:block" />
          <p className="hidden truncate text-[11px] text-muted sm:block">
            Gestão e vendas da Medicina Cacique
          </p>
        </div>

        <div className="flex items-center gap-2">
          {modoDemo && (
            <span
              title="Sem credenciais do Supabase: dados de exemplo neste navegador"
              className="hidden items-center gap-1.5 border border-line px-2 py-1 text-[10.5px] text-muted md:inline-flex"
            >
              <FlaskConical size={12} className="text-muted" />
              Demonstração
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[10.5px] font-semibold ${
              presidencia
                ? 'border-gold/35 bg-gold/8 text-gold'
                : 'border-brand/30 bg-brand/8 text-brand'
            }`}
          >
            {presidencia ? <ShieldCheck size={12} /> : <Tag size={12} />}
            {rotuloRole(r)}
          </span>

          <span className="hidden items-center gap-2 border-l border-line pl-2 sm:flex">
            <span className="grid size-7 place-items-center rounded-full border border-line bg-panel text-[10px] font-bold text-bone">
              {iniciais(perfil?.nome)}
            </span>
            <span className="max-w-[120px] truncate text-[11.5px] text-muted">{perfil?.nome}</span>
          </span>

          <button
            type="button"
            onClick={sair}
            title="Sair da conta"
            aria-label="Sair da conta"
            className="press grid size-8 place-items-center rounded-[2px] border border-line text-muted transition-colors hover:border-danger/40 hover:text-danger"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </header>
  )
}

function MobileNav({ onAbrirMenu }) {
  const { profile } = useAuth()
  const role = normalizarRole(profile?.role)
  const item = 'flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-medium'
  const isPresidencia = role === 'presidencia'
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className={`grid ${isPresidencia ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {isPresidencia && (
          <NavLink to="/pdv" className={({ isActive }) => `${item} ${isActive ? 'text-brand' : 'text-muted'}`}>
            <ScanLine size={19} strokeWidth={1.8} />
            PDV
          </NavLink>
        )}
        {isPresidencia ? (
          <NavLink to="/admin" end className={({ isActive }) => `${item} ${isActive ? 'text-brand' : 'text-muted'}`}>
            <LayoutDashboard size={19} strokeWidth={1.8} />
            Painel
          </NavLink>
        ) : (
          <NavLink to={`/admin/d/${role}`} className={({ isActive }) => `${item} ${isActive ? 'text-brand' : 'text-muted'}`}>
            <LayoutDashboard size={19} strokeWidth={1.8} />
            Minha área
          </NavLink>
        )}
        <button type="button" onClick={onAbrirMenu} className={`${item} text-muted`}>
          <Menu size={19} strokeWidth={1.8} />
          Menu
        </button>
      </div>
    </nav>
  )
}

function Drawer({ onFechar }) {
  useEffect(() => {
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const aoTeclar = (e) => {
      if (e.key === 'Escape') onFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => {
      document.body.style.overflow = anterior
      window.removeEventListener('keydown', aoTeclar)
    }
  }, [onFechar])

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button
        type="button"
        aria-label="Fechar menu"
        onClick={onFechar}
        className="absolute inset-0 bg-ink-2/90"
      />
      <div className="anim-drawer absolute inset-y-0 left-0 w-[282px] border-r border-line bg-ink-2 shadow-2xl">
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar menu"
          className="press absolute right-2 top-3 z-10 grid size-9 place-items-center text-muted hover:text-bone"
        >
          <X size={18} />
        </button>
        <NavConteudo aoNavegar={onFechar} />
      </div>
    </div>
  )
}

export default function AppShell() {
  const { profile: perfil, role } = useAuth()
  const location = useLocation()
  const [menuAberto, setMenuAberto] = useState(false)
  const r = normalizarRole(role || perfil?.role)
  const comSidebar = !!r && r !== 'vendedor'
  const rotaAdmin = location.pathname.startsWith('/admin')

  useEffect(() => {
    setMenuAberto(false)
  }, [location.pathname])

  return (
    <div className="grain min-h-dvh bg-ink">
      {comSidebar && (
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[236px] border-r border-line bg-ink-2 lg:block">
          <NavConteudo />
        </aside>
      )}

      <div className={comSidebar ? 'lg:pl-[236px]' : ''}>
        <TopBar comSidebar={comSidebar} onAbrirMenu={() => setMenuAberto(true)} />
        <main className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-14">
          <div key={location.pathname} className="route-in">
            <Outlet />
          </div>
        </main>
      </div>

      {comSidebar && rotaAdmin && <MobileNav onAbrirMenu={() => setMenuAberto(true)} />}
      {menuAberto && <Drawer onFechar={() => setMenuAberto(false)} />}
      <ModalPrimeiroAcesso />
    </div>
  )
}

export { NavConteudo }
