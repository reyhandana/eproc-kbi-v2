import process from 'node:process';

/** Parse boolean env — selaras `parseBool` di env.ts. */
function parseBool(raw: string | undefined, def: boolean): boolean {
    if (raw === undefined || raw.trim() === '') {
        return def;
    }

    return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

/** Konfigurasi layanan realtime (SSE / WebSocket) — master + sub-switch env. */
export type RealtimeConfig = {
    enabled: boolean;
    sseEnabled: boolean;
    wsEnabled: boolean;
    heartbeatSec: number;
    maxConnectionsPerUser: number;
    ticketTtlSec: number;
    pathPrefix: string;
};

/** Muat konfigurasi realtime dari env (`FW_REALTIME_*`). */
export function loadRealtimeConfig(): RealtimeConfig {
    const enabled = parseBool(process.env.FW_REALTIME_ENABLED, false);
    const sseEnabled = enabled && parseBool(process.env.FW_REALTIME_SSE_ENABLED, true);
    const wsEnabled = enabled && parseBool(process.env.FW_REALTIME_WS_ENABLED, true);
    const heartbeatSec = Math.max(5, Number.parseInt(process.env.FW_REALTIME_HEARTBEAT_SEC ?? '25', 10) || 25);
    const maxConnectionsPerUser = Math.max(
        1,
        Number.parseInt(process.env.FW_REALTIME_MAX_CONNECTIONS_PER_USER ?? '5', 10) || 5,
    );
    const ticketTtlSec = Math.max(10, Number.parseInt(process.env.FW_REALTIME_TICKET_TTL_SEC ?? '60', 10) || 60);
    const pathPrefix = (process.env.FW_REALTIME_PATH ?? 'rt').replace(/^\/+|\/+$/g, '') || 'rt';

    return { enabled, sseEnabled, wsEnabled, heartbeatSec, maxConnectionsPerUser, ticketTtlSec, pathPrefix };
}

/** Payload boot mirror env realtime — dipakai Vue composable. */
export function buildRealtimeBootPayload(realtime: RealtimeConfig): Record<string, unknown> {
    return {
        enabled: realtime.enabled,
        sse: realtime.sseEnabled,
        ws: realtime.wsEnabled,
        path: realtime.pathPrefix,
    };
}
