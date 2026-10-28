/** Aturan murni filter, status, scope, insight, dan urutan dashboard permintaan. */

/** Nama bulan singkat untuk tren tahunan. */
export const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Kolom daftar monitoring yang aman untuk diteruskan ke query. */
export const MONITORING_SORT = {
    created_at: 'r.created_at',
    request_hps: 'r.request_hps',
    organisasi_nama: 'o.organisasi_nama',
    metode_nama: 'mm.metode_nama',
} as const;

/** Grup yang memperoleh pandangan seluruh tenant. */
const TENANT_GROUPS = new Set(['developer', 'admin-sistem', 'tim-pengadaan', 'approver']);

/** Kolom tenant PR — request.instansi_id sudah di-drop (skrip 386); scope lewat organisasi. */
export const REQUEST_TENANT_COLUMN = 'o.instansi_id';

/** Bentuk filter terverifikasi untuk seluruh action. */
export type PermintaanFilter = {
    tahun: number;
    organisasi_id: string | null;
    metode_id: string | null;
    status: string | null;
    q: string | null;
    tgl_from: string | null;
    tgl_to: string | null;
    page: number;
    limit: number;
    sort_field: keyof typeof MONITORING_SORT;
    sort_order: 'asc' | 'desc';
};

/** Lingkup baris hasil resolusi grup dan jabatan pengguna. */
export type OrganisationScope = {
    kind: 'tenant' | 'organisation';
    organisationIds: string[];
    empty: boolean;
    message: string;
};

/** Bersihkan nilai menjadi teks non-kosong atau null. */
function teks(value: unknown, max = 200): string | null {
    const result = String(value ?? '').trim().slice(0, max);
    return result || null;
}

/** Terima tanggal ISO saja agar binding periode konsisten di PostgreSQL. */
function tanggal(value: unknown): string | null {
    const result = teks(value, 10);
    return result && /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : null;
}

/** Parse filter dashboard dengan batas tahun dan paginasi defensif. */
export function parsePermintaanFilter(
    input: Record<string, unknown> | null | undefined,
    currentYear = new Date().getFullYear(),
): PermintaanFilter {
    const source = input && typeof input === 'object' ? input : {};
    const requestedYear = Number(source.tahun);
    const page = Math.max(Number(source.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(source.limit ?? 10) || 10, 1), 100);
    const sortRaw = String(source.sort_field ?? 'created_at') as keyof typeof MONITORING_SORT;
    return {
        tahun: Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100
            ? requestedYear
            : currentYear,
        organisasi_id: teks(source.organisasi_id),
        metode_id: teks(source.metode_id),
        status: teks(source.status, 50)?.toLowerCase() ?? null,
        q: teks(source.q),
        tgl_from: tanggal(source.tgl_from),
        tgl_to: tanggal(source.tgl_to),
        page,
        limit,
        sort_field: Object.hasOwn(MONITORING_SORT, sortRaw) ? sortRaw : 'created_at',
        sort_order: String(source.sort_order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc',
    };
}

/** Kelompokkan status request ke lima kartu bisnis. */
export function kelompokStatusRequest(status: unknown): 'draft' | 'perlu_review' | 'koreksi' | 'ditolak' | 'disetujui' | 'lain' {
    const key = String(status ?? '').trim().toLowerCase();
    if (key === 'draft') return 'draft';
    if (key === 'pending' || key === 'dikirim') return 'perlu_review';
    if (key === 'dikembalikan') return 'koreksi';
    if (key === 'ditolak') return 'ditolak';
    if (key === 'disetujui') return 'disetujui';
    return 'lain';
}

/** Hitung persen satu desimal; total nol tidak dipaksakan menjadi nol persen. */
export function persen(value: number, total: number): number | null {
    if (!Number.isFinite(total) || total <= 0) return null;
    return Math.round((Number(value || 0) / total) * 1000) / 10;
}

/** Resolve kolom dan arah urutan hanya dari whitelist. */
export function resolveMonitoringSort(field: unknown, direction: unknown): { column: string; dir: 'asc' | 'desc' } {
    const key = String(field ?? 'created_at') as keyof typeof MONITORING_SORT;
    return {
        column: MONITORING_SORT[key] ?? MONITORING_SORT.created_at,
        dir: String(direction ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc',
    };
}

/** Tentukan lingkup tenant atau himpunan organisasi pemohon tanpa query. */
export function resolveOrganisationScope(groups: readonly string[], organisationIds: readonly string[]): OrganisationScope {
    const normalizedGroups = groups.map((item) => String(item).trim().toLowerCase());
    if (normalizedGroups.some((group) => TENANT_GROUPS.has(group))) {
        return { kind: 'tenant', organisationIds: [], empty: false, message: '' };
    }
    const ids = [...new Set(organisationIds.map((item) => String(item).trim()).filter(Boolean))];
    if (normalizedGroups.includes('unit-pemohon') && ids.length) {
        return { kind: 'organisation', organisationIds: ids, empty: false, message: '' };
    }
    return {
        kind: 'organisation',
        organisationIds: [],
        empty: true,
        message: 'Organisasi Anda belum tercatat. Hubungi administrator untuk melengkapi data jabatan.',
    };
}

/** Susun maksimal tiga insight ringkas dari agregat yang sama dengan widget. */
export function buildPermintaanInsight(input: {
    metodeNama: string | null;
    metodeJumlah: number;
    disetujui: number;
    belumSelesai: number;
    organisasiPerhatian: string | null;
    organisasiPerhatianJumlah: number;
}): string[] {
    const first = input.metodeNama
        ? `Metode yang paling sering digunakan adalah ${input.metodeNama} (${input.metodeJumlah} permintaan).`
        : 'Belum ada permintaan pada filter ini.';
    const second = `${input.disetujui} permintaan disetujui, sementara ${input.belumSelesai} masih memerlukan tindak lanjut.`;
    const third = input.organisasiPerhatian
        ? `${input.organisasiPerhatian} memiliki draft dan penolakan terbanyak (${input.organisasiPerhatianJumlah} permintaan).`
        : 'Belum ada organisasi dengan draft atau penolakan pada filter ini.';
    return [first, second, third].slice(0, 3);
}
