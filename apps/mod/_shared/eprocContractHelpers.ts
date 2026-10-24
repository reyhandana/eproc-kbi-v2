import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi pelaksanaan kontrak untuk pengguna. */
export const CONTRACT_MSG = {
    STATUS_UNKNOWN: 'Status kontrak tidak dikenal.',
    WEIGHT_SUM: 'Total bobot milestone yang aktif harus 100%.',
    WEIGHT_INVALID: 'Bobot milestone harus berupa angka.',
    WEIGHT_NEGATIVE: 'Bobot milestone tidak boleh negatif.',
    NOT_FOUND: 'Kontrak tidak ditemukan.',
    NOT_AVAILABLE: 'Data kontrak belum tersedia.',
    ACTIVATE_DENIED: 'Kontrak pada status ini tidak dapat diaktifkan.',
    META_DENIED: 'Data kontrak pada status ini tidak dapat diubah.',
    META_EMPTY: 'Tidak ada data yang diubah.',
    META_UNAVAILABLE: 'Perubahan ini belum dapat disimpan.',
    OWN_ONLY: 'Anda hanya dapat melihat kontrak penyedia Anda.',
    PIC_ONLY: 'Anda hanya dapat melihat kontrak yang menjadi tanggung jawab Anda.',
    VENDOR_MUTATE: 'Penyedia tidak dapat mengubah data kontrak ini.',
    TYPE_INVALID: 'Jenis kontrak tidak dikenal.',
    PROGRESS_METHOD: 'Metode progres tidak dikenal.',
    PAYMENT_METHOD: 'Metode pembayaran tidak dikenal.',
    DATE_INVALID: 'Tanggal tidak valid.',
    YEAR_INVALID: 'Tahun tidak valid.',
    PERIODE_ORDER: 'Tanggal selesai tidak boleh sebelum tanggal mulai.',
    GARANSI_ORDER: 'Akhir garansi tidak boleh sebelum awal garansi.',
    CURRENCY_INVALID: 'Kode mata uang harus tiga huruf.',
    TITLE_LONG: 'Judul kontrak terlalu panjang.',
    NOTE_LONG: 'Catatan pajak terlalu panjang.',
    PIC_LONG: 'Penanggung jawab tidak valid.',
    UNIT_INVALID: 'Unit tidak valid.',
    VENDOR_INVALID: 'Penyedia tidak valid.',
} as const;

/** Status header yang dipakai modul pelaksanaan. */
export const CONTRACT_STATUSES = [
    'draft',
    'pending_approval',
    'active',
    'completed',
    'closed',
    'suspended',
    'terminated',
    'expired',
    'cancelled',
] as const;

/** Status penutupan lama ke status pelaksanaan (desain §3). */
const CONTRACT_STATUS_LEGACY: Record<string, string> = {
    draft: 'draft',
    berjalan: 'active',
    selesai: 'completed',
    dibatalkan: 'cancelled',
};

/** Satu milestone yang dihitung ke total bobot. */
export type MilestoneWeightInput = {
    weight: number | string | null | undefined;
    active?: boolean;
};

/** Toleransi jumlah bobot agar pecahan desimal tetap dianggap 100. */
const WEIGHT_SUM_TOLERANCE = 0.0001;

/**
 * Menormalkan status header kontrak.
 * Nilai lama penutupan dipetakan; nilai kanonik diteruskan; selain itu ditolak.
 */
export function mapLegacyContractStatus(status: string | null | undefined): string {
    const raw = String(status ?? '').trim().toLowerCase();
    if (!raw) throw errValidate(CONTRACT_MSG.STATUS_UNKNOWN);
    if (Object.prototype.hasOwnProperty.call(CONTRACT_STATUS_LEGACY, raw)) {
        return CONTRACT_STATUS_LEGACY[raw];
    }
    if ((CONTRACT_STATUSES as readonly string[]).includes(raw)) return raw;
    throw errValidate(CONTRACT_MSG.STATUS_UNKNOWN);
}

/** Mengubah bobot angka atau teks menjadi angka. */
function parseMilestoneWeight(weight: number | string | null | undefined): number {
    if (typeof weight === 'number') {
        if (!Number.isFinite(weight)) throw errValidate(CONTRACT_MSG.WEIGHT_INVALID);
        return weight;
    }
    const text = String(weight ?? '').trim();
    if (!text) throw errValidate(CONTRACT_MSG.WEIGHT_INVALID);
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) throw errValidate(CONTRACT_MSG.WEIGHT_INVALID);
    return parsed;
}

/**
 * Menolak setup milestone berbobot bila yang aktif tidak berjumlah 100%.
 * Baris `active: false` tidak dihitung. Tanpa baris aktif juga ditolak.
 */
