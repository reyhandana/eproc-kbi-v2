import { errValidate } from './fwUserFacingErrors.js';

/** Kode tahap kualifikasi katalog (+ alias legacy pra/pasca). */
export const KUALIFIKASI_KODE = ['kualifikasi', 'prakualifikasi', 'pascakualifikasi'] as const;
/** Kode tahap kualifikasi. */
export type KualifikasiKode = (typeof KUALIFIKASI_KODE)[number];
/** Kode katalog aktif (satu tahap). */
export const KUALIFIKASI_KODE_AKTIF: KualifikasiKode = 'kualifikasi';
/** Kode tahap Bidding — acuan posisi (legacy). */
export const PENAWARAN_HARGA_KODE = 'penawaran_harga';

/** Pesan pengguna fitur kualifikasi. */
export const KUAL_MSG = {
    NOT_AVAILABLE: 'Data kualifikasi belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap kualifikasi tidak ditemukan.',
    NOT_SETUP: 'Pengaturan kualifikasi belum dibuat untuk tahap ini.',
    SELESAI: 'Kualifikasi sudah selesai, data tidak dapat diubah lagi.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    STATUS_INVALID: 'Status tidak dikenal.',
    GRADE_INVALID: 'Nilai ambang lulus harus berupa angka 0 sampai 100.',
    NILAI_INVALID: 'Nilai harus berupa angka 0 sampai 100.',
    NILAI_KRITERIA: 'Kriteria penilaian tidak dikenal.',
    NILAI_KOSONG: 'Isi nilai untuk minimal satu kriteria atau skor.',
    WAKTU_INVALID: 'Waktu yang diisi tidak valid.',
    WAKTU_URUTAN: 'Waktu selesai tidak boleh lebih awal dari waktu mulai.',
    PESERTA_NOT_FOUND: 'Penyedia bukan peserta pada tahap ini.',
    HASIL_INVALID: 'Keputusan tidak dikenal.',
    ALASAN_GUGUR: 'Alasan wajib diisi bila penyedia dinyatakan tidak lolos.',
    ALASAN_PENGECUALIAN: 'Alasan wajib diisi bila penyedia diloloskan tanpa skor yang mencapai ambang lulus.',
    BELUM_DIPUTUSKAN: 'Masih ada penyedia yang belum diputuskan lolos atau tidak lolos.',
    BELUM_BERJALAN: 'Ubah status penilaian menjadi Berjalan sebelum memutuskan lolos atau tidak lolos.',
    SUDAH_ADA: 'Pengaturan kualifikasi untuk tahap ini sudah dibuat. Muat ulang halaman.',
    HANYA_SATU: 'Tahap kualifikasi hanya boleh satu per paket.',
    BELUM_ADA_PESERTA: 'Belum ada penyedia yang dinilai.',
    BUKAN_PESERTA: 'Anda tidak terdaftar sebagai peserta paket ini.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    VENDOR_ONLY: 'Fitur ini hanya untuk penyedia.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    BUKAN_MASA: 'Dokumen kualifikasi hanya dapat diunggah selama penilaian berjalan.',
    DOKUMEN_NAMA: 'Nama dokumen wajib diisi.',
    DOKUMEN_NOT_FOUND: 'Dokumen kualifikasi tidak ditemukan.',
    DOKUMEN_BANYAK: 'Jumlah dokumen kualifikasi sudah mencapai batas.',
    NILAI_BANYAK: 'Terlalu banyak baris penilaian.',
} as const;

/** Status penilaian kualifikasi; "belum" = pengaturan belum dibuat (hanya untuk filter/daftar). */
export const KUAL_STATUS = ['draft', 'berjalan', 'selesai'] as const;
/** Filter status pada daftar. */
export const KUAL_FILTER_STATUS = ['belum', ...KUAL_STATUS] as const;
/** Keputusan atas satu penyedia. */
export const KUAL_HASIL = ['menunggu', 'lolos', 'gugur'] as const;
/** Ambang lulus bawaan bila konfigurasi tenant belum menyebutnya. */
export const DEFAULT_PASSING_GRADE = 70;
/** Batas dokumen kualifikasi per penyedia. */
export const MAX_DOKUMEN_PER_VENDOR = 30;

/** True bila kode adalah tahap kualifikasi (katalog atau alias legacy). */
export function isKualifikasiKode(kode: unknown): kode is KualifikasiKode {
    return (KUALIFIKASI_KODE as readonly string[]).includes(String(kode ?? '').trim());
}

/** Label pengguna tahap kualifikasi. */
export function kualifikasiJudul(_kode?: KualifikasiKode): string {
    return 'Kualifikasi';
}

/**
 * Jenis kualifikasi saat sisip — selalu katalog `kualifikasi` (pra/pasca digabung).
 * Argumen urutan dipertahankan agar pemanggil lama tetap kompilasi.
 */
