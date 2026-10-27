/**
 * Helper lokal modul dashboard-procurement (pesan + deep-link + own-data).
 */

import type { Knex } from 'knex';

/** Pesan user-facing modul. */
export const DASH_PROC_MSG = {
    TENANT: 'Sesi organisasi tidak ditemukan. Silakan masuk ulang.',
    NOT_AVAILABLE: 'Data dashboard belum siap. Hubungi administrator.',
    VENDOR_OWN: 'Data vendor Anda tidak ditemukan.',
} as const;

/** Kolom yang diizinkan untuk pengurutan daftar tender. */
export const TENDER_SORT = [
    'paket_tanggal_mulai',
    'paket_judul',
    'organisasi_nama',
    'metode_nama',
    'paket_pagu',
    'paket_hps',
    'tahap_nama',
    'tenggat',
    'perlu_tindakan',
    'paket_status',
] as const;

export type TenderFilter = {
    tahun: number;
    tgl_from: string | null;
    tgl_to: string | null;
    organisasi_id: string | null;
    metode_id: string | null;
    jenis_pengadaan_id: string | null;
    tahap_id: string | null;
    status: string | null;
    publish: 'sudah' | 'belum' | null;
    pic_user_id: string | null;
    q: string | null;
};

/** Pemetaan tipe dokumen approval → module_id FW untuk deep-link. */
const TIPE_TO_MODULE: Record<string, string> = {
    request: 'request',
    plan: 'plan',
    bast: 'contract-bast',
    kontrak: 'contract-closure',
    po_spk: 'contract-closure',
    agreement: 'contract-closure',
    evaluasi: 'evaluasi',
    penetapan: 'penetapan',
    vendor_blacklist: 'vendor',
    blacklist: 'vendor',
    vendor: 'vendor',
    paket: 'paket',
};

/** Ubah tipe dokumen approval menjadi path deep-link modul FW. */
export function deepLinkForTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '')
        .trim()
        .toLowerCase();
    const moduleId = TIPE_TO_MODULE[key] ?? 'dashboard-procurement';
    return `/m/${moduleId}`;
}

/** Label tampilan tipe dokumen. */
export function labelTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim();
    if (!key) return 'Dokumen';
    return key.replace(/_/g, ' ');
}