export function assertMilestoneWeightsSum100(milestones: readonly MilestoneWeightInput[]): void {
    let sum = 0;
    let counted = 0;
    for (const row of milestones) {
        if (row.active === false) continue;
        const weight = parseMilestoneWeight(row.weight);
        if (weight < 0) throw errValidate(CONTRACT_MSG.WEIGHT_NEGATIVE);
        sum += weight;
        counted += 1;
    }
    if (counted === 0 || Math.abs(sum - 100) > WEIGHT_SUM_TOLERANCE) {
        throw errValidate(CONTRACT_MSG.WEIGHT_SUM);
    }
}

/**
 * Akses vendor ke satu kontrak, murni tanpa basis data.
 * Pemanggil sudah menyelesaikan user menjadi vendor_id dan vendor pemilik kontrak.
 */
export function canVendorAccessContract(
    vendorId: string | null | undefined,
    contractVendorId: string | null | undefined,
): boolean {
    const actorVendorId = String(vendorId ?? '').trim();
    const ownerVendorId = String(contractVendorId ?? '').trim();
    if (!actorVendorId || !ownerVendorId) return false;
    return actorVendorId === ownerVendorId;
}

/** Jenis kontrak pelaksanaan. */
export const CONTRACT_TYPES = ['barang', 'jasa', 'konstruksi'] as const;

/** Metode progres yang diizinkan pada header. */
export const CONTRACT_PROGRESS_METHODS = ['weighted_milestone', 'volume', 'deliverable'] as const;

/** Metode pembayaran yang diizinkan pada header. */
export const CONTRACT_PAYMENT_METHODS = ['termin', 'milestone', 'manual'] as const;

/** Status yang boleh diaktifkan menjadi active. */
export const CONTRACT_ACTIVATABLE_STATUSES = ['draft', 'pending_approval'] as const;

/** Status yang masih boleh diubah metanya. */
export const CONTRACT_META_EDITABLE_STATUSES = ['draft', 'pending_approval', 'active', 'suspended'] as const;

/** Kunci isian meta yang diterima hub pelaksanaan. */
const CONTRACT_META_KEYS = [
    'contract_title',
    'contract_type',
    'owner_unit_id',
    'pic_user_id',
    'progress_method',
    'payment_method',
    'contract_mulai',
    'contract_selesai',
    'contract_garansi_mulai',
    'contract_garansi_selesai',
    'contract_mata_uang',
    'contract_pajak_catatan',
] as const;

/** Satu kunci isian meta header. */
type ContractMetaKey = (typeof CONTRACT_META_KEYS)[number];

/** UUID unit pemilik kontrak. */
const UNIT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Tanggal kalender tanpa jam. */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Kolom urut daftar kontrak (kunci UI → kolom SQL). */
export const CONTRACT_SORT_COLUMNS = {
    nomor: 'c.contract_nomor',
    judul: 'c.contract_title',
    vendor: 'v.vendor_nama',
    unit: 'org.organisasi_nama',
    jenis: 'c.contract_type',
    mulai: 'c.contract_mulai',
    selesai: 'c.contract_selesai',
    nilai: 'c.current_value',
    status: 'c.contract_status',
} as const;

/** Join yang tersedia saat mengurutkan daftar. */
export type ContractSortJoin = {
    hasTitle: boolean;
    hasVendor: boolean;
    hasUnit: boolean;
    hasType: boolean;
    hasCurrentValue: boolean;
};

/** Nada warna satu baris aktivitas. */
export type ContractAktivitasNada = 'info' | 'success' | 'warn' | 'danger';

/** Status kanonik boleh diaktifkan. Pemanggil memetakan nilai lama lebih dulu. */
export function canActivateContractStatus(status: string | null | undefined): boolean {
    return (CONTRACT_ACTIVATABLE_STATUSES as readonly string[]).includes(String(status ?? '').trim().toLowerCase());
}

/** Status kanonik masih boleh diubah metanya. */
export function canUpdateContractMetaStatus(status: string | null | undefined): boolean {
    return (CONTRACT_META_EDITABLE_STATUSES as readonly string[]).includes(String(status ?? '').trim().toLowerCase());
}

/** String kosong menjadi null. */
function blankToNull(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return text === '' ? null : text;
}

/** Tanggal opsional; selain YYYY-MM-DD ditolak. */
function optionalDate(value: unknown): string | null {
    const text = blankToNull(value);
    if (text === null) return null;
    const day = text.slice(0, 10);
    if (!ISO_DATE_RE.test(day)) throw errValidate(CONTRACT_MSG.DATE_INVALID);
    return day;
}

/** Nilai kosong atau anggota daftar; selain itu ditolak. */
function oneOf(value: unknown, allowed: readonly string[], message: string): string | null {
    const text = blankToNull(value);
    if (text === null) return null;
    const key = text.toLowerCase();
    if (!allowed.includes(key)) throw errValidate(message);
    return key;
}

