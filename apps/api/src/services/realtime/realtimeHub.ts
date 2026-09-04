/** Payload event yang dikirim ke klien SSE/WS. */
export type RealtimeOutboundPayload = {
    channel: string;
    event: string;
    data: unknown;
};

type Subscriber = {
    userId: string;
    /** Sesi JWT (`fw_sessions.session_id`) pemilik koneksi — dipakai untuk memutus koneksi saat sesi di-revoke. */
    sessionId: string;
    channels: Set<string>;
    send: (payload: RealtimeOutboundPayload) => void;
    /** Tutup transport (SSE/WS) secara paksa — dipanggil saat sesi/user di-revoke. */
    close: () => void;
};

export type RealtimeHub = {
    publish: (target: { userId?: string; channel: string }, event: string, data: unknown) => void;
    subscribe: (
        connId: string,
        opts: {
            userId: string;
            sessionId: string;
            channels: string[];
            send: (payload: RealtimeOutboundPayload) => void;
            close: () => void;
        },
    ) => () => void;
    updateChannels: (connId: string, channels: string[]) => void;
    connectionCount: (userId: string) => number;
    /** Jumlah seluruh koneksi SSE/WS aktif di proses ini. */
    totalConnections: () => number;
    /** Putuskan paksa koneksi milik user/sesi tertentu (mis. saat logout/revoke) — return jumlah koneksi ditutup. */
    disconnect: (criteria: { userId?: string; sessionId?: string }) => number;
};

/** Buat hub pub/sub in-memory (single process). */
export function createRealtimeHub(): RealtimeHub {
    const subs = new Map<string, Subscriber>();
    /** Index userId → connId — lookup O(1) untuk publish/connectionCount terarah user. */
    const userIdIndex = new Map<string, Set<string>>();

    function addToUserIndex(userId: string, connId: string): void {
        let set = userIdIndex.get(userId);
        if (set === undefined) {
            set = new Set();
            userIdIndex.set(userId, set);
        }
        set.add(connId);
    }

    function removeFromUserIndex(userId: string, connId: string): void {
        const set = userIdIndex.get(userId);
        if (set === undefined) {
            return;
        }
        set.delete(connId);
        if (set.size === 0) {
            userIdIndex.delete(userId);
        }
    }

    function removeSubscriber(connId: string): Subscriber | undefined {
        const sub = subs.get(connId);
        if (sub === undefined) {
            return undefined;
        }
        subs.delete(connId);
        removeFromUserIndex(sub.userId, connId);

        return sub;
    }

    function deliverToSubscriber(sub: Subscriber, payload: RealtimeOutboundPayload, channel: string): void {
        if (!sub.channels.has(channel) && !sub.channels.has('*')) {
            return;
        }
        try {
            sub.send(payload);
        } catch {
            /* koneksi putus — abaikan */
        }
    }

    function connectionCount(userId: string): number {
        return userIdIndex.get(userId)?.size ?? 0;
    }

    function totalConnections(): number {
        return subs.size;
    }

    function publish(target: { userId?: string; channel: string }, event: string, data: unknown): void {
        const channel = target.channel.trim();
        if (channel === '') {
            return;
        }

        const payload: RealtimeOutboundPayload = { channel, event, data };

        if (target.userId !== undefined) {
            const connIds = userIdIndex.get(target.userId);
            if (connIds === undefined) {
                return;
            }
            for (const connId of connIds) {
                const sub = subs.get(connId);
                if (sub !== undefined) {
                    deliverToSubscriber(sub, payload, channel);
                }
            }

            return;
        }

        for (const sub of subs.values()) {
            deliverToSubscriber(sub, payload, channel);
        }
    }

    function subscribe(
        connId: string,
        opts: {
            userId: string;
            sessionId: string;
            channels: string[];
            send: (payload: RealtimeOutboundPayload) => void;
            close: () => void;
        },
    ): () => void {
        const channels = new Set(opts.channels.map((c) => c.trim()).filter((c) => c !== ''));
        if (channels.size === 0) {
            channels.add('*');
        }

        subs.set(connId, {
            userId: opts.userId,
            sessionId: opts.sessionId,
            channels,
            send: opts.send,
            close: opts.close,
        });
        addToUserIndex(opts.userId, connId);

        return () => {
            removeSubscriber(connId);
        };
    }

    function disconnect(criteria: { userId?: string; sessionId?: string }): number {
        const toClose: string[] = [];
        for (const [connId, sub] of subs.entries()) {
            if (criteria.userId !== undefined && sub.userId !== criteria.userId) {
                continue;
            }
            if (criteria.sessionId !== undefined && sub.sessionId !== criteria.sessionId) {
                continue;
            }
            toClose.push(connId);
        }

        let closed = 0;
        for (const connId of toClose) {
            const sub = removeSubscriber(connId);
            if (sub === undefined) {
                continue;
            }
            try {
                sub.close();
            } catch {
                /* koneksi sudah putus — abaikan */
            }
            closed += 1;
        }

        return closed;
    }

    function updateChannels(connId: string, channels: string[]): void {
        const sub = subs.get(connId);
        if (sub === undefined) {
            return;
        }
        sub.channels.clear();
        for (const c of channels) {
            const t = c.trim();
            if (t !== '') {
                sub.channels.add(t);
            }
        }
        if (sub.channels.size === 0) {
            sub.channels.add('*');
        }
    }

    return { publish, subscribe, updateChannels, connectionCount, totalConnections, disconnect };
}

/** Kunci singleton global — hindari duplikasi hub saat modul dimuat lewat path berbeda (tsx dev). */
const GLOBAL_HUB_KEY = Symbol.for('fw.integra.realtimeHub');

type GlobalHubStore = typeof globalThis & {
    [GLOBAL_HUB_KEY]?: RealtimeHub;
};

/** Singleton hub proses — dipakai route API dan publish modul domain. */
export function getRealtimeHub(): RealtimeHub {
    const g = globalThis as GlobalHubStore;
    if (g[GLOBAL_HUB_KEY] === undefined) {
        g[GLOBAL_HUB_KEY] = createRealtimeHub();
    }

    return g[GLOBAL_HUB_KEY];
}

/** Reset singleton — hanya untuk unit test. */
export function resetRealtimeHubForTests(): void {
    const g = globalThis as GlobalHubStore;
    delete g[GLOBAL_HUB_KEY];
}
