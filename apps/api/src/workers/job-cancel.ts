/**
 * Filter idempoten utk pembatalan job ai-automation (dipakai worker + service).
 * Selain prefix normal `ai-auto-{accountId}-`/`ai-refill-{accountId}-`/`ai-learning-{accountId}-`,
 * tangkap juga job zombie `ai-*-undefined-*` (accountId hilang di kode lama) dengan
 * mencocokkan data.automationId milik automation akun ini.
 */
export function shouldCancelJob(args: {
  id: string
  data?: unknown
  accountId: string
  automationIds: Set<string>
}): boolean {
  const { id, data, accountId, automationIds } = args
  const d = (data ?? {}) as { automationId?: string }
  const isZombieOfThisAccount =
    (id.startsWith('ai-auto-undefined-') ||
      id.startsWith('ai-refill-undefined-') ||
      id.startsWith('ai-learning-undefined-')) &&
    !!d.automationId &&
    automationIds.has(d.automationId)
  return (
    id.startsWith(`ai-auto-${accountId}-`) ||
    id.startsWith(`ai-refill-${accountId}-`) ||
    id.startsWith(`ai-learning-${accountId}-`) ||
    isZombieOfThisAccount
  )
}
