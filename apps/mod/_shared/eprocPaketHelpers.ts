import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi pembentukan/pengelolaan paket dari Procurement Request. */
export const PAKET_PR_MSG = {
    PROC_REQ_REQUIRED: 'Pilih minimal satu Procurement Request yang sudah disetujui.',
    PROC_REQ_NOT_FOUND: 'Procurement Request tidak ditemukan.',
    PROC_REQ_STATUS: 'Hanya Procurement Request berstatus disetujui yang dapat dijadikan paket.',
    PROC_REQ_DIPAKAI: 'Procurement Request sudah termasuk dalam paket lain yang masih aktif.',
    METODE_BEDA: 'Procurement Request yang digabung harus memakai metode pengadaan yang sama.',
    METODE_REQUIRED: 'Metode pengadaan wajib ada pada Procurement Request.',
    JUDUL_REQUIRED: 'Judul paket wajib diisi.',
    STATUS_EDIT: 'Paket hanya dapat diubah saat berstatus draft.',
    STATUS_BATAL: 'Paket hanya dapat dibatalkan sebelum kontrak dibuat dan selama belum selesai.',
    STATUS_RETENDER: 'Tender ulang hanya untuk paket yang sedang diterbitkan, berjalan, atau dalam evaluasi.',
    ALASAN_BATAL: 'Alasan pembatalan wajib diisi.',
    SUDAH_KONTRAK: 'Paket sudah memiliki kontrak sehingga tidak dapat dibatalkan.',
    VENDOR_TIDAK_AKTIF: 'Penyedia yang diundang harus berstatus aktif.',
    NOT_FOUND: 'Data paket tidak ditemukan.',
    NOT_AVAILABLE: 'Data paket belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/**
 * Status paket digabung (approval + tender) — selaras CHECK `chk_paket_status`.
 * `status_nomor`: urutan alur; katalog "Semua Pengadaan"/Tender hanya menampilkan ≥ published (6).
 */
export const PAKET_STATUS_NOMOR = {
    draft: 1,
    dikembalikan: 2,
    pending: 3,
    ditolak: 4,
    disetujui: 5,
    published: 6,
    berjalan: 7,
    evaluasi: 8,
    selesai: 9,
    /** Pasca-publish / terminal katalog (tetap tampil di list tender). */
    dibatalkan: 10,
    tender_ulang: 11,
} as const;

export type PaketStatusKode = keyof typeof PAKET_STATUS_NOMOR;

/** Ambang katalog modul `paket` / `paket-*` metode: published ke atas. */
export const PAKET_STATUS_NOMOR_KATALOG_MIN = PAKET_STATUS_NOMOR.published;

/** Semua kode status yang dikenal. */
export const PAKET_STATUS_ALL = Object.keys(PAKET_STATUS_NOMOR) as PaketStatusKode[];

/** Nomor urut status; tidak dikenal → 0. */
export function paketStatusNomor(status: unknown): number {
    const key = String(status ?? '').trim() as PaketStatusKode;
    return PAKET_STATUS_NOMOR[key] ?? 0;
}

/** Daftar kode status dengan nomor ≥ min (default: published). */
export function paketStatusesAtLeast(minNomor: number = PAKET_STATUS_NOMOR_KATALOG_MIN): string[] {
    return (Object.entries(PAKET_STATUS_NOMOR) as [PaketStatusKode, number][])
        .filter(([, n]) => n >= minNomor)
        .map(([k]) => k);
}

/** Termasuk di katalog Semua Pengadaan / Tender / dll.? */
export function isPaketStatusKatalog(status: unknown): boolean {
    return paketStatusNomor(status) >= PAKET_STATUS_NOMOR_KATALOG_MIN;
}

/** Paket {kode}: PKT-{tahun}-{urut 4 digit}, mis. PKT-2026-0007. */
export function formatPaketKode(tahun: number, urut: number): string {
    return `PKT-${tahun}-${String(urut).padStart(4, '0')}`;
}

/** Kolom urut daftar paket yang diizinkan (kunci UI → kolom SQL). */
export const PAKET_SORT_COLUMNS = {
    kode: 'p.paket_kode',
    judul: 'p.paket_judul',
    unit: 'org.organisasi_nama',
    metode: 'm.metode_nama',
    periode: 'd.paket_tanggal_mulai',
    hps: 'p.paket_hps',
    status: 'p.paket_status',
    tanggal: 'p.created_at',
} as const;

/** Urutan daftar paket: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolvePaketSort(
    field: unknown,
    order: unknown,
    joins: { hasMetode: boolean; hasUnit: boolean; hasDetail: boolean },
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(PAKET_SORT_COLUMNS, key)) {
        return null;
    }
    if ((key === 'metode' && !joins.hasMetode) || (key === 'unit' && !joins.hasUnit) || (key === 'periode' && !joins.hasDetail)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: PAKET_SORT_COLUMNS[key as keyof typeof PAKET_SORT_COLUMNS], dir };
}

/** Boleh diubah lewat form (hanya draft). */
export function canEditPaket(status: unknown): boolean {
    return String(status ?? '') === 'draft';
}

/** Boleh dibatalkan (belum kontrak; belum selesai/dibatalkan/tender ulang). */
export function canCancelPaket(status: unknown): boolean {
    return ['draft', 'disetujui', 'published', 'berjalan', 'evaluasi'].includes(String(status ?? ''));
}

/** Boleh tender ulang. */
export function canRetenderPaket(status: unknown): boolean {
    return ['published', 'berjalan', 'evaluasi'].includes(String(status ?? ''));
}

/** Lempar bila paket tidak boleh diubah. */
export function assertPaketEditable(status: unknown): void {
    if (!canEditPaket(status)) throw errValidate(PAKET_PR_MSG.STATUS_EDIT);
}

/** Lempar bila paket tidak boleh dibatalkan (status atau kontrak sudah ada). */
export function assertPaketCancellable(status: unknown, adaKontrak: boolean): void {
    if (!canCancelPaket(status)) throw errValidate(PAKET_PR_MSG.STATUS_BATAL);
    if (adaKontrak) throw errValidate(PAKET_PR_MSG.SUDAH_KONTRAK);
}

/** Lempar bila paket tidak boleh ditender ulang. */
export function assertPaketRetenderable(status: unknown, adaKontrak: boolean): void {
    if (!canRetenderPaket(status)) throw errValidate(PAKET_PR_MSG.STATUS_RETENDER);
    if (adaKontrak) throw errValidate(PAKET_PR_MSG.SUDAH_KONTRAK);
}

/** Semua metode ProcReq harus terisi dan sama; mengembalikan metode_id bersama. */
export function assertSameMetode(metodeIds: (string | null | undefined)[]): string {
    const ids = metodeIds.map((m) => String(m ?? '').trim());
    if (ids.length === 0 || ids.some((m) => m === '')) {
        throw errValidate(PAKET_PR_MSG.METODE_REQUIRED);
    }
    if (new Set(ids).size > 1) {
        throw errValidate(PAKET_PR_MSG.METODE_BEDA);
    }
    return ids[0];
}

/** Persyaratan gabungan (nama unik tanpa beda huruf; wajib = salah satu wajib; dipilih bila salah satu dipilih). */
export function mergePersyaratan(
    lists: { nama: string; wajib?: boolean; dipilih?: boolean; keterangan?: string | null }[][],
): { nama: string; wajib: boolean; dipilih: boolean; keterangan: string | null }[] {
    const map = new Map<string, { nama: string; wajib: boolean; dipilih: boolean; keterangan: string | null }>();
    for (const list of lists) {
        for (const s of list) {
            const nama = String(s.nama ?? '').trim();
            if (nama === '') continue;
            const key = nama.toLowerCase();
            const cur = map.get(key);
            if (!cur) {
                map.set(key, { nama, wajib: Boolean(s.wajib), dipilih: s.dipilih !== false, keterangan: s.keterangan ?? null });
            } else {
                cur.wajib = cur.wajib || Boolean(s.wajib);
                cur.dipilih = cur.dipilih || s.dipilih !== false;
                cur.keterangan = cur.keterangan ?? s.keterangan ?? null;
            }
        }
    }
    return [...map.values()];
}

/** Anggota tim gabungan (user_id + peran unik). */
export function mergeTim(lists: { user_id: string; peran: string }[][]): { user_id: string; peran: 'user' | 'pengadaan' }[] {
    const seen = new Set<string>();
    const out: { user_id: string; peran: 'user' | 'pengadaan' }[] = [];
    for (const list of lists) {
        for (const t of list) {
            const peran = t.peran === 'user' ? 'user' : 'pengadaan';
            const key = `${t.user_id}:${peran}`;
            if (!t.user_id || seen.has(key)) continue;
            seen.add(key);
            out.push({ user_id: t.user_id, peran });
        }
    }
    return out;
}

/** Daftar teks gabungan unik (urutan pertama muncul dipertahankan); kosong → null. */
export function mergeTextLists(lists: (string[] | null | undefined)[]): string[] | null {
    const out: string[] = [];
    for (const l of lists) {
        for (const x of l ?? []) {
            const t = String(x).trim();
            if (t !== '' && !out.includes(t)) out.push(t);
        }
    }
    return out.length ? out : null;
}

/** Baris tahap ProcReq / default metode untuk ditulis ke paket_tahap. */
export type PaketTahapSource = {
    tahap_id: string;
    urutan?: number;
    mulai?: string | Date | null;
    selesai?: string | Date | null;
    keterangan?: string | null;
    wajib?: boolean | null;
};

/** Susun baris paket_tahap: urutan 1..n berurutan menurut sumber (ProcReq, atau default metode bila kosong). */
export function buildPaketTahapRows(
    fromProcReq: PaketTahapSource[],
    metodeDefault: PaketTahapSource[],
): { tahap_id: string; urutan: number; mulai: string | Date | null; selesai: string | Date | null; keterangan: string | null; wajib: boolean | null }[] {
    const src = fromProcReq.length > 0 ? fromProcReq : metodeDefault;
    const sorted = [...src].sort((a, b) => Number(a.urutan ?? 0) - Number(b.urutan ?? 0));
    const seen = new Set<string>();
    const rows: { tahap_id: string; urutan: number; mulai: string | Date | null; selesai: string | Date | null; keterangan: string | null; wajib: boolean | null }[] = [];
    for (const t of sorted) {
        if (!t.tahap_id || seen.has(t.tahap_id)) continue;
        seen.add(t.tahap_id);
        rows.push({
            tahap_id: t.tahap_id,
            urutan: rows.length + 1,
            mulai: t.mulai ?? null,
            selesai: t.selesai ?? null,
            keterangan: t.keterangan ?? null,
            wajib: t.wajib ?? null,
        });
    }
    return rows;
}

/** Judul paket: payload, lalu judul ProcReq pertama; kosong → error. */
export function resolvePaketJudul(payload: unknown, procReqJudul: unknown): string {
    const j = String(payload ?? '').trim() || String(procReqJudul ?? '').trim();
    if (j === '') throw errValidate(PAKET_PR_MSG.JUDUL_REQUIRED);
    return j;
}
