import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { loadApprovalTimeline } from './eprocApprovalView.js';
import type { EprocCtx } from './eprocTenant.js';
import { mapOnboardingDecision } from './eprocVendorHelpers.js';

/** Tipe dokumen approval onboarding penyedia (flag alur master). */
export const VENDOR_TIPE_DOKUMEN = 'vendor_onboarding';

/** Status tugas yang sudah diputuskan approver. */
const TUGAS_DIPUTUSKAN = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Mulai approval bertahap untuk penyedia (dipanggil dalam transaksi submit). */
export async function startVendorOnboarding(
    trx: Knex,
    ctx: EprocCtx,
    vendor: Record<string, unknown>,
): Promise<{ approval_instance_id: string }> {
    return startApproval(trx, ctx, {
        tipeDokumen: VENDOR_TIPE_DOKUMEN,
        dokumenId: String(vendor.vendor_id),
        nilai: null,
        snapshot: {
            vendor_id: vendor.vendor_id,
            vendor_kode: vendor.vendor_kode ?? null,
            vendor_nama: vendor.vendor_nama ?? null,
            vendor_npwp: vendor.vendor_npwp ?? null,
            vendor_kategori: vendor.vendor_kategori ?? null,
        },
    });
}

/** Instance approval terbaru untuk satu penyedia. */
async function latestInstance(knex: Knex, tenantId: string, vendorId: string): Promise<Record<string, unknown> | undefined> {
    return (await knex('approval_instance')
        .where({ instansi_id: tenantId, approval_instance_tipe_dokumen: VENDOR_TIPE_DOKUMEN, approval_instance_dokumen_id: vendorId })
        .orderBy('created_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
}

/**
 * Selaraskan status penyedia dengan instance approval terminal: disetujui → aktif (terverifikasi),
 * ditolak → ditolak, dikembalikan → draft (diperbaiki lalu diajukan ulang). Mencatat baris verifikasi + riwayat.
 */
export async function syncVendorOnboarding(
    knex: Knex,
    ctx: EprocCtx,
    tenantId: string,
    vendor: Record<string, unknown>,
    actorUserId?: string | null,
): Promise<Record<string, unknown>> {
    if (String(vendor.vendor_status ?? '') !== 'pending') {
        return vendor;
    }
    const vendorId = String(vendor.vendor_id);
    const instansiId = String(vendor.instansi_id ?? '').trim();
    const instance = await latestInstance(knex, tenantId, vendorId);
    const mapped = instance ? mapOnboardingDecision(instance.approval_instance_status) : null;
    if (!instance || !mapped) {
        return vendor;
    }

    // Aktor + catatan = tugas terakhir yang sudah diputuskan (termasuk delegasi/tautan publik).
    const last = (await knex('approval_tugas')
        .where({ instansi_id: tenantId, approval_instance_id: instance.approval_instance_id })
        .whereIn('approval_tugas_status', [...TUGAS_DIPUTUSKAN])
        .orderBy('updated_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
    const approver = String(actorUserId ?? '').trim() || String(last?.updated_by ?? last?.approval_tugas_user_id ?? ctx.userId);
    const catatan = mapped.verifikasiStatus === 'approved' ? null : String(last?.approval_tugas_catatan ?? '').trim() || null;

    if (!instansiId) {
        return vendor;
    }
    await knex('vendor').where({ vendor_id: vendorId, instansi_id: instansiId }).update({
        vendor_status: mapped.vendorStatus,
        approved_by: mapped.vendorStatus === 'active' ? approver : null,
        updated_by: approver,
        updated_at: knex.fn.now(),
    });
    await knex('vendor_verifikasi').insert({
        vendor_verifikasi_id: randomUUID(),
        instansi_id: instansiId,
        vendor_id: vendorId,
        vendor_verifikasi_model: 'staged_onboarding',
        vendor_verifikasi_status: mapped.verifikasiStatus,
        vendor_verifikasi_alasan: catatan,
        created_by: approver,
        updated_by: approver,
        approved_by: mapped.verifikasiStatus === 'approved' ? approver : null,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    await knex('vendor_riwayat').insert({
        vendor_riwayat_id: randomUUID(),
        instansi_id: instansiId,
        vendor_id: vendorId,
        vendor_riwayat_kejadian: 'verifikasi',
        vendor_riwayat_catatan: `Onboarding bertahap: ${mapped.verifikasiStatus}${catatan ? ` — ${catatan}` : ''}`,
        created_by: approver,
        updated_by: approver,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    return { ...vendor, vendor_status: mapped.vendorStatus };
}

/** Timeline approval onboarding penyedia (instance terbaru + langkah). */
export async function loadVendorApprovalTimeline(knex: Knex, tenantId: string, vendorId: string) {
    return loadApprovalTimeline(knex, tenantId, VENDOR_TIPE_DOKUMEN, vendorId);
}
