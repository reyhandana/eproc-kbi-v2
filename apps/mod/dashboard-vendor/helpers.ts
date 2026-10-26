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
    kalimat.push(`${input.terverifikasi} dari ${input.total} penyedia berstatus aktif (${persenAktif}%).`);
    if (input.dalamVerifikasi > 0) {
        kalimat.push(`${input.dalamVerifikasi} penyedia masih dalam onboarding atau verifikasi.`);
    }
    if (input.blacklist > 0) {
        kalimat.push(`${input.blacklist} penyedia tercatat dalam blacklist yang masih berlaku.`);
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
    tren_daftar: { bulan: string; jumlah: number; aktif: number }[];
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
    /** Penyedia yang lolos filter widget, termasuk filter status. */
    populasi: number;
    dokumen_lengkap: { label: string; lengkap: number; belum: number }[];
    bidang_usaha: { label: string; jumlah: number }[];
    badan_usaha: { label: string; jumlah: number }[];
    kanal_daftar: { label: string; jumlah: number }[];
    dokumen_jatuh_tempo: { seri: { label: string; data: number[] }[] };
    antrean_verifikasi: { label: string; jumlah: number }[];
    /** Kartu perhatian di bawah ringkasan. Mengabaikan filter status. */
    peringatan: { dokumen_habis: number; antrean: number; perbaikan: number };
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

/** Kelompok bentuk badan pada donut legalitas. */
export const BENTUK_BADAN = ['PT', 'CV', 'Koperasi', 'Firma', 'Perorangan', 'Badan usaha'] as const;

/** Kelompok dokumen yang masa berlakunya dipantau 90 hari. */
export const KELOMPOK_DOKUMEN_HABIS = ['SBU / Sertifikat', 'ISO / Standar', 'Surat Dukungan', 'Dok. Perizinan'] as const;

/** Ember usia antrean verifikasi. */
export const ANTREAN_BUCKET = ['0–2 hari', '3–5 hari', '6–10 hari', '>10 hari'] as const;

/** Ember sisa masa berlaku dokumen. */
export const HABIS_BUCKET = ['0–30 hari', '31–60 hari', '61–90 hari'] as const;

/** Bentuk badan dari tipe dan nama. Perorangan mengalahkan awalan nama. */
export function bentukBadan(tipe: unknown, nama: unknown): (typeof BENTUK_BADAN)[number] {
    if (String(tipe ?? '').trim().toLowerCase() === 'perorangan') return 'Perorangan';
    const n = String(nama ?? '').trim();
    if (/^\s*(pt\.?|persero)\b/i.test(n)) return 'PT';
    if (/^\s*cv\.?\b/i.test(n)) return 'CV';
    if (/koperasi/i.test(n)) return 'Koperasi';
    if (/\bfirma\b/i.test(n)) return 'Firma';
    return 'Badan usaha';
}

/** Label kanal pendaftaran dari vendor_sumber. */
export function labelKanal(sumber: unknown): string {
    const s = String(sumber ?? '').trim().toLowerCase();
    if (s === 'registrasi') return 'Mandiri (Portal)';
    if (s === 'usulan') return 'Usulan unit';
    if (s === 'migrasi') return 'Migrasi Data';
    return 'Input Admin';
}

/** Kelompok grafik masa berlaku dari jenis atau kategori dokumen. */
export function kelompokDokumenHabis(jenis: unknown, kategori: unknown): (typeof KELOMPOK_DOKUMEN_HABIS)[number] {
    const text = `${jenis ?? ''} ${kategori ?? ''}`.toLowerCase();
    if (/sbu|sertifikat|sio|siujk|siup/.test(text)) return 'SBU / Sertifikat';
    if (/iso|sni|standar/.test(text)) return 'ISO / Standar';
    if (/dukungan|referensi/.test(text)) return 'Surat Dukungan';
    return 'Dok. Perizinan';
}

/** Ember usia antrean dalam hari sejak berkas ada. */
export function bucketAntrean(hari: number): (typeof ANTREAN_BUCKET)[number] {
    if (hari <= 2) return '0–2 hari';
    if (hari <= 5) return '3–5 hari';
    if (hari <= 10) return '6–10 hari';
    return '>10 hari';
}

/** Indeks ember 0–90 hari, atau null bila di luar jendela. */
export function indeksSisaBerlaku(sampai: unknown, today = new Date()): number | null {
    const end = sampai instanceof Date ? sampai : new Date(String(sampai ?? ''));
    if (Number.isNaN(end.getTime())) return null;
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    const hari = Math.round((endDay.getTime() - start.getTime()) / 86400000);
    if (hari < 0 || hari > 90) return null;
    if (hari <= 30) return 0;
    if (hari <= 60) return 1;
    return 2;
}

/** Kerangka chart administrasi kosong. */
export function chartAdministrasiKosong() {
    return {
        populasi: 0,
        dokumen_lengkap: ['NIB', 'NPWP', 'Akta', 'Rekening', 'KBLI'].map((label) => ({ label, lengkap: 0, belum: 0 })),
        bidang_usaha: [] as { label: string; jumlah: number }[],
        badan_usaha: [] as { label: string; jumlah: number }[],
        kanal_daftar: [] as { label: string; jumlah: number }[],
        dokumen_jatuh_tempo: {
            seri: KELOMPOK_DOKUMEN_HABIS.map((label) => ({ label, data: [0, 0, 0] })),
        },
        antrean_verifikasi: ANTREAN_BUCKET.map((label) => ({ label, jumlah: 0 })),
        peringatan: { dokumen_habis: 0, antrean: 0, perbaikan: 0 },
    };
}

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
