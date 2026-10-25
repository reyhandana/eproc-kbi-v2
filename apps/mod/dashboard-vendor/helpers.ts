/** Status penyedia yang boleh dipakai filter. */
export const VENDOR_STATUS_FILTER = ['draft', 'pending', 'active', 'rejected', 'blacklisted', 'deactivated'] as const;

/** Kelompok klasifikasi pada donut. */
export const KLASIFIKASI_BUCKET = ['Kecil', 'Menengah', 'Besar', 'Lainnya'] as const;

/** Scope filter yang menentukan apakah dimensi status diabaikan. */
export type PopulasiFilterScope = 'status-facet' | 'table' | 'widget';

/** Kolom urut daftar penyedia yang aman dipakai query. */
const VENDOR_SORT_COLUMNS: Record<string, string> = {
    nama: 'v.vendor_nama',
    kode: 'v.vendor_kode',
    status: 'v.vendor_status',
    tipe: 'v.vendor_tipe',
    provinsi: 'v.vendor_provinsi',
    created_at: 'v.created_at',
};

/** Label predikat dari rata-rata skor final. */
export function predikatSkor(skor: number | null | undefined): string | null {
    if (skor == null || Number.isNaN(Number(skor))) return null;
    const n = Number(skor);
    if (n >= 81) return 'Sangat Baik';
    if (n >= 71) return 'Baik';
    if (n >= 61) return 'Cukup';
    if (n >= 0) return 'Perlu Perbaikan';
    return null;
}

/** Kelompokkan satu teks klasifikasi usaha. Kosong masuk Lainnya. */
export function bucketKlasifikasi(nilai: unknown): (typeof KLASIFIKASI_BUCKET)[number] {
    const s = String(nilai ?? '').trim().toLowerCase();
    if (!s) return 'Lainnya';
    if (s.includes('mikro') || s.includes('kecil')) return 'Kecil';
    if (s.includes('menengah')) return 'Menengah';
    if (s.includes('besar')) return 'Besar';
    return 'Lainnya';
}

/** Persen kartu terhadap total populasi pada filter non-status. */
export function persenKartu(jumlah: number, total: number): number | null {
    if (!total) return null;
    return Math.round((jumlah / total) * 100);
}

/** Status hanya diabaikan saat menghitung facet status dan kartu turunannya. */
export function abaikanStatusPadaScope(scope: PopulasiFilterScope): boolean {
    return scope === 'status-facet';
}

/** Periode blacklist aktif mencakup tanggal acuan dan belum dicabut. */
export function blacklistAktif(
    row: { status?: unknown; mulai?: unknown; selesai?: unknown },
    today = new Date(),
): boolean {
    if (String(row.status ?? '') !== 'active') return false;
    const mulai = new Date(String(row.mulai ?? ''));
    const selesaiRaw = String(row.selesai ?? '').trim();
    const selesai = selesaiRaw ? new Date(selesaiRaw) : null;
    if (Number.isNaN(mulai.getTime()) || (selesai && Number.isNaN(selesai.getTime()))) return false;
    const acuan = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return mulai.getTime() <= acuan && (!selesai || selesai.getTime() >= acuan);
}

