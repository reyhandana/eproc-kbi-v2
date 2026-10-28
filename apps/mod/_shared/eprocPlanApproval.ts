import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { loadApprovalTimeline, type ApprovalStep, type ApprovalTimeline } from './eprocApprovalView.js';
import type { EprocCtx } from './eprocTenant.js';

export {
    isPlanItemSiap,
    PLAN_ITEM_STATUSES_SIAP,
} from './eprocPlanHelpers.js';

/** Tipe dokumen approval untuk paket RUP (plan_item). */
export const PLAN_TIPE_DOKUMEN = 'plan';

/** Status paket setelah diajukan (kirim). */
export const PLAN_ITEM_STATUS_DIKIRIM = 'dikirim';

/** @deprecated Pakai PLAN_ITEM_STATUS_DIKIRIM */
export const PLAN_ITEM_STATUS_MENUNGGU = PLAN_ITEM_STATUS_DIKIRIM;

/** Status instance approval yang dianggap terminal. */
const INSTANCE_TERMINAL = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Status tugas yang sudah diputuskan approver. */
const TUGAS_DIPUTUSKAN = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Status paket hasil sinkron approval (hanya draft | dikirim di kolom plan_item). */
export type PlanItemDecisionStatus = 'draft' | 'dikirim';

/** Map status instance approval terminal → status paket RUP. */
export function mapInstanceStatusToPlanItem(instanceStatus: unknown): PlanItemDecisionStatus | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') {
        return 'dikirim';
    }
    if (s === 'ditolak' || s === 'dikembalikan') {
        return 'draft';
    }
    return null;
}

/**
 * Sinkron bila paket sudah dikirim dan instance approval terminal.
 * approvedBy terisi bila instance disetujui (paket tetap dikirim).
 */
export function planSyncDecision(
    itemStatus: unknown,
    instanceStatus: unknown,
): { next: PlanItemDecisionStatus; setApprovedBy: boolean } | null {
    if (String(itemStatus ?? '') !== PLAN_ITEM_STATUS_DIKIRIM) {
        return null;
    }
    const next = mapInstanceStatusToPlanItem(instanceStatus);
    if (next === null) {
        return null;
    }
    const inst = String(instanceStatus ?? '').trim().toLowerCase();
    return { next, setApprovedBy: inst === 'disetujui' };
}

/** Satu baris timeline approval untuk detail paket. */
export type PlanApprovalStep = ApprovalStep;

/** Timeline approval paket: instance terbaru + langkah berurutan. */
export type PlanApprovalTimeline = ApprovalTimeline;

