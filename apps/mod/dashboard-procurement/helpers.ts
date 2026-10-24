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
    'tahap_nama',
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
