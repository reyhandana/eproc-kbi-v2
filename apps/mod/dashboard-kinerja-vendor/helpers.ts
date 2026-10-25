/** Aturan murni predikat, filter, lingkup, dan teks insight dashboard kinerja penyedia. */

/** Nama bulan singkat untuk tren tahunan. */
export const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Urutan predikat dari nilai tertinggi. Ambang sama dengan dashboard populasi. */
export const PREDIKAT_ORDER = ['Sangat Baik', 'Baik', 'Cukup', 'Perlu Perbaikan'] as const;

/** Jenis penilaian yang boleh dipakai filter. */
export const JENIS_OPTIONS = [
    { value: 'milestone', label: 'Tonggak' },
    { value: 'periodic', label: 'Berkala' },
    { value: 'final', label: 'Akhir kontrak' },
] as const;

/** Kolom urut peringkat yang aman. */
export const PERINGKAT_SORT = ['nama', 'skor', 'jumlah'] as const;

/** Grup yang melihat seluruh tenant. */
const GRUP_TENANT = new Set(['developer', 'admin-sistem', 'tim-pengadaan', 'executive', 'penilai-vendor']);

/** Satu baris peringkat penyedia dari rata-rata penilaian final. */
export type PeringkatVendor = {
    vendor_id: string;
    nama: string;
    kode: string;
    skor: number;
    jumlah: number;
    jumlah_kontrak: number;
    predikat: string;
    kontrak_terakhir: string;
};

/** Satu penilaian final yang baru dikunci, untuk daftar singkat. */
export type UlasanSingkat = {
    vendor_performance_review_id: string;
    vendor_id: string;
    vendor_nama: string;
    contract_id: string;
    contract_title: string;
    contract_nomor: string;
    review_jenis: string;
    jenis_label: string;
    total_score: number;
    predikat: string;
    waktu: string;
};

/** Filter yang sudah dibersihkan untuk seluruh action. */
export type KinerjaFilter = {
    tahun: number;
    predikat: string | null;
    jenis: string | null;
    q: string | null;
    page: number;
    limit: number;
    sort_field: (typeof PERINGKAT_SORT)[number];
    sort_order: 'asc' | 'desc';
};

/** Lingkup baris: seluruh tenant atau kontrak yang ditangani pengguna. */
export type KinerjaScope = {
    kind: 'tenant' | 'pic';
    empty: boolean;
    message: string;
    note: string;
};

/** Bentuk kartu predikat. Hitungan ini mengabaikan filter predikat. */
export type KartuKinerja = {
    penyedia_dinilai: number;
    rata_skor: number | null;
    sangat_baik: number;
    baik: number;
    cukup: number;
    perlu_perbaikan: number;
    penilaian_final: number;
    belum_final: number;
    persen: {
        sangat_baik: number | null;
        baik: number | null;
        cukup: number | null;
        perlu_perbaikan: number | null;
    };
};

/** Antrean penilaian yang belum dikunci. */
export type AntreanKinerja = {
    draft: number;
    proses: number;
    disetujui: number;
};

/** Ringkasan widget. Live dan dummy memakai field yang sama. */
export type KinerjaSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    scope: KinerjaScope;
    filter: Pick<KinerjaFilter, 'tahun' | 'predikat' | 'jenis' | 'q'>;
    kartu: KartuKinerja;
    highlight: {
        predikat_terbanyak: string | null;
        rata_skor: number | null;
        belum_final: number;
        antrean_teks: string;
        indikator_terendah: string | null;
        penilaian_final: number;
    };
    donut_predikat: { labels: string[]; series: number[] };
    bar_indikator: { labels: string[]; series: number[] };
    tren_bulanan: { label: string; jumlah: number }[];
    bar_jenis: { labels: string[]; series: number[] };
    top: PeringkatVendor[];
    perhatian: PeringkatVendor[];
    terbaru: UlasanSingkat[];
    insight: string[];
};

/** Opsi filter yang dikirim ke layar. */
export type KinerjaOptions = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    tahun_options: number[];
    predikat: { value: string; label: string }[];
    jenis: { value: string; label: string }[];
    scope: KinerjaScope;
};

/** Bulatkan satu angka ke satu desimal. Nilai non-numerik menjadi 0. */
export function bulatkanSkor(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 10) / 10;
}

/** Predikat dari skor 0–100. Di luar rentang tidak mendapat predikat. */
export function predikatSkor(skor: number | null | undefined): string | null {
    if (skor == null || Number.isNaN(Number(skor))) return null;
    const n = Number(skor);
    if (n < 0 || n > 100) return null;
    if (n >= 81) return 'Sangat Baik';
    if (n >= 71) return 'Baik';
    if (n >= 61) return 'Cukup';
    return 'Perlu Perbaikan';
}