export function resolveKualifikasiJenis(_kualUrutan?: number, _penawaranUrutan?: number | null): KualifikasiKode {
    return KUALIFIKASI_KODE_AKTIF;
}

/**
 * Jenis yang dipakai saat sisip tahap ke paket — selalu `kualifikasi`.
 */
export function pilihKualifikasiUntukSisip(_insertAt?: number, _penawaranUrutanLama?: number | null): KualifikasiKode {
    return KUALIFIKASI_KODE_AKTIF;
}

/** Kode tahap dikenal; selain itu galat pengguna. */
export function parseKode(value: unknown): KualifikasiKode {
    const v = String(value ?? '').trim();
    if (!(KUALIFIKASI_KODE as readonly string[]).includes(v)) {
        throw errValidate(KUAL_MSG.TAHAP_NOT_FOUND);
    }
    return v as KualifikasiKode;
}

/** Angka 0–100 (2 desimal); kosong → null bila `opsional`, selain itu galat pengguna. */
function parseSkala(value: unknown, message: string, opsional: boolean): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        if (opsional) {
            return null;
        }
        throw errValidate(message);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        throw errValidate(message);
    }
    return Math.round(n * 100) / 100;
}

/** Ambang lulus 0–100; kosong → `fallback`. */
export function parsePassingGrade(value: unknown, fallback: number = DEFAULT_PASSING_GRADE): number {
    return parseSkala(value, KUAL_MSG.GRADE_INVALID, true) ?? fallback;
}

/** Nilai satu kriteria / skor manual: wajib angka 0–100. */
export function parseNilai(value: unknown): number {
    return parseSkala(value, KUAL_MSG.NILAI_INVALID, false) as number;
}

/** Skor manual opsional: kosong → null. */
export function parseSkorOpsional(value: unknown): number | null {
    return parseSkala(value, KUAL_MSG.NILAI_INVALID, true);
}

/** Ambang lulus bawaan dari konfigurasi tenant (`passing_grade_kualifikasi` / legacy pra), selain itu 70. */
export function passingGradeFromConfig(cfg: Record<string, unknown> | null | undefined, kode: KualifikasiKode): number {
    const raw = cfg?.[`passing_grade_${kode}`] ?? cfg?.passing_grade_kualifikasi ?? cfg?.passing_grade_prakualifikasi;
    const n = Number(raw);
    return raw !== undefined && raw !== null && String(raw).trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : DEFAULT_PASSING_GRADE;
}

/** Skor akhir: rata-rata berbobot bila ada bobot > 0, selain itu rata-rata biasa; kosong → null. */
export function hitungSkor(rows: { nilai: number; bobot: number | null }[]): number | null {
    if (rows.length === 0) {
        return null;
    }
    const totalBobot = rows.reduce((a, r) => a + (r.bobot !== null && r.bobot > 0 ? r.bobot : 0), 0);
    const jumlah = totalBobot > 0 ? rows.reduce((a, r) => a + r.nilai * (r.bobot !== null && r.bobot > 0 ? r.bobot : 0), 0) / totalBobot : rows.reduce((a, r) => a + r.nilai, 0) / rows.length;
    return Math.round(jumlah * 100) / 100;
}

/** Saran keputusan dari skor dan ambang lulus (skor kosong → menunggu). */
export function sarankanHasil(skor: number | null, grade: number): (typeof KUAL_HASIL)[number] {
    if (skor === null) {
        return 'menunggu';
    }
    return skor >= grade ? 'lolos' : 'gugur';
}

/** Keputusan hasil normalisasi. */
export type KeputusanKual = { hasil: (typeof KUAL_HASIL)[number]; alasan: string | null };

/** Validasi keputusan: hasil dikenal; gugur wajib beralasan; lolos di bawah ambang (atau tanpa skor) wajib beralasan. */
export function parseKeputusanKual(p: Record<string, unknown>, skor: number | null, grade: number): KeputusanKual {
    const hasil = String(p.hasil ?? '').trim().toLowerCase();
    if (!(KUAL_HASIL as readonly string[]).includes(hasil)) {
        throw errValidate(KUAL_MSG.HASIL_INVALID);
    }
    const alasan = String(p.alasan ?? '').trim();
    if (hasil === 'gugur' && alasan === '') {
        throw errValidate(KUAL_MSG.ALASAN_GUGUR);
    }
    if (hasil === 'lolos' && (skor === null || skor < grade) && alasan === '') {
        throw errValidate(KUAL_MSG.ALASAN_PENGECUALIAN);
    }
    return { hasil: hasil as KeputusanKual['hasil'], alasan: alasan === '' ? null : alasan.slice(0, 4000) };
}

/** Waktu opsional → Date; kosong → null; tidak valid → galat pengguna. */
export function parseWaktuKual(value: unknown): Date | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(KUAL_MSG.WAKTU_INVALID);
    }
    return d;
}

