import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna tahap PO/SPK di Detail Paket. */
export const SPK_MSG = {
    NOT_AVAILABLE: 'Data kontrak belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap PO/SPK tidak ditemukan.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    PENETAPAN_BELUM: 'Kontrak hanya dapat dibuat setelah pemenang ditetapkan.',
    KONTRAK_SUDAH_ADA: 'Kontrak untuk paket ini sudah dibuat.',
    KONTRAK_BELUM: 'Buat kontrak terlebih dahulu.',
    KONTRAK_TERKUNCI: 'Kontrak sudah selesai atau dibatalkan, data tidak dapat diubah.',
    ANGKA_INVALID: 'Angka harus berupa nilai nol atau lebih.',
    TANGGAL_INVALID: 'Tanggal yang diisi tidak valid.',
    TANGGAL_URUTAN: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
    STATUS_INVALID: 'Status PO/SPK tidak dikenal.',
    TIPE_INVALID: 'Tipe dokumen tidak dikenal.',
    TOP_FORBIDDEN: 'Anda tidak berhak mengubah termin pembayaran.',
    TERMIN_NAMA: 'Nama termin wajib diisi.',
    TERMIN_PERSEN: 'Persen termin harus antara 0 dan 100.',
    TERMIN_TOTAL_PERSEN: 'Total persen termin tidak boleh lebih dari 100%.',
    TERMIN_TOTAL_NOMINAL: 'Total nominal termin tidak boleh melebihi nominal PO/SPK.',
    TERMIN_BANYAK: 'Termin terlalu banyak (maksimal 50 baris).',
    VERSI_NOT_FOUND: 'Dokumen SPK tidak ditemukan.',
} as const;

/** Pola penutupan kontrak dan status PO/SPK yang valid. */
export const KONTRAK_POLA = ['legal_handoff', 'po_spk_agreement_bast', 'simple_spk'] as const;
export const PO_STATUS = ['draft', 'issued', 'aktif', 'selesai'] as const;
export const VERSI_TIPE = ['draft', 'revisi', 'addendum'] as const;
/** Grup yang boleh mengubah termin pembayaran (selaras modul kontrak). */
export const TOP_EDIT_GROUPS = ['developer', 'tim-pengadaan'] as const;

/** Pola penutupan dari flag tenant; tidak dikenal → po_spk_agreement_bast. */
export function resolvePola(raw: unknown): (typeof KONTRAK_POLA)[number] {
    const s = String(raw ?? '').trim();
    return (KONTRAK_POLA as readonly string[]).includes(s) ? (s as (typeof KONTRAK_POLA)[number]) : 'po_spk_agreement_bast';
}

/** Kontrak masih dapat diubah (belum selesai/dibatalkan). */
export function bisaDiubah(statusKontrak: unknown): boolean {
    return !['completed', 'cancelled'].includes(String(statusKontrak ?? 'draft'));
}

/** Apakah salah satu grup pengguna boleh mengubah termin. */
export function bisaUbahTermin(groupIds: string[]): boolean {
    const set = new Set(groupIds.map((g) => String(g).trim()));
    return TOP_EDIT_GROUPS.some((g) => set.has(g));
}

/** Angka opsional ≥ 0; kosong → null. */
function num(v: unknown): number | null {
    if (v === null || v === undefined || String(v).trim() === '') {
        return null;
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(SPK_MSG.ANGKA_INVALID);
    }
    return n;
}

/** Tanggal opsional (YYYY-MM-DD); kosong → null; tidak valid → galat. */
function tgl(v: unknown): string | null {
    if (v === null || v === undefined || String(v).trim() === '') {
        return null;
    }
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(SPK_MSG.TANGGAL_INVALID);
    }
    return d.toISOString().slice(0, 10);
}

/** Teks opsional (trim) atau null. */
function opt(v: unknown, max: number): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s.slice(0, max);
}

/** Data kontrak hasil normalisasi. */
export type DataKontrak = { contract_nomor: string | null; contract_nilai: number | null; contract_mulai: string | null; contract_selesai: string | null };

/** Validasi data kontrak: nilai ≥ 0, tanggal valid, selesai tidak lebih awal dari mulai. */
export function parseKontrakData(p: Record<string, unknown>): DataKontrak {
    const mulai = tgl(p.contract_mulai);
    const selesai = tgl(p.contract_selesai);
    if (mulai && selesai && selesai < mulai) {
        throw errValidate(SPK_MSG.TANGGAL_URUTAN);
    }
    return { contract_nomor: opt(p.contract_nomor, 100), contract_nilai: num(p.contract_nilai), contract_mulai: mulai, contract_selesai: selesai };
}

/** Termin pembayaran ternormalisasi. */
export type Termin = { nama: string; persen: number | null; nominal: number | null; tanggal: string | null; keterangan: string | null };

