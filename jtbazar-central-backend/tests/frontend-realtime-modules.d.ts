declare module '@customer-api-client' {
  export function storeSession(session: any): void;
}
declare module '@vendor-api-client' {
  export function storeSession(session: any): void;
}
declare module '@admin-api-client' {
  export function storeSession(session: any): void;
}
declare module '@customer-realtime-client' {
  export function connectRealtime(): void;
  export function disconnectRealtime(): void;
  export function receiveRealtimeEvent(event: any): void;
  export function recoverRealtimeEvents(): Promise<void>;
}
declare module '@vendor-realtime-client' {
  export function connectRealtime(): void;
  export function disconnectRealtime(): void;
  export function receiveRealtimeEvent(event: any): void;
  export function recoverRealtimeEvents(): Promise<void>;
}
declare module '@admin-realtime-client' {
  export function connectRealtime(): void;
  export function disconnectRealtime(): void;
  export function receiveRealtimeEvent(event: any): void;
  export function recoverRealtimeEvents(): Promise<void>;
}
