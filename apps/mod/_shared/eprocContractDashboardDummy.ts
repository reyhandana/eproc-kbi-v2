/**
 * Data contoh dashboard kontrak — bentuk sama dengan live, tanpa query.
 */

import type { ContractDashboardSummary } from './eprocContractDashboardHelpers.js';
import { BULAN_INDONESIA, contractDashboardPatternLabel, parseContractDashboardFilter, progressGap } from './eprocContractDashboardHelpers.js';

/** Ringkasan demo untuk pratinjau UI. */
export function getContractDashboardSummaryDummy(params: Record<string, unknown> = {}): ContractDashboardSummary {
    const progressPlan = 80;
    const progressActual = 75;
    const filter = parseContractDashboardFilter(params);
    /** Pembentuk baris demo dengan identitas kontrak stabil. */
    const contractRow = (id: string, nomor: string, title: string, vendor: string, status: string, pola: string, nilai: number, selesai: string | null, days: number | null, alasan?: string) => ({
        contract_id: id,
        contract_nomor: nomor,
        contract_title: title,
        vendor_nama: vendor,
        status,
        pola,
        pola_label: contractDashboardPatternLabel(pola),
        nilai,
        contract_selesai: selesai,
        sisa_hari: days,
        ...(alasan ? { alasan } : {}),
    });
    const newestRows = [
        contractRow('00000000-0000-4000-8000-000000000011', 'CTR-2026-0015', 'Modernisasi pusat data', 'PT Sinar Data', 'active', 'legal_handoff', 6_800_000_000, '2026-11-18', 24),
        contractRow('00000000-0000-4000-8000-000000000012', 'CTR-2026-0014', 'Pemeliharaan gedung utama', 'CV Griya Karya', 'draft', 'simple_spk', 1_250_000_000, '2027-01-15', 82),
        contractRow('00000000-0000-4000-8000-000000000013', 'CTR-2026-0013', 'Pembangunan gudang arsip', 'PT Beton Utama', 'completed', 'po_spk_agreement_bast', 4_400_000_000, '2026-09-30', -25),
    ].filter((row) => (!filter.status || row.status === filter.status)
        && (!filter.pola || row.pola === filter.pola)
        && (!filter.q || `${row.contract_nomor} ${row.contract_title} ${row.vendor_nama}`.toLowerCase().includes(filter.q.toLowerCase())));
    return {
        data_source: 'dummy',
        is_dummy: true,
        filter,
        portfolio: {
            total_dokumen: 23,
            total_nilai: 31_900_000_000,
            draft: 2,
            aktif: 12,
            akan_berakhir: 4,
            selesai: 9,
        },
        tren_nilai: BULAN_INDONESIA.map((bulan, index) => ({
            bulan,
            jumlah: [1, 2, 1, 3, 2, 1, 2, 3, 2, 2, 3, 1][index],
            nilai: [900, 1700, 850, 3200, 2400, 1100, 2800, 4100, 2500, 3600, 5200, 3050][index] * 1_000_000,
        })),
        komposisi_pola: [
            { pola: 'legal_handoff', label: contractDashboardPatternLabel('legal_handoff'), jumlah: 7, nilai: 12_800_000_000 },
            { pola: 'po_spk_agreement_bast', label: contractDashboardPatternLabel('po_spk_agreement_bast'), jumlah: 10, nilai: 15_600_000_000 },
            { pola: 'simple_spk', label: contractDashboardPatternLabel('simple_spk'), jumlah: 6, nilai: 3_500_000_000 },
        ],
        perlu_perhatian: [
            contractRow('00000000-0000-4000-8000-000000000001', 'CTR-2026-0012', 'Pengadaan jaringan kampus', 'PT Sinar Data', 'active', 'legal_handoff', 3_200_000_000, '2026-10-20', -5, 'Terlambat'),
            contractRow('00000000-0000-4000-8000-000000000002', 'CTR-2026-0008', 'Jasa pemeliharaan gedung', 'CV Griya Karya', 'active', 'simple_spk', 1_850_000_000, '2026-11-04', 10, 'Hampir jatuh tempo'),
            contractRow('00000000-0000-4000-8000-000000000014', 'CTR-2026-0016', 'Pengadaan perangkat rapat', 'PT Cipta Sarana', 'draft', 'po_spk_agreement_bast', 780_000_000, null, null, 'Draf perlu ditindaklanjuti'),
        ],
        jatuh_tempo: {
            buckets: [
                { bucket: '0_30', label: '0–30 hari', jumlah: 4 },
                { bucket: '31_60', label: '31–60 hari', jumlah: 3 },
                { bucket: '61_90', label: '61–90 hari', jumlah: 2 },
            ],
            terdekat: newestRows.filter((row) => row.status === 'active').slice(0, 5),
        },
        kontrak_terbaru: { rows: newestRows.slice(0, 10) },
        top_vendor_aktif: [
            { vendor_id: 'vendor-1', vendor_nama: 'PT Sinar Data', jumlah_kontrak: 4, nilai: 8_900_000_000 },
            { vendor_id: 'vendor-2', vendor_nama: 'PT Beton Utama', jumlah_kontrak: 3, nilai: 5_700_000_000 },
            { vendor_id: 'vendor-3', vendor_nama: 'CV Griya Karya', jumlah_kontrak: 2, nilai: 2_850_000_000 },
            { vendor_id: 'vendor-4', vendor_nama: 'PT Cipta Sarana', jumlah_kontrak: 2, nilai: 900_000_000 },
            { vendor_id: 'vendor-5', vendor_nama: 'CV Prima Teknik', jumlah_kontrak: 1, nilai: 400_000_000 },
        ],
        kpis: {
            active: 12,
            late: 3,
            due_soon: 4,
            completed: 8,
            active_value: 18_750_000_000,
            amendment_value: 1_200_000_000,
            progress_plan: progressPlan,
            progress_actual: progressActual,
            progress_gap: progressGap(progressPlan, progressActual),
            late_days_avg: 11,
            milestones_done: 18,
            milestones_late: 4,
            milestones_awaiting: 3,
            billed: 9_400_000_000,
            approved: 8_100_000_000,
            paid: 6_200_000_000,
            outstanding: 1_900_000_000,
            terms_due: 5,
            invoices_held: 2,
            bast_pending_inspection: 3,
            bast_pending_approval: 1,
            warranty_open: 2,
            vendor_average: 78,
            vendor_finalized: 6,
            vendor_below_passing: 1,
        },
        by_status: [
            { status: 'active', count: 12 },
            { status: 'completed', count: 6 },
            { status: 'closed', count: 2 },
            { status: 'suspended', count: 1 },
            { status: 'draft', count: 2 },
        ],
        attention: [
            {
                contract_id: '00000000-0000-4000-8000-000000000001',
                contract_nomor: 'CTR-2026-0012',
                contract_title: 'Pengadaan jaringan kampus',
                vendor_nama: 'PT Sinar Data',
                alasan: 'Terlambat',
                module_id: 'contract',
            },
            {
                contract_id: '00000000-0000-4000-8000-000000000002',
                contract_nomor: 'CTR-2026-0008',
                contract_title: 'Jasa pemeliharaan gedung',
                vendor_nama: 'CV Griya Karya',
                alasan: 'Hampir jatuh tempo',
                module_id: 'contract',
            },
            {
                contract_id: '00000000-0000-4000-8000-000000000003',
                contract_nomor: 'CTR-2026-0004',
                contract_title: 'Konstruksi gudang arsip',
                vendor_nama: 'PT Beton Utama',
                alasan: 'Hampir jatuh tempo',
                module_id: 'contract',
            },
        ],
        vendor_scores: [
            { vendor_nama: 'PT Sinar Data', average: 86, finalized: 2 },
            { vendor_nama: 'CV Griya Karya', average: 74, finalized: 2 },
            { vendor_nama: 'PT Beton Utama', average: 68, finalized: 2 },
        ],
    };
}
