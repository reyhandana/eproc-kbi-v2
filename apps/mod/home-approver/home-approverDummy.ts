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

/** Satu baris daftar kerja persetujuan. */
export type HomeKerjaRow = {
    id: string;
    tipe_label: string;
    judul: string;
    umur_hari: number;
    deep_link: string;
};

/** Satu baris antrian persetujuan. */
export type HomeAntrianRow = {
    id: string;
    tipe_label: string;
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

/** Empat angka KPI beranda approver. */
export type ApproverHomeStats = {
    menunggu: number;
    tertunda: number;
    diputus_minggu: number;
    antrian: number;
};

/** Payload beranda approver (live dan dummy wajib sama). */
export type ApproverHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: ApproverHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda approver. */
export function getApproverHomeSummaryDummy(_params: Record<string, unknown>): ApproverHomeSummary {
    /** Hitungan KPI dummy: 4 menunggu, 1 tertunda, 2 diputus minggu ini, antrian 4 baris. */
    const stats: ApproverHomeStats = {
        menunggu: 4,
        tertunda: 1,
        diputus_minggu: 2,
        antrian: 4,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Budi Santoso',
            unit_nama: 'Kepala Bagian Umum',
            last_login: '2026-10-27T08:15:00.000Z',
        },
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: [
            {
                key: 'tertunda',
                title: 'Tugas tertunda lebih dari tiga hari',
                desc: 'PR-2026-0012 — Masih menunggu keputusan Anda.',
                badge: '1 tertunda',
                severity: 'danger',
                module_id: 'request-approval',
            },
            {
                key: 'antrian',
                title: 'Dokumen menunggu keputusan Anda',
                desc: 'Ada antrian persetujuan yang belum ditindaklanjuti.',
                badge: '4 tugas',
                severity: 'warn',
                module_id: 'inbox',
            },
        ],
        daftar_kerja: [
            {
                id: 'tugas-demo-1',
                tipe_label: 'request',
                judul: 'PR-2026-0012 — Pengadaan alat tulis kantor',
                umur_hari: 5,
                deep_link: '/m/request',
            },
            {
                id: 'tugas-demo-2',
                tipe_label: 'request',
                judul: 'PR-2026-0015 — Jasa kebersihan gedung',
                umur_hari: 2,
                deep_link: '/m/request',
            },
            {
                id: 'tugas-demo-3',
                tipe_label: 'plan',
                judul: 'RUP-2026-0008 — Pengadaan server aplikasi',
                umur_hari: 1,
                deep_link: '/m/plan',
            },
            {
                id: 'tugas-demo-4',
                tipe_label: 'request',
                judul: 'PR-2026-0016 — Pengadaan perangkat jaringan',
                umur_hari: 0,
                deep_link: '/m/request',
            },
        ],
        antrian: [
            {
                id: 'tugas-demo-1',
                tipe_label: 'request',
                judul: 'PR-2026-0012 — Pengadaan alat tulis kantor',
                created_at: '2026-10-23T04:00:00.000Z',
                deep_link: '/m/request',
            },
            {
                id: 'tugas-demo-2',
                tipe_label: 'request',
                judul: 'PR-2026-0015 — Jasa kebersihan gedung',
                created_at: '2026-10-26T04:00:00.000Z',
                deep_link: '/m/request',
            },
            {
                id: 'tugas-demo-3',
                tipe_label: 'plan',
                judul: 'RUP-2026-0008 — Pengadaan server aplikasi',
                created_at: '2026-10-27T09:30:00.000Z',
                deep_link: '/m/plan',
            },
            {
                id: 'tugas-demo-4',
                tipe_label: 'request',
                judul: 'PR-2026-0016 — Pengadaan perangkat jaringan',
                created_at: '2026-10-28T08:00:00.000Z',
                deep_link: '/m/request',
            },
        ],
        aktivitas: [
            {
                title: 'Tugas persetujuan selesai',
                desc: 'PR-2026-0010 — Purchase Request disetujui',
                waktu: '27 Okt 2026',
                severity: 'success',
            },
            {
                title: 'Tugas persetujuan baru',
                desc: 'PR-2026-0012 — Pengadaan alat tulis kantor',
                waktu: '23 Okt 2026',
                severity: 'warn',
            },
            {
                title: 'Tugas persetujuan selesai',
                desc: 'RUP-2026-0004 — Rencana Umum Pengadaan disetujui',
                waktu: '22 Okt 2026',
                severity: 'success',
            },
        ],
    };
}
