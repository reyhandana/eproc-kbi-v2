import { defineStore } from 'pinia';
import { onFwRealtimeEvent } from '@/composables/useFwRealtime';
import { useAuthStore } from '@/stores/auth';

/** Lama indikator mengetik tetap tampil tanpa event baru (ms). */
const DISPLAY_MS = 4500;

/**
 * State typing chat per percakapan — listener global (tidak bergantung mount modul fw-chat).
 */
export const useFwChatTypingStore = defineStore('fwChatTyping', {
    state: () => ({
        /** Map conversation_id → daftar pengguna yang sedang mengetik. */
        byConversation: {},
        /** Unsubscribe handler chat.typing. */
        unsubscribe: null,
        /** Interval prune entri kedaluwarsa. */
        cleanupTimer: null,
    }),
    getters: {
        /** Pengguna yang sedang mengetik di satu percakapan (belum kedaluwarsa). */
        usersFor: (state) => (conversationId) => {
            const convKey = String(Number(conversationId));
            if (!Number.isFinite(Number(conversationId)) || Number(conversationId) <= 0) {
                return [];
            }
            const now = Date.now();
            const rows = state.byConversation[convKey] ?? [];

            return rows.filter((t) => t.until > now);
        },
    },
    actions: {
        /** Daftar listener SSE chat.typing sekali per sesi login. */
        ensureListening() {
            if (this.unsubscribe !== null) {
                return;
            }
            const auth = useAuthStore();
            if (auth.realtime?.enabled !== true) {
                return;
            }

            this.unsubscribe = onFwRealtimeEvent('chat', 'chat.typing', (data) => {
                this.applyTypingEvent(data);
            });

            if (this.cleanupTimer === null) {
                this.cleanupTimer = setInterval(() => {
                    this.pruneExpired();
                }, 800);
            }
        },

        /** Hentikan listener saat logout. */
        stopListening() {
            if (this.unsubscribe !== null) {
                this.unsubscribe();
                this.unsubscribe = null;
            }
            if (this.cleanupTimer !== null) {
                clearInterval(this.cleanupTimer);
                this.cleanupTimer = null;
            }
            this.byConversation = {};
        },

        /** Terapkan payload realtime chat.typing ke state lokal. */
        applyTypingEvent(data) {
            const auth = useAuthStore();
            const myUserId = String(auth.user?.user_id ?? '');
            const convId = Number(data?.conversation_id ?? 0);
            if (!Number.isFinite(convId) || convId <= 0) {
                return;
            }
            const convKey = String(convId);
            const uid = String(data?.user_id ?? '').trim();
            if (uid === '' || uid === myUserId) {
                return;
            }

            const map = { ...this.byConversation };
            let rows = [...(map[convKey] ?? [])];

            if (data?.typing === false) {
                rows = rows.filter((t) => t.user_id !== uid);
            } else {
                const nama = String(data?.nama ?? data?.username ?? 'Seseorang').trim() || 'Seseorang';
                const until = Date.now() + DISPLAY_MS;
                const idx = rows.findIndex((t) => t.user_id === uid);
                if (idx >= 0) {
                    rows[idx] = { ...rows[idx], nama, until };
                } else {
                    rows.push({ user_id: uid, nama, until });
                }
            }

            if (rows.length === 0) {
                delete map[convKey];
            } else {
                map[convKey] = rows;
            }
            this.byConversation = map;
        },

        /** Buang entri typing yang sudah lewat TTL tampilan. */
        pruneExpired() {
            const now = Date.now();
            let changed = false;
            const map = { ...this.byConversation };

            for (const key of Object.keys(map)) {
                const next = map[key].filter((t) => t.until > now);
                if (next.length !== map[key].length) {
                    changed = true;
                    if (next.length === 0) {
                        delete map[key];
                    } else {
                        map[key] = next;
                    }
                }
            }

            if (changed) {
                this.byConversation = map;
            }
        },
    },
});
