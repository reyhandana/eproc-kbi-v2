import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import type { StageContext } from './stages/types.js';

/** Pesan pengguna modul kertas kerja pengadaan. */
export const PROCESS_MSG = {
    PAKET_REQUIRED: 'Pilih paket pengadaan terlebih dahulu.',
    PAKET_NOT_FOUND: 'Paket pengadaan tidak ditemukan.',
    TAHAP_REQUIRED: 'Pilih tahap pengadaan terlebih dahulu.',
    TAHAP_NOT_FOUND: 'Tahap tidak ditemukan pada paket ini.',
    TAHAP_KODE_SALAH: 'Tahap yang dipilih tidak sesuai aksi ini.',
    TAHAP_STATUS_OPEN: 'Tahap hanya dapat dibuka jika statusnya masih menunggu.',
    TAHAP_STATUS_CLOSE: 'Tahap hanya dapat ditutup jika sedang berjalan.',
    TAHAP_STATUS_SKIP: 'Hanya tahap yang belum dibuka yang dapat dilewati.',
    TAHAP_STATUS_UNSKIP: 'Hanya tahap yang dilewati yang dapat dikembalikan.',
    TAHAP_KEMBALI_STATUS: 'Hanya tahap yang sedang berjalan atau belum dimulai yang dapat dikembalikan ke tahap sebelumnya.',
    TAHAP_KEMBALI_BUKAN_AKTIF: 'Pengembalian hanya dapat dilakukan dari tahap yang sedang aktif.',
    TAHAP_KEMBALI_TIDAK_ADA: 'Tidak ada tahap sebelumnya yang sudah selesai untuk dibuka ulang.',
    TAHAP_KEMBALI_LANJUT: 'Pengembalian tidak dapat dilakukan karena ada tahap setelahnya yang sudah berjalan atau selesai.',
    TAHAP_WAJIB_SKIP: 'Tahap wajib tidak dapat dilewati.',
    TAHAP_SKIP_ALASAN: 'Alasan melewati tahap wajib diisi.',
    TAHAP_DUPLIKAT: 'Tahap ini sudah ada pada paket. Pilih tahap lain.',
    TAHAP_KUAL_SATU: 'Tahap kualifikasi hanya boleh satu. Bila sebelum Bidding berarti Prakualifikasi; bila sesudah berarti Pascakualifikasi.',
    TAHAP_KATALOG_NOT_FOUND: 'Tahap dari katalog tidak ditemukan.',
    TAHAP_AFTER_NOT_FOUND: 'Posisi sisip tidak valid pada paket ini.',
    TAHAP_PREV_BELUM: 'Tahap sebelumnya harus ditutup dulu sebelum membuka tahap ini.',
    TAHAP_ADA_ONGOING: 'Masih ada tahap lain yang sedang berjalan. Tutup tahap itu dulu.',
    PAKET_TIDAK_AKTIF: 'Paket harus sudah diumumkan atau sedang berjalan untuk mengelola tahap.',
    AKTUAL_BUKA_REQUIRED: 'Tanggal aktual pembukaan tahap wajib diisi.',
    AKTUAL_TUTUP_REQUIRED: 'Tanggal aktual penutupan tahap wajib diisi.',
    AKTUAL_INVALID: 'Tanggal aktual tidak valid.',
} as const;

/** Format UUID v1–v5 (validasi ringan sebelum query). */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Status paket yang boleh buka/tutup tahap. */
export const PAKET_AKTIF = new Set(['published', 'berjalan', 'evaluasi']);

/** Jalankan query opsional; galat/tabel belum ada → nilai cadangan (ringkasan tidak boleh menggagalkan kertas kerja). */
export async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await fn();
    } catch {
        return fallback;
    }
}

/** Angka dari nilai DB (numeric berbentuk string); null bila kosong/tidak valid. */
export function numOrNull(v: unknown): number | null {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** Teks bersih atau null. */
export function textOrNull(v: unknown): string | null {
    const t = v == null ? '' : String(v).trim();
    return t || null;
}

/** Ambil baris tahap milik paket; opsional cek kode tahap. */
export async function fetchTahap(
    knex: Knex,
    tenantId: string,
    paketId: string,
    tahapId: string,
    expectedKode: string | null = null,
) {
    const paket = (await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first('paket_id', 'paket_status')) as
        | Record<string, unknown>
        | undefined;
    if (!paket) throw errValidate(PROCESS_MSG.PAKET_NOT_FOUND);
    const tahap = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_tahap_id', tahapId)
        .where('t.paket_id', paketId)
        .first(
            't.paket_tahap_id',
            't.paket_tahap_status',
            't.paket_tahap_urutan',
            't.paket_tahap_wajib',
            't.paket_tahap_mulai',
            't.paket_tahap_selesai',
            't.paket_tahap_dibuka_pada',
            't.paket_tahap_ditutup_pada',
            'mt.tahap_kode',
            'mt.tahap_nama',
        )) as Record<string, unknown> | undefined;
    if (!tahap) throw errValidate(PROCESS_MSG.TAHAP_NOT_FOUND);
    const kode = String(tahap.tahap_kode ?? '').toLowerCase();
    if (expectedKode && kode !== expectedKode.toLowerCase()) {
        throw errValidate(PROCESS_MSG.TAHAP_KODE_SALAH);
    }
    return { paket, tahap, kode };
}

