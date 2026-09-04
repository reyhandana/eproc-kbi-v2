import type { RealtimeHub } from './realtimeHub.js';

/** Batas koneksi simultan per user — lempar ERR_AUTH_401 bila melebihi. */
export function assertRealtimeConnectionAllowed(
    hub: RealtimeHub,
    userId: string,
    maxConnections: number,
): void {
    if (hub.connectionCount(userId) >= maxConnections) {
        throw new Error('ERR_AUTH_401: Terlalu banyak koneksi realtime aktif');
    }
}
