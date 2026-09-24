/**
 * Dataset demo dashboard-procurement (shape sama dengan live).
 */

/** Payload ringkas persona procurement. */
export type ProcurementDash = {
    kpi: {
        paket_total: number;
        paket_by_status: { status: string; count: number }[];
        overdue_tahap: number;
        nilai_berjalan: number;
        pending_approval_count: number;
    };
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Payload persona vendor. */
export type VendorDash = {
    kpi: {
        vendor_status: string | null;
        verifikasi_label: string;
        partisipasi_paket: number;
        undangan_aktif: number;
    };
    own_vendor_id: string | null;
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Payload persona user/PIC. */
export type UserDash = {
    kpi: {
        paket_sebagai_pic: number;
        tahap_ongoing: number;
        pending_approval_count: number;
    };
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Payload persona executive. */
export type ExecutiveDash = {
    kpi: {
        paket_berjalan: number;
        paket_selesai: number;
        nilai_hps_berjalan: number;
        nilai_kontrak: number;
        request_aktif: number;
        vendor_active: number;
    };
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Baris pending approval. */
export type PendingApprovalRow = {
    approval_tugas_id: string;
    approval_instance_id: string;
    tipe_dokumen: string;
    tipe_label: string;
    dokumen_id: string;
    status_instance: string;
    created_at: string | null;
    deep_link: string;
};

/** Payload pending approval. */
export type PendingApprovalDash = {
    rows: PendingApprovalRow[];
    total: number;
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
};

/** Demo procurement. */
export function getProcurementDummy(): ProcurementDash {
    return {
        kpi: {
            paket_total: 12,
            paket_by_status: [
                { status: 'draft', count: 2 },
                { status: 'berjalan', count: 5 },
                { status: 'evaluasi', count: 3 },
                { status: 'selesai', count: 2 },
            ],
            overdue_tahap: 1,
            nilai_berjalan: 1_250_000_000,
            pending_approval_count: 4,
        },
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Demo vendor. */
export function getVendorDummy(ownVendorId: string | null): VendorDash {
    return {
        kpi: {
            vendor_status: 'active',
            verifikasi_label: 'Terverifikasi (demo)',
            partisipasi_paket: 3,
            undangan_aktif: 1,
        },
        own_vendor_id: ownVendorId,
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Demo user/PIC. */
export function getUserDummy(): UserDash {
    return {
        kpi: {
            paket_sebagai_pic: 4,
            tahap_ongoing: 2,
            pending_approval_count: 2,
        },
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Demo executive. */
export function getExecutiveDummy(): ExecutiveDash {
    return {
        kpi: {
            paket_berjalan: 5,
            paket_selesai: 8,
            nilai_hps_berjalan: 2_100_000_000,
            nilai_kontrak: 1_800_000_000,
            request_aktif: 6,
            vendor_active: 42,
        },
        data_source: 'dummy',
        is_dummy: true,
    };
}

/** Demo pending approval. */
export function getPendingApprovalDummy(): PendingApprovalDash {
    return {
        rows: [
            {
                approval_tugas_id: 'demo-1',
                approval_instance_id: 'demo-i1',
                tipe_dokumen: 'request',
                tipe_label: 'request',
                dokumen_id: '00000000-0000-0000-0000-000000000001',
                status_instance: 'menunggu',
                created_at: new Date().toISOString(),
                deep_link: '/m/request',
            },
        ],
        total: 1,
        data_source: 'dummy',
        is_dummy: true,
    };
}
