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

/** Satu baris daftar kerja paket berjalan. */
export type HomeKerjaRow = {
    paket_id: string;
    kode: string;
    judul: string;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian kontrak aktif. */
export type HomeAntrianRow = {
    contract_id: string;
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

/** Empat angka KPI beranda eksekutif. */
export type ExecutiveHomeStats = {
    rup_disetujui: number;
    pr_disetujui: number;
    paket_berjalan: number;
    kontrak_aktif: number;
};

/** Payload beranda eksekutif (live dan dummy wajib sama). */
export type ExecutiveHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: ExecutiveHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda eksekutif. */
export function getExecutiveHomeSummaryDummy(
    _params: Record<string, unknown>,
): ExecutiveHomeSummary {
    /** Hitungan KPI dummy se-tenant: 18 RUP, 11 PR, 6 paket, 4 kontrak. */
    const stats: ExecutiveHomeStats = {
        rup_disetujui: 18,
        pr_disetujui: 11,
        paket_berjalan: 6,
        kontrak_aktif: 4,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Maya Putri',
            unit_nama: 'Kantor Direksi',
            last_login: '2026-10-27T08:15:00.000Z',
        },
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: [
            {
                key: 'paket_berjalan',
                title: 'Paket pengadaan sedang berjalan',
                desc: 'Ada paket yang diumumkan, berjalan, atau evaluasi di seluruh instansi.',
                badge: '6 paket',
                severity: 'info',
                module_id: 'dashboard-procurement',
            },
            {
                key: 'kontrak_aktif',
                title: 'Kontrak aktif di portofolio',
                desc: 'Ada kontrak yang masih aktif dan perlu dipantau dari dashboard pimpinan.',
                badge: '4 kontrak',
                severity: 'info',
                module_id: 'dashboard-eksekutif',
            },
        ],
        daftar_kerja: [
            {
                paket_id: 'pkt-demo-berjalan-1',
                kode: 'PKT-2026-0021',
                judul: 'Pengadaan perangkat jaringan kantor',
                status: 'Berjalan',
                status_severity: 'info',
            },
            {
                paket_id: 'pkt-demo-berjalan-2',
                kode: 'PKT-2026-0022',
                judul: 'Jasa pemeliharaan gedung kantor',
                status: 'Berjalan',
                status_severity: 'info',
            },
            {
                paket_id: 'pkt-demo-evaluasi-1',
                kode: 'PKT-2026-0023',
                judul: 'Pengadaan server aplikasi',
                status: 'Evaluasi',
                status_severity: 'warn',
            },
            {
                paket_id: 'pkt-demo-evaluasi-2',
                kode: 'PKT-2026-0024',
                judul: 'Sewa kendaraan operasional',
                status: 'Evaluasi',
                status_severity: 'warn',
            },
            {
                paket_id: 'pkt-demo-published-1',
                kode: 'PKT-2026-0025',
                judul: 'Pengadaan alat tulis kantor',
                status: 'Diumumkan',
                status_severity: 'info',
            },
            {
                paket_id: 'pkt-demo-published-2',
                kode: 'PKT-2026-0026',
                judul: 'Jasa kebersihan lingkungan kerja',
                status: 'Diumumkan',
                status_severity: 'info',
            },
        ],
        antrian: [
            {
                contract_id: 'ctr-demo-aktif-1',
                kode: 'KTR-2026-0004',
                judul: 'Perjanjian pengadaan perangkat jaringan',
                created_at: '2026-10-20T04:00:00.000Z',
                deep_link: '/m/contract-view',
            },
            {
                contract_id: 'ctr-demo-aktif-2',
                kode: 'KTR-2026-0005',
                judul: 'Jasa pemeliharaan gedung kantor',
                created_at: '2026-10-18T09:30:00.000Z',
                deep_link: '/m/contract-view',
            },
            {
                contract_id: 'ctr-demo-aktif-3',
                kode: 'KTR-2026-0006',
                judul: 'Pengadaan server aplikasi',
                created_at: '2026-10-12T11:00:00.000Z',
                deep_link: '/m/contract-view',
            },
            {
                contract_id: 'ctr-demo-aktif-4',
                kode: 'KTR-2026-0007',
                judul: 'Sewa perangkat lunak lisensi',
                created_at: '2026-10-08T07:45:00.000Z',
                deep_link: '/m/contract-view',
            },
        ],
        aktivitas: [
            {
                title: 'Paket diumumkan',
                desc: 'PKT-2026-0025 — Pengadaan alat tulis kantor',
                waktu: '27 Okt 2026',
                severity: 'info',
            },
            {
                title: 'Kontrak diaktifkan',
                desc: 'KTR-2026-0004 — Perjanjian pengadaan perangkat jaringan',
                waktu: '26 Okt 2026',
                severity: 'success',
            },
            {
                title: 'Purchase Request disetujui',
                desc: 'PR-2026-0040 — Pengadaan kendaraan operasional',
                waktu: '25 Okt 2026',
                severity: 'success',
            },
        ],
    };
}
