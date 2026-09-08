import { computed, ref } from 'vue';
import { useAuthStore } from '@/stores/auth';

/** Normalisasi ID instansi (UUID / string), atau null bila kosong. */
export function parseInstansiId(value) {
    const s = value == null ? '' : String(value).trim();
    if (!s || s === '0' || s === 'null' || s === 'undefined') return null;
    return s;
}

/** Instansi aktif dari boot `user_context` (jabatan utama `is_primary = 1`). */
export function resolveInstansiFromUserContext(userContext) {
    return parseInstansiId(userContext?.instansi?.instansi_id);
}

/**
 * Instansi efektif untuk API: jabatan utama, kecuali user memilih instansi lain di picklist (>1 opsi).
 * @param {{ picklistVisible?: boolean, selectedInstansiRow?: object|null, primaryInstansiId?: unknown, singleInstansiRow?: object|null }} opts
 */
export function resolveEffectiveInstansiId(opts = {}) {
    const picklistVisible = Boolean(opts.picklistVisible);
    if (picklistVisible && opts.selectedInstansiRow?.instansi_id != null) {
        const fromPick = parseInstansiId(opts.selectedInstansiRow.instansi_id);
        if (fromPick != null) return fromPick;
    }
    const fromPrimary = parseInstansiId(opts.primaryInstansiId);
    if (fromPrimary != null) return fromPrimary;
    if (!picklistVisible) {
        const fromSingle = parseInstansiId(opts.singleInstansiRow?.instansi_id);
        if (fromSingle != null) return fromSingle;
    }
    return null;
}

/** Payload `instansi_id` untuk request API modul domain. */
export function userInstansiRequestPayload(options = {}) {
    const fromSession = parseInstansiId(options.sessionInstansiId);
    if (fromSession != null) {
        return { instansi_id: fromSession };
    }
    const list = options.instansiList ?? options.userContext?.instansi_list;
    const rows = Array.isArray(list) ? list : [];
    const resolved = resolveEffectiveInstansiId({
        picklistVisible: rows.length > 1,
        selectedInstansiRow: null,
        primaryInstansiId: resolveInstansiFromUserContext(options.userContext),
        singleInstansiRow: rows.length === 1 ? rows[0] : null,
    });
    if (resolved != null) {
        return { instansi_id: resolved };
    }
    return {};
}

/** Simpan instansi_id dari body respons API ke cache sesi modul. */
export function extractInstansiIdFromResponse(data) {
    if (!data || typeof data !== 'object') {
        return null;
    }
    const direct = parseInstansiId(data.instansi_id);
    if (direct != null) {
        return direct;
    }
    const nested = data.result;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
        return parseInstansiId(nested.instansi_id);
    }
    return null;
}

/**
 * Konteks domain user (instansi, jabatan, organisasi) dari boot `user_context`.
 * Instansi aktif: `user_jabatan.is_primary = 1` — bukan `fw_users.meta`.
 */
export function useUserInstansi() {
    const auth = useAuthStore();
    /** Instansi dari respons API modul (override sesi layar). */
    const sessionInstansiId = ref(null);
    /** Sudah pernah memanggil boot ulang untuk menyegarkan jabatan di sesi ini. */
    const bootRefreshAttempted = ref(false);

    /** Konteks domain dari boot / switch-group. */
    const userContext = computed(() => auth.user_context ?? null);

    /** ID instansi aktif (jabatan utama). */
    const instansiId = computed(
        () =>
            parseInstansiId(sessionInstansiId.value) ??
            resolveInstansiFromUserContext(userContext.value),
    );

    /** Instansi aktif lengkap (id, kode, nama). */
    const activeInstansi = computed(() => userContext.value?.instansi ?? null);

    /** Jabatan aktif (penugasan utama). */
    const activeJabatan = computed(() => userContext.value?.jabatan ?? null);

    /** Organisasi unit dari jabatan aktif. */
    const activeOrganisasi = computed(() => userContext.value?.organisasi ?? null);

    /** Daftar instansi picklist (`user_instansi`). */
    const instansiList = computed(() => {
        const rows = userContext.value?.instansi_list;
        return Array.isArray(rows) ? rows : [];
    });

    /** Sembunyikan Select instansi bila user hanya punya satu baris di `user_instansi`. */
    const showInstansiPicklist = computed(() => instansiList.value.length > 1);

    /**
     * Instansi untuk query: jabatan utama, atau baris terpilih picklist bila >1 instansi.
     * @param {object|null} [selectedRow] — `curInstansi` / baris Select
     * @param {number} [optionCount] — panjang opsi picklist (default: instansiList)
     */
    function toolbarInstansiId(selectedRow = null, optionCount = instansiList.value.length) {
        const rows = instansiList.value;
        const count = optionCount ?? rows.length;
        return resolveEffectiveInstansiId({
            picklistVisible: count > 1,
            selectedInstansiRow: selectedRow,
            primaryInstansiId: instansiId.value,
            singleInstansiRow: count === 1 ? rows[0] : null,
        });
    }

    /** Spread ke payload dispatcher: `{ instansi_id }` atau `{}`. */
    function requestPayload(extra = {}) {
        return {
            ...userInstansiRequestPayload({
                userContext: userContext.value,
                sessionInstansiId: sessionInstansiId.value,
            }),
            ...extra,
        };
    }

    /** Set cache sesi dari field instansi_id pada respons API. */
    function applyFromResponse(data) {
        const parsed = extractInstansiIdFromResponse(data);
        if (parsed != null) {
            sessionInstansiId.value = parsed;
        }
    }

    /** Reset cache sesi (mis. setelah ganti grup / logout modul). */
    function clearSessionInstansi() {
        sessionInstansiId.value = null;
    }

    /**
     * Segarkan `user_context` dari `/api/fw/boot` bila jabatan belum ada di Pinia
     * (mis. penugasan baru setelah login tanpa refresh halaman).
     */
    async function refreshUserContextIfNeeded() {
        const jid = parseInstansiId(activeJabatan.value?.jabatan_id);
        if (jid != null || bootRefreshAttempted.value) {
            return;
        }
        bootRefreshAttempted.value = true;
        try {
            await auth.boot();
        } catch {
            /* boot gagal — biarkan pemanggil tangani error API */
        }
    }

    return {
        instansiId,
        userContext,
        activeInstansi,
        activeJabatan,
        activeOrganisasi,
        instansiList,
        showInstansiPicklist,
        toolbarInstansiId,
        sessionInstansiId,
        requestPayload,
        applyFromResponse,
        clearSessionInstansi,
        refreshUserContextIfNeeded,
        resolveFromContext: () => resolveInstansiFromUserContext(userContext.value),
    };
}
