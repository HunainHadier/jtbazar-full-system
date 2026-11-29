// The reconcile migration is prepared but not live by default. Keep the old
// call path until VITE_RECONCILED_RPCS_ENABLED is explicitly turned on after
// the migration has been confirmed in the target project.
export function reconciledRpcsEnabled(): boolean {
  return String((import.meta as any).env?.VITE_RECONCILED_RPCS_ENABLED ?? '').trim().toLowerCase() === 'true'
}

type RpcErrorLike = {
  code?: string | null
  message?: string | null
  details?: string | null
  hint?: string | null
}

export function isMissingRpcError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const rpcError = error as RpcErrorLike
  const text = [rpcError.code, rpcError.message, rpcError.details, rpcError.hint]
    .filter(Boolean)
    .join(' ')
  return /PGRST202|42883|Could not find the function|schema cache|does not exist/i.test(text)
}
