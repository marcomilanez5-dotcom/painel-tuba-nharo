/* ------------------------------------------------------------------ */
/* Erros amigáveis                                                     */
/* Nunca expor mensagens técnicas do banco/Supabase para o usuário.    */
/* O detalhe técnico é sempre registrado no console para diagnóstico.  */
/* ------------------------------------------------------------------ */

const TECHNICAL_RE = /(row-level security|permission denied|violates|constraint|duplicate key|relation .* does not exist|column .* does not exist|function .* does not exist|schema cache|could not find|does not exist|syntax error|invalid input syntax|invalid input|invalid value|invalid uuid|invalid json|cannot cast|out of range|division by zero|null value in column|invalid regular expression|operator does not exist|undefined (table|column|function|object)|failed to fetch|fetch failed|network\s?error|networkerror|load failed|timed? ?out|aborterror|aborted|econn|enotfound|err_name_not_resolved|err_internet_disconnected|jwt|refresh token|invalid claim|postgrest|pgrst|bucket|storage|object not found|invalid key|sqlstate|postgres|database|internal server error|service unavailable|unexpected failure|bad request|unprocessable|cannot read|is not a function|undefined is not|null is not|value too long|invalid email|invalid login credentials|email not confirmed|user already registered|password should be|rate limit|too many requests|payload too large|mime type|not supported|cors|ssl|certificate|invalid_grant)/i

const NETWORK_RE = /(failed to fetch|fetch failed|network\s?error|networkerror|load failed|econnrefused|econnreset|enotfound|err_name_not_resolved|err_internet_disconnected|err_connection|offline)/i

const TIMEOUT_RE = /(timeout|timed out|aborterror|aborted|signal is aborted)/i

const AUTH_SESSION_RE = /(jwt|refresh token|invalid claim|session_not_found|session_expired|invalid_token|bad_jwt|token is expired|token has expired)/i

// Códigos em que funções/triggers do banco levantam mensagens de negócio
// (em português) que podem ser exibidas com segurança ao usuário.
const BUSINESS_DB_CODES = new Set(['P0001', '22023', '42501'])

const SCHEMA_ERROR_CODES = new Set([
  '42P01', // undefined_table
  '42703', // undefined_column
  '42883', // undefined_function
  'PGRST202',
  'PGRST204',
  'PGRST205',
])

function isOwnFriendlyError(error) {
  if (!(error instanceof Error)) return false
  if (error.code || error.status || error.statusCode || error.details || error.hint) return false
  if (error.name && error.name !== 'Error') return false
  const msg = String(error.message || '').trim()
  return !!msg && !TECHNICAL_RE.test(msg)
}

function logTechnical(context, error, message) {
  console.error(`[${context}] Erro técnico:`, {
    code: error?.code,
    status: error?.status,
    statusCode: error?.statusCode,
    message,
    details: error?.details,
    hint: error?.hint,
  })
}

/**
 * Converte qualquer erro em uma mensagem amigável em português.
 * - Preserva erros de validação do próprio app e mensagens de negócio do banco.
 * - Mapeia erros técnicos (SQL, RLS, rede, schema) para textos seguros.
 * - Registra o detalhe técnico no console.
 *
 * @param {unknown} error
 * @param {string | { fallback?: string, permission?: string, unique?: string, foreignKey?: string, notFound?: string, check?: string, context?: string, log?: boolean }} [options]
 * @returns {Error}
 */
