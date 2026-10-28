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

/** Empat angka KPI beranda admin (identik bentuk home-developer). */
export type AdminHomeStats = {
    pengguna_aktif: number;
    modul_aktif: number;
    sesi: number;
    jejak_hari_ini: number;
};

/** Payload beranda admin (live dan dummy wajib sama). */
export type AdminHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: AdminHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda admin sistem. */
export function getAdminHomeSummaryDummy(
    _params: Record<string, unknown>,
): AdminHomeSummary {
    /** Hitungan KPI dummy sistem: 11 pengguna, 24 modul, 4 sesi, 9 jejak. */
    const stats: AdminHomeStats = {
        pengguna_aktif: 11,
        modul_aktif: 24,
        sesi: 4,
        jejak_hari_ini: 9,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Raka Pratama',
            unit_nama: 'Admin sistem',
            last_login: '2026-10-27T09:40:00.000Z',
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
                desc: 'Ada modul yang tampil di menu tetapi statusnya nonaktif. Tinjau hak akses pengguna dan grup.',
                badge: '2 modul',
                severity: 'warn',
                module_id: 'user-group-management',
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
                session_id: 'ses-admin-1',
                kode: 'raka',
                judul: 'Raka Pratama · admin-sistem',
                created_at: '2026-10-28T01:20:00.000Z',
                deep_link: '/m/user-group-management',
            },
            {
                session_id: 'ses-admin-2',
                kode: 'siti',
                judul: 'Siti Rahma · unit-pemohon',
                created_at: '2026-10-28T02:15:00.000Z',
                deep_link: '/m/user-group-management',
            },
            {
                session_id: 'ses-admin-3',
                kode: 'budi',
                judul: 'Budi Santoso · approver',
                created_at: '2026-10-28T03:30:00.000Z',
                deep_link: '/m/user-group-management',
            },
            {
                session_id: 'ses-admin-4',
                kode: 'maya',
                judul: 'Maya Putri · executive',
                created_at: '2026-10-28T04:50:00.000Z',
                deep_link: '/m/user-group-management',
            },
        ],
        aktivitas: [
            {
                title: 'Login berhasil',
                desc: 'raka — fw-auth / login',
                waktu: '28 Okt 2026',
                severity: 'success',
            },
            {
                title: 'Hak akses diubah',
                desc: 'raka — user-group-management / group_otoritas',
                waktu: '28 Okt 2026',
                severity: 'warn',
            },
            {
                title: 'Konfigurasi disimpan',
                desc: 'raka — config-engine / config_update',
                waktu: '27 Okt 2026',
                severity: 'info',
            },
            {
                title: 'Organisasi diperbarui',
                desc: 'raka — master-organisasi / data_update',
                waktu: '27 Okt 2026',
                severity: 'info',
            },
        ],
    };
}