/** Label jenis penilaian untuk tampilan. */
export function labelJenis(jenis: unknown): string {
    const key = String(jenis ?? '').trim();
    return JENIS_OPTIONS.find((item) => item.value === key)?.label ?? 'Lainnya';
}

/** Persen satu desimal. Total nol tidak dipaksa menjadi 0%. */
export function persen(value: number, total: number): number | null {
    if (!Number.isFinite(total) || total <= 0) return null;
    return Math.round((Number(value || 0) / total) * 1000) / 10;
}

/** Bersihkan teks filter. */
function teks(value: unknown, max = 200): string | null {
    const result = String(value ?? '').trim().slice(0, max);
    return result || null;
}

/** Baca filter dashboard dengan batas tahun, predikat, dan halaman. */
export function parseKinerjaFilter(
    input: Record<string, unknown> | null | undefined,
    currentYear = new Date().getFullYear(),
): KinerjaFilter {
    const source = input && typeof input === 'object' ? input : {};
    const requestedYear = Number(source.tahun);
    const page = Math.max(Number(source.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(source.limit ?? 10) || 10, 1), 100);
    const predikat = teks(source.predikat, 40);
    const jenis = teks(source.jenis, 32);
    const sortRaw = String(source.sort_field ?? 'skor');
    return {
        tahun: Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100
            ? requestedYear
            : currentYear,
        predikat: predikat && (PREDIKAT_ORDER as readonly string[]).includes(predikat) ? predikat : null,
        jenis: jenis && JENIS_OPTIONS.some((item) => item.value === jenis) ? jenis : null,
        q: teks(source.q),
        page,
        limit,
        sort_field: (PERINGKAT_SORT as readonly string[]).includes(sortRaw)
            ? sortRaw as KinerjaFilter['sort_field']
            : 'skor',
        sort_order: String(source.sort_order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc',
    };
}

/** Tenant menang atas lingkup PIC. Tanpa grup yang dikenal, layar kosong. */
export function resolveKinerjaScope(groups: readonly string[]): KinerjaScope {
    const normalized = groups.map((item) => String(item).trim().toLowerCase());
    if (normalized.some((group) => GRUP_TENANT.has(group))) {
        return { kind: 'tenant', empty: false, message: '', note: '' };
    }
    if (normalized.includes('contract-owner')) {
        return {
            kind: 'pic',
            empty: false,
            message: '',
            note: 'Menampilkan penilaian pada kontrak yang Anda tangani.',
        };
    }
    return {
        kind: 'pic',
        empty: true,
        message: 'Akun Anda belum terhubung ke peran yang dapat melihat kinerja penyedia. Hubungi administrator.',
        note: '',
    };
}

/** Jadikan agregat query menjadi baris peringkat. Skor di luar 0–100 dibuang. */
export function petakanVendor(row: {
    vendor_id?: unknown;
    nama?: unknown;
    kode?: unknown;
    skor?: unknown;
    jumlah?: unknown;
    jumlah_kontrak?: unknown;
    kontrak_terakhir?: unknown;
}): PeringkatVendor | null {
    const vendorId = String(row.vendor_id ?? '').trim();
    const skor = bulatkanSkor(row.skor);
    const predikat = predikatSkor(skor);
    if (!vendorId || !predikat) return null;
    return {
        vendor_id: vendorId,
        nama: String(row.nama ?? '').trim() || 'Penyedia tanpa nama',
        kode: String(row.kode ?? '').trim(),
        skor,
        jumlah: Math.max(0, Number(row.jumlah) || 0),
        jumlah_kontrak: Math.max(0, Number(row.jumlah_kontrak) || 0),
        predikat,
        kontrak_terakhir: String(row.kontrak_terakhir ?? '').trim(),
    };
}

/** Saring peringkat menurut predikat. Kosong berarti seluruh populasi filter lain. */
export function saringPredikat(rows: readonly PeringkatVendor[], predikat: string | null): PeringkatVendor[] {
    if (!predikat) return [...rows];
    return rows.filter((row) => row.predikat === predikat);
}

/** Urutkan salinan peringkat. Nama memakai urutan bahasa Indonesia. */
export function urutkanPeringkat(
    rows: readonly PeringkatVendor[],
    field: KinerjaFilter['sort_field'],
    direction: KinerjaFilter['sort_order'],
): PeringkatVendor[] {
    const sign = direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
        if (field === 'nama') return a.nama.localeCompare(b.nama, 'id') * sign;
        if (field === 'jumlah') return (a.jumlah - b.jumlah) * sign || a.nama.localeCompare(b.nama, 'id');
        return (a.skor - b.skor) * sign || a.nama.localeCompare(b.nama, 'id');
    });
}

