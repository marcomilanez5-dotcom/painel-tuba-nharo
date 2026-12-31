import { useEffect, useRef, useState } from 'react'
import { Paperclip, Upload, Trash2, ExternalLink, RefreshCw, AlertTriangle, X, FileText, Image as ImageIcon } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useConfirm } from '../ConfirmDialog'
import {
  listarAnexosLancamento,
  uploadAnexoLancamento,
  obterSignedUrlAnexo,
  excluirAnexoLancamento,
  validarArquivoAnexo,
} from '../../lib/financeApi'

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp'
const MAX_MB = 10

function formatBytes(bytes) {
  const n = Number(bytes || 0)
  if (!Number.isFinite(n) || n <= 0) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function IconeArquivo({ mime }) {
  return mime === 'application/pdf' ? <FileText size={14} /> : <ImageIcon size={14} />
}

export default function AnexosLancamento({ entryId }) {
  const { profile } = useAuth()
  const { push } = useToast()
  const confirmar = useConfirm()
  const [anexos, setAnexos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [progressoMsg, setProgressoMsg] = useState('')
  const [abrindoId, setAbrindoId] = useState(null)
  const [excluindoId, setExcluindoId] = useState(null)
  const [arquivoPendente, setArquivoPendente] = useState(null)
  const canceladoRef = useRef(false)
  const inputRef = useRef(null)

  const carregar = async () => {
    if (!entryId) return
    setCarregando(true)
    setErro('')
    try {
      setAnexos(await listarAnexosLancamento(entryId))
    } catch (e) {
      setErro(e.message || 'Erro ao carregar comprovantes.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId])

  const aoSelecionar = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const msg = validarArquivoAnexo(file)
    if (msg) {
      setErro(msg)
      push(msg, 'erro')
      return
    }
    setErro('')
    setArquivoPendente(file)
  }

  const cancelarEnvio = () => {
    canceladoRef.current = true
    setEnviando(false)
    setProgressoMsg('')
    setArquivoPendente(null)
    push('Envio cancelado.')
  }

  const enviar = async () => {
    if (!arquivoPendente) return
    const msg = validarArquivoAnexo(arquivoPendente)
    if (msg) {
      setErro(msg)
      push(msg, 'erro')
      return
    }
    canceladoRef.current = false
    setEnviando(true)
    setErro('')
    setProgressoMsg(`Enviando ${arquivoPendente.name}...`)
    try {
      const criado = await uploadAnexoLancamento({
        entryId,
        file: arquivoPendente,
        actor: { id: profile?.id, name: profile?.name || profile?.nome },
      })
      if (canceladoRef.current) {
        // Upload concluiu após cancelamento: remover best-effort.
        await excluirAnexoLancamento({ attachmentId: criado.id, storagePath: criado.storage_path }).catch(() => {})
        return
      }
      push('Comprovante enviado.')
      setArquivoPendente(null)
      await carregar()
    } catch (e) {
      if (!canceladoRef.current) {
        setErro(e.message || 'Erro ao enviar comprovante.')
        push(e.message || 'Erro ao enviar comprovante.', 'erro')
      }
    } finally {
      if (!canceladoRef.current) {
        setEnviando(false)
        setProgressoMsg('')
      }
    }
  }

  const abrir = async (anexo) => {
    setAbrindoId(anexo.id)
    setErro('')
    try {
      const url = await obterSignedUrlAnexo(anexo.storage_path, { expiresIn: 60 })
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      setErro(e.message || 'Erro ao abrir comprovante.')
      push(e.message || 'Erro ao abrir comprovante.', 'erro')
    } finally {
      setAbrindoId(null)
    }
  }

  const excluir = async (anexo) => {
    const ok = await confirmar({
      titulo: 'Excluir comprovante',
      mensagem: `Excluir o comprovante "${anexo.file_name || 'arquivo'}"?`,
      detalhe: 'O arquivo será removido definitivamente do armazenamento.',
      textoConfirmar: 'Excluir',
    })
    if (!ok) return
    setExcluindoId(anexo.id)
    setErro('')
    try {
      await excluirAnexoLancamento({ attachmentId: anexo.id, storagePath: anexo.storage_path })
      push('Comprovante excluído.')
      await carregar()
    } catch (e) {
      setErro(e.message || 'Erro ao excluir comprovante.')
      push(e.message || 'Erro ao excluir comprovante.', 'erro')
    } finally {
      setExcluindoId(null)
    }
  }

  return (
    <div className="border border-line/60 bg-ink/20 p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-[12px] font-semibold text-bone">
          <Paperclip size={14} className="text-brand" /> Comprovantes
          <span className="text-[11px] font-normal text-muted">({anexos.length})</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={aoSelecionar}
            disabled={enviando}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={enviando}
            className="press border border-line px-3 py-1.5 text-[11px] text-muted hover:text-bone disabled:opacity-50"
          >
            Selecionar arquivo
          </button>
          {arquivoPendente && !enviando && (
            <button
              type="button"
              onClick={enviar}
              className="press cut bg-brand px-3 py-1.5 text-[11px] font-bold text-ink hover:bg-[#4cc1ff]"
            >
              <span className="inline-flex items-center gap-1.5"><Upload size={13} /> Enviar</span>
            </button>
          )}
          {enviando && (
            <button
              type="button"
              onClick={cancelarEnvio}
              className="press border border-danger/40 px-3 py-1.5 text-[11px] text-[#ff8b96] hover:bg-danger/10"
            >
              <span className="inline-flex items-center gap-1.5"><X size={13} /> Cancelar envio</span>
            </button>
          )}
          <button
            type="button"
            onClick={carregar}
            className="press grid size-8 place-items-center border border-line text-muted hover:text-bone"
            aria-label="Recarregar comprovantes"
            title="Recarregar"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      <p className="mt-2 text-[10.5px] text-muted">PDF, JPG, PNG ou WebP até {MAX_MB} MB. Link de visualização expira em 60s.</p>

      {arquivoPendente && !enviando && (
        <p className="mt-2 text-[11px] text-gold">Pronto para enviar: {arquivoPendente.name} ({formatBytes(arquivoPendente.size)})</p>
      )}
      {enviando && progressoMsg && (
        <p className="mt-2 text-[11px] text-brand">{progressoMsg}</p>
      )}

      {erro && (
        <div className="mt-3 flex items-start gap-2 border border-danger/40 bg-danger/10 px-3 py-2 text-[11px] text-[#ff8b96]" role="alert">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p>{erro}</p>
            <button type="button" onClick={carregar} className="mt-1 underline hover:no-underline">Tentar novamente</button>
          </div>
        </div>
      )}

      {carregando ? (
        <div className="mt-3 space-y-2">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-10 animate-pulse bg-line/25" />)}</div>
      ) : anexos.length ? (
        <ul className="mt-3 divide-y divide-line/40 border border-line/40">
          {anexos.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[12px] font-medium text-bone truncate">
                  <span className="text-muted"><IconeArquivo mime={a.mime_type} /></span>
                  <span className="truncate">{a.file_name || 'Comprovante'}</span>
                </p>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {formatBytes(a.size_bytes)} · {formatDate(a.created_at)}
                  {a.uploaded_by_name ? ` · ${a.uploaded_by_name}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => abrir(a)}
                  disabled={abrindoId === a.id}
                  className="press inline-flex items-center gap-1 border border-brand/35 px-2.5 py-1.5 text-[11px] text-brand hover:bg-brand/10 disabled:opacity-50"
                  title="Abrir comprovante (link 60s)"
                >
                  <ExternalLink size={12} /> {abrindoId === a.id ? 'Abrindo...' : 'Abrir'}
                </button>
                <button
                  type="button"
                  onClick={() => excluir(a)}
                  disabled={excluindoId === a.id}
                  className="press inline-flex items-center gap-1 border border-danger/35 px-2.5 py-1.5 text-[11px] text-[#ff8b96] hover:bg-danger/10 disabled:opacity-50"
                  title="Excluir comprovante"
                >
                  <Trash2 size={12} /> {excluindoId === a.id ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[11px] text-muted">Nenhum comprovante anexado.</p>
      )}
    </div>
  )
}