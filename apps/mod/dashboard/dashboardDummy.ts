/** Satu ember beban kerja PIC. */
export type HomeBebanSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Satu baris perlu tindakan. */
export type HomeAction = {
    key: string;
    title: string;
    desc: string;
    badge: string;
    severity: 'danger' | 'warn' | 'info';
    module_id?: string;
};

/** Satu baris paket prioritas. */
export type HomePaketRow = {
    paket_id: string;
    kode: string;
    judul: string;
    tahap: string;
    tenggat: string | null;
    status: string;
    status_kode: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian persetujuan. */
export type HomeApprovalRow = {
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

/** Payload beranda pengadaan (live dan dummy wajib sama). */
export type ProcurementHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: {
        paket_pic: number;
        paket_pic_segera: number;
        perlu_tindakan: number;
        pending_approval: number;
        paket_selesai_tahun: number;
        nilai_hps_label: string;
    };
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    paket_prioritas: HomePaketRow[];
    antrian_approval: HomeApprovalRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda PIC pengadaan. */
export function getProcurementHomeSummaryDummy(
    _params: Record<string, unknown>,
): ProcurementHomeSummary {
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Hari Wijaya',
            unit_nama: 'Bagian Pengadaan',
            last_login: '2026-10-26T08:15:00.000Z',
        },
        stats: {
            paket_pic: 6,
            paket_pic_segera: 2,
            perlu_tindakan: 1,
            pending_approval: 3,
            paket_selesai_tahun: 4,
            nilai_hps_label: 'Rp12,4 M',
        },
        beban_kerja: {
            percent: 83,
            sections: [
                { key: 'draft_siap', title: 'Draft / siap', percent: 20, complete: false, count: 2 },
                { key: 'berjalan', title: 'Berjalan', percent: 30, complete: false, count: 3 },
                { key: 'evaluasi', title: 'Evaluasi', percent: 10, complete: false, count: 1 },
                { key: 'selesai_tahun', title: 'Selesai tahun ini', percent: 40, complete: false, count: 4 },
            ],
        },
        perlu_tindakan: [
            {
                key: 'tenggat-1',
                title: 'Tenggat tahap evaluasi lewat',
                desc: 'PKT-2026-0014 — Evaluasi teknis berakhir kemarin.',
                badge: '1 hari lewat',
                severity: 'danger',
                module_id: 'paket',
            },
            {
                key: 'approval-1',
                title: '3 dokumen menunggu keputusan Anda',
                desc: 'Ada antrian persetujuan yang belum ditindaklanjuti.',
                badge: '3 tugas',
                severity: 'warn',
                module_id: 'inbox',
            },
        ],
        paket_prioritas: [
            {
                paket_id: 'paket-demo-1',
                kode: 'PKT-2026-0014',
                judul: 'Pengadaan server aplikasi',
                tahap: 'Evaluasi',
                tenggat: '2026-10-26',
                status: 'Evaluasi',
                status_kode: 'evaluasi',
                status_severity: 'warn',
            },
            {
                paket_id: 'paket-demo-2',
                kode: 'PKT-2026-0021',
                judul: 'Jasa kebersihan kantor',
                tahap: 'Pengumuman',
                tenggat: '2026-11-02',
                status: 'Berjalan',
                status_kode: 'berjalan',
                status_severity: 'warn',
            },
        ],
        antrian_approval: [
            {
                id: 'tugas-demo-1',
                tipe_label: 'request',
                judul: 'request · a19e0001',
                created_at: '2026-10-26T04:00:00.000Z',
                deep_link: '/m/request',
            },
        ],
        aktivitas: [
            {
                title: 'Paket PKT-2026-0014 diperbarui',
                desc: 'Status menjadi Evaluasi',
                waktu: '26 Okt 2026',
                severity: 'info',
            },
        ],
    };
}
