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

/** Satu baris daftar kerja PR. */
export type HomeKerjaRow = {
    request_id: string;
    kode: string;
    judul: string;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian PR menunggu. */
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

/** Empat angka KPI beranda pemohon. */
export type UnitPemohonHomeStats = {
    draft: number;
    menunggu: number;
    dikembalikan: number;
    disetujui_tahun: number;
};

/** Payload beranda pemohon (live dan dummy wajib sama). */
export type UnitPemohonHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: UnitPemohonHomeStats;
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    daftar_kerja: HomeKerjaRow[];
    antrian: HomeAntrianRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda unit pemohon. */
export function getUnitPemohonHomeSummaryDummy(
    _params: Record<string, unknown>,
): UnitPemohonHomeSummary {
    /** Hitungan KPI dummy: 2 draf, 3 menunggu, 1 dikembalikan, 5 disetujui tahun ini. */
    const stats: UnitPemohonHomeStats = {
        draft: 2,
        menunggu: 3,
        dikembalikan: 1,
        disetujui_tahun: 5,
    };
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Siti Rahma',
            unit_nama: 'Bagian Umum',
            last_login: '2026-10-27T08:15:00.000Z',
        },
        stats,
        beban_kerja: {
            percent: bebanKerjaAktifPercent(stats),
            sections: bebanKerjaSections(stats),
        },
        perlu_tindakan: [
            {
                key: 'dikembalikan',
                title: 'Permintaan dikembalikan untuk revisi',
                desc: 'PR-2026-0018 — Lengkapi justifikasi dan lampiran.',
                badge: '1 revisi',
                severity: 'danger',
                module_id: 'request',
            },
            {
                key: 'draft-lama',
                title: 'Draf lebih dari tujuh hari',
                desc: 'PR-2026-0020 — Draf belum diajukan.',
                badge: '1 draf lama',
                severity: 'warn',
                module_id: 'request-edit',
            },
        ],
        daftar_kerja: [
            {
                request_id: 'req-demo-dikembalikan-1',
                kode: 'PR-2026-0018',
                judul: 'Pengadaan alat tulis kantor',
                status: 'Dikembalikan',
                status_severity: 'danger',
            },
            {
                request_id: 'req-demo-draft-1',
                kode: 'PR-2026-0020',
                judul: 'Perbaikan AC ruang rapat',
                status: 'Draf',
                status_severity: 'secondary',
            },
            {
                request_id: 'req-demo-draft-2',
                kode: 'PR-2026-0021',
                judul: 'Pengadaan toner printer',
                status: 'Draf',
                status_severity: 'secondary',
            },
        ],
        antrian: [
            {
                request_id: 'req-demo-menunggu-1',
                kode: 'PR-2026-0015',
                judul: 'Jasa kebersihan gedung',
                created_at: '2026-10-26T04:00:00.000Z',
                deep_link: '/m/request-view',
            },
            {
                request_id: 'req-demo-menunggu-2',
                kode: 'PR-2026-0016',
                judul: 'Pengadaan perangkat jaringan',
                created_at: '2026-10-25T09:30:00.000Z',
                deep_link: '/m/request-view',
            },
            {
                request_id: 'req-demo-menunggu-3',
                kode: 'PR-2026-0017',
                judul: 'Sewa kendaraan operasional',
                created_at: '2026-10-24T11:00:00.000Z',
                deep_link: '/m/request-view',
            },
        ],
        aktivitas: [
            {
                title: 'Permintaan dikembalikan',
                desc: 'PR-2026-0018 — Status menjadi Dikembalikan',
                waktu: '27 Okt 2026',
                severity: 'warn',
            },
            {
                title: 'Diajukan untuk persetujuan',
                desc: 'PR-2026-0015 — Jasa kebersihan gedung',
                waktu: '26 Okt 2026',
                severity: 'info',
            },
            {
                title: 'Purchase Request dibuat',
                desc: 'PR-2026-0020 — Perbaikan AC ruang rapat',
                waktu: '20 Okt 2026',
                severity: 'info',
            },
        ],
    };
}
