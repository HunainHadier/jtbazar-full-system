import { io, type Socket } from 'socket.io-client'
import { API_BASE_URL, getStoredSession, refreshSession } from './apiClient'
import { monotonicCursor, parseRealtimeSequence, shouldContinueRecovery } from './realtimeCursor.ts'

type RealtimeEnvelope = { id: string; sequence: string; name: string; payload: unknown; createdAt?: string }

let socket: Socket | null = null
let cursor = '0'
const seen = new Set<string>()
let recovering: Promise<void> | null = null
let recoveryTimer: number | null = null
let recoveryRetryDelay = 500
let recoveryGeneration = 0

export async function recoverRealtimeEvents(): Promise<void> {
  if (!socket?.connected || !getStoredSession().accessToken) return
  if (recovering) return recovering
  const generation = recoveryGeneration
  const requestCursor = cursor
  const task = recoverRealtimeEventsInternal(requestCursor, generation)
  const wrapped = task.finally(() => { if (recovering === wrapped) recovering = null })
  recovering = wrapped
  return wrapped
}

async function recoverRealtimeEventsInternal(requestCursor: string, generation: number): Promise<void> {
  let token = getStoredSession().accessToken
  if (!token) return
  let shouldScheduleAnotherCycle = false
  try {
    let pageCursor = requestCursor
    for (let page = 0; page < 20; page += 1) {
      let response = await fetch(`${API_BASE_URL}/realtime/recovery?cursor=${encodeURIComponent(pageCursor)}&page_size=50`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (generation !== recoveryGeneration || !socket?.connected) return
      if (response.status === 401) {
        try {
          token = (await refreshSession()).accessToken
        } catch {
          disconnectRealtime()
          return
        }
        response = await fetch(`${API_BASE_URL}/realtime/recovery?cursor=${encodeURIComponent(pageCursor)}&page_size=50`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (generation !== recoveryGeneration || !socket?.connected) return
      }
      if (response.status === 401) {
        disconnectRealtime()
        return
      }
      if (response.status === 403) { disconnectRealtime(); return }
      if (!response.ok) {
        recoveryRetryDelay = Math.min(recoveryRetryDelay * 2, 10_000)
        scheduleRecoveryCycle(recoveryRetryDelay)
        return
      }
      const data = await response.json() as { events: RealtimeEnvelope[]; next_cursor: string }
      if (generation !== recoveryGeneration || !socket?.connected || !Array.isArray(data.events)) return
      const parsedNextCursor = parseRealtimeSequence(data.next_cursor)
      if (parsedNextCursor === null || parsedNextCursor < BigInt(pageCursor) || data.events.some((event) => {
        const sequence = parseRealtimeSequence(event?.sequence)
        return !event?.id || sequence === null || sequence > parsedNextCursor
      })) {
        recoveryRetryDelay = Math.min(recoveryRetryDelay * 2, 10_000)
        scheduleRecoveryCycle(recoveryRetryDelay)
        return
      }
      for (const event of data.events) receiveRealtimeEvent(event)
      // Only completed recovery pages establish a safe cursor. Live events may arrive
      // out of order and therefore must never move this pagination boundary.
      cursor = monotonicCursor(cursor, data.next_cursor)
      const nextPage = shouldContinueRecovery(data.events.length, data.next_cursor, pageCursor)
      if (!nextPage) break
      pageCursor = nextPage
      if (page === 19) shouldScheduleAnotherCycle = true
    }
    recoveryRetryDelay = 500
    if (shouldScheduleAnotherCycle) scheduleRecoveryCycle(recoveryRetryDelay)
  } catch {
    recoveryRetryDelay = Math.min(recoveryRetryDelay * 2, 10_000)
    scheduleRecoveryCycle(recoveryRetryDelay)
  }
}

function scheduleRecoveryCycle(delay: number): void {
  if (!socket?.connected || recoveryTimer !== null || !getStoredSession().accessToken) return
  recoveryTimer = window.setTimeout(() => {
    recoveryTimer = null
    void recoverRealtimeEvents()
  }, delay)
}

export function receiveRealtimeEvent(event: RealtimeEnvelope): void {
  const sequence = parseRealtimeSequence(event.sequence)
  if (sequence === null || !event.id || seen.has(event.id)) return
  seen.add(event.id)
  window.dispatchEvent(new CustomEvent('jtbazar-realtime', { detail: event }))
}

export function connectRealtime(): void {
  const token = getStoredSession().accessToken
  if (!token || socket?.connected) return
  const origin = API_BASE_URL.replace(/\/api\/v1$/, '')
  socket = io(origin, { auth: { token }, transports: ['websocket', 'polling'], reconnection: true })
  socket.on('connect', () => { void recoverRealtimeEvents() })
  socket.onAny((name, event: RealtimeEnvelope) => receiveRealtimeEvent({ ...event, name }))
}

export function disconnectRealtime(): void {
  recoveryGeneration += 1
  if (recoveryTimer !== null) window.clearTimeout(recoveryTimer)
  recoveryTimer = null
  recovering = null
  recoveryRetryDelay = 500
  socket?.disconnect()
  socket = null
  seen.clear()
  cursor = '0'
}
