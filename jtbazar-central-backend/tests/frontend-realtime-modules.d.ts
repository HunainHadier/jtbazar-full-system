declare module '@customer-api-client' {
  export function storeSession(session: any): void;
  export function clearSession(): void;
  export function refreshSession(): Promise<any>;
  export function onStoredAccessTokenChanged(listener: (accessToken: string | null) => void): () => void;
}
declare module '@customer-catalog-service' {
  export function loadPublicCatalogMetadata(): Promise<{ categories: any[]; shops: any[] }>;
  export function loadPublicProductsPage(options?: { search?: string }): Promise<{ products: any[] }>;
}
declare module '@vendor-api-client' {
  export function storeSession(session: any): void;
  export function clearSession(): void;
  export function refreshSession(): Promise<any>;
  export function onStoredAccessTokenChanged(listener: (accessToken: string | null) => void): () => void;
}
declare module '@admin-api-client' {
  export function storeSession(session: any): void;
  export function clearSession(): void;
  export function refreshSession(): Promise<any>;
  export function onStoredAccessTokenChanged(listener: (accessToken: string | null) => void): () => void;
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