/** Normalisasi satu field meta sesuai jenis kolomnya. */
function normalizeMetaField(key: ContractMetaKey, value: unknown): string | null {
    if (key === 'contract_title') {
        const text = blankToNull(value);
        if (text && text.length > 255) throw errValidate(CONTRACT_MSG.TITLE_LONG);
        return text;
    }
    if (key === 'contract_type') return oneOf(value, CONTRACT_TYPES, CONTRACT_MSG.TYPE_INVALID);
    if (key === 'progress_method') return oneOf(value, CONTRACT_PROGRESS_METHODS, CONTRACT_MSG.PROGRESS_METHOD);
    if (key === 'payment_method') return oneOf(value, CONTRACT_PAYMENT_METHODS, CONTRACT_MSG.PAYMENT_METHOD);
    if (key === 'owner_unit_id') {
        const text = blankToNull(value);
        if (text === null) return null;
        if (!UNIT_UUID_RE.test(text)) throw errValidate(CONTRACT_MSG.UNIT_INVALID);
        return text;
    }
    if (key === 'pic_user_id') {
        const text = blankToNull(value);
        if (text && text.length > 50) throw errValidate(CONTRACT_MSG.PIC_LONG);
        return text;
    }
    if (key === 'contract_mata_uang') {
        const text = blankToNull(value);
        if (text === null) return null;
        const code = text.toUpperCase();
        if (!/^[A-Z]{3}$/.test(code)) throw errValidate(CONTRACT_MSG.CURRENCY_INVALID);
        return code;
    }
    if (key === 'contract_pajak_catatan') {
        const text = blankToNull(value);
        if (text && text.length > 2000) throw errValidate(CONTRACT_MSG.NOTE_LONG);
        return text;
    }
    return optionalDate(value);
}

/** Tolak rentang tanggal terbalik bila kedua ujung ada di patch. */
function assertPatchDateOrder(
    patch: Record<string, string | null>,
    startKey: string,
    endKey: string,
    message: string,
): void {
    if (!Object.prototype.hasOwnProperty.call(patch, startKey) || !Object.prototype.hasOwnProperty.call(patch, endKey)) {
        return;
    }
    const start = patch[startKey];
    const end = patch[endKey];
    if (start && end && end < start) throw errValidate(message);
}

/**
 * Ambil isian meta yang dikirim klien.
 * Hanya kunci yang ada di payload; string kosong menjadi null.
 */
export function parseContractMetaPatch(
    input: Record<string, unknown> | null | undefined,
): Record<string, string | null> {
    const src = input && typeof input === 'object' ? input : {};
    const patch: Record<string, string | null> = {};
    let seen = 0;
    for (const key of CONTRACT_META_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
        seen += 1;
        patch[key] = normalizeMetaField(key, src[key]);
    }
    if (seen === 0) throw errValidate(CONTRACT_MSG.META_EMPTY);
    assertPatchDateOrder(patch, 'contract_mulai', 'contract_selesai', CONTRACT_MSG.PERIODE_ORDER);
    assertPatchDateOrder(patch, 'contract_garansi_mulai', 'contract_garansi_selesai', CONTRACT_MSG.GARANSI_ORDER);
    return patch;
}

/** Tolak tanggal selesai yang lebih awal dari tanggal mulai (kosong diabaikan). */
export function assertContractDateOrder(
    start: string | null | undefined,
    end: string | null | undefined,
    message: string,
): void {
    const a = String(start ?? '').slice(0, 10);
    const b = String(end ?? '').slice(0, 10);
    if (a && b && ISO_DATE_RE.test(a) && ISO_DATE_RE.test(b) && b < a) {
        throw errValidate(message);
    }
}

/** Urutan daftar: kunci whitelist + arah; tidak dikenal atau join belum ada → null. */
export function resolveContractSort(
    field: unknown,
    order: unknown,
    join: ContractSortJoin,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(CONTRACT_SORT_COLUMNS, key)) return null;
    if (key === 'judul' && !join.hasTitle) return null;
    if (key === 'vendor' && !join.hasVendor) return null;
    if (key === 'unit' && !join.hasUnit) return null;
    if (key === 'jenis' && !join.hasType) return null;
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    if (key === 'nilai' && !join.hasCurrentValue) {
        return { column: 'c.contract_nilai', dir };
    }
    return { column: CONTRACT_SORT_COLUMNS[key as keyof typeof CONTRACT_SORT_COLUMNS], dir };
}

/** Judul aktivitas header kontrak untuk panel riwayat. */
export function describeContractAktivitas(aksi: unknown): { judul: string; ikon: string; nada: ContractAktivitasNada } {
    const action = String(aksi ?? '').trim();
    if (action === 'activate') return { judul: 'Kontrak diaktifkan', ikon: 'pi pi-check-circle', nada: 'success' };
    if (action === 'update_meta') return { judul: 'Data kontrak diperbarui', ikon: 'pi pi-pencil', nada: 'info' };
    if (action === 'insert') return { judul: 'Kontrak dibuat', ikon: 'pi pi-plus', nada: 'info' };
    return { judul: 'Aktivitas kontrak', ikon: 'pi pi-circle', nada: 'info' };
}
