import type { Knex } from 'knex';
import { workflowKeyForTipeDokumen } from './eprocApproval.js';
import { loadApprovalTimeline } from './eprocApprovalView.js';
import { mapInstanceStatusOut } from './eprocWorkflowEngine.js';
import { WF_TABLE } from './eprocWorkflowTypes.js';
import { computeSaldoAfterRelease, mapInstanceStatusToRequest } from './eprocRequestHelpers.js';
import type { EprocCtx } from './eprocTenant.js';

/** Tipe dokumen approval untuk request. */
export const REQUEST_TIPE_DOKUMEN = 'request';

/** Status request yang masih menunggu keputusan approval. */
export const REQUEST_STATUS_MENUNGGU = ['pending', 'dikirim'] as const;

/** Status request hasil keputusan approval. */
export type RequestDecisionStatus = 'disetujui' | 'ditolak' | 'dikembalikan';

/** Keputusan sinkron status request terhadap instance approval. */
export type RequestSyncDecision = {
    next: RequestDecisionStatus;
    setApprovedBy: boolean;
    releaseSaldo: boolean;
    commitReserved: boolean;
};

/** True bila kolom request_saldo_reserved tersedia. */
export async function hasSaldoReservedCol(knex: Knex): Promise<boolean> {
    try {
        return await knex.schema.hasColumn('request', 'request_saldo_reserved');
    } catch {
        return false;
    }
}

/** Baca flag reserved dari baris (fallback false). */
function isSaldoReserved(row: Record<string, unknown>): boolean {
    const v = row.request_saldo_reserved;
    return v === true || v === 1 || v === 't' || v === 'true';
}

/** Lepas reservasi pagu bila sebelumnya direserve. */
export async function releaseSaldoIfNeeded(
    trx: Knex,
    opts: {
        tenantId: string;
        row: Record<string, unknown>;
        userId: string;
        hasReservedCol: boolean;
    },
): Promise<void> {
    // Tanpa kolom flag: jangan release spekulatif (hindari inflate saldo di mode loose).
    if (!opts.hasReservedCol || !isSaldoReserved(opts.row)) {
        return;
    }
    const itemId = String(opts.row.plan_item_id ?? '').trim();
    const hps = Number(opts.row.request_hps);
    if (itemId === '' || !Number.isFinite(hps) || hps < 0) {
        return;
    }
    if (!(await trx.schema.hasTable('plan_item'))) {
        return;
    }
    const item = await trx('plan_item')
        .where({ plan_item_id: itemId, tenant_id: opts.tenantId })
        .forUpdate()
        .first();
    if (!item) {
        return;
    }
    const saldo = Number((item as { plan_item_saldo?: unknown }).plan_item_saldo);
    const next = computeSaldoAfterRelease(saldo, hps);
    const now = trx.fn.now();
    await trx('plan_item').where({ plan_item_id: itemId }).update({
        plan_item_saldo: next,
        updated_by: opts.userId,
        updated_at: now,
    });
    if (opts.hasReservedCol) {
        await trx('request').where({ request_id: opts.row.request_id }).update({
            request_saldo_reserved: false,
            updated_by: opts.userId,
            updated_at: now,
        });
    }
}

/** Keputusan sinkron: null bila request bukan menunggu atau instance belum terminal. */
export function requestSyncDecision(requestStatus: unknown, instanceStatus: unknown): RequestSyncDecision | null {
    if (!(REQUEST_STATUS_MENUNGGU as readonly string[]).includes(String(requestStatus ?? ''))) return null;
    const next = mapInstanceStatusToRequest(String(instanceStatus ?? ''));
    if (next !== 'disetujui' && next !== 'ditolak' && next !== 'dikembalikan') return null;
    return {
        next,
        setApprovedBy: next === 'disetujui',
        releaseSaldo: next === 'ditolak' || next === 'dikembalikan',
        commitReserved: next === 'disetujui',
    };
}

/** Jalankan callback dalam transaksi — pakai trx pemanggil bila sudah ada. */
async function withTransaction<T>(knex: Knex, fn: (trx: Knex) => Promise<T>): Promise<T> {
    if (knex.isTransaction) {
        return fn(knex);
    }
    return knex.transaction((trx) => fn(trx));
}

/**
 * Selaraskan status request dengan instance approval terminal.
 * Pemanggil tanpa transaksi: buka transaksi baru. Sudah di dalam trx (approvalDecide): pakai trx itu, tanpa nested.
 * Ditolak/dikembalikan melepas saldo; disetujui meng-commit flag reserved tanpa menambah saldo.
 * approved_by dan updated_by = aktor keputusan (argumen, atau tugas terakhir yang sudah diputuskan).
 */