/**
 * Hambatan buka tahap (sequential): semua tahap berurutan lebih kecil harus closed/skipped,
 * dan tidak boleh ada tahap lain yang ongoing.
 */
export async function collectOpenBlockers(
    knex: Knex,
    paketId: string,
    tahapId: string,
    urutan: number,
): Promise<string[]> {
    const blockers: string[] = [];
    const prev = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_id', paketId)
        .where('t.paket_tahap_urutan', '<', urutan)
        .whereNotIn('t.paket_tahap_status', ['closed', 'skipped'])
        .orderBy('t.paket_tahap_urutan', 'asc')
        .select('mt.tahap_nama', 'mt.tahap_kode', 't.paket_tahap_status')) as Record<string, unknown>[];
    if (prev.length) {
        const names = prev.map((r) => String(r.tahap_nama ?? r.tahap_kode ?? 'tahap')).join(', ');
        blockers.push(`${PROCESS_MSG.TAHAP_PREV_BELUM} (${names})`);
    }
    const ongoing = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_id', paketId)
        .where('t.paket_tahap_status', 'ongoing')
        .whereNot('t.paket_tahap_id', tahapId)
        .select('mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown>[];
    if (ongoing.length) {
        const names = ongoing.map((r) => String(r.tahap_nama ?? r.tahap_kode ?? 'tahap')).join(', ');
        blockers.push(`${PROCESS_MSG.TAHAP_ADA_ONGOING} (${names})`);
    }
    return blockers;
}

/** Muat konteks tahap untuk handler: paket (kode, judul, status, metode) + baris tahap + kode metode. */
export async function loadStageContext(
    knex: Knex,
    tenantId: string,
    paketId: string,
    tahapId: string,
    userId: string,
    expectedKode: string | null = null,
): Promise<StageContext & { metodeNama: string | null }> {
    const { tahap, kode } = await fetchTahap(knex, tenantId, paketId, tahapId, expectedKode);
    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first('paket_id', 'paket_kode', 'paket_judul', 'paket_status', 'metode_id')) as Record<string, unknown>;
    const metode = paket.metode_id
        ? await safe(
              () =>
                  knex(MD_TABLE.metode).where({ metode_id: paket.metode_id }).first('metode_kode', 'metode_nama') as Promise<
                      Record<string, unknown> | undefined
                  >,
              undefined,
          )
        : undefined;
    return {
        knex,
        tenantId,
        paketId,
        tahapId,
        tahapKode: kode,
        paket,
        tahap,
        metodeKode: String(metode?.metode_kode ?? ''),
        metodeNama: metode?.metode_nama ? String(metode.metode_nama) : null,
        userId,
    };
}

/** Penyedia peserta paket: undangan ∪ paket_vendor (urut nama). Dipakai ringkasan tahap berbasis peserta. */
export async function pesertaPaket(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<{ vendor_id: string; vendor_nama: string }[]> {
    const res = await knex.raw(
        `SELECT v.vendor_id, v.vendor_nama
           FROM vendor v
          WHERE v.tenant_id = ? AND v.vendor_id IN (
                SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
                UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?)
          ORDER BY v.vendor_nama ASC`,
        [tenantId, paketId, tenantId, paketId, tenantId],
    );
    return ((res.rows ?? []) as Record<string, unknown>[]).map((r) => ({
        vendor_id: String(r.vendor_id),
        vendor_nama: String(r.vendor_nama ?? ''),
    }));
}

/** Pil sel tabel (teks + nada) untuk panel ringkasan. */
export function pill(t: string, tone: 'success' | 'warn' | 'danger' | 'info' | 'muted' = 'muted') {
    return { t, tone };
}

/** Kartu KPI untuk panel ringkasan. */
export function kpiCard(label: string, value: string | number, hint = '', tone = '') {
    return { label, value, hint, tone };
}
