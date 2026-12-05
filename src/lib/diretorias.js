import {
  Package,
  Wallet,
  Trophy,
  CalendarDays,
  Users,
  Megaphone,
  FileText,
  Handshake,
  Boxes,
} from 'lucide-react'

/**
 * Atalhos das diretorias. Cada uma vira uma rota própria em /admin/d/:slug,
 * pronta para receber o módulo completo sem mexer no menu.
 */
export const DIRETORIAS = [
  {
    slug: 'produtos',
    nome: 'Produtos',
    Icon: Package,
    resumo: 'Catálogo, variações e reposição de estoque.',
    itens: [
      'Cadastro de peças, tamanhos e custo',
      'Entradas de estoque e inventário',
      'Curadoria de drops e coleções',
    ],
  },
  {
    slug: 'financeiro',
    nome: 'Financeiro',
    Icon: Wallet,
    resumo: 'Caixa, repasses e fechamento de eventos.',
    itens: [
      'Fechamento de caixa por evento',
      'Despesas, repasses e comprovantes',
      'Margem por peça e por lote',
    ],
  },
  {
    slug: 'esportes',
    nome: 'Esportes',
    Icon: Trophy,
    resumo: 'Times, treinos, escalações e competições.',
    itens: [
      'Calendário de jogos e treinos',
      'Elenco e presença por modalidade',
      'Resultados e materiais de equipe',
    ],
  },
  {
    slug: 'eventos',
    nome: 'Eventos',
    Icon: CalendarDays,
    resumo: 'Festas, jogos e ações com controle de caixa.',
    itens: [
      'Planejamento e checklist de festas',
      'Pontos de venda por evento',
      'Fechamento e prestação de contas',
    ],
  },
  {
    slug: 'social',
    nome: 'Social',
    Icon: Users,
    resumo: 'Membros, diretoria e ações na comunidade.',
    itens: [
      'Cadastro de atleticanos',
      'Ações sociais e campanhas',
      'Convites e listas de presença',
    ],
  },
  {
    slug: 'marketing',
    nome: 'Marketing',
    Icon: Megaphone,
    resumo: 'Campanhas, conteúdo e lançamentos.',
    itens: [
      'Calendário de publicações',
      'Materiais de lançamento dos drops',
      'Métricas de alcance e conversão',
    ],
  },
  {
    slug: 'secretaria',
    nome: 'Secretaria',
    Icon: FileText,
    resumo: 'Atas, documentos e registro oficial.',
    itens: [
      'Atas de reunião e assembleias',
      'Documentos e estatuto da atlética',
      'Histórico de decisões da diretoria',
    ],
  },
  {
    slug: 'patrocinios',
    nome: 'Patrocínios',
    Icon: Handshake,
    resumo: 'Parceiros, cotas e contrapartidas.',
    itens: [
      'Carteira de patrocinadores',
      'Cotas, valores e vigência',
      'Entrega de contrapartidas',
    ],
  },
  {
    slug: 'patrimonio',
    nome: 'Patrimônio',
    Icon: Boxes,
    resumo: 'Bens, localização, estado e movimentações.',
    itens: [
      'Cadastro de itens e categorias',
      'Empréstimos, devoluções e baixas',
      'Histórico e consulta de patrimônio',
    ],
  },
]

export const acharDiretoria = (slug) => DIRETORIAS.find((d) => d.slug === slug)
