import { io, type Socket } from 'socket.io-client'
import { API_BASE_URL, getStoredSession, refreshSession } from './apiClient'

type RealtimeEnvelope = { id: string; sequence: string; name: string; payload: unknown; createdAt?: string }
let socket: Socket | null = null
let cursor = '0'
const seen = new Set<string>()
let recovering: Promise<void> | null = null

export function receiveRealtimeEvent(event: RealtimeEnvelope): void {
  if (seen.has(event.id)) return
  seen.add(event.id)
  cursor = event.sequence
  window.dispatchEvent(new CustomEvent('jtbazar-vendor-realtime', { detail: event }))
}

export async function recoverRealtimeEvents(): Promise<void> {
  if (recovering) return recovering
  const requestCursor = cursor
  recovering = recoverRealtimeEventsInternal(requestCursor).finally(() => { recovering = null })
  return recovering
}

async function recoverRealtimeEventsInternal(requestCursor: string): Promise<void> {
  let token = getStoredSession().accessToken
  if (!token) return
  try {
    let pageCursor = requestCursor
    for (let page = 0; page < 20; page += 1) {
      let response = await fetch(`${API_BASE_URL}/realtime/recovery?cursor=${encodeURIComponent(pageCursor)}&page_size=50`, { headers: { Authorization: `Bearer ${token}` } })
      if (response.status === 401) {
        try { token = (await refreshSession()).accessToken } catch { disconnectRealtime(); return }
        response = await fetch(`${API_BASE_URL}/realtime/recovery?cursor=${encodeURIComponent(pageCursor)}&page_size=50`, { headers: { Authorization: `Bearer ${token}` } })
      }
      if (response.status === 401) { disconnectRealtime(); return }
      if (!response.ok) return
      const data = await response.json() as { events: RealtimeEnvelope[]; next_cursor: string }
      data.events.forEach(receiveRealtimeEvent)
      if (BigInt(cursor) <= BigInt(data.next_cursor)) cursor = data.next_cursor
      if (data.events.length < 50) break
      if (BigInt(data.next_cursor) <= BigInt(pageCursor)) break
      pageCursor = data.next_cursor
    }
  } catch {}
}

export function connectRealtime(): void {
  const token = getStoredSession().accessToken
  if (!token || socket?.connected) return
  socket = io(API_BASE_URL.replace(/\/api\/v1$/, ''), { auth: { token }, transports: ['websocket', 'polling'], reconnection: true })
  socket.on('connect', () => {
    socket?.emit('subscribe:vendor', () => undefined)
    void recoverRealtimeEvents()
  })
  socket.onAny((name, event: RealtimeEnvelope) => receiveRealtimeEvent({ ...event, name }))
}

export function disconnectRealtime(): void {
  socket?.disconnect()
  socket = null
  seen.clear()
  cursor = '0'
}