/** Iris halaman setelah urutan diterapkan. */
export function halaman<T>(rows: readonly T[], page: number, limit: number): T[] {
    const start = Math.max(page - 1, 0) * limit;
    return rows.slice(start, start + limit);
}

/** Hitung kartu dari seluruh penyedia final pada filter non-predikat. */
export function susunKartu(rows: readonly PeringkatVendor[], antrean: AntreanKinerja): KartuKinerja {
    const counts = { 'Sangat Baik': 0, Baik: 0, Cukup: 0, 'Perlu Perbaikan': 0 };
    let sum = 0;
    let penilaian = 0;
    for (const row of rows) {
        counts[row.predikat as keyof typeof counts] += 1;
        sum += row.skor;
        penilaian += row.jumlah;
    }
    const total = rows.length;
    return {
        penyedia_dinilai: total,
        rata_skor: total ? bulatkanSkor(sum / total) : null,
        sangat_baik: counts['Sangat Baik'],
        baik: counts.Baik,
        cukup: counts.Cukup,
        perlu_perbaikan: counts['Perlu Perbaikan'],
        penilaian_final: penilaian,
        belum_final: antrean.draft + antrean.proses + antrean.disetujui,
        persen: {
            sangat_baik: persen(counts['Sangat Baik'], total),
            baik: persen(counts.Baik, total),
            cukup: persen(counts.Cukup, total),
            perlu_perbaikan: persen(counts['Perlu Perbaikan'], total),
        },
    };
}

/** Predikat dengan jumlah terbesar. Seri memilih predikat yang lebih tinggi. */
export function predikatTerbanyak(kartu: KartuKinerja): string | null {
    const pairs: { label: string; jumlah: number }[] = [
        { label: 'Sangat Baik', jumlah: kartu.sangat_baik },
        { label: 'Baik', jumlah: kartu.baik },
        { label: 'Cukup', jumlah: kartu.cukup },
        { label: 'Perlu Perbaikan', jumlah: kartu.perlu_perbaikan },
    ];
    let best: { label: string; jumlah: number } | null = null;
    for (const pair of pairs) {
        if (!best || pair.jumlah > best.jumlah) best = pair;
    }
    return best && best.jumlah > 0 ? best.label : null;
}

/** Kalimat rincian antrean. Kosong bila tidak ada yang menunggu. */
export function teksAntrean(antrean: AntreanKinerja): string {
    const parts: string[] = [];
    if (antrean.draft > 0) parts.push(`${antrean.draft} draf`);
    if (antrean.proses > 0) parts.push(`${antrean.proses} dalam proses`);
    if (antrean.disetujui > 0) parts.push(`${antrean.disetujui} disetujui`);
    return parts.join(' · ');
}

/** Dua belas bulan berurutan. Indeks 0 adalah Januari. */
export function seriBulan(jumlahPerBulan: readonly number[]): { label: string; jumlah: number }[] {
    return BULAN.map((label, index) => ({ label, jumlah: Math.max(0, Number(jumlahPerBulan[index] ?? 0) || 0) }));
}

/** Tiga jenis penilaian dalam urutan tetap, termasuk yang nol. */
export function seriJenis(counts: Partial<Record<string, number>>): { labels: string[]; series: number[] } {
    return {
        labels: JENIS_OPTIONS.map((item) => item.label),
        series: JENIS_OPTIONS.map((item) => Math.max(0, Number(counts[item.value] ?? 0) || 0)),
    };
}

/** Nama indikator dengan rata-rata paling rendah. */
export function indikatorTerendah(labels: readonly string[], series: readonly number[]): { nama: string; nilai: number } | null {
    let best: { nama: string; nilai: number } | null = null;
    labels.forEach((nama, index) => {
        const nilai = Number(series[index]);
        if (!nama || !Number.isFinite(nilai)) return;
        if (!best || nilai < best.nilai) best = { nama, nilai: bulatkanSkor(nilai) };
    });
    return best;
}

/** Satu sampai tiga kalimat dari agregat yang sama, tanpa istilah teknis. */
export function insightKinerja(input: {
    penyedia: number;
    rata: number | null;
    sangatBaik: number;
    belumFinal: number;
    indikatorTerendah: { nama: string; nilai: number } | null;
}): string[] {
    if (input.penyedia <= 0) {
        const kosong = ['Belum ada penilaian final pada filter ini.'];
        if (input.belumFinal > 0) kosong.push(`${input.belumFinal} penilaian masih belum dikunci.`);
        return kosong.slice(0, 3);
    }
    const kalimat: string[] = [];
    const bagian = persen(input.sangatBaik, input.penyedia);
    kalimat.push(
        `${input.sangatBaik} dari ${input.penyedia} penyedia berpredikat Sangat Baik${bagian == null ? '' : ` (${bagian}%)`}.`,
    );
    if (input.rata != null) {
        kalimat.push(`Rata-rata nilai penyedia pada filter ini adalah ${input.rata.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}.`);
    }
    if (input.belumFinal > 0) {
        kalimat.push(`${input.belumFinal} penilaian masih belum dikunci.`);
    } else if (input.indikatorTerendah) {
        const nilai = input.indikatorTerendah.nilai.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        kalimat.push(`Indikator dengan rata-rata terendah adalah ${input.indikatorTerendah.nama} (${nilai}).`);
    }
    return kalimat.slice(0, 3);
}

