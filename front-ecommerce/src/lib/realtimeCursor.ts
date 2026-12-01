export function parseRealtimeSequence(value: unknown): bigint | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'string' && !value.trim()) return null
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null
  try {
    const sequence = BigInt(String(value).trim())
    return sequence >= 0n ? sequence : null
  } catch {
    return null
  }
}

export function monotonicCursor(current: unknown, candidate: unknown): string {
  const currentSequence = parseRealtimeSequence(current) ?? 0n
  const candidateSequence = parseRealtimeSequence(candidate)
  return candidateSequence !== null && candidateSequence > currentSequence ? candidateSequence.toString() : currentSequence.toString()
}

export function shouldContinueRecovery(eventCount: number, nextCursor: unknown, pageCursor: unknown): string | null {
  const next = parseRealtimeSequence(nextCursor)
  const page = parseRealtimeSequence(pageCursor)
  if (next === null || page === null || !Number.isSafeInteger(eventCount) || eventCount < 50 || next <= page) return null
  return next.toString()
}
