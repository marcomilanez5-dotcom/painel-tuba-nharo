import { ShieldCheck, Database, UserCheck, ShoppingBag, Scale, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'

const SECOES = [
  {
    numero: '1',
    icon: ShieldCheck,
    titulo: 'Finalidade do Tratamento de Dados',
    texto:
      'Os dados pessoais coletados pela A.A.A.M.C. Tubá-Nharô são tratados exclusivamente para fins legítimos de gestão associativa, incluindo: identificação e gestão de sócios, controle de atletas inscritos em competições (Intermed, JIM e demais eventos esportivos), emissão de carteirinhas de identificação e registro de vendas realizadas na salinha/PDV da atlética.',
  },
  {
    numero: '2',
    icon: Database,
    titulo: 'Dados Coletados e Armazenamento Seguro',
    texto:
      'Coletamos apenas os dados necessários para as finalidades descritas (como nome, e-mail, matrícula, dados de vínculo e registros de compra). As informações são armazenadas em banco de dados PostgreSQL/Supabase, com criptografia e controles de acesso, em infraestrutura em território nacional. A AAAMCTN não comercializa, aluga ou repassa dados pessoais a terceiros para fins comerciais.',
  },
  {
    numero: '3',
    icon: UserCheck,
    titulo: 'Direitos do Titular',
    texto:
      'Nos termos do Art. 18 da LGPD (Lei nº 13.709/2018), o titular pode, a qualquer momento e mediante requisição, solicitar confirmação de tratamento, acesso, correção de dados incompletos/inexatos, anonimização, portabilidade, eliminação de dados tratados com consentimento e informações sobre compartilhamento. Para exercer seus direitos, entre em contato com a Secretaria da AAAMCTN.',
  },
  {
    numero: '4',
    icon: ShoppingBag,
    titulo: 'Regras de Compras no PDV e Ingressos',
    texto:
      'As compras realizadas no PDV e na venda de ingressos estão sujeitas à confirmação de pagamento e disponibilidade de estoque/lote. A retirada de produtos e ingressos ocorre presencialmente na salinha da atlética, mediante conferência. Pagamentos podem ser realizados via PIX ou cartão, conforme as opções disponibilizadas no momento da compra. Lotes e condições promocionais seguem os critérios divulgados pela diretoria para cada evento/produto.',
  },
  {
    numero: '5',
    icon: Scale,
    titulo: 'Foro e Contato Oficial da Diretoria',
    texto:
      'Para dúvidas, solicitações ou exercício de direitos relacionados a dados pessoais, o canal oficial de contato da diretoria é: contato.aaamctn@gmail.com. Esta política é regida pela legislação brasileira, em especial pela Lei nº 13.709/2018 (LGPD), ficando eleito o foro competente aplicável para dirimir eventuais controvérsias, nos termos da lei.',
  },
]

export default function TermosPrivacidade() {
  return (
    <div className="min-h-screen bg-[#060d17] text-white">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-8 flex flex-col gap-5">
          <Link
            to="/login"
            className="inline-flex w-fit items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-gray-200 transition hover:border-[#38b6ff]/40 hover:text-[#38b6ff]"
          >
            ← Voltar ao Início
          </Link>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#38b6ff]/30 bg-[#38b6ff]/10">
              <ShieldCheck className="h-7 w-7 text-[#38b6ff]" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#38b6ff]">AAAMCTN · Documento oficial</p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
                Termos de Uso &amp; Política de Privacidade
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-gray-300 sm:text-base">
                Conformidade LGPD (Lei nº 13.709/2018) da A.A.A.M.C. Tubá-Nharô.
              </p>
            </div>
          </div>
        </div>

        <div className="mb-6 rounded-2xl border border-[#16324a] bg-[#0c1b2e]/80 p-5 sm:p-6">
          <p className="text-sm leading-relaxed text-gray-300">
            Este documento descreve como a <span className="font-semibold text-white">A.A.A.M.C. Tubá-Nharô</span> trata os dados pessoais no âmbito do Painel AAAMCTN e estabelece as regras de uso aplicáveis aos serviços digitais da atlética. Ao utilizar o painel, você declara ciência das práticas aqui descritas.
          </p>
          <p className="mt-3 text-xs text-gray-400">Última atualização: 05/12/2026.</p>
        </div>

        <div className="space-y-4">
          {SECOES.map((secao) => {
            const Icon = secao.icon
            return (
              <section
                key={secao.numero}
                className="rounded-2xl border border-[#16324a] bg-[#0c1b2e] p-5 shadow-lg shadow-black/10 sm:p-6"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#38b6ff]/25 bg-[#38b6ff]/10 text-[#38b6ff]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#38b6ff]">Seção {secao.numero}</p>
                    <h2 className="mt-1 text-lg font-bold text-white sm:text-xl">{secao.titulo}</h2>
                    <p className="mt-3 text-sm leading-7 text-gray-300 sm:text-[15px]">{secao.texto}</p>
                  </div>
                </div>
              </section>
            )
          })}
        </div>

        <div className="mt-6 rounded-2xl border border-[#38b6ff]/20 bg-[#0c1b2e] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-white">Canal oficial da Diretoria</p>
              <p className="mt-1 text-sm text-gray-300">
                Para solicitações LGPD e assuntos institucionais, fale com a AAAMCTN.
              </p>
            </div>
            <a
              href="mailto:contato.aaamctn@gmail.com"
              className="inline-flex items-center gap-2 self-start rounded-xl bg-[#38b6ff] px-4 py-2.5 text-sm font-bold text-[#060d17] transition hover:bg-[#63d2ff]"
            >
              <Mail className="h-4 w-4" />
              contato.aaamctn@gmail.com
            </a>
          </div>
        </div>

        <div className="mt-8 border-t border-white/10 pt-5 text-center text-xs text-gray-500">
          <p>A.A.A.M.C. Tubá-Nharô · Painel de Gestão · Conformidade com a LGPD (Lei nº 13.709/2018)</p>
        </div>
      </div>
    </div>
  )
}
