/** Satu ember beban kerja approver. */
export type HomeBebanSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Persen 0–100; total 0 → 0. */
export function bebanPersen(bagian: number, total: number): number {
    if (!total) return 0;
    return Math.round((bagian / total) * 100);
}

/** Empat ember KPI approver; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    menunggu: number;
    tertunda: number;
    diputus_minggu: number;
    antrian: number;
}): HomeBebanSection[] {
    const total = counts.menunggu + counts.tertunda + counts.diputus_minggu + counts.antrian;
    return [
        { key: 'menunggu', title: 'Menunggu', percent: bebanPersen(counts.menunggu, total), complete: counts.menunggu === 0, count: counts.menunggu },
        { key: 'tertunda', title: 'Tertunda', percent: bebanPersen(counts.tertunda, total), complete: counts.tertunda === 0, count: counts.tertunda },
        { key: 'diputus_minggu', title: 'Diputus minggu ini', percent: bebanPersen(counts.diputus_minggu, total), complete: counts.diputus_minggu === 0, count: counts.diputus_minggu },
        { key: 'antrian', title: 'Antrian', percent: bebanPersen(counts.antrian, total), complete: counts.antrian === 0, count: counts.antrian },
    ];
}

/** Persen antrian yang belum lewat 3 hari (bukan tertunda). */
export function bebanKerjaAktifPercent(stats: { menunggu: number; tertunda: number }): number {
    return bebanPersen(Math.max(0, stats.menunggu - stats.tertunda), stats.menunggu);
}

/** Hari tertunda dari created_at vs today YYYY-MM-DD. */
export function hariTertunda(createdAt: string | null, today: string): number {
    if (!createdAt) return 0;
    const a = createdAt.slice(0, 10);
    const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
    return Math.max(0, Math.round(ms / 86400000));
}

/** True bila umur tugas ≥ 3 hari. */
export function isTugasTertunda(createdAt: string | null, today: string): boolean {
    return hariTertunda(createdAt, today) >= 3;
}

/** Peta tipe dokumen approval ke module_id deep-link (salinan dari dashboard, bukan impor). */
const TIPE_TO_MODULE: Record<string, string> = {
    request: 'request',
    plan: 'plan',
    bast: 'contract-bast',
    kontrak: 'contract-closure',
    po_spk: 'contract-closure',
    agreement: 'contract-closure',
    evaluasi: 'evaluasi',
    penetapan: 'penetapan',
    vendor_blacklist: 'vendor',
    blacklist: 'vendor',
    vendor: 'vendor',
    paket: 'paket',
};

/** Path deep-link modul FW dari tipe dokumen approval. */
export function deepLinkForTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim().toLowerCase();
    return `/m/${TIPE_TO_MODULE[key] ?? 'inbox'}`;
}

/** Label tampilan tipe dokumen. */
export function labelTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim();
    if (!key) return 'Dokumen';
    return key.replace(/_/g, ' ');
}