export function friendlyError(error, options = {}) {
  const opts = typeof options === 'string' ? { fallback: options } : (options || {})
  const fallback = opts.fallback || 'Não foi possível concluir a operação. Tente novamente.'
  const context = opts.context || 'app'

  if (isOwnFriendlyError(error)) return error

  const code = String(error?.code || '')
  const message = String(error?.message ?? (typeof error === 'string' ? error : '') ?? '').trim()

  if (!error) return new Error(fallback)

  const register = () => {
    if (opts.log !== false) logTechnical(context, error, message)
  }

  if (NETWORK_RE.test(message)) {
    register()
    return new Error('Falha de conexão com o servidor. Verifique sua internet e tente novamente.')
  }

  if (TIMEOUT_RE.test(message)) {
    register()
    return new Error('A operação demorou mais que o esperado. Tente novamente.')
  }

  if (AUTH_SESSION_RE.test(message) || ['PGRST301', 'PGRST302', 'PGRST303'].includes(code)) {
    register()
    return new Error('Sua sessão expirou. Faça login novamente.')
  }

  // Mensagens de negócio levantadas por triggers/RPCs (ex.: período fechado,
  // estoque insuficiente, sem permissão para movimentar patrimônio).
  if (BUSINESS_DB_CODES.has(code) && message && !TECHNICAL_RE.test(message)) {
    return new Error(message)
  }

  if (code === '23505' || /duplicate key/i.test(message)) {
    register()
    return new Error(opts.unique || 'Já existe um registro cadastrado com esses dados.')
  }

  if (code === '23503') {
    register()
    return new Error(opts.foreignKey || 'Não é possível concluir: este registro está vinculado a outros dados.')
  }

  if (code === '23502') {
    register()
    return new Error('Preencha todos os campos obrigatórios.')
  }

  if (code === '23514') {
    register()
    return new Error(opts.check || 'Um dos valores informados não é válido.')
  }

  if (['22P02', '22007', '22008'].includes(code)) {
    register()
    return new Error('Um dos valores informados é inválido.')
  }

  if (code === '22001') {
    register()
    return new Error('Um dos textos informados é muito longo.')
  }

  if (code === '22003') {
    register()
    return new Error('Valor numérico fora do limite permitido.')
  }

  if (code === '42501' || /row-level security|permission denied/i.test(message)) {
    register()
    return new Error(opts.permission || 'Você não tem permissão para realizar esta ação.')
  }

  if (SCHEMA_ERROR_CODES.has(code) || /schema cache|could not find|does not exist/i.test(message)) {
    register()
    return new Error('O sistema está temporariamente indisponível. Tente novamente em instantes.')
  }

  if (code === 'PGRST116') {
    register()
    return new Error(opts.notFound || 'Registro não encontrado.')
  }

  register()
  return new Error(fallback)
}

/**
 * Converte erros de autenticação (Supabase Auth) em mensagens amigáveis.
 * @param {unknown} error
 * @param {string} [fallback]
 * @returns {Error}
 */
export function friendlyAuthError(error, fallback = 'Não foi possível concluir a autenticação. Tente novamente.') {
  const code = String(error?.code || '').toLowerCase()
  const status = Number(error?.status || 0)
  const message = String(error?.message ?? (typeof error === 'string' ? error : '') ?? '').trim()
  const all = `${code} ${message}`.toLowerCase()

  if (error instanceof Error && error.name === 'Error' && !error.code && !error.status && message && !TECHNICAL_RE.test(message)) {
    return error
  }

  console.error('[auth] Erro técnico:', {
    code: error?.code,
    status: error?.status,
    message,
  })

  if (/invalid login credentials|invalid_credentials|invalid_grant/.test(all)) {
    return new Error('E-mail ou senha inválidos.')
  }
  if (/email not confirmed|email_not_confirmed/.test(all)) {
    return new Error('Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.')
  }
  if (/user already registered|user_already_exists|email_exists|already been registered/.test(all)) {
    return new Error('Este e-mail já está cadastrado.')
  }
  if (/weak.?password|password should be at least|password is too short/.test(all)) {
    return new Error('Senha muito fraca. Use pelo menos 6 caracteres.')
  }
  if (/same_password|should be different from the old password/.test(all)) {
    return new Error('A nova senha deve ser diferente da senha atual.')
  }
  if (/rate.?limit|too many requests|over_request_rate_limit|over_email_send_rate_limit/.test(all)) {
    return new Error('Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.')
  }
  if (/session_not_found|session_expired|invalid_token|bad_jwt|jwt|refresh token/.test(all)) {
    return new Error('Sua sessão expirou. Faça login novamente.')
  }
  if (/otp_expired|bad_code_verifier|email link is invalid|link is invalid|has expired|expired/.test(all)) {
    return new Error('O link de recuperação expirou ou é inválido. Solicite um novo.')
  }
  if (/unable to validate email|invalid email|email address.*invalid|email_address_invalid/.test(all)) {
    return new Error('Informe um e-mail válido.')
  }
  if (/signup.*disabled|signups not allowed/.test(all)) {
    return new Error('O cadastro de novos usuários está desativado.')
  }
  if (/user not found|user_not_found/.test(all)) {
    return new Error('Usuário não encontrado.')
  }
  if (NETWORK_RE.test(message)) {
    return new Error('Falha de conexão com o servidor. Verifique sua internet e tente novamente.')
  }
  if (/already registered|already exists|already in use/.test(all) || code === 'email_exists') {
    return new Error('Estes dados já estão em uso por outro cadastro.')
  }
  if (status === 429) {
    return new Error('Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.')
  }
  return new Error(fallback)
}
