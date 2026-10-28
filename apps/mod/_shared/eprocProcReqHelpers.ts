import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi domain Procurement Request untuk pengguna. */
export const PROC_REQ_MSG = {
    NOT_FOUND: 'Data Procurement Request tidak ditemukan.',
    NOT_AVAILABLE: 'Data Procurement Request belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    JUDUL_REQUIRED: 'Judul Procurement Request wajib diisi.',
    POLA_INVALID: 'Pola pembentukan tidak valid.',
    POLA_LOCKED: 'Pola pembentukan tidak dapat diubah setelah draft tersimpan.',
    STATUS_EDIT: 'Paket hanya dapat diubah saat berstatus Draft, Revisi, atau Disetujui (belum diumumkan).',
    STATUS_EDIT_PUBLISHED:
        'Paket yang sudah diumumkan hanya dapat diubah oleh superadmin dengan izin khusus.',
    STATUS_SUBMIT: 'Hanya Procurement Request berstatus draft atau dikembalikan yang dapat diajukan.',
    STATUS_HAPUS: 'Hanya Procurement Request berstatus draft, dikembalikan, atau ditolak yang dapat dihapus.',
    STATUS_BATAL: 'Hanya paket yang sudah disetujui (belum diumumkan) yang dapat dibatalkan dari tahap persetujuan.',
    STATUS_PUBLISH: 'Hanya paket berstatus Disetujui yang dapat diumumkan.',
    PUBLISH_MODE: 'Pilih mode pengumuman: langsung atau terjadwal.',
    JADWAL_REQUIRED: 'Tanggal dan waktu pengumuman wajib diisi untuk mode terjadwal.',
    JADWAL_PAST: 'Waktu pengumuman terjadwal harus setelah waktu sekarang.',
    ALASAN_BATAL: 'Alasan pembatalan wajib diisi.',
    ITEM_REQUIRED: 'Tambahkan minimal satu item pengadaan.',
    ITEM_NAMA: 'Nama item pengadaan wajib diisi.',
    ITEM_QTY: 'Jumlah item harus lebih besar dari nol.',
    ITEM_HARGA: 'Harga satuan tidak boleh negatif.',
    SUMBER_REQUIRED: 'Item dari Purchase Request wajib punya sumber alokasi yang sah.',
    SUMBER_INVALID: 'Sumber item tidak valid.',
    ALOKASI_LEBIH: 'Jumlah yang dialokasikan melebihi sisa jumlah pada sumber RUP.',
    PR_BELUM_SETUJU: 'Hanya Purchase Request yang sudah disetujui yang dapat dipakai.',
    RUP_BELUM_SIAP: 'Paket RUP harus berstatus draf atau disetujui dan belum dipakai Purchase Request atau Procurement Request lain.',
    POLA_PR_LANGSUNG: 'Pola PR langsung harus bersumber dari tepat satu Purchase Request.',
    POLA_KONSOLIDASI: 'Pola konsolidasi harus menggabungkan minimal dua Purchase Request berbeda.',
    POLA_PEMECAHAN: 'Pola pemecahan harus bersumber dari tepat satu Purchase Request.',
    METODE_REQUIRED: 'Metode pengadaan wajib dipilih.',
    HPS_ZERO: 'Total HPS harus lebih besar dari nol.',
    VENDOR_TIDAK_AKTIF: 'Penyedia yang diundang harus berstatus aktif.',
    SUBMIT_INCOMPLETE: 'Lengkapi data sebelum mengajukan',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    DUPLICATE: 'Data sudah ada.',
    DOKUMEN_REQUIRED: 'Jenis dokumen dan berkas wajib diisi.',
} as const;

/** Pola pembentukan ProcReq. */
export const PROC_REQ_POLA = ['pr_langsung', 'konsolidasi', 'pemecahan'] as const;
export type ProcReqPola = (typeof PROC_REQ_POLA)[number];

/**
 * Status paket digabung (ex-ProcReq + ex-paket tender).
 * Status pra-publish: draft…disetujui; pasca: published…selesai.
 */
export const PROC_REQ_STATUS = [
    'draft',
    'pending',
    'disetujui',
    'ditolak',
    'dikembalikan',
    'published',
    'berjalan',
    'evaluasi',
    'selesai',
    'dibatalkan',
    'tender_ulang',
] as const;
export type ProcReqStatus = (typeof PROC_REQ_STATUS)[number];

/** Status yang TIDAK lagi menahan alokasi qty pada sumber (alokasi dilepas). */
export const PROC_REQ_STATUS_LEPAS_ALOKASI: readonly string[] = ['ditolak', 'dibatalkan', 'tender_ulang'];

/** Tipe dokumen approval (tetap id lama agar instance existing cocok; dokumen_id = paket_id). */
export const PROC_REQ_TIPE_DOKUMEN = 'procurement_request';