export async function syncRequestApproval(
    knex: Knex,
    ctx: EprocCtx,
    tenantId: string,
    row: Record<string, unknown>,
    actorUserId?: string | null,
): Promise<Record<string, unknown>> {
    return withTransaction(knex, async (trx) => {
        if (!(await trx.schema.hasTable(WF_TABLE.instances))) {
            return row;
        }

        const instance = (await trx(WF_TABLE.instances)
            .where({
                tenant_id: tenantId,
                workflow_key: workflowKeyForTipeDokumen(REQUEST_TIPE_DOKUMEN),
                entity_id: String(row.request_id),
            })
            .orderBy('updated_at', 'desc')
            .first()) as Record<string, unknown> | undefined;
        if (!instance) {
            return row;
        }

        const legacyStatus = mapInstanceStatusOut(String(instance.status), instance.outcome as string | null);
        const decision = requestSyncDecision(row.request_status, legacyStatus);
        if (!decision) {
            return row;
        }

        // Aktor keputusan nyata; kosong (lazy list/detail) diisi dari tugas terakhir yang sudah diputuskan.
        let approver = String(actorUserId ?? '').trim();
        if (approver === '') {
            const last = (await trx(WF_TABLE.tasks)
                .where({ tenant_id: tenantId, instance_id: instance.id })
                .where({ status: 'COMPLETED' })
                .orderBy('updated_at', 'desc')
                .first()) as Record<string, unknown> | undefined;
            approver = String(last?.assigned_user_id ?? ctx.userId);
        }

        const reservedCol = await hasSaldoReservedCol(trx);
        const now = trx.fn.now();

        if (decision.releaseSaldo) {
            await releaseSaldoIfNeeded(trx, {
                tenantId,
                row,
                userId: approver,
                hasReservedCol: reservedCol,
            });
        }

        const patch: Record<string, unknown> = {
            request_status: decision.next,
            updated_by: approver,
            updated_at: now,
        };
        if (decision.setApprovedBy) {
            patch.approved_by = approver;
        }
        if ((decision.commitReserved || decision.releaseSaldo) && reservedCol) {
            patch.request_saldo_reserved = false;
        }
        await trx('request').where({ request_id: row.request_id }).update(patch);

        return {
            ...row,
            request_status: decision.next,
            request_saldo_reserved:
                decision.commitReserved || decision.releaseSaldo ? false : row.request_saldo_reserved,
            approved_by: decision.setApprovedBy ? approver : row.approved_by,
        };
    });
}

/** Timeline approval request (instance terbaru + langkah). */
export async function loadRequestApprovalTimeline(knex: Knex, tenantId: string, requestId: string) {
    return loadApprovalTimeline(knex, tenantId, REQUEST_TIPE_DOKUMEN, requestId);
}

/** Judul + ikon satu baris aktivitas Purchase Request. */
type RequestAktivitasInfo = { judul: string; ikon: string; nada: 'info' | 'success' | 'danger' | 'warn' };

/** Petakan aksi audit PR (dan `request_status` sesudahnya) menjadi judul tampilan. */
function describeRequestApprovalAktivitas(aksi: unknown, sesudah: unknown): RequestAktivitasInfo {
    const a = String(aksi ?? '').trim();
    const status =
        sesudah !== null && typeof sesudah === 'object'
            ? String((sesudah as Record<string, unknown>).request_status ?? '')
            : '';
    if (a === 'insert') return { judul: 'Purchase Request dibuat', ikon: 'pi pi-plus', nada: 'info' };
    if (a === 'update') return { judul: 'Data Purchase Request diperbarui', ikon: 'pi pi-pencil', nada: 'info' };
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
    return { judul: 'Aktivitas Purchase Request', ikon: 'pi pi-circle', nada: 'info' };
}

/** Aktivitas terakhir PR untuk inbox approval (10 baris audit entitas `request` + nama pelaku). */
export async function loadRequestApprovalAktivitas(knex: Knex, tenantId: string, requestId: string) {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return [];
    }
    const rows = (await knex('audit_log as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
        .where({
            'a.tenant_id': tenantId,
            'a.audit_log_tipe_entitas': 'request',
            'a.audit_log_id_entitas': requestId,
        })
        .orderBy('a.audit_log_waktu', 'desc')
        .limit(10)
        .select('a.audit_log_aksi', 'a.audit_log_sesudah', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Record<
        string,
        unknown
    >[];
    return rows.map((r) => ({
        ...describeRequestApprovalAktivitas(r.audit_log_aksi, r.audit_log_sesudah),
        aksi: String(r.audit_log_aksi ?? ''),
        aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
        waktu: r.audit_log_waktu,
    }));
}
