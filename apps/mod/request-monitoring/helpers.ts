/** Pesan user-facing modul monitoring PR. */
export const MONITOR_MSG = {
    NOT_AVAILABLE: 'Daftar monitoring Purchase Request belum tersedia. Hubungi administrator.',
    CHECK_FAILED: 'Filter yang dipilih tidak valid.',
    TENANT_MISSING: 'Instansi pada penempatan jabatan Anda belum terpasang. Hubungi administrator.',
} as const;

/** Status PR yang masih berjalan untuk pantauan pengadaan. */
export const RUNNING_STATUSES = ['dikirim', 'pending', 'disetujui'] as const;

/** Satu status berjalan. */
export type RunningStatus = (typeof RUNNING_STATUSES)[number];

/** Kolom urut yang diizinkan (kunci UI → kolom SQL). */
const SORT_COLUMNS = {
    nomor: 'r.request_nomor',
    judul: 'r.request_judul',
    unit: 'org.organisasi_nama',
    jenis: 'jp.jenis_pengadaan_nama',
    tanggal: 'r.request_tanggal',
    hps: 'r.request_hps',
    status: 'r.request_status',
} as const;

/** True bila nilai adalah status berjalan. */
export function isRunningStatus(value: unknown): value is RunningStatus {
    return (RUNNING_STATUSES as readonly string[]).includes(String(value ?? '').trim().toLowerCase());
}

/** Filter status: kosong = semua berjalan; selain itu harus salah satu status berjalan. */
export function parseStatusFilter(raw: unknown): { ok: true; status: RunningStatus | null } | { ok: false } {
    const status = String(raw ?? '').trim().toLowerCase();
    if (status === '') return { ok: true, status: null };
    if (!isRunningStatus(status)) return { ok: false };
    return { ok: true, status };
}

/** Filter tahun: kosong atau bilangan 1900–3000. */
export function parseTahunFilter(raw: unknown): { ok: true; tahun: number | null } | { ok: false } {
    const text = String(raw ?? '').trim();
    if (text === '') return { ok: true, tahun: null };
    const tahun = Number(text);
    if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) return { ok: false };
    return { ok: true, tahun };
}

/** Filter organisasi pengusul: kosong atau UUID. */
export function parseOrganisasiFilter(raw: unknown): { ok: true; id: string | null } | { ok: false } {
    const id = String(raw ?? '').trim();
    if (id === '') return { ok: true, id: null };
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false };
    return { ok: true, id };
}

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (pakai urutan default). */
export function resolveMonitorSort(
    field: unknown,
    order: unknown,
    joins: { hasUnit?: boolean; hasJenis?: boolean; hasNomor?: boolean; hasTanggal?: boolean },
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(SORT_COLUMNS, key)) return null;
    if (key === 'unit' && !joins.hasUnit) return null;
    if (key === 'jenis' && !joins.hasJenis) return null;
    if (key === 'nomor' && joins.hasNomor === false) return null;
    if (key === 'tanggal' && joins.hasTanggal === false) return null;
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: SORT_COLUMNS[key as keyof typeof SORT_COLUMNS], dir };
}
