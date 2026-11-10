import { alasanDaftar } from '../eprocPengumumanGate.js';
import { errValidate } from '../fwUserFacingErrors.js';

/** Pesan pengguna modul Paket Pekerjaan. */
export const PP_MSG = {
    NOT_AVAILABLE: 'Data paket pekerjaan belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    VENDOR_MISSING: 'Akun Anda belum terhubung ke data penyedia.',
    VENDOR_REQUIRED: 'Pilih penyedia yang akan melakukan Apply.',
    NOT_FOUND: 'Paket tidak ditemukan atau tidak tersedia untuk Anda.',
    SUDAH_APPLY: 'Anda sudah apply pada paket ini.',
    PAKET_TIDAK_AKTIF: 'Paket ini tidak sedang diumumkan.',
    METODE_TERTUTUP: 'Apply hanya untuk paket tender terbuka.',
    KBLI: 'Bidang usaha (KBLI) Anda tidak sesuai dengan paket ini.',
    VENDOR_NONAKTIF: 'Hanya penyedia berstatus aktif yang dapat melakukan Apply.',
    BLACKLIST: 'Akun penyedia Anda sedang dalam daftar hitam, Apply tidak dapat dilakukan.',
    PENGUMUMAN_BELUM: 'Pengumuman paket ini belum diterbitkan atau sudah ditarik.',
    PERIODE_BELUM: 'Periode pengumuman belum dibuka.',
    PERIODE_TUTUP: 'Periode pengumuman sudah ditutup.',
    PAKTA_WAJIB: 'Unggah pakta integritas yang sudah ditandatangani basah.',
    PAKTA_DRAFT: 'Pakta integritas sistem belum di-generate. Muat ulang langkah Pakta.',
    PAKTA_VERSI: 'Teks pakta integritas telah diperbarui. Muat ulang halaman Apply.',
    PAKTA_BASAH_KOSONG: 'Pilih berkas pakta integritas yang sudah ditandatangani.',
    PAKTA_BASAH_TIPE: 'Pakta basah harus berupa PDF atau gambar (PNG/JPG/WEBP).',
    PAKTA_BASAH_INVALID: 'Berkas pakta integritas tidak valid. Unggah ulang dari langkah Pakta.',
    PERSYARATAN: 'Persyaratan wajib belum lengkap',
    BERKAS_INVALID: 'Berkas persyaratan tidak valid. Unggah ulang berkas Anda.',
    DOKUMEN_PROFIL: 'Dokumen profil yang dipilih tidak ditemukan.',
    DOKUMEN_BELUM_DAPAT: 'Dokumen profil ini belum dapat dipakai. Perbaiki dulu di profil.',
    TIDAK_BOLEH_APPLY: 'Apply tidak diizinkan untuk paket ini.',
} as const;

/** Versi teks pakta integritas (disimpan bersama persetujuan). */
export const PAKTA_VERSI = '2026.1';

/** Isi pakta integritas penyedia (paragraf). */
export const PAKTA_TEKS: readonly string[] = [
    'Tidak melakukan praktik korupsi, kolusi, dan nepotisme (KKN) dalam proses pengadaan ini.',
    'Tidak melakukan persekongkolan dengan penyedia lain atau pihak mana pun untuk mengatur hasil pengadaan.',
    'Menyampaikan dokumen dan informasi yang benar, lengkap, dan dapat dipertanggungjawabkan.',
    'Tidak memberikan hadiah, imbalan, atau fasilitas kepada panitia atau pihak yang terkait dengan pengadaan.',
    'Bersedia dikenai sanksi sesuai ketentuan apabila terbukti melanggar pernyataan ini.',
];

/** Batas jumlah butir persyaratan per apply (anti-penyalahgunaan). */
export const MAX_ITEM_APPLY = 100;

/** Hari terakhir yang dianggap "segera berakhir". */
export const SEGERA_HARI = 3;

