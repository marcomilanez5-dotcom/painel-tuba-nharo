import {
  Banknote,
  Check,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
} from 'lucide-react'
import { brl, normalizarTexto, rotuloPagamento, codigoVenda } from '../lib/format'

const PAGAMENTOS = [
  { id: 'pix', rotulo: 'PIX', Icon: QrCode },
  { id: 'dinheiro', rotulo: 'Dinheiro', Icon: Banknote },
  { id: 'cartao', rotulo: 'Cartão', Icon: CreditCard },
]

function Recibo({ venda, onNovaVenda }) {
  const pecas = venda.itens.reduce((soma, i) => soma + i.quantidade, 0)

  return (
    <div className="anim-rise px-4 py-6 text-center">
      <div className="mx-auto grid size-14 place-items-center rounded-full border border-brand/35 bg-brand/10">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="#38b6ff" strokeWidth="1.2" opacity="0.3" />
          <path
            className="check-path"
            d="M7.4 12.4l3 3 6.2-6.6"
            stroke="#38b6ff"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <p className="mt-4 text-[12px] font-semibold text-brand">Venda registrada</p>
      <p className="mt-1 text-[30px] font-extrabold leading-none text-gold tnum">
        {brl(venda.total)}
      </p>
      <p className="mt-2 text-[11.5px] text-muted">
        {venda.detalhe_pagamento || rotuloPagamento[venda.forma_pagamento]} · {pecas} {pecas === 1 ? 'peça' : 'peças'}
      </p>

      <div className="mt-4 max-h-40 space-y-1.5 overflow-y-auto border border-line/80 bg-ink/40 px-3 py-2.5 text-left">
        {venda.itens.map((item, i) => (
          <div key={`${item.variantId}-${i}`} className="flex items-start justify-between gap-2">
            <p className="min-w-0 flex-1 truncate text-[11px] text-bone/90">
              {item.quantidade}× {item.nome}
              <span className="ml-1 text-muted">({item.tamanho})</span>
            </p>
            <span className="shrink-0 text-[11px] text-muted tnum">
              {brl(item.preco_unitario * item.quantidade)}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-3 text-[10.5px] text-muted/70">
        Código {codigoVenda(venda.id)} · estoque atualizado
      </p>

      <button
        type="button"
        onClick={onNovaVenda}
        className="press cut mt-4 w-full border border-brand/40 bg-brand/10 py-3 text-[12.5px] font-bold text-brand transition-colors hover:bg-brand/16"
      >
        Fazer nova venda
      </button>
    </div>
  )
}

export default function Cart({
  itens,
  onQtd,
  onRemover,
  pagamento,
  setPagamento,
  cartaoTipo = '',
  setCartaoTipo = () => {},
  total,
  pecas,
  onFinalizar,
  enviando,
  recibo,
  onNovaVenda,
  bloqueioVenda = '',
  compacto = false,
  desconto = 0,
  setDesconto = () => {},
  troco = 0,
  setTroco = () => {},
}) {
  if (recibo) {
    return <Recibo venda={recibo} onNovaVenda={onNovaVenda} />
  }

  const vazio = itens.length === 0
  const cartaoSemTipo = pagamento === 'cartao' && !cartaoTipo

  return (
    <div className="flex flex-col">
      {!compacto && (
        <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShoppingBag size={15} className="text-brand" strokeWidth={1.8} />
            <h2 className="text-[13.5px] font-bold">Carrinho</h2>
          </div>
          <span className="text-[10.5px] text-muted tnum">
            {pecas} {pecas === 1 ? 'peça' : 'peças'}
          </span>
        </div>
      )}

      {vazio ? (
        <div className="flex flex-col items-center justify-center gap-3 px-5 py-10 text-center">
          <span className="hatch grid size-12 place-items-center border border-line">
            <ShoppingBag size={20} className="text-brand/70" strokeWidth={1.6} />
          </span>
          <div>
            <p className="text-[12.5px] font-medium">Nada no carrinho ainda</p>
            <p className="mt-1 max-w-[220px] text-[11px] leading-relaxed text-muted">
              Toque em um tamanho no catálogo para lançar a peça.
            </p>
          </div>
        </div>
      ) : (
        <div className="max-h-[34vh] overflow-y-auto lg:max-h-[calc(100dvh-380px)]">
          {itens.map((item) => (
            <div
              key={item.variantId}
              className="flex items-start gap-2.5 border-b border-line/40 px-4 py-2.5 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold leading-tight">{item.nome}</p>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  Tam. {item.tamanho} · {brl(item.preco)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <div className="flex items-center border border-line">
                  <button
                    type="button"
                    onClick={() => onQtd(item.variantId, item.quantidade - 1)}
                    disabled={item.quantidade <= 1}
                    aria-label={`Diminuir ${item.nome} tamanho ${item.tamanho}`}
                    className="press grid size-6 place-items-center text-muted hover:text-bone disabled:opacity-30"
                  >
                    <Minus size={11} />
                  </button>
                  <span className="w-5 text-center text-[11px] font-semibold tnum">
                    {item.quantidade}
                  </span>
                  <button
                    type="button"
                    onClick={() => onQtd(item.variantId, item.quantidade + 1)}
                    disabled={item.quantidade >= item.estoque}
                    aria-label={`Aumentar ${item.nome} tamanho ${item.tamanho}`}
                    className="press grid size-6 place-items-center text-muted hover:text-bone disabled:opacity-30"
                  >
                    <Plus size={11} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onRemover(item.variantId)}
                  aria-label={`Remover ${item.nome} tamanho ${item.tamanho}`}
                  className="press grid size-6 place-items-center text-muted/60 hover:text-danger"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-line/70 px-4 pb-4 pt-3.5">
        <p className="mb-2 text-[11px] font-medium text-muted">Forma de pagamento</p>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Forma de pagamento">
          {PAGAMENTOS.map(({ id, rotulo, Icon }) => {
            const ativo = pagamento === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setPagamento(id)
                  if (id !== 'cartao') setCartaoTipo('')
                }}
                aria-pressed={ativo}
                className={`press flex flex-col items-center gap-1 border py-2 text-[10.5px] font-medium transition-colors ${
                  ativo
                    ? 'border-brand/60 bg-brand/12 text-bone'
                    : 'border-line bg-ink/40 text-muted hover:border-brand/35 hover:text-bone'
                }`}
              >
                <Icon
                  size={15}
                  strokeWidth={1.8}
                  className={ativo ? 'text-brand' : 'text-muted/80'}
                />
                {rotulo}
              </button>
            )
          })}
        </div>

        {pagamento === 'cartao' && (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5" role="group" aria-label="Tipo de cartão">
            {[
              { id: 'debito', rotulo: 'Cartão de Débito' },
              { id: 'credito', rotulo: 'Cartão de Crédito' },
            ].map(({ id, rotulo }) => {
              const ativo = cartaoTipo === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCartaoTipo(id)}
                  aria-pressed={ativo}
                  className={`press border px-2 py-2 text-[11px] font-semibold transition-colors ${
                    ativo
                      ? 'border-brand/60 bg-brand/12 text-brand'
                      : 'border-line bg-ink/30 text-muted hover:border-brand/35 hover:text-bone'
                  }`}
                >
                  {rotulo}
                </button>
              )
            })}
          </div>
        )}

        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="text-[11px] text-muted">Subtotal</p>
            <p className="text-[26px] font-extrabold leading-none text-gold tnum">{brl(total)}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted">Desconto (%)</p>
            <input
              className="field py-1.5 text-[11px] w-20"
              type="number"
              min="0"
              max="100"
              value={desconto}
              onChange={(e) => setDesconto(Number(e.target.value) || 0)}
            />
            <span className="text-[10px] text-muted">até R$ 0,00</span>
          </div>
        </div>

        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="text-[11px] text-muted">Troco (R$)</p>
            <input
              className="field py-1.5 text-[11px] w-20"
              type="number"
              step="0.01"
              value={troco}
              onChange={(e) => setTroco(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <p className="text-[11px] text-muted">Total com desconto</p>
            <p className="text-[22px] font-bold text-gold tnum">{brl(total - (total * desconto / 100))}</p>
          </div>
        </div>

        <div className="border-t border-line/70 px-4 pb-4 pt-3.5">
          <p className="mb-2 text-[11px] font-medium text-muted">Forma de pagamento</p>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Forma de pagamento">
            {PAGAMENTOS.map(({ id, rotulo, Icon }) => {
              const ativo = pagamento === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPagamento(id)
                    if (id !== 'cartao') setCartaoTipo('')
                  }}
                  aria-pressed={ativo}
                  className={`press flex flex-col items-center gap-1 border py-2 text-[10.5px] font-medium transition-colors ${
                    ativo
                      ? 'border-brand/60 bg-brand/12 text-bone'
                      : 'border-line bg-ink/40 text-muted hover:border-brand/35 hover:text-bone'
                  }`}
                >
                  <Icon
                    size={15}
                    strokeWidth={1.8}
                    className={ativo ? 'text-brand' : 'text-muted/80'}
                  />
                  {rotulo}
                </button>
              )
            })}
          </div>
        </div>

        {pagamento === 'cartao' && (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5" role="group" aria-label="Tipo de cartão">
            {[
              { id: 'debito', rotulo: 'Cartão de Débito' },
              { id: 'credito', rotulo: 'Cartão de Crédito' },
            ].map(({ id, rotulo }) => {
              const ativo = cartaoTipo === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCartaoTipo(id)}
                  aria-pressed={ativo}
                  className={`press border px-2 py-2 text-[11px] font-semibold transition-colors ${
                    ativo
                      ? 'border-brand/60 bg-brand/12 text-brand'
                      : 'border-line bg-ink/30 text-muted hover:border-brand/35 hover:text-bone'
                  }`}
                >
                  {rotulo}
                </button>
              )
            })}
          </div>
        )}

        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="text-[11px] text-muted">Total com desconto</p>
            <p className="text-[22px] font-bold text-gold tnum">{brl(total - (total * desconto / 100))}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted">Troco</p>
            <p className="text-[22px] font-bold text-brand tnum">{brl(troco)}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onFinalizar}
          disabled={vazio || enviando || !!bloqueioVenda || cartaoSemTipo}
          className="press cut mt-3.5 flex w-full items-center justify-center gap-2 bg-brand py-3.5 text-[13.5px] font-bold text-ink shadow-[0_10px_30px_-16px_rgba(56,182,255,.9)] transition-colors hover:bg-[#4cc1ff] disabled:cursor-not-allowed disabled:bg-line disabled:text-muted disabled:shadow-none"
        >
          {enviando ? (
            <>
              <Loader2 size={15} className="animate-spin" />
              Registrando…
            </>
          ) : (
            <>
              <Check size={16} strokeWidth={2.4} />
              Registrar venda
            </>
          )}
        </button>

        {bloqueioVenda ? (
          <p className="mt-2 text-center text-[10.5px] leading-snug text-danger">{bloqueioVenda}</p>
        ) : cartaoSemTipo ? (
          <p className="mt-2 text-center text-[10.5px] leading-snug text-gold">Selecione Cartão de Débito ou Cartão de Crédito para continuar.</p>
        ) : (
          <p className="mt-2 text-center text-[9.5px] leading-snug text-muted/60">
            O estoque é baixado na confirmação da venda.
          </p>
        )}
      </div>
    </div>
  )
}