/** Koordinat marker harus lengkap, numerik, dan berada pada rentang bumi. */
export function koordinatValid(latitude: unknown, longitude: unknown): boolean {
    if (latitude == null || longitude == null || latitude === '' || longitude === '') return false;
    const lat = Number(latitude);
    const lng = Number(longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** Urutan daftar penyedia memakai whitelist dan fallback nama naik. */
export function resolveVendorSort(params: Record<string, unknown>): { column: string; direction: 'asc' | 'desc' } {
    const field = String(params.sort_field ?? '').trim();
    const order = String(params.sort_order ?? '').trim().toLowerCase();
    return {
        column: VENDOR_SORT_COLUMNS[field] ?? VENDOR_SORT_COLUMNS.nama,
        direction: order === 'desc' ? 'desc' : 'asc',
    };
}

/** Satu sampai tiga kalimat dari agregat yang sama. */
export function insightPopulasi(input: {
    total: number;
    terverifikasi: number;
    dalamVerifikasi: number;
    blacklist: number;
    klasifikasiTerbanyak: { label: string; jumlah: number } | null;
    provinsiTerbanyak: { label: string; jumlah: number } | null;
}): string[] {
    const kalimat: string[] = [];
    if (input.total <= 0) {
        return ['Belum ada penyedia pada filter ini.'];
    }
    const persenAktif = persenKartu(input.terverifikasi, input.total) ?? 0;
    kalimat.push(`${input.terverifikasi} dari ${input.total} penyedia sudah terverifikasi (${persenAktif}%).`);
    if (input.dalamVerifikasi > 0) {
        kalimat.push(`${input.dalamVerifikasi} penyedia masih dalam proses verifikasi.`);
    }
    if (input.blacklist > 0) {
        kalimat.push(`${input.blacklist} penyedia tercatat dalam daftar hitam yang masih berlaku.`);
    }
    if (kalimat.length < 3 && input.klasifikasiTerbanyak && input.klasifikasiTerbanyak.jumlah > 0) {
        kalimat.push(`Kelompok usaha terbanyak adalah ${input.klasifikasiTerbanyak.label} (${input.klasifikasiTerbanyak.jumlah} penyedia).`);
    }
    if (kalimat.length < 3 && input.provinsiTerbanyak && input.provinsiTerbanyak.jumlah > 0) {
        kalimat.push(`Provinsi dengan penyedia terbanyak adalah ${input.provinsiTerbanyak.label}.`);
    }
    return kalimat.slice(0, 3);
}

/** Satu titik sebaran penyedia yang punya koordinat. */
export type PetaTitik = {
    vendor_id: string;
    nama: string;
    tipe: string;
    klasifikasi: string;
    jumlah_kontrak: number;
    predikat: string | null;
    lat: number;
    lng: number;
};

/** Bentuk ringkasan populasi. Live dan dummy memakai field yang sama. */
export type PopulasiSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    filter: PopulasiFilter;
    kartu: {
        total: number;
        terverifikasi: number;
        dalam_verifikasi: number;
        nonaktif: number;
        blacklist: number;
        persen: {
            terverifikasi: number | null;
            dalam_verifikasi: number | null;
            nonaktif: number | null;
            blacklist: number | null;
        };
    };
    insight: string[];
    donut_klasifikasi: { label: string; jumlah: number }[];
    donut_status: { label: string; jumlah: number }[];
    tren_daftar: { bulan: string; jumlah: number }[];
    tren_puncak: { bulan: string; jumlah: number } | null;
    top_kontrak: { vendor_id: string; nama: string; nilai: number; jumlah: number }[];
    kinerja: {
        tampil: boolean;
        top: { vendor_id: string; nama: string; skor: number; predikat: string }[];
        donut: { label: string; jumlah: number }[];
    };
    peta: { tanpa_koordinat: number; titik: PetaTitik[] };
    provinsi: { label: string; jumlah: number }[];
    kbli: { rows: { kode: string; nama: string; jumlah: number }[]; total: number; page: number; limit: number };
    terbaru: { vendor_id: string; nama: string; status: string; dibuat: string | null }[];
    aktivitas: { kejadian: string; catatan: string; waktu: string | null; vendor_nama: string }[];
    transaksi: {
        vendor_id: string;
        nama: string;
        jumlah: number;
        nilai: number;
        predikat: string | null;
        tren: number[];
    }[];
    opsi: { provinsi: string[]; tahun: number[] };
};

/** Filter daftar populasi. Tahun hanya untuk tren pendaftaran. */
export type PopulasiFilter = {
    q: string;
    status: string;
    klasifikasi: string;
    provinsi: string;
    tipe: string;
    tglFrom: string;
    tglTo: string;
    tahun: number;
};

/** Baca filter dari body request. Nilai di luar daftar diabaikan. */
export function parsePopulasiFilter(params: Record<string, unknown>, now = new Date()): PopulasiFilter {
    const status = String(params.status ?? '').trim();
    const tipe = String(params.tipe ?? '').trim();
    const klasifikasi = String(params.klasifikasi ?? '').trim();
    const tahunRaw = Number(params.tahun ?? now.getFullYear());
    return {
        q: String(params.q ?? '').trim(),
        status: (VENDOR_STATUS_FILTER as readonly string[]).includes(status) ? status : '',
        klasifikasi: (KLASIFIKASI_BUCKET as readonly string[]).includes(klasifikasi) ? klasifikasi : '',
        provinsi: String(params.provinsi ?? '').trim(),
        tipe: tipe === 'badan' || tipe === 'perorangan' ? tipe : '',
        tglFrom: String(params.tgl_from ?? '').trim(),
        tglTo: String(params.tgl_to ?? '').trim(),
        tahun: Number.isFinite(tahunRaw) && tahunRaw >= 2000 && tahunRaw <= 2100 ? tahunRaw : now.getFullYear(),
    };
}
