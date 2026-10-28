/** Satu ember beban kerja eksekutif. */
export type HomeBebanSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Status RUP yang dihitung disetujui/final (salinan kondisi dashboard-eksekutif). */
export const RUP_DISETUJUI_STATUSES = ['disetujui', 'final'] as const;

/** Status paket yang dihitung sebagai berjalan. */
export const PAKET_BERJALAN_STATUSES = ['published', 'berjalan', 'evaluasi'] as const;

/** Status kontrak yang dihitung aktif (bukan suspended). */
export const KONTRAK_AKTIF_STATUS = 'active' as const;

/** Persen 0–100; total 0 → 0. */
export function bebanPersen(bagian: number, total: number): number {
    if (!total) return 0;
    return Math.round((bagian / total) * 100);
}

/** Empat ember KPI eksekutif; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    rup_disetujui: number;
    pr_disetujui: number;
    paket_berjalan: number;
    kontrak_aktif: number;
}): HomeBebanSection[] {
    const total = counts.rup_disetujui + counts.pr_disetujui + counts.paket_berjalan + counts.kontrak_aktif;
    return [
        { key: 'rup_disetujui', title: 'RUP disetujui', percent: bebanPersen(counts.rup_disetujui, total), complete: counts.rup_disetujui === 0, count: counts.rup_disetujui },
        { key: 'pr_disetujui', title: 'PR disetujui', percent: bebanPersen(counts.pr_disetujui, total), complete: counts.pr_disetujui === 0, count: counts.pr_disetujui },
        { key: 'paket_berjalan', title: 'Paket berjalan', percent: bebanPersen(counts.paket_berjalan, total), complete: counts.paket_berjalan === 0, count: counts.paket_berjalan },
        { key: 'kontrak_aktif', title: 'Kontrak aktif', percent: bebanPersen(counts.kontrak_aktif, total), complete: counts.kontrak_aktif === 0, count: counts.kontrak_aktif },
    ];
}

/** Persen portofolio yang sudah di pipeline (paket berjalan + kontrak aktif). */
export function bebanKerjaAktifPercent(stats: {
    rup_disetujui: number;
    pr_disetujui: number;
    paket_berjalan: number;
    kontrak_aktif: number;
}): number {
    const total = stats.rup_disetujui + stats.pr_disetujui + stats.paket_berjalan + stats.kontrak_aktif;
    return bebanPersen(stats.paket_berjalan + stats.kontrak_aktif, total);
}

/** True bila status RUP termasuk whitelist disetujui/final. */
export function isRupDisetujuiStatus(status: unknown): boolean {
    return (RUP_DISETUJUI_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** True bila status termasuk whitelist paket berjalan. */
export function isPaketBerjalanStatus(status: unknown): boolean {
    return (PAKET_BERJALAN_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** True bila status kontrak persis aktif. */
export function isKontrakAktifStatus(status: unknown): boolean {
    return String(status ?? '') === KONTRAK_AKTIF_STATUS;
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
