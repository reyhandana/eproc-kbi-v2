import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { loadApprovalTimeline } from './eprocApprovalView.js';
import { loadFlags } from './eprocFlags.js';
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
        instansi_id: String(vendor.instansi_id ?? '').trim() || null,
        snapshot: {
            vendor_id: vendor.vendor_id,
            vendor_kode: vendor.vendor_kode ?? null,
            vendor_nama: vendor.vendor_nama ?? null,
            vendor_npwp: vendor.vendor_npwp ?? null,
            vendor_kategori: vendor.vendor_kategori ?? null,
        },
    });
}

/**
 * Pending + model staged tanpa instance WME (mis. diajukan saat compliance_review) → mulai onboarding.
 * Dipanggil saat profil/detail vendor dibuka agar antrian Onboarding Vendor terbentuk.
 */
export async function ensureVendorOnboardingWorkflow(
    knex: Knex,
    ctx: EprocCtx,
    scopeInstansiId: string,
    vendor: Record<string, unknown>,
): Promise<void> {
    const flags = await loadFlags(knex, scopeInstansiId);
    if (flags.verification_model !== 'staged_onboarding') {
        return;
    }
    if (String(vendor.vendor_status ?? '') !== 'pending') {
        return;
    }
    const vendorId = String(vendor.vendor_id ?? '').trim();
    if (!vendorId) {
        return;
    }
    const existing = await latestInstance(knex, scopeInstansiId, vendorId);
    if (existing && String(existing.approval_instance_status ?? '') !== 'dibatalkan') {
        return;
    }
    const vendorInstansiId = String(vendor.instansi_id ?? scopeInstansiId).trim();
    await knex.transaction(async (trx) => {
        await startVendorOnboarding(trx, ctx, { ...vendor, instansi_id: vendorInstansiId });
        if (await trx.schema.hasTable('vendor_verifikasi')) {
            await trx('vendor_verifikasi').insert({
                vendor_verifikasi_id: randomUUID(),
                instansi_id: vendorInstansiId,
                vendor_id: vendorId,
                vendor_verifikasi_model: 'staged_onboarding',
                vendor_verifikasi_status: 'in_review',
                vendor_verifikasi_alasan: 'Antrian onboarding dibentuk otomatis',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: trx.fn.now(),
                updated_at: trx.fn.now(),
            });
        }
    });
}

/** Instance approval terbaru untuk satu penyedia. */
async function latestInstance(knex: Knex, instansiId: string, vendorId: string): Promise<Record<string, unknown> | undefined> {
    return (await knex('approval_instance')
        .where({ instansi_id: instansiId, approval_instance_tipe_dokumen: VENDOR_TIPE_DOKUMEN, approval_instance_dokumen_id: vendorId })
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
    scopeInstansiId: string,
    vendor: Record<string, unknown>,
    actorUserId?: string | null,
): Promise<Record<string, unknown>> {
    if (String(vendor.vendor_status ?? '') !== 'pending') {
        return vendor;
    }
    const vendorId = String(vendor.vendor_id);
    const vendorInstansiId = String(vendor.instansi_id ?? '').trim();
    const instance = await latestInstance(knex, scopeInstansiId, vendorId);
    const mapped = instance ? mapOnboardingDecision(instance.approval_instance_status) : null;
    if (!instance || !mapped) {
        return vendor;
    }

    // Aktor + catatan = tugas terakhir yang sudah diputuskan (termasuk delegasi/tautan publik).
    const last = (await knex('approval_tugas')
        .where({ instansi_id: scopeInstansiId, approval_instance_id: instance.approval_instance_id })
        .whereIn('approval_tugas_status', [...TUGAS_DIPUTUSKAN])
        .orderBy('updated_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
    const approver = String(actorUserId ?? '').trim() || String(last?.updated_by ?? last?.approval_tugas_user_id ?? ctx.userId);
    const catatan = mapped.verifikasiStatus === 'approved' ? null : String(last?.approval_tugas_catatan ?? '').trim() || null;

    if (!vendorInstansiId) {
        return vendor;
    }
    const statusPatch: Record<string, unknown> = {
        vendor_status: mapped.vendorStatus,
        approved_by: mapped.vendorStatus === 'active' ? approver : null,
        updated_by: approver,
        updated_at: knex.fn.now(),
    };
    if (await knex.schema.hasColumn('vendor', 'vendor_pengajuan_status')) {
        statusPatch.vendor_pengajuan_status = mapped.pengajuan;
    }
    await knex('vendor').where({ vendor_id: vendorId, instansi_id: vendorInstansiId }).update(statusPatch);
    await knex('vendor_verifikasi').insert({
        vendor_verifikasi_id: randomUUID(),
        instansi_id: vendorInstansiId,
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
        instansi_id: vendorInstansiId,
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
export async function loadVendorApprovalTimeline(knex: Knex, instansiId: string, vendorId: string) {
    return loadApprovalTimeline(knex, instansiId, VENDOR_TIPE_DOKUMEN, vendorId);
}
