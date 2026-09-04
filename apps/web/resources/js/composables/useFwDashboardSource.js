import { computed, ref, watch } from 'vue';

export const FW_DASHBOARD_SOURCE_LIVE = 'live';
export const FW_DASHBOARD_SOURCE_DUMMY = 'dummy';

const STORAGE_PREFIX = 'fw-dashboard-source:';

/** Dummy/demo di UI hanya bila bukan build production dan VITE_FW_DASHBOARD_DUMMY=true. */
export function isFwDashboardDummyAllowedClient() {
    if (import.meta.env.PROD) return false;
    return String(import.meta.env.VITE_FW_DASHBOARD_DUMMY ?? '').trim().toLowerCase() === 'true';
}

/**
 * Pilihan sumber data dashboard (live vs demo).
 * @param {string} moduleId — id modul untuk kunci persistensi localStorage
 * @param {{ defaultSource?: 'live' | 'dummy', forceInDev?: boolean }} [options]
 *   forceInDev — tampilkan opsi demo di mode development meskipun VITE_FW_DASHBOARD_DUMMY belum true
 */
export function useFwDashboardSource(moduleId = 'default', options = {}) {
    const storageKey = `${STORAGE_PREFIX}${moduleId}`;
    /** Default sumber saat belum ada preferensi tersimpan. */
    const defaultSource =
        options.defaultSource === FW_DASHBOARD_SOURCE_DUMMY
            ? FW_DASHBOARD_SOURCE_DUMMY
            : FW_DASHBOARD_SOURCE_LIVE;
    /** Izinkan demo di DEV tanpa menunggu flag Vite (berguna modul ref/demo). */
    const forceInDev = Boolean(options.forceInDev);

    /** Nilai sumber aktif: live | dummy */
    const dataSource = ref(FW_DASHBOARD_SOURCE_LIVE);

    /** Apakah client boleh menampilkan opsi demo. */
    function isDemoAllowedClient() {
        if (isFwDashboardDummyAllowedClient()) return true;
        return forceInDev && Boolean(import.meta.env.DEV);
    }

    /** Opsi Select — demo disembunyikan di production / tanpa flag Vite (kecuali forceInDev) */
    const sourceOptions = computed(() => {
        const opts = [{ label: 'Data live', value: FW_DASHBOARD_SOURCE_LIVE }];
        if (isDemoAllowedClient()) {
            opts.push({ label: 'Data demo', value: FW_DASHBOARD_SOURCE_DUMMY });
        }
        return opts;
    });

    /** Apakah pengguna boleh memilih demo di UI */
    const dummySelectable = computed(() => isDemoAllowedClient());

    /** Sedang memakai dataset demo */
    const isDummyActive = computed(() => dataSource.value === FW_DASHBOARD_SOURCE_DUMMY);

    /** Payload tambahan untuk setiap panggilan API dashboard */
    function apiPayload(extra = {}) {
        return { data_source: dataSource.value, ...extra };
    }

    /** Pulihkan pilihan dari localStorage (hanya jika demo diizinkan) */
    function initFromStorage() {
        if (!isDemoAllowedClient()) {
            dataSource.value = FW_DASHBOARD_SOURCE_LIVE;
            return;
        }
        const saved = localStorage.getItem(storageKey);
        if (saved === FW_DASHBOARD_SOURCE_DUMMY || saved === FW_DASHBOARD_SOURCE_LIVE) {
            dataSource.value = saved;
            return;
        }
        dataSource.value = defaultSource;
    }

    watch(dataSource, (v) => {
        if (!isDemoAllowedClient()) return;
        localStorage.setItem(storageKey, v);
    });

    initFromStorage();

    return {
        dataSource,
        sourceOptions,
        dummySelectable,
        isDummyActive,
        apiPayload,
        initFromStorage,
    };
}
