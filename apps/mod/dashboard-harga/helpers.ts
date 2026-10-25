/** Aturan murni identitas item, statistik harga, cakupan, dan filter dashboard harga. */

/** Kalimat kehati-hatian yang wajib stabil pada detail harga. */
export const CATATAN_SELISIH_KONTRAK = 'Selisih terhadap harga kontrak belum merupakan penghematan yang sudah terealisasi.';

/** Batas item matriks pada pemuatan normal. */
export const MATRIX_DEFAULT_LIMIT = 12;

/** Batas aman item saat pengguna meminta seluruh matriks. */
export const MATRIX_ALL_LIMIT = 250;

/** Bentuk filter terverifikasi untuk seluruh action. */
export type HargaFilter = {
    tahun: number;
    wilayah: string | null;
    wilayah_list: string[];
    jenis_pengadaan_id: string | null;
    semua: boolean;
    matrix_limit: number;
};

/** Normalisasi teks item menggunakan trim dan huruf kecil. */
export function normalisasiItem(value: unknown): string {
    return String(value ?? '').trim().toLowerCase();
}

/** Bentuk kunci item hanya bila nama dan satuan sama-sama terisi. */
export function kunciItem(nama: unknown, satuan: unknown): string | null {
    const namaNormal = normalisasiItem(nama);
    const satuanNormal = normalisasiItem(satuan);
    return namaNormal && satuanNormal ? `${namaNormal}::${satuanNormal}` : null;
}

/** Parse identitas item dari payload dan tolak identitas kosong. */
export function parseItemIdentity(input: Record<string, unknown>): { nama: string; satuan: string; item_key: string } {
    const nama = normalisasiItem(input.nama);
    const satuan = normalisasiItem(input.satuan);
    const item_key = kunciItem(nama, satuan);
    if (!item_key) {
        const error = new Error('Nama dan satuan item wajib dipilih.');
        (error as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw error;
    }
    return { nama, satuan, item_key };
}

/** Hitung median dari angka positif dan abaikan nol/null/tidak valid. */
export function median(values: readonly unknown[]): number | null {
    const valid = values.map(Number).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
    if (!valid.length) return null;
    const middle = Math.floor(valid.length / 2);
    return valid.length % 2 ? valid[middle] : (valid[middle - 1] + valid[middle]) / 2;
}

/** Hitung cakupan satu desimal atau null bila pasangan yang muncul kosong. */
export function persenCakupan(terisi: number, muncul: number): number | null {
    if (!Number.isFinite(muncul) || muncul <= 0) return null;
    return Math.round((Math.max(0, terisi) / muncul) * 1000) / 10;
}

/** Ringkas harga positif menjadi min, rata-rata, median, maks, dan jumlah. */
export function ringkasHarga(values: readonly unknown[]) {
    const valid = values.map(Number).filter((value) => Number.isFinite(value) && value > 0);
    if (!valid.length) return { jumlah: 0, minimum: null, rata_rata: null, median: null, maksimum: null };
    return {
        jumlah: valid.length,
        minimum: Math.min(...valid),
        rata_rata: valid.reduce((sum, value) => sum + value, 0) / valid.length,
        median: median(valid),
        maksimum: Math.max(...valid),
    };
}

/** Parse filter dashboard dengan batas tahun, teks, dan ukuran matriks defensif. */
export function parseHargaFilter(
    input: Record<string, unknown> | null | undefined,
    currentYear = new Date().getFullYear(),
): HargaFilter {
    const source = input && typeof input === 'object' ? input : {};
    const requestedYear = Number(source.tahun);
    const wilayahRaw = Array.isArray(source.wilayah) ? source.wilayah : Array.isArray(source.wilayah_list) ? source.wilayah_list : [];
    const wilayah_list = [...new Set(wilayahRaw.map((item) => String(item ?? '').trim()).filter(Boolean))].slice(0, 50);
    const wilayah = wilayah_list.length ? null : (String(source.wilayah ?? '').trim().slice(0, 120) || null);
    const jenisRaw = String(source.jenis_pengadaan_id ?? '').trim().slice(0, 80);
    const jenis_pengadaan_id = jenisRaw && jenisRaw.toLowerCase() !== 'semua' ? jenisRaw : null;
    const semua = source.semua === true || source.semua === 1 || String(source.semua ?? '') === '1';
    return {
        tahun: Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100 ? requestedYear : currentYear,
        wilayah,
        wilayah_list,
        jenis_pengadaan_id,
        semua,
        matrix_limit: semua ? MATRIX_ALL_LIMIT : MATRIX_DEFAULT_LIMIT,
    };
}
