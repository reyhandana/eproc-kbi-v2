import { ref, computed, getCurrentInstance, onUnmounted } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useFwRealtime } from '@/composables/useFwRealtime';
import { useAuthStore } from '@/stores/auth';

const MODULE_ID = 'fw-notifikasi';
/** Interval fallback polling badge (ms) — realtime jadi jalur utama. */
const POLL_MS = 300_000;

/**
 * Notifikasi sistem (fw_notifikasi) untuk panel lonceng header.
 */
export function useFwNotifikasi() {
    const auth = useAuthStore();
    const { module } = useApi();
    const { can } = useRbac(MODULE_ID);
    const { on: onRealtime } = useFwRealtime();

    /** Jumlah belum dibaca untuk badge. */
    const unreadCount = ref(0);
    /** Baris notifikasi terbaru di panel. */
    const items = ref([]);
    /** Flag muat daftar panel. */
    const listLoading = ref(false);
    /** Timer polling badge fallback. */
    let pollTimer = null;
    /** Unsubscribe listener notifikasi.new. */
    let offRealtimeNew = null;
    /** Unsubscribe listener notifikasi.unread_changed. */
    let offRealtimeUnread = null;

    /** Pengguna boleh memakai API notifikasi. */
    const enabled = computed(() => Boolean(auth.user?.user_id) && can('data_unread_count'));

    /** Badge overlay: kosong bila nol. */
    const badgeValue = computed(() => {
        const n = unreadCount.value;
        if (!enabled.value || n <= 0) return null;
        return n > 99 ? '99+' : String(n);
    });

    /** Muat jumlah belum dibaca. */
    async function loadUnreadCount() {
        if (!enabled.value) {
            unreadCount.value = 0;
            return;
        }
        try {
            const res = await module(MODULE_ID, 'data', 'unread_count', {});
            const payload = res.result?.result ?? res.result ?? {};
            unreadCount.value = Number(payload.unread ?? 0);
        } catch {
            /* badge opsional — gagal diam */
        }
    }

    /** Muat daftar singkat untuk panel popover. */
    async function loadRecentList(limit = 15) {
        if (!can('data_list')) {
            items.value = [];
            return;
        }
        listLoading.value = true;
        try {
            const res = await module(MODULE_ID, 'data', 'list', { page: 1, limit, unread_only: false });
            const raw = res.result;
            items.value = Array.isArray(raw) ? raw : (raw?.result ?? []);
        } catch {
            items.value = [];
        } finally {
            listLoading.value = false;
        }
    }

    /** Refresh badge + daftar panel. */
    async function refreshAll() {
        await Promise.all([loadUnreadCount(), loadRecentList()]);
    }

    /** Tandai satu notifikasi dibaca lalu refresh. */
    async function markRead(id) {
        if (!can('data_mark_read') || id == null) return;
        try {
            await module(MODULE_ID, 'data', 'mark_read', { id: Number(id) });
            await refreshAll();
        } catch {
            /* UI tetap responsif */
        }
    }

    /** Tandai semua dibaca. */
    async function markAllRead() {
        if (!can('data_mark_all_read')) return;
        try {
            await module(MODULE_ID, 'data', 'mark_all_read', {});
            await refreshAll();
        } catch {
            /* abaikan */
        }
    }

    /** Hentikan listener realtime notifikasi. */
    function stopRealtimeListeners() {
        if (offRealtimeNew) {
            offRealtimeNew();
            offRealtimeNew = null;
        }
        if (offRealtimeUnread) {
            offRealtimeUnread();
            offRealtimeUnread = null;
        }
    }

    /** Daftar handler push notifikasi (badge + panel). */
    function startRealtimeListeners() {
        stopRealtimeListeners();
        if (!enabled.value) return;
        offRealtimeNew = onRealtime('notifikasi', 'notifikasi.new', () => {
            void refreshAll();
        });
        offRealtimeUnread = onRealtime('notifikasi', 'notifikasi.unread_changed', () => {
            void loadUnreadCount();
        });
    }

    /** Mulai polling fallback + listener realtime setelah login. */
    function startPolling() {
        stopPolling();
        if (!enabled.value) return;
        void loadUnreadCount();
        startRealtimeListeners();
        pollTimer = setInterval(() => {
            void loadUnreadCount();
        }, POLL_MS);
    }

    /** Hentikan polling dan listener saat logout/unmount. */
    function stopPolling() {
        if (pollTimer !== null) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
        stopRealtimeListeners();
    }

    if (getCurrentInstance()) {
        onUnmounted(stopPolling);
    }

    return {
        MODULE_ID,
        enabled,
        unreadCount,
        items,
        listLoading,
        badgeValue,
        loadUnreadCount,
        loadRecentList,
        refreshAll,
        markRead,
        markAllRead,
        startPolling,
        stopPolling,
    };
}
