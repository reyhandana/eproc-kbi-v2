/**
 * Data contoh dashboard kontrak — bentuk sama dengan live, tanpa query.
 */

import type { ContractDashboardSummary } from './eprocContractDashboardHelpers.js';
import { progressGap } from './eprocContractDashboardHelpers.js';

/** Ringkasan demo untuk pratinjau UI. */
export function getContractDashboardSummaryDummy(): ContractDashboardSummary {
    const progressPlan = 80;
    const progressActual = 75;
    return {
        data_source: 'dummy',
        is_dummy: true,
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