/** Pasangan waktu: selesai (bila ada) tidak lebih awal dari mulai. */
export function validateRentang(mulai: Date | null, selesai: Date | null): void {
    if (mulai && selesai && selesai.getTime() < mulai.getTime()) {
        throw errValidate(KUAL_MSG.WAKTU_URUTAN);
    }
}

/** Status penilaian dikenal; kosong → default `draft`; selain itu galat. */
export function parseStatusKual(value: unknown): (typeof KUAL_STATUS)[number] {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return 'draft';
    }
    if (!(KUAL_STATUS as readonly string[]).includes(v)) {
        throw errValidate(KUAL_MSG.STATUS_INVALID);
    }
    return v as (typeof KUAL_STATUS)[number];
}

/** Filter status daftar: kosong → semua; nilai asing → galat pengguna. */
export function parseKualFilter(value: unknown): (typeof KUAL_FILTER_STATUS)[number] | '' {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return '';
    }
    if (!(KUAL_FILTER_STATUS as readonly string[]).includes(v)) {
        throw errValidate(KUAL_MSG.STATUS_INVALID);
    }
    return v as (typeof KUAL_FILTER_STATUS)[number];
}

/** Nomor: KUAL-{tahun}-{urut 4 digit} (legacy PRA/PASCA tetap dikenali lewat awalanNomorLegacy bila perlu). */
export function formatKualifikasiNomor(_kode: KualifikasiKode, tahun: number, urut: number): string {
    return `KUAL-${String(tahun)}-${String(urut).padStart(4, '0')}`;
}

/** Awalan nomor katalog aktif (pencarian urutan nomor baru). */
export function awalanNomor(_kode: KualifikasiKode, tahun: number): string {
    return `KUAL-${String(tahun)}-`;
}

/** Kolom urut daftar (whitelist → kolom SQL). */
export const KUAL_SORT_COLUMNS = {
    paket: 'p.paket_judul',
    kode: 'p.paket_kode',
    status: 'k.kualifikasi_status',
    mulai: 'k.kualifikasi_mulai',
    tahun: 'p.tahun_anggaran',
} as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveKualSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(KUAL_SORT_COLUMNS, key)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: KUAL_SORT_COLUMNS[key as keyof typeof KUAL_SORT_COLUMNS], dir };
}

/** Hitung paket per status (semua status selalu ada; tanpa pengaturan = "belum"). */
export function foldKualCounts(rows: { status: string | null; c: number | string }[]): Record<string, number> {
    const out: Record<string, number> = { belum: 0, draft: 0, berjalan: 0, selesai: 0 };
    for (const r of rows) {
        const key = r.status && r.status in out ? r.status : 'belum';
        out[key] = (out[key] ?? 0) + Number(r.c);
    }
    return out;
}

/** Pengaturan boleh dibuat/diubah: paket sudah diumumkan dan penilaian belum selesai. */
export function canSetupKualifikasi(paketStatus: unknown, kualStatus: unknown): boolean {
    return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? '')) && String(kualStatus ?? '') !== 'selesai';
}

/** Penilaian/keputusan boleh diubah: pengaturan ada dan belum selesai. */
export function canNilaiKualifikasi(kualStatus: unknown): boolean {
    return kualStatus !== null && kualStatus !== undefined && String(kualStatus) !== '' && String(kualStatus) !== 'selesai';
}

/** Keputusan lolos/gugur (dan pemberitahuan ke penyedia) hanya saat penilaian `berjalan`. */
export function canKeputusanKualifikasi(kualStatus: unknown): boolean {
    return String(kualStatus ?? '') === 'berjalan';
}

/** Penyedia boleh mengunggah dokumen hanya selama penilaian `berjalan`. */
export function canUnggahDokumenKual(kualStatus: unknown): boolean {
    return String(kualStatus ?? '') === 'berjalan';
}

/** Hitungan keputusan atas seluruh peserta: yang belum punya baris penilaian dihitung menunggu. */
export function hitungKeputusan(pesertaIds: string[], hasilPerVendor: Map<string, string>): { total: number; menunggu: number } {
    const menunggu = pesertaIds.filter((id) => (hasilPerVendor.get(id) ?? 'menunggu') === 'menunggu').length;
    return { total: pesertaIds.length, menunggu };
}

/** Syarat tutup tahap: ada penyedia dinilai dan tidak ada yang masih menunggu keputusan. */
export function cekSyaratTutup(hitungan: { total: number; menunggu: number }): { ok: boolean; reasons: string[] } {
    if (hitungan.total <= 0) {
        return { ok: false, reasons: [KUAL_MSG.BELUM_ADA_PESERTA] };
    }
    if (hitungan.menunggu > 0) {
        return { ok: false, reasons: [`${KUAL_MSG.BELUM_DIPUTUSKAN} (${String(hitungan.menunggu)} penyedia)`] };
    }
    return { ok: true, reasons: [] };
}
