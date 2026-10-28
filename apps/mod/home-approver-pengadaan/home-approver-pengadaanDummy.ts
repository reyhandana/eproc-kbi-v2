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

/** Satu baris daftar kerja review paket. */
export type HomeKerjaRow = {
    paket_id: string;
    kode: string;
    judul: string;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian PR masuk (disetujui). */
export type HomeAntrianRow = {
    request_id: string;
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

/** Empat angka KPI beranda approver pengadaan. */
export type ApproverPengadaanHomeStats = {
    review_paket: number;
    pr_masuk: number;
    paket_berjalan: number;
    monitoring: number;
};

/** Payload beranda approver pengadaan (live dan dummy wajib sama). */
export type ApproverPengadaanHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: ApproverPengadaanHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda approver pengadaan. */
export function getApproverPengadaanHomeSummaryDummy(
    _params: Record<string, unknown>,
): ApproverPengadaanHomeSummary {
    /** Hitungan KPI dummy: 3 review, 2 PR masuk, 4 berjalan, 1 monitoring. */
    const stats: ApproverPengadaanHomeStats = {
        review_paket: 3,
        pr_masuk: 2,
        paket_berjalan: 4,
        monitoring: 1,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Hari Wibowo',
            unit_nama: 'Divisi Pengadaan',
            last_login: '2026-10-27T08:15:00.000Z',
        },
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: [
            {
                key: 'review_paket',
                title: 'Paket menunggu review',
                desc: 'Ada paket draf atau pending yang perlu ditinjau.',
                badge: '3 paket',
                severity: 'warn',
                module_id: 'procurement-request-approval',
            },
            {
                key: 'pr_masuk',
                title: 'Purchase Request disetujui masuk',
                desc: 'Ada PR unit yang sudah disetujui dan siap dipaketkan.',
                badge: '2 PR',
                severity: 'info',
                module_id: 'request-inbox',
            },
            {
                key: 'monitoring',
                title: 'Permintaan masih dalam proses',
                desc: 'Ada PR se-instansi yang menunggu persetujuan.',
                badge: '1 monitoring',
                severity: 'info',
                module_id: 'request-monitoring',
            },
        ],
        daftar_kerja: [
            {
                paket_id: 'pkt-demo-pending-1',
                kode: 'PKT-2026-0012',
                judul: 'Pengadaan perangkat jaringan kantor',
                status: 'Menunggu review',
                status_severity: 'warn',
            },
            {
                paket_id: 'pkt-demo-draft-1',
                kode: 'PKT-2026-0014',
                judul: 'Jasa pemeliharaan gedung',
                status: 'Draf',
                status_severity: 'secondary',
            },
            {
                paket_id: 'pkt-demo-disetujui-1',
                kode: 'PKT-2026-0011',
                judul: 'Pengadaan kendaraan operasional',
                status: 'Disetujui',
                status_severity: 'success',
            },
        ],
        antrian: [
            {
                request_id: 'req-demo-disetujui-1',
                kode: 'PR-2026-0031',
                judul: 'Pengadaan alat tulis kantor',
                created_at: '2026-10-26T04:00:00.000Z',
                deep_link: '/m/request-view',
            },
            {
                request_id: 'req-demo-disetujui-2',
                kode: 'PR-2026-0032',
                judul: 'Sewa kendaraan operasional',
                created_at: '2026-10-25T09:30:00.000Z',
                deep_link: '/m/request-view',
            },
        ],
        aktivitas: [
            {
                title: 'Paket diajukan untuk review',
                desc: 'PKT-2026-0012 — Pengadaan perangkat jaringan kantor',
                waktu: '27 Okt 2026',
                severity: 'warn',
            },
            {
                title: 'Purchase Request disetujui',
                desc: 'PR-2026-0031 — Pengadaan alat tulis kantor',
                waktu: '26 Okt 2026',
                severity: 'success',
            },
            {
                title: 'Paket diumumkan',
                desc: 'PKT-2026-0008 — Pengadaan server aplikasi',
                waktu: '24 Okt 2026',
                severity: 'info',
            },
        ],
    };
}
