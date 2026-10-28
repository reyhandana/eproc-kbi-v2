/** Satu ember beban kerja pengembang. */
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

/** Empat ember KPI pengembang; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    pengguna_aktif: number;
    modul_aktif: number;
    sesi: number;
    jejak_hari_ini: number;
}): HomeBebanSection[] {
    const total = counts.pengguna_aktif + counts.modul_aktif + counts.sesi + counts.jejak_hari_ini;
    return [
        { key: 'pengguna_aktif', title: 'Pengguna aktif', percent: bebanPersen(counts.pengguna_aktif, total), complete: counts.pengguna_aktif === 0, count: counts.pengguna_aktif },
        { key: 'modul_aktif', title: 'Modul aktif', percent: bebanPersen(counts.modul_aktif, total), complete: counts.modul_aktif === 0, count: counts.modul_aktif },
        { key: 'sesi', title: 'Sesi', percent: bebanPersen(counts.sesi, total), complete: counts.sesi === 0, count: counts.sesi },
        { key: 'jejak_hari_ini', title: 'Jejak hari ini', percent: bebanPersen(counts.jejak_hari_ini, total), complete: counts.jejak_hari_ini === 0, count: counts.jejak_hari_ini },
    ];
}

/** Persen lalu lintas (sesi + jejak) terhadap seluruh KPI sistem. */
export function bebanKerjaAktifPercent(stats: {
    pengguna_aktif: number;
    modul_aktif: number;
    sesi: number;
    jejak_hari_ini: number;
}): number {
    const total = stats.pengguna_aktif + stats.modul_aktif + stats.sesi + stats.jejak_hari_ini;
    return bebanPersen(stats.sesi + stats.jejak_hari_ini, total);
}
