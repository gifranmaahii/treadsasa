export interface ThreadsAppConfig {
  id: string
  secret: string
}

export interface ParsedAppConfig {
  apps: ThreadsAppConfig[]
  mode: 'single' | 'multi'
}

function split(v: string | undefined): string[] {
  return (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Parser env komma-separated — pure (ADR-0016); mismatch ids≠secrets → throw (gagal cepat saat boot). */
export function parseAppConfig(env: {
  THREADS_CLIENT_ID?: string
  THREADS_CLIENT_SECRET?: string
  THREADS_CLIENT_IDS?: string
  THREADS_CLIENT_SECRETS?: string
}): ParsedAppConfig {
  const ids = split(env.THREADS_CLIENT_IDS)
  const secrets = split(env.THREADS_CLIENT_SECRETS)

  if (ids.length === 0 && secrets.length === 0) {
    const id = env.THREADS_CLIENT_ID?.trim() ?? ''
    const secret = env.THREADS_CLIENT_SECRET?.trim() ?? ''
    if (!id || !secret) throw new Error('THREADS_CLIENT_ID/SECRET required')
    return { apps: [{ id, secret }], mode: 'single' }
  }

  if (ids.length !== secrets.length) {
    throw new Error(`THREADS_CLIENT_IDS (${ids.length}) != THREADS_CLIENT_SECRETS (${secrets.length})`)
  }
  return {
    apps: ids.map((id, i) => ({ id, secret: secrets[i] })),
    mode: ids.length === 1 ? 'single' : 'multi',
  }
}
