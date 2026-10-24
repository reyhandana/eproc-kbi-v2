/**
 * Agregasi live dashboard-procurement dari tabel domain.
 */

import type { Knex } from 'knex';
import {
    deepLinkForTipeDokumen,
    labelTipeDokumen,
    num,
    resolveOwnVendorId,
} from './helpers.js';
import type {
    ExecutiveDash,
    PendingApprovalDash,
    ProcurementDash,
    UserDash,
    VendorDash,
} from './dashboardDummy.js';

/** Hitung tugas approval menunggu untuk user. */
async function countPendingForUser(knex: Knex, tenantId: string, userId: string): Promise<number> {
    if (!(await knex.schema.hasTable('approval_tugas'))) return 0;
    const row = (await knex('approval_tugas')
        .where({
            tenant_id: tenantId,
            approval_tugas_user_id: userId,
            approval_tugas_status: 'menunggu',
        })
        .count('* as c')
        .first()) as Record<string, unknown> | undefined;
    return num(row);
}

/** KPI procurement (tenant-scoped). */
export async function getProcurementLive(
    knex: Knex,
    tenantId: string,
    userId: string,
): Promise<ProcurementDash> {
    const byStatus: { status: string; count: number }[] = [];
    let paketTotal = 0;
    let nilaiBerjalan = 0;
    let overdue = 0;

    if (await knex.schema.hasTable('paket')) {
        const rows = (await knex('paket')
            .where({ tenant_id: tenantId })
            .select('paket_status')
            .count('* as c')
            .groupBy('paket_status')) as { paket_status: string; c: string | number }[];
        for (const r of rows) {
            const c = Number(r.c ?? 0);
            paketTotal += c;
            byStatus.push({ status: String(r.paket_status), count: c });
        }
        const sumRow = (await knex('paket')
            .where({ tenant_id: tenantId })
            .whereIn('paket_status', ['berjalan', 'evaluasi', 'published'])
            .sum({ s: 'paket_hps' })
            .first()) as Record<string, unknown> | undefined;
        nilaiBerjalan = Number(sumRow?.s ?? 0);
    }

    // Overdue MVP: tahap ongoing dibuka > 14 hari tanpa ditutup
    if (await knex.schema.hasTable('paket_tahap')) {
        const cut = new Date();
        cut.setDate(cut.getDate() - 14);
        const row = (await knex('paket_tahap')
            .where({ tenant_id: tenantId, paket_tahap_status: 'ongoing' })
            .whereNull('paket_tahap_ditutup_pada')
            .andWhere('paket_tahap_dibuka_pada', '<', cut.toISOString())
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        overdue = num(row);
    }

    return {
        kpi: {
            paket_total: paketTotal,
            paket_by_status: byStatus,
            overdue_tahap: overdue,
            nilai_berjalan: nilaiBerjalan,
            pending_approval_count: await countPendingForUser(knex, tenantId, userId),
        },
        data_source: 'live',
        is_dummy: false,
    };
}

/** KPI vendor (own-data bila vendorId diberikan). */
export async function getVendorLive(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
): Promise<VendorDash> {
    let status: string | null = null;
    let partisipasi = 0;
    let undangan = 0;

    if (vendorId && (await knex.schema.hasTable('vendor'))) {
        const v = (await knex('vendor')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .first()) as { vendor_status?: string } | undefined;
        status = v?.vendor_status ? String(v.vendor_status) : null;
    }

    if (vendorId && (await knex.schema.hasTable('bidding_ronde_peserta'))) {
        const row = (await knex('bidding_ronde_peserta')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        partisipasi = num(row);
    }

    if (vendorId && (await knex.schema.hasTable('tender_undangan'))) {
        const row = (await knex('tender_undangan')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        undangan = num(row);
    }

    const verifikasiLabel =
        status === 'active'
            ? 'Terverifikasi'
            : status === 'pending'
              ? 'Menunggu verifikasi'
              : status === 'blacklisted'
                ? 'Masuk daftar hitam'
                : status
                  ? `Status: ${status}`
                  : 'Belum terhubung ke profil vendor';

    return {
        kpi: {
            vendor_status: status,
            verifikasi_label: verifikasiLabel,
            partisipasi_paket: partisipasi,
            undangan_aktif: undangan,
        },
        own_vendor_id: vendorId,
        data_source: 'live',
        is_dummy: false,
    };
}

/** KPI user/PIC. */
export async function getUserLive(knex: Knex, tenantId: string, userId: string): Promise<UserDash> {
    let asPic = 0;
    let tahapOngoing = 0;

    if (await knex.schema.hasTable('paket')) {
        const row = (await knex('paket')
            .where({ tenant_id: tenantId, paket_pic_user_id: userId })
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        asPic = num(row);
    }

    if (await knex.schema.hasTable('paket_tahap') && (await knex.schema.hasTable('paket'))) {
        const row = (await knex('paket_tahap as pt')
            .join('paket as p', 'p.paket_id', 'pt.paket_id')
            .where('pt.tenant_id', tenantId)
            .andWhere('pt.paket_tahap_status', 'ongoing')
            .andWhere('p.paket_pic_user_id', userId)
            .count('* as c')
            .first()) as Record<string, unknown> | undefined;
        tahapOngoing = num(row);
    }

    return {
        kpi: {
            paket_sebagai_pic: asPic,
            tahap_ongoing: tahapOngoing,
            pending_approval_count: await countPendingForUser(knex, tenantId, userId),
        },
        data_source: 'live',
        is_dummy: false,
    };
}

/** KPI executive. */
export async function getExecutiveLive(knex: Knex, tenantId: string): Promise<ExecutiveDash> {
    let paketBerjalan = 0;
    let paketSelesai = 0;
    let nilaiHps = 0;
    let nilaiKontrak = 0;
    let requestAktif = 0;
    let vendorActive = 0;

    if (await knex.schema.hasTable('paket')) {
        paketBerjalan = num(
            (await knex('paket')
                .where({ tenant_id: tenantId, paket_status: 'berjalan' })
                .count('* as c')
                .first()) as Record<string, unknown>,
        );
        paketSelesai = num(
            (await knex('paket')
                .where({ tenant_id: tenantId, paket_status: 'selesai' })
                .count('* as c')
                .first()) as Record<string, unknown>,
        );
        const sumRow = (await knex('paket')
            .where({ tenant_id: tenantId })
            .whereIn('paket_status', ['berjalan', 'evaluasi', 'published'])
            .sum({ s: 'paket_hps' })
            .first()) as Record<string, unknown> | undefined;
        nilaiHps = Number(sumRow?.s ?? 0);
    }

    if (await knex.schema.hasTable('contract')) {
        const sumRow = (await knex('contract')
            .where({ tenant_id: tenantId })
            .sum({ s: 'contract_nilai' })
            .first()) as Record<string, unknown> | undefined;
        nilaiKontrak = Number(sumRow?.s ?? 0);
    }

    if (await knex.schema.hasTable('request')) {
        requestAktif = num(
            (await knex('request')
                .where({ tenant_id: tenantId })
                .whereIn('request_status', ['dikirim', 'pending', 'disetujui'])
                .count('* as c')
                .first()) as Record<string, unknown>,
        );
    }

    if (await knex.schema.hasTable('vendor')) {
        vendorActive = num(
            (await knex('vendor')
                .where({ tenant_id: tenantId, vendor_status: 'active' })
                .count('* as c')
                .first()) as Record<string, unknown>,
        );
    }

    return {
        kpi: {
            paket_berjalan: paketBerjalan,
            paket_selesai: paketSelesai,
            nilai_hps_berjalan: nilaiHps,
            nilai_kontrak: nilaiKontrak,
            request_aktif: requestAktif,
            vendor_active: vendorActive,
        },
        data_source: 'live',
        is_dummy: false,
    };
}

/** Antrian pending approval untuk user login. */
export async function getPendingApprovalLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    limit = 50,
): Promise<PendingApprovalDash> {
    if (!(await knex.schema.hasTable('approval_tugas')) || !(await knex.schema.hasTable('approval_instance'))) {
        return { rows: [], total: 0, data_source: 'live', is_dummy: false };
    }

    const total = await countPendingForUser(knex, tenantId, userId);
    const rowsRaw = (await knex('approval_tugas as t')
        .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
        .where({
            't.tenant_id': tenantId,
            't.approval_tugas_user_id': userId,
            't.approval_tugas_status': 'menunggu',
        })
        .orderBy('t.created_at', 'desc')
        .limit(limit)
        .select(
            't.approval_tugas_id',
            't.approval_instance_id',
            't.created_at',
            'i.approval_instance_tipe_dokumen',
            'i.approval_instance_dokumen_id',
            'i.approval_instance_status',
        )) as Record<string, unknown>[];

    const rows = rowsRaw.map((r) => {
        const tipe = String(r.approval_instance_tipe_dokumen ?? '');
        return {
            approval_tugas_id: String(r.approval_tugas_id),
            approval_instance_id: String(r.approval_instance_id),
            tipe_dokumen: tipe,
            tipe_label: labelTipeDokumen(tipe),
            dokumen_id: String(r.approval_instance_dokumen_id ?? ''),
            status_instance: String(r.approval_instance_status ?? ''),
            created_at: r.created_at ? new Date(String(r.created_at)).toISOString() : null,
            deep_link: deepLinkForTipeDokumen(tipe),
        };
    });

    return { rows, total, data_source: 'live', is_dummy: false };
}

/** Resolve vendor_id untuk actor (own bila group vendor). */
export { resolveOwnVendorId };
