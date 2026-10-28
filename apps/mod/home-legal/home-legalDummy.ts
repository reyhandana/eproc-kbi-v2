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

/** Satu baris daftar kerja kontrak draf/pending. */
export type HomeKerjaRow = {
    contract_id: string;
    kode: string;
    judul: string;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian kontrak menunggu persetujuan. */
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

/** Empat angka KPI beranda legal. */
export type LegalHomeStats = {
    draf: number;
    menunggu: number;
    aktif: number;
    selesai_tahun: number;
};

/** Payload beranda legal (live dan dummy wajib sama). */
export type LegalHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: LegalHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda legal. */
export function getLegalHomeSummaryDummy(
    _params: Record<string, unknown>,
): LegalHomeSummary {
    /** Hitungan KPI dummy: 2 draf, 3 menunggu, 4 aktif, 1 selesai tahun ini. */
    const stats: LegalHomeStats = {
        draf: 2,
        menunggu: 3,
        aktif: 4,
        selesai_tahun: 1,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Lina Handayani',
            unit_nama: 'Divisi Legal',
            last_login: '2026-10-27T08:15:00.000Z',
        },
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: [
            {
                key: 'draf',
                title: 'Draf kontrak perlu dilengkapi',
                desc: 'Ada kontrak draf yang belum diajukan ke persetujuan.',
                badge: '2 draf',
                severity: 'warn',
                module_id: 'contract-closure',
            },
            {
                key: 'menunggu',
                title: 'Kontrak menunggu persetujuan',
                desc: 'Ada handoff kontrak yang masih menunggu keputusan.',
                badge: '3 menunggu',
                severity: 'info',
                module_id: 'contract',
            },
        ],
        daftar_kerja: [
            {
                contract_id: 'ctr-demo-pending-1',
                kode: 'KTR-2026-0011',
                judul: 'Perjanjian pengadaan perangkat jaringan',
                status: 'Menunggu persetujuan',
                status_severity: 'warn',
            },
            {
                contract_id: 'ctr-demo-pending-2',
                kode: 'KTR-2026-0012',
                judul: 'Jasa pemeliharaan gedung kantor',
                status: 'Menunggu persetujuan',
                status_severity: 'warn',
            },
            {
                contract_id: 'ctr-demo-draft-1',
                kode: 'KTR-2026-0014',
                judul: 'Pengadaan kendaraan operasional',
                status: 'Draf',
                status_severity: 'secondary',
            },
            {
                contract_id: 'ctr-demo-draft-2',
                kode: 'KTR-2026-0015',
                judul: 'Sewa perangkat lunak lisensi',
                status: 'Draf',
                status_severity: 'secondary',
            },
        ],
        antrian: [
            {
                contract_id: 'ctr-demo-pending-1',
                kode: 'KTR-2026-0011',
                judul: 'Perjanjian pengadaan perangkat jaringan',
                created_at: '2026-10-26T04:00:00.000Z',
                deep_link: '/m/contract-view',
            },
            {
                contract_id: 'ctr-demo-pending-2',
                kode: 'KTR-2026-0012',
                judul: 'Jasa pemeliharaan gedung kantor',
                created_at: '2026-10-25T09:30:00.000Z',
                deep_link: '/m/contract-view',
            },
            {
                contract_id: 'ctr-demo-pending-3',
                kode: 'KTR-2026-0013',
                judul: 'Pengadaan server aplikasi',
                created_at: '2026-10-24T11:00:00.000Z',
                deep_link: '/m/contract-view',
            },
        ],
        aktivitas: [
            {
                title: 'Kontrak diajukan untuk persetujuan',
                desc: 'KTR-2026-0011 — Perjanjian pengadaan perangkat jaringan',
                waktu: '27 Okt 2026',
                severity: 'warn',
            },
            {
                title: 'Draf kontrak dibuat',
                desc: 'KTR-2026-0014 — Pengadaan kendaraan operasional',
                waktu: '26 Okt 2026',
                severity: 'info',
            },
            {
                title: 'Kontrak selesai',
                desc: 'KTR-2026-0008 — Jasa kebersihan gedung',
                waktu: '20 Okt 2026',
                severity: 'success',
            },
        ],
    };
}