/** Ambil angka dari hasil count/sum Knex. */
export function num(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Publish = tanggal publish paket terisi. */
export function sudahPublish(tanggal: unknown): boolean {
    return String(tanggal ?? '').trim() !== '';
}

/** Normalisasi Date atau string ISO ke tanggal kalender UTC `YYYY-MM-DD`. */
export function toIsoDay(value: unknown): string | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        const y = value.getUTCFullYear();
        const m = String(value.getUTCMonth() + 1).padStart(2, '0');
        const d = String(value.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const s = String(value).trim();
    const head = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (head) {
        return `${head[1]}-${head[2]}-${head[3]}`;
    }
    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return null;
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Tenggat aktif: tanggal selesai tahap ongoing, fallback tanggal selesai paket. */
export function resolveTenggat(input: {
    tahapSelesai: unknown;
    paketSelesai: unknown;
}): { tenggat: string | null; sumber: 'tahap' | 'paket' | null } {
    const tahap = toIsoDay(input.tahapSelesai);
    if (tahap) {
        return { tenggat: tahap, sumber: 'tahap' };
    }
    const paket = toIsoDay(input.paketSelesai);
    if (paket) {
        return { tenggat: paket, sumber: 'paket' };
    }
    return { tenggat: null, sumber: null };
}

/** Milidetik UTC tengah malam untuk string `YYYY-MM-DD`. */
function utcMidnightMs(isoDay: string): number {
    const [y, mo, d] = isoDay.split('-').map(Number);
    return Date.UTC(y, mo - 1, d);
}

/** Label relatif tenggat terhadap hari acuan (UTC midnight). */
export function hariRelatif(tenggat: string | null, today: string): string {
    if (!tenggat) {
        return '—';
    }
    const diff = Math.round((utcMidnightMs(tenggat) - utcMidnightMs(today)) / 86400000);
    if (diff === 0) return 'Hari ini';
    if (diff === 1) return 'Besok';
    if (diff > 1) return `Dalam ${diff} hari`;
    return `${Math.abs(diff)} hari lewat`;
}

/** True bila tenggat terisi dan sudah jatuh tempo atau jatuh tempo hari ini. */
export function isPerluTindakan(tenggat: string | null, today: string): boolean {
    if (!tenggat) return false;
    return tenggat <= today;
}

/** Seri 12 bucket bulan (Jan–Des) bernilai nol. */
export function emptyBulanSeries(): number[] {
    return Array.from({ length: 12 }, () => 0);
}

/** Tambah jumlah ke bucket bulan bila tahun tanggal cocok dengan filter tahun. */
export function bumpBulan(series: number[], isoOrDate: unknown, tahun: number, amount = 1): void {
    const day = toIsoDay(isoOrDate);
    if (!day) return;
    const y = Number(day.slice(0, 4));
    if (y !== tahun) return;
    const monthIdx = Number(day.slice(5, 7)) - 1;
    if (monthIdx < 0 || monthIdx > 11) return;
    series[monthIdx] += amount;
}

/** Kelompok kartu proses. Status lain dikembalikan apa adanya. */
export function kelompokProsesPaket(status: string): 'gagal' | 'berjalan' | string {
    if (status === 'dibatalkan' || status === 'tender_ulang') return 'gagal';
    if (status === 'published' || status === 'berjalan' || status === 'evaluasi') return 'berjalan';
    return status;
}

/** Bersihkan nilai filter menjadi teks non-kosong atau null. */
function bersih(v: unknown): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s;
}

/** Filter daftar tender. `pic_saya` menimpa pic yang dikirim klien. */
export function parseTenderFilter(params: Record<string, unknown>, userId: string, tahunIni: number): TenderFilter {
    const tahunRaw = Number(params.tahun);
    const publishRaw = bersih(params.publish);
    const publish = publishRaw === 'sudah' || publishRaw === 'belum' ? publishRaw : null;
    const picSaya = params.pic_saya === true || params.pic_saya === '1' || params.pic_saya === 1;
    return {
        tahun: Number.isInteger(tahunRaw) && tahunRaw >= 2000 && tahunRaw <= 2100 ? tahunRaw : tahunIni,
        tgl_from: bersih(params.tgl_from),
        tgl_to: bersih(params.tgl_to),
        organisasi_id: bersih(params.organisasi_id),
        metode_id: bersih(params.metode_id),
        jenis_pengadaan_id: bersih(params.jenis_pengadaan_id),
        tahap_id: bersih(params.tahap_id),
        status: bersih(params.status),
        publish,
        pic_user_id: picSaya ? userId : bersih(params.pic_user_id),
        q: bersih(params.q),
    };
}

/** Narasi bawah halaman. */
export function insightTender(input: {
    metodeTeratas: string | null;
    persenMetode: number | null;
    tahapTeratas: string | null;
    gagal: number;
    belumPublish: number;
}): string[] {
    const metode = input.metodeTeratas
        ? `Metode yang paling banyak adalah ${input.metodeTeratas}${input.persenMetode === null ? '' : ` (${input.persenMetode}%).`}`
        : 'Belum ada paket pada filter ini.';
    const tahap = input.tahapTeratas
        ? `Tahap yang sedang paling ramai adalah ${input.tahapTeratas}.`
        : 'Tidak ada tahap yang sedang berjalan.';
    const lanjut = `Perlu perhatian: ${input.gagal} paket gagal atau diulang, dan ${input.belumPublish} paket belum dipublikasikan.`;
    return [metode, tahap, lanjut];
}

/** Apakah user masuk group vendor. */
export async function isVendorGroupUser(knex: Knex, userId: string): Promise<boolean> {
    if (!userId) return false;
    if (!(await knex.schema.hasTable('fw_group_has_users'))) return false;
    const row = await knex('fw_group_has_users')
        .where({ user_id: userId, group_id: 'vendor' })
        .first();
    return Boolean(row);
}

/** vendor_id milik user lewat vendor_user (null bila tidak terhubung). */
export async function resolveOwnVendorId(knex: Knex, userId: string): Promise<string | null> {
    if (!userId) return null;
    if (!(await knex.schema.hasTable('vendor_user'))) return null;
    const row = (await knex('vendor_user').where({ user_id: userId }).first()) as
        | { vendor_id?: string }
        | undefined;
    return row?.vendor_id ? String(row.vendor_id) : null;
}
