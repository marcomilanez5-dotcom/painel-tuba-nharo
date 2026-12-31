import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { ConfirmProvider } from './components/ConfirmDialog'
import { DataProvider } from './context/DataContext'
import { Destino, Protegida, SoPresidencia, SoPDV, SoDiretoria, SoFinanceiro, SoProdutosConsulta, SoPresidenciaOuProdutos, SoPresidenciaOuEsportes, SoPresidenciaOuEventos, SoPresidenciaOuPatrocinios, SoPresidenciaOuSecretaria, SoPresidenciaOuMarketing, SoPresidenciaOuPatrimonio } from './components/Guards'
import AppShell from './components/Shell'
import Login from './pages/Login'
import RedefinirSenha from './pages/RedefinirSenha'
import TermosPrivacidade from './pages/TermosPrivacidade'
import PDV from './pages/PDV'
import Admin from './pages/Admin'
import Vendas from './pages/Vendas'
import Diretoria from './pages/Diretoria'
import FinanceiroContas from './pages/FinanceiroContas'
import FinanceiroCategorias from './pages/FinanceiroCategorias'
import FinanceiroEventos from './pages/FinanceiroEventos'
import FinanceiroFechamentos from './pages/FinanceiroFechamentos'
import RelatoriosFinanceiros from './pages/RelatoriosFinanceiros'
import PDVConsulta from './pages/PDVConsulta'
import Vendedores from './pages/Vendedores'
import Esportes from './pages/Esportes'
import Eventos from './pages/Eventos'
import SimuladorBreakEven from './pages/SimuladorBreakEven'
import Patrocinios from './pages/Patrocinios'
import Patrimonio from './pages/Patrimonio'
import Secretaria from './pages/Secretaria'
import NovaAta from './pages/NovaAta'
import EditarAta from './pages/EditarAta'
import SecretariaPessoas from './pages/SecretariaPessoas'
import Marketing from './pages/Marketing'

function Dados({ children }) {
  return <DataProvider>{children}</DataProvider>
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ConfirmProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/redefinir-senha" element={<RedefinirSenha />} />
            <Route path="/termos" element={<TermosPrivacidade />} />

            <Route element={<Protegida />}>
              <Route
                element={
                  <Dados>
                    <AppShell />
                  </Dados>
                }
              >
                <Route element={<SoPDV />}>
                  <Route path="/pdv" element={<PDV />} />
                </Route>

                <Route element={<SoPresidencia />}>
                  <Route path="/admin" element={<Admin />} />
                  <Route path="/admin/vendas" element={<Vendas />} />
                </Route>

                <Route element={<SoPresidenciaOuProdutos />}>
                  <Route path="/admin/vendedores" element={<Vendedores />} />
                </Route>

                <Route element={<SoFinanceiro />}>
                  <Route path="/admin/d/financeiro/contas" element={<FinanceiroContas />} />
                  <Route path="/admin/d/financeiro/categorias" element={<FinanceiroCategorias />} />
                  <Route path="/admin/d/financeiro/eventos" element={<FinanceiroEventos />} />
                  <Route path="/admin/d/financeiro/fechamentos" element={<FinanceiroFechamentos />} />
                  <Route path="/admin/d/financeiro/relatorios" element={<RelatoriosFinanceiros />} />
                </Route>

                <Route element={<SoProdutosConsulta />}>
                  <Route path="/admin/d/produtos/pdv-consulta" element={<PDVConsulta />} />
                </Route>

                <Route element={<SoPresidenciaOuEsportes />}>
                  <Route path="/admin/d/esportes" element={<Esportes />} />
                </Route>

                <Route element={<SoPresidenciaOuEventos />}>
                  <Route path="/admin/d/eventos" element={<Eventos />} />
                  <Route path="/admin/d/eventos/simulador" element={<SimuladorBreakEven />} />
                </Route>

                <Route element={<SoPresidenciaOuPatrocinios />}>
                  <Route path="/admin/d/patrocinios" element={<Patrocinios />} />
                </Route>

                <Route element={<SoPresidenciaOuSecretaria />}>
                  <Route path="/admin/d/secretaria" element={<Secretaria />} />
                  <Route path="/admin/d/secretaria/pessoas" element={<SecretariaPessoas />} />
                  <Route path="/admin/d/secretaria/atas/nova" element={<NovaAta />} />
                  <Route path="/admin/d/secretaria/atas/:id/editar" element={<EditarAta />} />
                </Route>

                <Route element={<SoPresidenciaOuMarketing />}>
                  <Route path="/admin/d/marketing" element={<Marketing />} />
                </Route>

                <Route element={<SoPresidenciaOuPatrimonio />}>
                  <Route path="/admin/d/patrimonio" element={<Patrimonio />} />
                </Route>

                <Route element={<SoDiretoria />}>
                  <Route path="/admin/d/:slug" element={<Diretoria />} />
                </Route>
              </Route>
            </Route>

            <Route path="/" element={<Destino />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        </ConfirmProvider>
      </ToastProvider>
    </AuthProvider>
  )
}
