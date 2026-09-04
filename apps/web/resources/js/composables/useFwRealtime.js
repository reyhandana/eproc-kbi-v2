import { ref } from 'vue';
import axios from 'axios';
import { useAuthStore } from '@/stores/auth';
import {
    connectSse,
    connectWebSocket,
    createEmitter,
    fetchRealtimeTicket,
    MAX_BACKOFF_MS,
} from '@/services/fwRealtimeClient.js';

/** State koneksi realtime global modul — SSE default, WS opsional. */
const connected = ref(false);
/** Transport aktif: `sse` | `ws` | null. */
const transport = ref(null);

let activeConnection = null;
let reconnectTimer = null;
let ticketRefreshTimer = null;
let backoffMs = 1000;
const emitter = createEmitter();

/** Handler event dari wire → emitter lokal modul. */
function handleWireEvent(channel, event, data) {
    emitter.emit(channel, event, data);
}

/** Baca konfigurasi realtime dari boot auth store. */
function readRealtimeConfig() {
    const auth = useAuthStore();
    const rt = auth.realtime ?? {};

    return {
        enabled: rt.enabled === true,
        sse: rt.sse !== false,
        ws: rt.ws === true,
        path: String(rt.path ?? 'rt').replace(/^\/+|\/+$/g, '') || 'rt',
    };
}

/** Tutup koneksi + timer reconnect/ticket. */
function teardownConnection() {
    if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    if (ticketRefreshTimer !== null) {
        clearTimeout(ticketRefreshTimer);
        ticketRefreshTimer = null;
    }
    if (activeConnection !== null) {
        try {
            activeConnection.close();
        } catch {
            /* abaikan */
        }
        activeConnection = null;
    }
    connected.value = false;
    transport.value = null;
}

/** Jadwalkan reconnect exponential backoff. */
function scheduleReconnect(connectFn) {
    if (reconnectTimer !== null) {
        return;
    }
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
        void connectFn();
    }, backoffMs);
}

/** Jadwalkan refresh ticket sebelum TTL habis. */
function scheduleTicketRefresh(expiresInSec, connectFn) {
    if (ticketRefreshTimer !== null) {
        clearTimeout(ticketRefreshTimer);
    }
    const refreshMs = Math.max(10_000, (expiresInSec - 10) * 1000);
    ticketRefreshTimer = setTimeout(() => {
        ticketRefreshTimer = null;
        teardownConnection();
        void connectFn();
    }, refreshMs);
}

/**
 * Koneksi realtime FW — SSE default, WS opsional; no-op bila boot.realtime.enabled=false.
 */
export async function connectFwRealtime() {
    const cfg = readRealtimeConfig();
    if (!cfg.enabled) {
        return;
    }

    teardownConnection();

    try {
        const { ticket, expiresIn } = await fetchRealtimeTicket(axios, cfg.path);

        /** Tandai koneksi aktif hanya setelah transport benar-benar terbuka. */
        const onTransportOpen = () => {
            connected.value = true;
            backoffMs = 1000;
            scheduleTicketRefresh(expiresIn, connectFwRealtime);
        };

        /** Transport gagal — coba reconnect (ticket refresh dihentikan). */
        const onTransportError = () => {
            teardownConnection();
            scheduleReconnect(connectFwRealtime);
        };

        // SSE default bila keduanya aktif — lebih andal lewat proxy Vite dev (HTTP).
        if (cfg.sse) {
            transport.value = 'sse';
            activeConnection = connectSse({
                ticket,
                rtPath: cfg.path,
                onEvent: handleWireEvent,
                onOpen: onTransportOpen,
                onError: onTransportError,
            });
        } else if (cfg.ws) {
            transport.value = 'ws';
            activeConnection = connectWebSocket({
                ticket,
                rtPath: cfg.path,
                onEvent: handleWireEvent,
                channels: ['inbox', 'notifikasi', 'chat', '*'],
                onOpen: onTransportOpen,
                onError: onTransportError,
            });
        } else {
            return;
        }
    } catch {
        connected.value = false;
        transport.value = null;
        scheduleReconnect(connectFwRealtime);
    }
}

/** Putuskan koneksi realtime global. */
export function disconnectFwRealtime() {
    teardownConnection();
    emitter.clear();
}

/** Daftar handler event per channel — return unsubscribe. */
export function onFwRealtimeEvent(channel, event, handler) {
    return emitter.on(channel, event, handler);
}

/**
 * Composable wrapper — hanya dipakai di `<script setup>` komponen.
 * Untuk store/router gunakan `connectFwRealtime` / `disconnectFwRealtime`.
 */
export function useFwRealtime() {
    return {
        connected,
        transport,
        connect: connectFwRealtime,
        disconnect: disconnectFwRealtime,
        on: onFwRealtimeEvent,
    };
}
