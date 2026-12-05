export function normalizarRole(role) {
  return String(role || '').trim().toLowerCase()
}

export function destinoPorPerfil(perfil) {
  const role = normalizarRole(perfil?.role)
  if (role === 'presidencia') return '/admin'
  if (role === 'vendedor') return '/pdv'
  if (role) return `/admin/d/${role}`
  return '/pdv'
}

export function podeAcessarPDV(role) {
  const r = normalizarRole(role)
  return r === 'vendedor' || r === 'presidencia'
}

export function podeAcessarAdminMaster(role) {
  return normalizarRole(role) === 'presidencia'
}

export function podeAcessarDiretoria(role, slug) {
  const r = normalizarRole(role)
  const s = normalizarRole(slug)
  if (r === 'presidencia') return true
  if (!r || !s) return false
  return r === s
}

export function podeAcessarEsportes(role) {
  const r = normalizarRole(role)
  return r === 'presidencia' || r === 'esportes'
}

export function podeAcessarEventos(role) {
  const r = normalizarRole(role)
  return r === 'presidencia' || r === 'eventos'
}

export function podeAcessarPatrocinios(role) {
  const r = normalizarRole(role)
  return r === 'presidencia' || r === 'patrocinios'
}

export function podeAcessarSecretaria(role) {
  const r = normalizarRole(role)
  return r === 'presidencia' || r === 'secretaria'
}

export function podeAcessarMarketing(role) {
  const r = normalizarRole(role)
  return r === 'presidencia' || r === 'marketing'
}

export function podeAcessarPatrimonio(role) {
  const r = normalizarRole(role)
  return r === 'presidencia' || r === 'patrimonio'
}