/** Keadaan yang menentukan boleh tidaknya Apply. */
export type ApplyInput = {
    sudahApply: boolean;
    paketStatus: string;
    metodeTerbuka: boolean;
    kbliCocok: boolean;
    vendorAktif: boolean;
    diblacklist: boolean;
    /** Paket punya tahap Pengumuman? false → cukup status paket diumumkan. */
    punyaTahapPengumuman: boolean;
    pengumumanStatus: string | null;
    mulai: Date | null;
    batasAkhir: Date | null;
    metodeKode: string;
    pakaiPublikasi: boolean;
    pendaftaranMulai: Date | null;
    pendaftaranBatas: Date | null;
    undanganTerkirim: boolean;
    tahapStatus: string;
    now: Date;
};

/** Hasil keputusan Apply: alasan ramah bila tidak boleh. */
export type ApplyState = { boleh: boolean; alasan: string | null };

/** Syarat paket tampil di daftar penyedia (tender terbuka atau undangan panitia). */
export type VisiblePengumumanInput = {
    metodeTerbuka: boolean;
    kbliCocok: boolean;
    punyaTahapPengumuman: boolean;
    pengumumanStatus: string | null;
    diundang: boolean;
    pakaiPublikasi: boolean;
};

/**
 * Tender terbuka (KBLI cocok, publikasi terbit) atau penyedia yang diundang.
 * Undangan tetap terlihat meski pengumuman belum diterbitkan.
 */
export function visiblePengumumanUntukPenyedia(i: VisiblePengumumanInput): boolean {
    if (!i.punyaTahapPengumuman) {
        if (i.metodeTerbuka && i.kbliCocok) return true;
        return i.diundang;
    }
    if (i.diundang) return true;
    return i.pakaiPublikasi && i.metodeTerbuka && i.kbliCocok && i.pengumumanStatus === 'diterbitkan';
}

/** Tentukan boleh/tidaknya Apply dan alasan pertama yang menghalangi. */
export function resolveApplyState(i: ApplyInput): ApplyState {
    const tolak = (alasan: string): ApplyState => ({ boleh: false, alasan });
    if (i.sudahApply) return tolak(PP_MSG.SUDAH_APPLY);
    if (!['published', 'berjalan'].includes(i.paketStatus)) return tolak(PP_MSG.PAKET_TIDAK_AKTIF);
    if (!i.vendorAktif) return tolak(PP_MSG.VENDOR_NONAKTIF);
    if (i.diblacklist) return tolak(PP_MSG.BLACKLIST);
    if (i.metodeKode === 'tender' && !i.kbliCocok) return tolak(PP_MSG.KBLI);
    if (i.punyaTahapPengumuman) {
        const alasan = alasanDaftar({
            metodeKode: i.metodeKode,
            pakaiPublikasi: i.pakaiPublikasi,
            pengumumanStatus: i.pengumumanStatus,
            pendaftaranMulai: i.pendaftaranMulai,
            pendaftaranBatas: i.pendaftaranBatas,
            undanganTerkirim: i.undanganTerkirim,
            tahapStatus: i.tahapStatus,
            now: i.now,
        });
        return { boleh: alasan === null, alasan };
    }
    return { boleh: true, alasan: null };
}

/** Sisa hari penuh sampai batas akhir (null bila tanpa batas; negatif bila lewat). */
export function sisaHari(batasAkhir: Date | null, now: Date): number | null {
    if (!batasAkhir) return null;
    return Math.ceil((batasAkhir.getTime() - now.getTime()) / 86_400_000);
}

/** Pengumuman segera berakhir (0 < sisa ≤ SEGERA_HARI). */
export function segeraBerakhir(batasAkhir: Date | null, now: Date): boolean {
    const s = sisaHari(batasAkhir, now);
    return s !== null && s >= 0 && s <= SEGERA_HARI;
}

/** Persyaratan paket yang dinilai saat apply. */
export type Persyaratan = { paket_persyaratan_id: string; nama: string; wajib: boolean };

/** Butir pemenuhan persyaratan dari klien (sudah dinormalisasi). */
export type ApplyItem = {
    paket_persyaratan_id: string;
    jenis: 'upload' | 'profil' | 'pernyataan';
    url: string | null;
    nama: string | null;
    vendor_dokumen_id: string | null;
    pernyataan: boolean;
};

