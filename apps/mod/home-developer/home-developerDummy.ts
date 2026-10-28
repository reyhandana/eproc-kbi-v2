import { bebanKerjaAktifPercent, bebanKerjaSections, type HomeBebanSection } from './helpers.js';

/** Satu baris perlu tindakan. */
export type HomeAction = {
    key: string;
    title: string;
    desc: string;
    badge: string;
    severity: 'danger' | 'warn' | 'info';
    module_id?: string;
};

/** Satu baris daftar kerja: modul menu yang nonaktif. */
export type HomeKerjaRow = {
    module_id: string;
    kode: string;
    judul: string;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian sesi. */
export type HomeAntrianRow = {
    session_id: string;
    kode: string;
    judul: string;
    created_at: string | null;
    deep_link: string;
};

/** Satu baris aktivitas. */
export type HomeActivityRow = {
    title: string;
    desc: string;
    waktu: string;
    severity: 'success' | 'info' | 'warn';
};

/** Empat angka KPI beranda pengembang. */
export type DeveloperHomeStats = {
    pengguna_aktif: number;
    modul_aktif: number;
    sesi: number;
    jejak_hari_ini: number;
};

/** Payload beranda pengembang (live dan dummy wajib sama). */
export type DeveloperHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: DeveloperHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda pengembang. */
export function getDeveloperHomeSummaryDummy(
    _params: Record<string, unknown>,
): DeveloperHomeSummary {
    /** Hitungan KPI dummy sistem: 14 pengguna, 28 modul, 5 sesi, 17 jejak. */
    const stats: DeveloperHomeStats = {
        pengguna_aktif: 14,
        modul_aktif: 28,
        sesi: 5,
        jejak_hari_ini: 17,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Andi Wijaya',
            unit_nama: 'Pengembang',
            last_login: '2026-10-27T08:15:00.000Z',
        },
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: [
            {
                key: 'modul_nonaktif',
                title: 'Modul menu nonaktif',
                desc: 'Ada modul yang tampil di menu tetapi statusnya nonaktif. Periksa di Dev — Modul.',
                badge: '2 modul',
                severity: 'warn',
                module_id: 'dev-modules',
            },
        ],
        daftar_kerja: [
            {
                module_id: 'fw-demo',
                kode: 'fw-demo',
                judul: 'Mode Demo',
                status: 'Nonaktif',
                status_severity: 'warn',
            },
            {
                module_id: 'dev-sample-customer',
                kode: 'dev-sample-customer',
                judul: 'Contoh Pelanggan',
                status: 'Nonaktif',
                status_severity: 'warn',
            },
        ],
        antrian: [
            {
                session_id: 'ses-demo-1',
                kode: 'andi',
                judul: 'Andi Wijaya · developer',
                created_at: '2026-10-28T01:10:00.000Z',
                deep_link: '/m/log-user-activity',
            },
            {
                session_id: 'ses-demo-2',
                kode: 'siti',
                judul: 'Siti Rahma · unit-pemohon',
                created_at: '2026-10-28T02:05:00.000Z',
                deep_link: '/m/log-user-activity',
            },
            {
                session_id: 'ses-demo-3',
                kode: 'budi',
                judul: 'Budi Santoso · approver',
                created_at: '2026-10-28T03:20:00.000Z',
                deep_link: '/m/log-user-activity',
            },
            {
                session_id: 'ses-demo-4',
                kode: 'maya',
                judul: 'Maya Putri · executive',
                created_at: '2026-10-28T04:40:00.000Z',
                deep_link: '/m/log-user-activity',
            },
            {
                session_id: 'ses-demo-5',
                kode: 'raka',
                judul: 'Raka Pratama · admin-sistem',
                created_at: '2026-10-28T05:55:00.000Z',
                deep_link: '/m/log-user-activity',
            },
        ],
        aktivitas: [
            {
                title: 'Login berhasil',
                desc: 'andi — fw-auth / login',
                waktu: '28 Okt 2026',
                severity: 'success',
            },
            {
                title: 'Modul diperbarui',
                desc: 'andi — dev-modules / module_update',
                waktu: '28 Okt 2026',
                severity: 'info',
            },
            {
                title: 'Konfigurasi disimpan',
                desc: 'raka — config-engine / config_update',
                waktu: '27 Okt 2026',
                severity: 'info',
            },
            {
                title: 'Hak akses diubah',
                desc: 'andi — user-group-management / group_otoritas',
                waktu: '27 Okt 2026',
                severity: 'warn',
            },
        ],
    };
}