/** Donut predikat memakai urutan tetap supaya warna tidak bergeser. */
export function donutPredikat(kartu: KartuKinerja): { labels: string[]; series: number[] } {
    return {
        labels: [...PREDIKAT_ORDER],
        series: [kartu.sangat_baik, kartu.baik, kartu.cukup, kartu.perlu_perbaikan],
    };
}

/** Delapan nilai tertinggi pada populasi yang sudah disaring predikat. */
export function daftarTeratas(rows: readonly PeringkatVendor[], limit = 8): PeringkatVendor[] {
    return urutkanPeringkat(rows, 'skor', 'desc').slice(0, limit);
}

/** Delapan nilai terendah pada populasi yang sudah disaring predikat. */
export function daftarPerhatian(rows: readonly PeringkatVendor[], limit = 8): PeringkatVendor[] {
    return urutkanPeringkat(rows, 'skor', 'asc').slice(0, limit);
}

/** Ringkasan kosong yang tetap memakai bentuk field live. */
export function ringkasanKosong(
    source: 'live' | 'dummy',
    scope: KinerjaScope,
    filter: KinerjaFilter,
    antrean: AntreanKinerja = { draft: 0, proses: 0, disetujui: 0 },
): KinerjaSummary {
    const kartu = susunKartu([], antrean);
    const rendah = indikatorTerendah([], []);
    return {
        data_source: source,
        is_dummy: source === 'dummy',
        scope,
        filter: { tahun: filter.tahun, predikat: filter.predikat, jenis: filter.jenis, q: filter.q },
        kartu,
        highlight: {
            predikat_terbanyak: null,
            rata_skor: null,
            belum_final: kartu.belum_final,
            antrean_teks: teksAntrean(antrean),
            indikator_terendah: null,
            penilaian_final: 0,
        },
        donut_predikat: donutPredikat(kartu),
        bar_indikator: { labels: [], series: [] },
        tren_bulanan: seriBulan([]),
        bar_jenis: seriJenis({}),
        top: [],
        perhatian: [],
        terbaru: [],
        insight: insightKinerja({
            penyedia: 0,
            rata: null,
            sangatBaik: 0,
            belumFinal: kartu.belum_final,
            indikatorTerendah: rendah,
        }),
    };
}

/** Gabungkan kartu, chart, dan daftar menjadi satu payload ringkasan. */
export function susunRingkasan(input: {
    source: 'live' | 'dummy';
    scope: KinerjaScope;
    filter: KinerjaFilter;
    semua: readonly PeringkatVendor[];
    tersaring: readonly PeringkatVendor[];
    antrean: AntreanKinerja;
    indikator: { labels: string[]; series: number[] };
    tren: { label: string; jumlah: number }[];
    jenis: { labels: string[]; series: number[] };
    terbaru: UlasanSingkat[];
}): KinerjaSummary {
    const kartu = susunKartu(input.semua, input.antrean);
    const rendah = indikatorTerendah(input.indikator.labels, input.indikator.series);
    return {
        data_source: input.source,
        is_dummy: input.source === 'dummy',
        scope: input.scope,
        filter: {
            tahun: input.filter.tahun,
            predikat: input.filter.predikat,
            jenis: input.filter.jenis,
            q: input.filter.q,
        },
        kartu,
        highlight: {
            predikat_terbanyak: predikatTerbanyak(kartu),
            rata_skor: kartu.rata_skor,
            belum_final: kartu.belum_final,
            antrean_teks: teksAntrean(input.antrean),
            indikator_terendah: rendah ? `${rendah.nama} (${rendah.nilai.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })})` : null,
            penilaian_final: kartu.penilaian_final,
        },
        donut_predikat: donutPredikat(kartu),
        bar_indikator: input.indikator,
        tren_bulanan: input.tren,
        bar_jenis: input.jenis,
        top: daftarTeratas(input.tersaring),
        perhatian: daftarPerhatian(input.tersaring),
        terbaru: input.terbaru,
        insight: insightKinerja({
            penyedia: kartu.penyedia_dinilai,
            rata: kartu.rata_skor,
            sangatBaik: kartu.sangat_baik,
            belumFinal: kartu.belum_final,
            indikatorTerendah: rendah,
        }),
    };
}