/** Validasi termin: nama wajib, persen 0–100, nominal ≥ 0, total persen ≤ 100, maks 50 baris. */
export function parseTermin(raw: unknown): Termin[] {
    if (raw === null || raw === undefined || raw === '') {
        return [];
    }
    if (!Array.isArray(raw)) {
        throw errValidate(SPK_MSG.TERMIN_NAMA);
    }
    if (raw.length > 50) {
        throw errValidate(SPK_MSG.TERMIN_BANYAK);
    }
    const out = raw.map((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        const nama = String(o.nama ?? '').trim();
        if (nama === '') {
            throw errValidate(SPK_MSG.TERMIN_NAMA);
        }
        const persen = num(o.persen);
        if (persen !== null && persen > 100) {
            throw errValidate(SPK_MSG.TERMIN_PERSEN);
        }
        return { nama: nama.slice(0, 150), persen, nominal: num(o.nominal), tanggal: tgl(o.tanggal), keterangan: opt(o.keterangan, 500) };
    });
    const totalPersen = Math.round(out.reduce((a, t) => a + (t.persen ?? 0), 0) * 100) / 100;
    if (totalPersen > 100.01) {
        throw errValidate(SPK_MSG.TERMIN_TOTAL_PERSEN);
    }
    return out;
}

/** Ringkas termin: total persen/nominal dan selisih nominal terhadap PO/SPK (null bila nominal PO kosong). */
export function ringkasTermin(termin: Termin[], nominalPo: number | null): { total_persen: number; total_nominal: number; selisih_nominal: number | null } {
    const totalPersen = Math.round(termin.reduce((a, t) => a + (t.persen ?? 0), 0) * 100) / 100;
    const totalNominal = Math.round(termin.reduce((a, t) => a + (t.nominal ?? 0), 0) * 100) / 100;
    return { total_persen: totalPersen, total_nominal: totalNominal, selisih_nominal: nominalPo === null ? null : Math.round((nominalPo - totalNominal) * 100) / 100 };
}

/** Total nominal termin tidak boleh melebihi nominal PO/SPK (toleransi Rp 1). */
export function cekTerminNominal(termin: Termin[], nominalPo: number | null): void {
    if (nominalPo === null) {
        return;
    }
    if (ringkasTermin(termin, nominalPo).total_nominal - nominalPo > 1) {
        throw errValidate(SPK_MSG.TERMIN_TOTAL_NOMINAL);
    }
}

/** Data PO/SPK hasil normalisasi. */
export type DataPo = { po_spk_nominal: number | null; po_spk_status: (typeof PO_STATUS)[number]; po_spk_ruang_lingkup: string | null };

/** Validasi PO/SPK: nominal ≥ 0, status daftar putih (default draft), lingkup opsional. */
export function parsePoSpk(p: Record<string, unknown>): DataPo {
    const status = String(p.po_spk_status ?? '').trim().toLowerCase() || 'draft';
    if (!(PO_STATUS as readonly string[]).includes(status)) {
        throw errValidate(SPK_MSG.STATUS_INVALID);
    }
    return { po_spk_nominal: num(p.po_spk_nominal), po_spk_status: status as DataPo['po_spk_status'], po_spk_ruang_lingkup: opt(p.po_spk_ruang_lingkup, 4000) };
}

/** Data dokumen SPK hasil normalisasi. */
export type DataDokumen = { tipe: (typeof VERSI_TIPE)[number]; nama: string | null; ket: string | null };

/** Validasi dokumen SPK: tipe daftar putih (default draft); nama/keterangan opsional. */
export function parseDokumenSpk(p: Record<string, unknown>): DataDokumen {
    const tipe = String(p.tipe ?? '').trim().toLowerCase() || 'draft';
    if (!(VERSI_TIPE as readonly string[]).includes(tipe)) {
        throw errValidate(SPK_MSG.TIPE_INVALID);
    }
    return { tipe: tipe as DataDokumen['tipe'], nama: opt(p.nama, 255), ket: opt(p.ket, 2000) };
}

/** Normalisasi termin tersimpan (JSONB bisa array/objek/teks) menjadi array untuk tampilan. */
export function terminDariDb(raw: unknown): Termin[] {
    let v: unknown = raw;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        } catch {
            return [];
        }
    }
    if (!Array.isArray(v)) {
        return [];
    }
    return v.map((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        const n = (x: unknown) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
        return { nama: String(o.nama ?? o.termin ?? o.name ?? '').trim() || 'Termin', persen: n(o.persen ?? o.percent), nominal: n(o.nominal ?? o.jumlah ?? o.amount), tanggal: o.tanggal ? String(o.tanggal).slice(0, 10) : null, keterangan: o.keterangan ? String(o.keterangan) : null };
    });
}