/** Normalisasi butir dari klien; jenis tak dikenal dibuang. */
export function parseApplyItems(raw: unknown): ApplyItem[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    if (raw.length > MAX_ITEM_APPLY) {
        throw errValidate(PP_MSG.REQUIRED);
    }
    const out: ApplyItem[] = [];
    for (const r of raw as Record<string, unknown>[]) {
        const jenis = String(r?.jenis ?? '').trim();
        if (jenis !== 'upload' && jenis !== 'profil' && jenis !== 'pernyataan') {
            continue;
        }
        const text = (v: unknown, max: number): string | null => {
            const s = String(v ?? '').trim();
            return s === '' ? null : s.slice(0, max);
        };
        out.push({
            paket_persyaratan_id: String(r.paket_persyaratan_id ?? '').trim(),
            jenis,
            url: text(r.url, 1000),
            nama: text(r.nama, 255),
            vendor_dokumen_id: text(r.vendor_dokumen_id, 64),
            pernyataan: r.pernyataan === true || r.pernyataan === 'true' || r.pernyataan === 1,
        });
    }
    return out;
}

/** Satu butir memenuhi persyaratan bila isinya sesuai jenisnya. */
export function itemTerpenuhi(it: ApplyItem): boolean {
    if (it.jenis === 'upload') return it.url !== null;
    if (it.jenis === 'profil') return it.vendor_dokumen_id !== null;
    return it.pernyataan;
}

/** Nama persyaratan wajib yang belum terpenuhi. */
export function cekPersyaratanWajib(items: ApplyItem[], persyaratan: Persyaratan[]): string[] {
    const ok = new Set(items.filter(itemTerpenuhi).map((i) => i.paket_persyaratan_id));
    return persyaratan.filter((p) => p.wajib && !ok.has(p.paket_persyaratan_id)).map((p) => p.nama);
}

/** URL berkas apply sah bila berada di folder penyedia yang bersangkutan. */
export function urlBerkasMilik(url: string | null, vendorId: string): boolean {
    return url !== null && url.startsWith(`/storage/vendor/${vendorId}/`) && !url.includes('..');
}

/** Urutan daftar pengumuman (whitelist; kunci asing → default). */
export function resolvePengumumanSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } {
    const map: Record<string, string> = { batas_akhir: 'pg.pengumuman_batas_akhir', mulai: 'pg.pengumuman_mulai', judul: 'p.paket_judul' };
    const column = map[String(field ?? '')] ?? map.batas_akhir;
    const dir = String(order ?? '') === 'desc' || String(order ?? '') === '-1' ? 'desc' : 'asc';
    return { column, dir };
}

/** Urutan daftar Paket Saya (whitelist; default terbaru). */
export function resolveSayaSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } {
    const map: Record<string, string> = { apply_pada: 'tu.tender_undangan_diundang_pada', judul: 'p.paket_judul' };
    const column = map[String(field ?? '')] ?? map.apply_pada;
    const dir = String(order ?? '') === 'asc' || String(order ?? '') === '1' ? 'asc' : 'desc';
    return { column, dir };
}

/** Status keikutsertaan penyedia pada satu paket. */
export type StatusSaya = 'mengikuti' | 'menang' | 'tidak_lolos' | 'selesai' | 'dibatalkan';

/** Label status untuk pengguna. */
export const STATUS_SAYA_LABEL: Record<StatusSaya, string> = {
    mengikuti: 'Mengikuti',
    menang: 'Pemenang',
    tidak_lolos: 'Tidak terpilih',
    selesai: 'Selesai',
    dibatalkan: 'Dibatalkan',
};

/** Tentukan status keikutsertaan dari status paket dan hasil penetapan. */
export function statusSaya(paketStatus: string, penetapanStatus: string | null, pemenangVendorId: string | null, vendorId: string): StatusSaya {
    if (['dibatalkan', 'tender_ulang'].includes(paketStatus)) return 'dibatalkan';
    if (penetapanStatus === 'ditetapkan' && pemenangVendorId) {
        return pemenangVendorId === vendorId ? 'menang' : 'tidak_lolos';
    }
    if (paketStatus === 'selesai') return 'selesai';
    return 'mengikuti';
}
