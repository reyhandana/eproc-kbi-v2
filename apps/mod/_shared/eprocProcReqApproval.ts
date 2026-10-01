import type { Knex } from 'knex';
import { approvalStepsToAktivitas, loadApprovalTimeline, mergeAktivitas, type AktivitasItem } from './eprocApprovalView.js';
import { PROC_REQ_TIPE_DOKUMEN } from './eprocProcReqHelpers.js';
import type { EprocCtx } from './eprocTenant.js';

/** Status ProcReq yang masih menunggu keputusan approval. */
export const PROC_REQ_STATUS_MENUNGGU = ['pending'] as const;

/** Status tugas yang sudah diputuskan approver. */
const TUGAS_DIPUTUSKAN = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Status ProcReq hasil keputusan approval. */
export type ProcReqDecisionStatus = 'disetujui' | 'ditolak' | 'dikembalikan';

/** Keputusan sinkron status ProcReq terhadap instance approval; null bila belum terminal / bukan menunggu. */
export function procReqSyncDecision(
    procReqStatus: unknown,
    instanceStatus: unknown,
): { next: ProcReqDecisionStatus; setApprovedBy: boolean } | null {
    if (!(PROC_REQ_STATUS_MENUNGGU as readonly string[]).includes(String(procReqStatus ?? ''))) {
        return null;
    }
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s !== 'disetujui' && s !== 'ditolak' && s !== 'dikembalikan') {
        return null;
    }
    return { next: s, setApprovedBy: s === 'disetujui' };
}

/** Jalankan callback dalam transaksi — pakai trx pemanggil bila sudah ada. */
async function withTransaction<T>(knex: Knex, fn: (trx: Knex) => Promise<T>): Promise<T> {
    if (knex.isTransaction) {
        return fn(knex);
    }
    return knex.transaction((trx) => fn(trx));
}

/**
 * Selaraskan status ProcReq dengan instance approval terminal (lazy sync dari daftar/detail,
 * atau langsung setelah keputusan). Ditolak/dikembalikan otomatis melepas alokasi karena
 * alokasi aktif dihitung dari status. Mencatat riwayat status.
 */
export async function syncProcReqApproval(
    knex: Knex,
    ctx: EprocCtx,
    tenantId: string,
    row: Record<string, unknown>,
    actorUserId?: string | null,
): Promise<Record<string, unknown>> {
    return withTransaction(knex, async (trx) => {
        if (!(await trx.schema.hasTable('approval_instance'))) {
            return row;
        }
        const instance = (await trx('approval_instance')
            .where({
                tenant_id: tenantId,
                approval_instance_tipe_dokumen: PROC_REQ_TIPE_DOKUMEN,
                approval_instance_dokumen_id: String(row.proc_req_id),
            })
            .orderBy('updated_at', 'desc')
            .first()) as Record<string, unknown> | undefined;
        if (!instance) {
            return row;
        }
        const decision = procReqSyncDecision(row.proc_req_status, instance.approval_instance_status);
        if (!decision) {
            return row;
        }

        // Aktor keputusan nyata; kosong (lazy) diisi dari tugas terakhir yang sudah diputuskan.
        let approver = String(actorUserId ?? '').trim();
        if (approver === '') {
            const last = (await trx('approval_tugas')
                .where({ tenant_id: tenantId, approval_instance_id: instance.approval_instance_id })
                .whereIn('approval_tugas_status', [...TUGAS_DIPUTUSKAN])
                .orderBy('updated_at', 'desc')
                .first()) as Record<string, unknown> | undefined;
            approver = String(last?.updated_by ?? last?.approval_tugas_user_id ?? ctx.userId);
        }

        const patch: Record<string, unknown> = {
            proc_req_status: decision.next,
            updated_by: approver,
            updated_at: trx.fn.now(),
        };
        if (decision.setApprovedBy) {
            patch.approved_by = approver;
        }
        await trx('proc_req').where({ proc_req_id: row.proc_req_id, tenant_id: tenantId }).update(patch);
        if (await trx.schema.hasTable('proc_req_status_history')) {
            await trx('proc_req_status_history').insert({
                tenant_id: tenantId,
                proc_req_id: row.proc_req_id,
                status_dari: String(row.proc_req_status),
                status_ke: decision.next,
                user_id: approver,
            });
        }
        return {
            ...row,
            proc_req_status: decision.next,
            approved_by: decision.setApprovedBy ? approver : row.approved_by,
        };
    });
}

/** Timeline approval ProcReq (instance terbaru + langkah). */
export async function loadProcReqApprovalTimeline(knex: Knex, tenantId: string, procReqId: string) {
    return loadApprovalTimeline(knex, tenantId, PROC_REQ_TIPE_DOKUMEN, procReqId);
}

/** Judul + ikon satu aktivitas dari aksi audit ProcReq. */
function describeProcReqAktivitas(aksi: unknown): Pick<AktivitasItem, 'judul' | 'ikon' | 'nada'> {
    const a = String(aksi ?? '').trim();
    if (a === 'insert') return { judul: 'Procurement Request dibuat', ikon: 'pi pi-plus', nada: 'info' };
    if (a === 'update') return { judul: 'Data Procurement Request diperbarui', ikon: 'pi pi-pencil', nada: 'info' };
    if (a === 'submit') return { judul: 'Diajukan untuk persetujuan', ikon: 'pi pi-send', nada: 'warn' };
    if (a === 'cancel') return { judul: 'Procurement Request dibatalkan', ikon: 'pi pi-ban', nada: 'danger' };
    return { judul: 'Aktivitas Procurement Request', ikon: 'pi pi-circle', nada: 'info' };
}

/** Aktivitas terakhir: audit entitas `proc_req` digabung keputusan approver nyata (10 terbaru). */
export async function loadProcReqAktivitas(
    knex: Knex,
    tenantId: string,
    procReqId: string,
    steps: Parameters<typeof approvalStepsToAktivitas>[0] = [],
): Promise<AktivitasItem[]> {
    let audit: AktivitasItem[] = [];
    if (await knex.schema.hasTable('audit_log')) {
        const rows = (await knex('audit_log as a')
            .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
            .where({
                'a.tenant_id': tenantId,
                'a.audit_log_tipe_entitas': 'proc_req',
                'a.audit_log_id_entitas': procReqId,
            })
            // Aksi keputusan approval dibaca dari riwayat tugas (aktor + waktu nyata), bukan audit.
            .whereNotIn('a.audit_log_aksi', ['approval_approve', 'approval_reject', 'approval_kembali'])
            .orderBy('a.audit_log_waktu', 'desc')
            .limit(10)
            .select('a.audit_log_aksi', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Record<string, unknown>[];
        audit = rows.map((r) => ({
            ...describeProcReqAktivitas(r.audit_log_aksi),
            aksi: String(r.audit_log_aksi ?? ''),
            aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
            waktu: r.audit_log_waktu,
        }));
    }
    return mergeAktivitas(audit, approvalStepsToAktivitas(steps));
}
