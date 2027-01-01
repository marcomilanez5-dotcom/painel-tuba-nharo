import { useEffect, useMemo, useState } from 'react'
import { Save, X } from 'lucide-react'

const hoje = () => new Date().toISOString().slice(0, 10)

function Campo({ label, children, required = false, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11px] font-medium text-muted">
        {label} {required && <span className="text-danger">*</span>}
      </span>
      {children}
    </label>
  )
}

const inputCls = 'field !pl-3 py-2 text-[13px]'
const selectCls = 'field !pl-3 py-2 text-[13px]'

const INITIAL = {
  kind: 'RECEITA',
  status: 'CONFIRMADO',
  amount: '',
  entry_date: hoje(),
  competence_date: hoje(),
  due_date: '',
  account_id: '',
  destination_account_id: '',
  category_id: '',
  event_id: '',
  payment_method: 'PIX',
  card_type: '',
  description: '',
  counterparty: '',
  document_number: '',
  notes: '',
}

export default function LancamentoForm({
  contas = [],
  categorias = [],
  eventos = [],
  onSalvar,
  onCancelar,
  salvando = false,
}) {
  const [form, setForm] = useState(INITIAL)
  const [erro, setErro] = useState('')

  useEffect(() => {
    setForm((f) => ({
      ...f,
      account_id: f.account_id || contas[0]?.id || contas[0]?.account_id || '',
    }))
  }, [contas])

  const isTransfer = form.kind === 'TRANSFERENCIA'
  const categoriasFiltradas = useMemo(
    () => categorias.filter((c) => c.kind === form.kind),
    [categorias, form.kind],
  )

  useEffect(() => {
    if (isTransfer) {
      setForm((f) => ({ ...f, category_id: '', payment_method: 'TRANSFERENCIA' }))
    } else {
      setForm((f) => ({
        ...f,
        destination_account_id: '',
        category_id: categoriasFiltradas.some((c) => c.id === f.category_id) ? f.category_id : '',
        payment_method: f.payment_method === 'TRANSFERENCIA' ? 'PIX' : f.payment_method,
      }))
    }
  }, [form.kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    setErro('')
    const amount = Number(String(form.amount).replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0) return setErro('Informe um valor maior que zero.')
    if (!form.description.trim()) return setErro('A descrição é obrigatória.')
    if (!form.account_id) return setErro('Selecione a conta.')
    if (isTransfer && !form.destination_account_id) return setErro('Selecione a conta de destino.')
    if (isTransfer && form.destination_account_id === form.account_id) return setErro('Conta de destino deve ser diferente da origem.')
    if (!isTransfer && !form.category_id) return setErro('Selecione a categoria.')

    try {
      await onSalvar({
        ...form,
        amount,
        due_date: form.due_date || null,
        event_id: form.event_id || null,
        document_number: form.document_number || null,
        notes: form.notes || null,
        counterparty: form.counterparty || null,
      })
      setForm({ ...INITIAL, account_id: form.account_id })
    } catch (err) {
      setErro(err.message || 'Erro ao salvar lançamento.')
    }
  }

  return (
    <form onSubmit={submit} className="panel p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-bold">Novo lançamento</p>
          <p className="mt-0.5 text-[11px] text-muted">Registre receita, despesa ou transferência. Confirmados impactam o saldo imediatamente.</p>
        </div>
        {onCancelar && (
          <button type="button" onClick={onCancelar} className="press grid size-8 place-items-center border border-line text-muted hover:text-bone" aria-label="Fechar">
            <X size={16} />
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Campo label="Tipo" required>
          <select className={selectCls} value={form.kind} onChange={(e) => set('kind', e.target.value)}>
            <option value="RECEITA">Receita</option>
            <option value="DESPESA">Despesa</option>
            <option value="TRANSFERENCIA">Transferência</option>
          </select>
        </Campo>

        <Campo label="Status inicial" required>
          <select className={selectCls} value={form.status} onChange={(e) => set('status', e.target.value)}>
            <option value="CONFIRMADO">Confirmado</option>
            <option value="PREVISTO">Previsto</option>
          </select>
        </Campo>

        <Campo label="Valor (R$)" required>
          <input
            className={inputCls}
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={form.amount}
            onChange={(e) => set('amount', e.target.value)}
            placeholder="0,00"
            required
          />
        </Campo>

        <Campo label="Data" required>
          <input className={inputCls} type="date" value={form.entry_date} onChange={(e) => { set('entry_date', e.target.value); if (!form.competence_date) set('competence_date', e.target.value) }} required />
        </Campo>

        <Campo label={isTransfer ? 'Conta origem' : 'Conta'} required>
          <select className={selectCls} value={form.account_id} onChange={(e) => set('account_id', e.target.value)} required>
            <option value="">Selecione...</option>
            {contas.map((c) => (
              <option key={c.id || c.account_id} value={c.id || c.account_id}>{c.name}</option>
            ))}
          </select>
        </Campo>

        {isTransfer ? (
          <Campo label="Conta destino" required>
            <select className={selectCls} value={form.destination_account_id} onChange={(e) => set('destination_account_id', e.target.value)} required>
              <option value="">Selecione...</option>
              {contas.filter((c) => (c.id || c.account_id) !== form.account_id).map((c) => (
                <option key={c.id || c.account_id} value={c.id || c.account_id}>{c.name}</option>
              ))}
            </select>
          </Campo>
        ) : (
          <Campo label="Categoria" required>
            <select className={selectCls} value={form.category_id} onChange={(e) => set('category_id', e.target.value)} required>
              <option value="">Selecione...</option>
              {categoriasFiltradas.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Campo>
        )}

        <Campo label="Forma de pagamento">
          <select className={selectCls} value={form.payment_method} onChange={(e) => set('payment_method', e.target.value)} disabled={isTransfer}>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="CARTAO">Cartão</option>
            <option value="TRANSFERENCIA">Transferência</option>
            <option value="BOLETO">Boleto</option>
            <option value="OUTRO">Outro</option>
          </select>
          {form.payment_method === 'CARTAO' && (
            <select className={selectCls} value={form.card_type} onChange={(e) => set('card_type', e.target.value)} disabled={isTransfer}>
              <option value="">Subtipo</option>
              <option value="DEBITO">Débito</option>
              <option value="CREDITO">Crédito</option>
            </select>
          )}
        </Campo>

        <Campo label="Vencimento">
          <input className={inputCls} type="date" value={form.due_date} onChange={(e) => set('due_date', e.target.value)} />
        </Campo>

        <Campo label="Descrição" required className="sm:col-span-2">
          <input className={inputCls} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Ex.: Compra de materiais" required />
        </Campo>

        <Campo label="Contraparte / pessoa">
          <input className={inputCls} value={form.counterparty} onChange={(e) => set('counterparty', e.target.value)} placeholder="Nome (opcional)" />
        </Campo>

        <Campo label="Evento">
          <select className={selectCls} value={form.event_id} onChange={(e) => set('event_id', e.target.value)}>
            <option value="">Nenhum</option>
            {eventos.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.name}</option>
            ))}
          </select>
        </Campo>
      </div>

      {erro && (
        <div className="border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-[#ff8b96]" role="alert">
          {erro}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-line/70 pt-4">
        {onCancelar && (
          <button type="button" onClick={onCancelar} className="press border border-line px-4 py-2 text-[12px] text-muted hover:text-bone">
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={salvando}
          className="press cut bg-brand px-4 py-2 text-[12px] font-bold text-ink hover:bg-[#4cc1ff] disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-2"><Save size={14} /> {salvando ? 'Salvando...' : 'Salvar lançamento'}</span>
        </button>
      </div>
    </form>
  )
}
