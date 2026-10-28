/** Satu ember beban kerja pemohon. */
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

/** Empat ember KPI pemohon; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    draft: number;
    menunggu: number;
    dikembalikan: number;
    disetujui_tahun: number;
}): HomeBebanSection[] {
    const total = counts.draft + counts.menunggu + counts.dikembalikan + counts.disetujui_tahun;
    return [
        { key: 'draft', title: 'Draf', percent: bebanPersen(counts.draft, total), complete: counts.draft === 0, count: counts.draft },
        { key: 'menunggu', title: 'Menunggu', percent: bebanPersen(counts.menunggu, total), complete: counts.menunggu === 0, count: counts.menunggu },
        { key: 'dikembalikan', title: 'Dikembalikan', percent: bebanPersen(counts.dikembalikan, total), complete: counts.dikembalikan === 0, count: counts.dikembalikan },
        { key: 'disetujui_tahun', title: 'Disetujui tahun ini', percent: bebanPersen(counts.disetujui_tahun, total), complete: counts.disetujui_tahun === 0, count: counts.disetujui_tahun },
    ];
}

/** Persen PR yang sudah diajukan atau disetujui (bukan draf/dikembalikan). */
export function bebanKerjaAktifPercent(stats: {
    draft: number;
    menunggu: number;
    dikembalikan: number;
    disetujui_tahun: number;
}): number {
    const total = stats.draft + stats.menunggu + stats.dikembalikan + stats.disetujui_tahun;
    return bebanPersen(stats.menunggu + stats.disetujui_tahun, total);
}

/** Label status Purchase Request untuk pengguna. */
export function labelRequestStatus(status: string): string {
    const labels: Record<string, string> = {
        draft: 'Draf',
        dikirim: 'Dikirim',
        pending: 'Menunggu',
        dikembalikan: 'Dikembalikan',
        disetujui: 'Disetujui',
        ditolak: 'Ditolak',
    };
    return labels[status] ?? (status || '—');
}

/** Severity Tag PrimeVue untuk status Purchase Request. */
export function severityRequestStatus(
    status: string,
): 'success' | 'info' | 'warn' | 'secondary' | 'danger' {
    if (status === 'disetujui') return 'success';
    if (status === 'dikirim') return 'info';
    if (status === 'pending') return 'warn';
    if (status === 'dikembalikan' || status === 'ditolak') return 'danger';
    return 'secondary';
}
