/** Satu ember beban kerja legal. */
export type HomeBebanSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Status kontrak yang dihitung aktif (selaras eprocContractHelpers, baca saja). */
export const AKTIF_CONTRACT_STATUSES = ['active', 'suspended'] as const;

/** Status kontrak yang dihitung selesai tahun ini (bukan expired). */
export const SELESAI_CONTRACT_STATUSES = ['completed', 'closed'] as const;

/** Status daftar kerja: draf + menunggu persetujuan. */
export const DAFTAR_CONTRACT_STATUSES = ['draft', 'pending_approval'] as const;

/** Persen 0–100; total 0 → 0. */
export function bebanPersen(bagian: number, total: number): number {
    if (!total) return 0;
    return Math.round((bagian / total) * 100);
}

/** Empat ember KPI legal; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    draf: number;
    menunggu: number;
    aktif: number;
    selesai_tahun: number;
}): HomeBebanSection[] {
    const total = counts.draf + counts.menunggu + counts.aktif + counts.selesai_tahun;
    return [
        { key: 'draf', title: 'Draf', percent: bebanPersen(counts.draf, total), complete: counts.draf === 0, count: counts.draf },
        { key: 'menunggu', title: 'Menunggu', percent: bebanPersen(counts.menunggu, total), complete: counts.menunggu === 0, count: counts.menunggu },
        { key: 'aktif', title: 'Aktif', percent: bebanPersen(counts.aktif, total), complete: counts.aktif === 0, count: counts.aktif },
        { key: 'selesai_tahun', title: 'Selesai tahun ini', percent: bebanPersen(counts.selesai_tahun, total), complete: counts.selesai_tahun === 0, count: counts.selesai_tahun },
    ];
}

/** Persen kontrak yang sudah aktif atau selesai (bukan draf/antrian). */
export function bebanKerjaAktifPercent(stats: {
    draf: number;
    menunggu: number;
    aktif: number;
    selesai_tahun: number;
}): number {
    const total = stats.draf + stats.menunggu + stats.aktif + stats.selesai_tahun;
    return bebanPersen(stats.aktif + stats.selesai_tahun, total);
}

/** True bila status termasuk whitelist aktif/ditangguhkan. */
export function isAktifStatus(status: unknown): boolean {
    return (AKTIF_CONTRACT_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** True bila status termasuk whitelist selesai/ditutup. */
export function isSelesaiStatus(status: unknown): boolean {
    return (SELESAI_CONTRACT_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** Label status kontrak untuk pengguna. */
export function labelContractStatus(status: string): string {
    const labels: Record<string, string> = {
        draft: 'Draf',
        pending_approval: 'Menunggu persetujuan',
        active: 'Aktif',
        suspended: 'Ditangguhkan',
        completed: 'Selesai',
        closed: 'Ditutup',
        terminated: 'Dihentikan',
        expired: 'Kedaluwarsa',
        cancelled: 'Dibatalkan',
    };
    return labels[status] ?? (status || '—');
}

/** Severity Tag PrimeVue untuk status kontrak. */
export function severityContractStatus(
    status: string,
): 'success' | 'info' | 'warn' | 'secondary' | 'danger' {
    if (status === 'completed' || status === 'closed') return 'success';
    if (status === 'active') return 'info';
    if (status === 'pending_approval' || status === 'suspended') return 'warn';
    if (status === 'terminated' || status === 'expired' || status === 'cancelled') return 'danger';
    return 'secondary';
}
