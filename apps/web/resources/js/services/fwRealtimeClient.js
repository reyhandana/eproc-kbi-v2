/** Client SSE/WebSocket FW-Integra — ticket, reconnect, emitter lokal. */

const MAX_BACKOFF_MS = 30_000;

/** Emitter sederhana per channel+event. */
function createEmitter() {
    /** @type {Map<string, Set<(data: unknown) => void>>} */
    const handlers = new Map();

    function key(channel, event) {
        return `${channel}:${event}`;
    }

    return {
        on(channel, event, fn) {
            const k = key(channel, event);
            if (!handlers.has(k)) {
                handlers.set(k, new Set());
            }
            handlers.get(k).add(fn);

            return () => {
                handlers.get(k)?.delete(fn);
            };
        },
        emit(channel, event, data) {
            const set = handlers.get(key(channel, event));
            if (!set) {
                return;
            }
            for (const fn of set) {
                try {
                    fn(data);
                } catch {
                    /* abaikan handler modul */
                }
            }
        },
        clear() {
            handlers.clear();
        },
    };
}

/**
 * Bangun URL absolut path API realtime (respect Vite base).
 * @param {string} pathSuffix
 */
function apiPath(pathSuffix) {
    const base = (typeof import.meta.env.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/').replace(/\/$/, '');

    return `${base}/api${pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`}`;
}

/**
 * @param {import('axios').AxiosInstance} axios
 * @param {string} rtPath prefix path tanpa leading slash, mis. `rt`
 */
export async function fetchRealtimeTicket(axios, rtPath) {
    const res = await axios.post(apiPath(`/${rtPath}/ticket`), {});
    const body = res.data;
    const result = body?.result ?? body;
    const ticket = result?.ticket;
    const expiresIn = Number(result?.expires_in ?? 60);

    if (!ticket) {
        throw new Error('Ticket realtime tidak tersedia');
    }

    return { ticket: String(ticket), expiresIn };
}

/**
 * Koneksi SSE native + emitter.
 * @param {object} opts
 * @param {string} opts.ticket
 * @param {string} opts.rtPath
 * @param {(channel: string, event: string, data: unknown) => void} opts.onEvent
 */
export function connectSse({ ticket, rtPath, onEvent, onOpen, onError }) {
    const url = `${apiPath(`/${rtPath}/sse`)}?ticket=${encodeURIComponent(ticket)}`;
    const es = new EventSource(url);

    es.onopen = () => {
        onOpen?.();
    };

    es.onerror = () => {
        onError?.();
    };

    es.onmessage = (ev) => {
        try {
            const payload = JSON.parse(ev.data);
            if (payload?.channel && payload?.event) {
                onEvent(String(payload.channel), String(payload.event), payload.data);
            }
        } catch {
            /* heartbeat atau non-JSON */
        }
    };

    return {
        transport: 'sse',
        close() {
            es.close();
        },
        raw: es,
    };
}

/**
 * Koneksi WebSocket + subscribe channel.
 * @param {object} opts
 */
export function connectWebSocket({ ticket, rtPath, onEvent, channels = ['*'], onOpen, onError }) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${wsProto}//${window.location.host}${apiPath(`/${rtPath}/ws`)}?ticket=${encodeURIComponent(ticket)}`;
    const ws = new WebSocket(url);

    ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ type: 'subscribe', channels }));
        onOpen?.();
    });

    ws.addEventListener('error', () => {
        onError?.();
    });

    ws.addEventListener('close', () => {
        onError?.();
    });

    ws.addEventListener('message', (ev) => {
        try {
            const msg = JSON.parse(String(ev.data));
            if (msg.type === 'event') {
                onEvent(String(msg.channel), String(msg.event), msg.data);
            }
        } catch {
            /* abaikan */
        }
    });

    return {
        transport: 'ws',
        close() {
            ws.close();
        },
        raw: ws,
    };
}

export { createEmitter, MAX_BACKOFF_MS, apiPath };
