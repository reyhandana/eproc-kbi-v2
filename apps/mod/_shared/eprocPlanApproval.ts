import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import type { EprocCtx } from './eprocTenant.js';

/** Tipe dokumen approval untuk paket RUP (plan_item). */
export const PLAN_TIPE_DOKUMEN = 'plan';

/** Status paket yang boleh dipakai request/paket (picklist). */
export const PLAN_ITEM_STATUS_SIAP = 'disetujui';

/** Status paket saat menunggu keputusan approver. */
export const PLAN_ITEM_STATUS_MENUNGGU = 'menunggu_approval';

/** Status instance approval yang dianggap terminal. */
const INSTANCE_TERMINAL = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Status tugas yang sudah diputuskan approver. */
const TUGAS_DIPUTUSKAN = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Status paket hasil keputusan approval. */
export type PlanItemDecisionStatus = 'disetujui' | 'ditolak' | 'dikembalikan';

/** Map status instance approval → status paket; belum terminal → null. */
export function mapInstanceStatusToPlanItem(instanceStatus: unknown): PlanItemDecisionStatus | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui' || s === 'ditolak' || s === 'dikembalikan') {
        return s;
    }
    return null;
}

/**
 * Keputusan sinkron: status paket baru bila paket menunggu approval dan instance sudah terminal.
 * approvedBy hanya terisi untuk `disetujui`.
 */
export function planSyncDecision(
    itemStatus: unknown,
    instanceStatus: unknown,
): { next: PlanItemDecisionStatus; setApprovedBy: boolean } | null {
    if (String(itemStatus ?? '') !== PLAN_ITEM_STATUS_MENUNGGU) {
        return null;
    }
    const next = mapInstanceStatusToPlanItem(instanceStatus);
    if (next === null) {
        return null;
    }
    return { next, setApprovedBy: next === 'disetujui' };
}

/** Satu baris timeline approval untuk detail paket. */
export type PlanApprovalStep = {
    approval_tugas_id: string;
    urutan: number;
    approver_user_id: string;
    approver_nama: string | null;
    status: string;
    catatan: string | null;
    langkah: string | null;
    diputuskan_pada: string | Date | null;
};

/** Timeline approval paket: instance terbaru + langkah berurutan. */
export type PlanApprovalTimeline = {
    approval_instance_id: string | null;
    status: string | null;
    alur_nama: string | null;
    steps: PlanApprovalStep[];
};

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
        await trx('plan_item').where({ plan_item_id: itemId, tenant_id: tenantId }).update({
            plan_item_status: PLAN_ITEM_STATUS_MENUNGGU,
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
            tenant_id: tenantId,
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
    if (String(row.plan_item_status ?? '') !== PLAN_ITEM_STATUS_MENUNGGU) {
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
            .where({ tenant_id: tenantId, approval_instance_id: instance.approval_instance_id })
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
    await knex('plan_item').where({ plan_item_id: itemId, tenant_id: tenantId }).update(patch);
    return { ...row, plan_item_status: decision.next };
}

/** Timeline approval (langkah + approver + catatan) untuk halaman detail. */
export async function loadPlanApprovalTimeline(
    knex: Knex,
    tenantId: string,
    itemId: string,
): Promise<PlanApprovalTimeline> {
    const empty: PlanApprovalTimeline = { approval_instance_id: null, status: null, alur_nama: null, steps: [] };
    if (!(await knex.schema.hasTable('approval_instance'))) {
        return empty;
    }
    const instance = await latestInstance(knex, tenantId, itemId);
    if (!instance) {
        return empty;
    }
    const snapshot = instance.approval_instance_snapshot as { _alur?: { alur_nama?: string } } | null;

    const linkCol = await knex.schema.hasColumn('approval_tugas', 'approval_tugas_alur_level_id');
    let q = knex('approval_tugas as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.approval_tugas_user_id')
        .where({ 't.tenant_id': tenantId, 't.approval_instance_id': instance.approval_instance_id })
        .orderBy('t.approval_tugas_urutan', 'asc');
    const cols = [
        't.approval_tugas_id',
        't.approval_tugas_urutan',
        't.approval_tugas_user_id',
        't.approval_tugas_status',
        't.approval_tugas_catatan',
        't.updated_at',
        'u.nama as approver_nama',
    ];
    if (linkCol && (await knex.schema.hasTable('md_alur_level'))) {
        q = q.leftJoin('md_alur_level as l', 'l.alur_level_id', 't.approval_tugas_alur_level_id');
        cols.push('l.alur_level_deskripsi');
    }
    const rows = (await q.select(cols)) as Record<string, unknown>[];
    return {
        approval_instance_id: String(instance.approval_instance_id),
        status: String(instance.approval_instance_status ?? ''),
        alur_nama: snapshot?._alur?.alur_nama ?? null,
        steps: rows.map((r) => {
            const status = String(r.approval_tugas_status ?? '');
            return {
                approval_tugas_id: String(r.approval_tugas_id),
                urutan: Number(r.approval_tugas_urutan),
                approver_user_id: String(r.approval_tugas_user_id),
                approver_nama: r.approver_nama ? String(r.approver_nama) : null,
                status,
                catatan: r.approval_tugas_catatan ? String(r.approval_tugas_catatan) : null,
                langkah: r.alur_level_deskripsi ? String(r.alur_level_deskripsi) : null,
                diputuskan_pada: (TUGAS_DIPUTUSKAN as readonly string[]).includes(status)
                    ? ((r.updated_at as string | Date | null) ?? null)
                    : null,
            };
        }),
    };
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
        return status === 'disetujui'
            ? { judul: 'Status diubah menjadi Disetujui', ikon: 'pi pi-check-circle', nada: 'success' }
            : { judul: 'Langkah persetujuan disetujui', ikon: 'pi pi-check', nada: 'success' };
    }
    if (a === 'approval_reject') {
        return { judul: 'Status diubah menjadi Ditolak', ikon: 'pi pi-times-circle', nada: 'danger' };
    }
    if (a === 'approval_kembali') {
        return { judul: 'Status diubah menjadi Revisi', ikon: 'pi pi-exclamation-circle', nada: 'danger' };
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
            'a.tenant_id': tenantId,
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
