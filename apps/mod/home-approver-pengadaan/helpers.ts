/** Satu ember beban kerja approver pengadaan. */
export type HomeBebanSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Status paket yang masuk daftar Review Paket (bukan impor folder paket). */
export const REVIEW_PAKET_STATUSES = ['draft', 'pending', 'disetujui'] as const;

/** Status paket yang dihitung sebagai berjalan. */
export const PAKET_BERJALAN_STATUSES = ['published', 'berjalan', 'evaluasi'] as const;

/** Persen 0–100; total 0 → 0. */
export function bebanPersen(bagian: number, total: number): number {
    if (!total) return 0;
    return Math.round((bagian / total) * 100);
}

/** Empat ember KPI approver pengadaan; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    review_paket: number;
    pr_masuk: number;
    paket_berjalan: number;
    monitoring: number;
}): HomeBebanSection[] {
    const total = counts.review_paket + counts.pr_masuk + counts.paket_berjalan + counts.monitoring;
    return [
        { key: 'review_paket', title: 'Review paket', percent: bebanPersen(counts.review_paket, total), complete: counts.review_paket === 0, count: counts.review_paket },
        { key: 'pr_masuk', title: 'PR masuk', percent: bebanPersen(counts.pr_masuk, total), complete: counts.pr_masuk === 0, count: counts.pr_masuk },
        { key: 'paket_berjalan', title: 'Paket berjalan', percent: bebanPersen(counts.paket_berjalan, total), complete: counts.paket_berjalan === 0, count: counts.paket_berjalan },
        { key: 'monitoring', title: 'Monitoring', percent: bebanPersen(counts.monitoring, total), complete: counts.monitoring === 0, count: counts.monitoring },
    ];
}

/** Persen beban yang sudah di pipeline (PR masuk + paket berjalan). */
export function bebanKerjaAktifPercent(stats: {
    review_paket: number;
    pr_masuk: number;
    paket_berjalan: number;
    monitoring: number;
}): number {
    const total = stats.review_paket + stats.pr_masuk + stats.paket_berjalan + stats.monitoring;
    return bebanPersen(stats.pr_masuk + stats.paket_berjalan, total);
}

/** True bila status termasuk whitelist review paket. */
export function isReviewPaketStatus(status: unknown): boolean {
    return (REVIEW_PAKET_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** True bila status termasuk whitelist paket berjalan. */
export function isPaketBerjalanStatus(status: unknown): boolean {
    return (PAKET_BERJALAN_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** Label status paket untuk pengguna. */
export function labelPaketStatus(status: string): string {
    const labels: Record<string, string> = {
        draft: 'Draf',
        pending: 'Menunggu review',
        disetujui: 'Disetujui',
        dikembalikan: 'Revisi',
        ditolak: 'Ditolak',
        published: 'Diumumkan',
        berjalan: 'Berjalan',
        evaluasi: 'Evaluasi',
        selesai: 'Selesai',
        dibatalkan: 'Dibatalkan',
        tender_ulang: 'Tender ulang',
    };
    return labels[status] ?? (status || '—');
}

/** Severity Tag PrimeVue untuk status paket. */
export function severityPaketStatus(
    status: string,
): 'success' | 'info' | 'warn' | 'secondary' | 'danger' {
    if (status === 'disetujui' || status === 'selesai') return 'success';
    if (status === 'published' || status === 'berjalan') return 'info';
    if (status === 'pending' || status === 'evaluasi') return 'warn';
    if (status === 'dikembalikan' || status === 'ditolak') return 'danger';
    return 'secondary';
}