/** Ajukan paket ke approval: mulai instance (alur master / matrix) lalu kunci status menunggu. */
export async function submitPlanItemForApproval(
    knex: Knex,
    ctx: EprocCtx,
    tenantId: string,
    row: Record<string, unknown>,
): Promise<{ approval_instance_id: string }> {
    const itemId = String(row.plan_item_id);
    const pagu = Number(row.plan_item_pagu);
    const run = async (trx: Knex) => {
        const started = await startApproval(trx, ctx, {
            tipeDokumen: PLAN_TIPE_DOKUMEN,
            dokumenId: itemId,
            user_jabatan_id: row.user_jabatan_id != null ? String(row.user_jabatan_id) : null,
            nilai: Number.isFinite(pagu) ? pagu : null,
            snapshot: {
                plan_item_id: itemId,
                plan_item_nama: row.plan_item_nama ?? null,
                plan_item_unit: row.plan_item_unit ?? null,
                plan_item_pagu: Number.isFinite(pagu) ? pagu : null,
                plan_tahun: row.plan_tahun ?? null,
                jenis_pengadaan_nama: row.jenis_pengadaan_nama ?? null,
                metode_nama: row.metode_nama ?? null,
            },
        });
        await trx('plan_item').where({ plan_item_id: itemId }).update({
            plan_item_status: PLAN_ITEM_STATUS_DIKIRIM,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        return started;
    };
    return knex.isTransaction ? run(knex) : knex.transaction((trx) => run(trx));
}

/** Instance approval terbaru untuk satu paket (tipe plan). */
async function latestInstance(
    knex: Knex,
    tenantId: string,
    itemId: string,
): Promise<Record<string, unknown> | undefined> {
    return (await knex('approval_instance')
        .where({
            instansi_id: tenantId,
            approval_instance_tipe_dokumen: PLAN_TIPE_DOKUMEN,
            approval_instance_dokumen_id: itemId,
        })
        .orderBy('created_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
}

/**
 * Selaraskan status paket dengan instance approval terminal (lazy sync; jalur tautan publik/OTP
 * tidak lewat modul plan-approval). approved_by = aktor keputusan nyata, bukan pembuka data.
 */
export async function syncPlanItemApproval(
    knex: Knex,
    ctx: EprocCtx,
    tenantId: string,
    row: Record<string, unknown>,
    actorUserId?: string | null,
): Promise<Record<string, unknown>> {
    if (String(row.plan_item_status ?? '') !== PLAN_ITEM_STATUS_DIKIRIM) {
        return row;
    }
    const itemId = String(row.plan_item_id);
    const instance = await latestInstance(knex, tenantId, itemId);
    if (!instance) {
        return row;
    }
    const decision = planSyncDecision(row.plan_item_status, instance.approval_instance_status);
    if (!decision) {
        return row;
    }

    let approver = String(actorUserId ?? '').trim();
    if (approver === '') {
        // Aktor = pengubah tugas terakhir yang sudah diputuskan (termasuk delegasi).
        const last = (await knex('approval_tugas')
            .where({ instansi_id: tenantId, approval_instance_id: instance.approval_instance_id })
            .whereIn('approval_tugas_status', [...TUGAS_DIPUTUSKAN])
            .orderBy('updated_at', 'desc')
            .first()) as Record<string, unknown> | undefined;
        approver = String(last?.updated_by ?? last?.approval_tugas_user_id ?? ctx.userId);
    }

    const patch: Record<string, unknown> = {
        plan_item_status: decision.next,
        updated_by: approver,
        updated_at: knex.fn.now(),
    };
    if (decision.setApprovedBy) {
        patch.approved_by = approver;
    }
    await knex('plan_item').where({ plan_item_id: itemId }).update(patch);
    return { ...row, plan_item_status: decision.next };
}

/** Timeline approval paket RUP untuk halaman detail (implementasi umum di eprocApprovalView). */
export async function loadPlanApprovalTimeline(
    knex: Knex,
    tenantId: string,
    itemId: string,
): Promise<PlanApprovalTimeline> {
    return loadApprovalTimeline(knex, tenantId, PLAN_TIPE_DOKUMEN, itemId);
}

/** Instance approval terminal? (untuk sinkron langsung setelah keputusan). */
export function isInstanceTerminal(instanceStatus: unknown): boolean {
    return (INSTANCE_TERMINAL as readonly string[]).includes(String(instanceStatus ?? ''));
}

/** Deskripsi satu baris audit paket untuk daftar "Aktivitas Terakhir". */
export type AktivitasInfo = { judul: string; ikon: string; nada: 'info' | 'success' | 'danger' | 'warn' };

/** Petakan aksi audit (dan status sesudahnya) menjadi judul + ikon + nada tampilan. */
export function describeAktivitas(aksi: unknown, sesudah: unknown): AktivitasInfo {
    const a = String(aksi ?? '').trim();
    const status =
        sesudah !== null && typeof sesudah === 'object'
            ? String((sesudah as Record<string, unknown>).plan_item_status ?? '')
            : '';
    if (a === 'insert') return { judul: 'Paket RUP dibuat', ikon: 'pi pi-plus', nada: 'info' };
    if (a === 'update') return { judul: 'Data RUP diperbarui', ikon: 'pi pi-pencil', nada: 'info' };
    if (a === 'submit') return { judul: 'Diajukan untuk persetujuan', ikon: 'pi pi-send', nada: 'warn' };
    if (a === 'approval_approve') {
        return status === 'dikirim'
            ? { judul: 'Paket tetap Dikirim (persetujuan selesai)', ikon: 'pi pi-check-circle', nada: 'success' }
            : { judul: 'Langkah persetujuan disetujui', ikon: 'pi pi-check', nada: 'success' };
    }
    if (a === 'approval_reject') {
        return status === 'draft'
            ? { judul: 'Dikembalikan ke Draft', ikon: 'pi pi-times-circle', nada: 'danger' }
            : { judul: 'Persetujuan ditolak', ikon: 'pi pi-times-circle', nada: 'danger' };
    }
    if (a === 'approval_kembali') {
        return status === 'draft'
            ? { judul: 'Dikembalikan ke Draft', ikon: 'pi pi-exclamation-circle', nada: 'warn' }
            : { judul: 'Diminta revisi', ikon: 'pi pi-exclamation-circle', nada: 'warn' };
    }
    return { judul: 'Aktivitas paket', ikon: 'pi pi-circle', nada: 'info' };
}

/** Aktivitas terakhir paket (10 baris audit terbaru + nama pelaku) untuk halaman detail. */
export async function loadPlanAktivitas(knex: Knex, tenantId: string, itemId: string) {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return [];
    }
    const rows = (await knex('audit_log as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
        .where({
            'a.instansi_id': tenantId,
            'a.audit_log_tipe_entitas': 'plan_item',
            'a.audit_log_id_entitas': itemId,
        })
        .orderBy('a.audit_log_waktu', 'desc')
        .limit(10)
        .select('a.audit_log_aksi', 'a.audit_log_sesudah', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Record<
        string,
        unknown
    >[];
    return rows.map((r) => ({
        ...describeAktivitas(r.audit_log_aksi, r.audit_log_sesudah),
        aksi: String(r.audit_log_aksi ?? ''),
        aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
        waktu: r.audit_log_waktu,
    }));
}