/** Matriks transisi status gabungan (asal → tujuan yang boleh). */
const TRANSISI: Record<string, readonly string[]> = {
    draft: ['pending'],
    dikembalikan: ['pending'],
    // Review Paket: setuju = publish langsung; koreksi = dikembalikan (tolak tetap didukung engine).
    pending: ['published', 'disetujui', 'ditolak', 'dikembalikan'],
    disetujui: ['published', 'dibatalkan'],
    ditolak: [],
    published: ['berjalan', 'dibatalkan', 'tender_ulang'],
    berjalan: ['evaluasi', 'selesai', 'dibatalkan', 'tender_ulang'],
    evaluasi: ['selesai', 'dibatalkan', 'tender_ulang'],
    selesai: [],
    dibatalkan: [],
    tender_ulang: [],
};

/** Boleh berpindah dari status asal ke tujuan? */
export function canTransition(from: unknown, to: unknown): boolean {
    return (TRANSISI[String(from ?? '')] ?? []).includes(String(to ?? ''));
}

/** Lempar bila transisi status tidak diizinkan. */
export function assertTransition(from: unknown, to: unknown): void {
    if (!canTransition(from, to)) {
        throw errValidate(PROC_REQ_MSG.CHECK_FAILED);
    }
}

/** Status yang boleh diubah user biasa (tim pengadaan) lewat `proc_req_update`. */
export const PROC_REQ_STATUS_EDIT_USER: readonly string[] = ['draft', 'dikembalikan', 'disetujui'];

/**
 * Status pasca-pengumuman: hanya superadmin lewat action `proc_req_update_published`.
 * (published … tender_ulang; bukan dibatalkan.)
 */
export const PROC_REQ_STATUS_EDIT_PUBLISHED: readonly string[] = [
    'published',
    'berjalan',
    'evaluasi',
    'selesai',
    'tender_ulang',
];

/** Action RBAC khusus ubah paket yang sudah diumumkan. */
export const PROC_REQ_ACTION_UPDATE_PUBLISHED = 'proc_req_update_published';

/** Status boleh diubah user biasa? */
export function canEditProcReqAsUser(status: unknown): boolean {
    return PROC_REQ_STATUS_EDIT_USER.includes(String(status ?? ''));
}

/** Status terkunci pasca-publish (butuh action khusus)? */
export function isProcReqPublishedLocked(status: unknown): boolean {
    return PROC_REQ_STATUS_EDIT_PUBLISHED.includes(String(status ?? ''));
}

/** Pastikan status boleh diubah user biasa (bukan jalur published). */
export function assertProcReqEditable(status: unknown): void {
    if (!canEditProcReqAsUser(status)) {
        if (isProcReqPublishedLocked(status)) {
            throw errValidate(PROC_REQ_MSG.STATUS_EDIT_PUBLISHED);
        }
        throw errValidate(PROC_REQ_MSG.STATUS_EDIT);
    }
}

/** Pastikan status boleh diajukan. */
export function assertProcReqSubmittable(status: unknown): void {
    if (!['draft', 'dikembalikan'].includes(String(status ?? ''))) {
        throw errValidate(PROC_REQ_MSG.STATUS_SUBMIT);
    }
}

/** Pastikan status boleh dihapus. */
export function assertProcReqDeletable(status: unknown): void {
    if (!['draft', 'dikembalikan', 'ditolak'].includes(String(status ?? ''))) {
        throw errValidate(PROC_REQ_MSG.STATUS_HAPUS);
    }
}

/** Pastikan status boleh dibatalkan. */
export function assertProcReqCancellable(status: unknown): void {
    if (String(status ?? '') !== 'disetujui') {
        throw errValidate(PROC_REQ_MSG.STATUS_BATAL);
    }
}

/** Pastikan status boleh diumumkan (langsung atau dijadwalkan). */
export function assertProcReqPublishable(status: unknown): void {
    if (String(status ?? '') !== 'disetujui') {
        throw errValidate(PROC_REQ_MSG.STATUS_PUBLISH);
    }
}

/** Mode pengumuman dari payload. */
export function parsePublishMode(value: unknown): 'langsung' | 'terjadwal' {
    const mode = String(value ?? '').trim().toLowerCase();
    if (mode !== 'langsung' && mode !== 'terjadwal') {
        throw errValidate(PROC_REQ_MSG.PUBLISH_MODE);
    }
    return mode;
}

/** Pola valid atau error. */
export function parsePola(value: unknown): ProcReqPola {
    let p = String(value ?? '').trim().toLowerCase();
    if (p === 'rup_langsung') {
        p = 'pr_langsung';
    }
    if (!(PROC_REQ_POLA as readonly string[]).includes(p)) {
        throw errValidate(PROC_REQ_MSG.POLA_INVALID);
    }
    return p as ProcReqPola;
}

/** Nomor ProcReq: PRQ-{tahun}-{urut 4 digit}, mis. PRQ-2026-0007. */
export function formatProcReqNomor(tahun: number, urut: number): string {
    return `PRQ-${tahun}-${String(urut).padStart(4, '0')}`;
}

/** Kolom urut daftar ProcReq yang diizinkan (kunci UI → kolom SQL). */
export const PROC_REQ_SORT_COLUMNS = {
    nomor: 'p.paket_kode',
    judul: 'p.paket_judul',
    pola: 'p.paket_pola',
    metode: 'm.metode_nama',
    hps: 'p.paket_hps',
    status: 'p.paket_status',
    tanggal: 'p.created_at',
} as const;

/** Urutan daftar ProcReq: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveProcReqSort(
    field: unknown,
    order: unknown,
    hasMetodeJoin: boolean,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(PROC_REQ_SORT_COLUMNS, key)) {
        return null;
    }
    if (key === 'metode' && !hasMetodeJoin) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: PROC_REQ_SORT_COLUMNS[key as keyof typeof PROC_REQ_SORT_COLUMNS], dir };
}

/** Satu sumber alokasi item: PR (item lingkup) atau paket RUP. */
export type SumberAlokasi = {
    request_lingkup_item_id?: string | null;
    plan_item_id?: string | null;
    request_id?: string | null;
    qty_alokasi: number;
};

/** Validasi bentuk sumber menurut pola; mengembalikan jumlah PR berbeda dan RUP berbeda. */
export function validateSumberByPola(
    pola: ProcReqPola,
    sumber: SumberAlokasi[],
): { prCount: number; rupCount: number } {
    if (sumber.length === 0) {
        throw errValidate(PROC_REQ_MSG.SUMBER_REQUIRED);
    }
    const prSet = new Set<string>();
    const rupSet = new Set<string>();
    for (const s of sumber) {
        const hasPr = Boolean(s.request_lingkup_item_id);
        const hasRup = Boolean(s.plan_item_id);
        if (hasPr === hasRup) {
            throw errValidate(PROC_REQ_MSG.SUMBER_INVALID);
        }
        if (!Number.isFinite(Number(s.qty_alokasi)) || Number(s.qty_alokasi) <= 0) {
            throw errValidate(PROC_REQ_MSG.ITEM_QTY);
        }
        if (hasPr) prSet.add(String(s.request_id ?? s.request_lingkup_item_id));
        if (hasRup) rupSet.add(String(s.plan_item_id));
    }
    // Data lama: satu paket RUP (tidak untuk ProcReq baru).
    if (rupSet.size > 0) {
        if (rupSet.size !== 1 || prSet.size !== 0) {
            throw errValidate(PROC_REQ_MSG.SUMBER_INVALID);
        }
        return { prCount: 0, rupCount: 1 };
    }
    if (pola === 'konsolidasi') {
        if (rupSet.size !== 0 || prSet.size < 2) throw errValidate(PROC_REQ_MSG.POLA_KONSOLIDASI);
    } else if (rupSet.size !== 0 || prSet.size !== 1) {
        const msg = pola === 'pr_langsung' ? PROC_REQ_MSG.POLA_PR_LANGSUNG : PROC_REQ_MSG.POLA_PEMECAHAN;
        throw errValidate(msg);
    }
    return { prCount: prSet.size, rupCount: rupSet.size };
}

/** Sisa qty sumber setelah alokasi aktif lain (tidak boleh negatif). */
export function sisaQty(total: unknown, alokasiLain: unknown): number {
    const t = Number(total);
    const a = Number(alokasiLain);
    if (!Number.isFinite(t)) return 0;
    const sisa = t - (Number.isFinite(a) ? a : 0);
    return Math.round(Math.max(0, sisa) * 10000) / 10000;
}

/** Lempar bila alokasi melebihi sisa. */
export function assertAlokasiWithinSisa(qtyAlokasi: unknown, sisa: unknown): void {
    if (Number(qtyAlokasi) > Number(sisa) + 1e-9) {
        throw errValidate(PROC_REQ_MSG.ALOKASI_LEBIH);
    }
}

/** Status turunan PR dari total qty dan alokasi aktif. */
export function alokasiStatus(totalQty: unknown, alokasiAktif: unknown): 'belum' | 'sebagian' | 'penuh' {
    const t = Number(totalQty);
    const a = Number(alokasiAktif);
    if (!Number.isFinite(a) || a <= 0) return 'belum';
    if (Number.isFinite(t) && a + 1e-9 >= t) return 'penuh';
    return 'sebagian';
}

/** Kekurangan data sebelum diajukan; daftar bagian yang belum terpenuhi. */
export function missingForSubmit(input: {
    judul: unknown;
    metodeId: unknown;
    itemCount: number;
    hps: unknown;
    jumlahVendor: number;
    jumlahTahap: number;
}): string[] {
    const missing: string[] = [];
    if (String(input.judul ?? '').trim() === '') missing.push('judul');
    if (!input.metodeId) missing.push('metode pengadaan');
    if (input.itemCount < 1) missing.push('minimal satu item');
    if (!(Number(input.hps) > 0)) missing.push('HPS lebih dari nol');
    if (input.jumlahVendor > 0 && input.jumlahTahap < 1) missing.push('jadwal tahapan (ada penyedia diundang)');
    return missing;
}
