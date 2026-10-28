import type { Knex } from 'knex';
import {
    approvalStepsToAktivitas,
    loadApprovalTimeline,
    loadRequestAktivitas,
    mergeAktivitas,
    type AktivitasItem,
} from './eprocApprovalView.js';
import { PROC_REQ_TIPE_DOKUMEN } from './eprocProcReqHelpers.js';
import type { EprocCtx } from './eprocTenant.js';

/** Status ProcReq yang masih menunggu keputusan approval. */
export const PROC_REQ_STATUS_MENUNGGU = ['pending'] as const;

/** Status tugas yang sudah diputuskan approver. */
const TUGAS_DIPUTUSKAN = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/**
 * Status paket hasil keputusan review.
 * Approve pada instance → paket `published` (bukan `disetujui`); lalu masuk katalog modul paket.
 */
export type ProcReqDecisionStatus = 'published' | 'ditolak' | 'dikembalikan';

/** Keputusan sinkron status paket terhadap instance approval; null bila belum terminal / bukan menunggu. */
export function procReqSyncDecision(
    procReqStatus: unknown,
    instanceStatus: unknown,
): { next: ProcReqDecisionStatus; setApprovedBy: boolean } | null {
    if (!(PROC_REQ_STATUS_MENUNGGU as readonly string[]).includes(String(procReqStatus ?? ''))) {
        return null;
    }
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') {
        // Review setuju = publish langsung (alur Review Paket, bukan multi-level persetujuan).
        return { next: 'published', setApprovedBy: true };
    }
    if (s === 'ditolak' || s === 'dikembalikan') {
        return { next: s, setApprovedBy: false };
    }
    return null;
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
            paket_status: decision.next,
            updated_by: approver,
            updated_at: trx.fn.now(),
        };
        if (decision.setApprovedBy) {
            patch.approved_by = approver;
        }
        const paketId = String(row.proc_req_id ?? row.paket_id);
        await trx('paket').where({ paket_id: paketId, tenant_id: tenantId }).update(patch);
        // Publish dari review: isi tanggal pengumuman/mulai agar siap masuk modul paket.
        if (decision.next === 'published' && (await trx.schema.hasTable('paket_detail'))) {
            const now = trx.fn.now();
            const detailExists = await trx('paket_detail').where({ paket_id: paketId }).first('paket_id');
            const detailPatch: Record<string, unknown> = {
                paket_tanggal_publish: now,
                paket_tanggal_mulai: now,
                updated_by: approver,
                updated_at: now,
            };
            if (detailExists) {
                await trx('paket_detail').where({ paket_id: paketId }).update(detailPatch);
            } else {
                await trx('paket_detail').insert({
                    paket_id: paketId,
                    tenant_id: tenantId,
                    created_by: approver,
                    ...detailPatch,
                });
            }
        }
        if (await trx.schema.hasTable('paket_status_history')) {
            await trx('paket_status_history').insert({
                tenant_id: tenantId,
                paket_id: paketId,
                status_dari: String(row.proc_req_status ?? row.paket_status),
                status_ke: decision.next,
                user_id: approver,
            });
        }
        return {
            ...row,
            proc_req_id: paketId,
            proc_req_status: decision.next,
            paket_status: decision.next,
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
    if (a === 'submit') return { judul: 'Diajukan untuk review', ikon: 'pi pi-send', nada: 'warn' };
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
            fase: 'paket' as const,
        }));
    }
    return mergeAktivitas(audit, approvalStepsToAktivitas(steps).map((a) => ({ ...a, fase: 'paket' as const })));
}

/**
 * Riwayat perjalanan lengkap: aktivitas Purchase Request sumber + paket (ProcReq),
 * diurut waktu terbaru, untuk tab Riwayat di detail paket.
 */
export async function loadProcReqJourneyAktivitas(
    knex: Knex,
    tenantId: string,
    procReqId: string,
    requestIds: string[],
    steps: Parameters<typeof approvalStepsToAktivitas>[0] = [],
    requestLabels: Map<string, string> = new Map(),
): Promise<(AktivitasItem & { fase?: string; sumber_label?: string })[]> {
    const paket = await loadProcReqAktivitas(knex, tenantId, procReqId, steps);
    const dariPr: (AktivitasItem & { fase?: string; sumber_label?: string })[] = [];
    const ids = [...new Set((requestIds ?? []).map((x) => String(x ?? '').trim()).filter(Boolean))];
    for (const requestId of ids) {
        const label = requestLabels.get(requestId) || 'PR';
        const acts = await loadRequestAktivitas(knex, tenantId, requestId);
        for (const a of acts) {
            dariPr.push({
                ...a,
                fase: 'pr',
                sumber_label: label,
                judul: `${label}: ${a.judul}`,
            });
        }
    }
    return mergeAktivitas(dariPr, paket, 50) as (AktivitasItem & { fase?: string; sumber_label?: string })[];
}

/** Aktivitas turunan untuk riwayat lintas fase (PR → paket → tahap berjalan). */
export type JourneyAktivitas = AktivitasItem & { fase?: string; sumber_label?: string };

/** Status paket pasca-persetujuan yang dicatat sebagai langkah perjalanan (draft/pending/disetujui sudah dari audit + approval). */
const PAKET_STATUS_PERJALANAN: Record<string, Pick<AktivitasItem, 'judul' | 'ikon' | 'nada'>> = {
    published: { judul: 'Paket diumumkan', ikon: 'pi pi-megaphone', nada: 'success' },
    berjalan: { judul: 'Pengadaan berjalan', ikon: 'pi pi-play', nada: 'info' },
    evaluasi: { judul: 'Masuk evaluasi', ikon: 'pi pi-search', nada: 'info' },
    selesai: { judul: 'Pengadaan selesai', ikon: 'pi pi-check-circle', nada: 'success' },
    dibatalkan: { judul: 'Paket dibatalkan', ikon: 'pi pi-ban', nada: 'danger' },
    tender_ulang: { judul: 'Tender ulang', ikon: 'pi pi-refresh', nada: 'warn' },
};

/** Judul aksi audit paket yang ikut perjalanan (aksi lain — ubah data, lampiran — diabaikan agar ringkas). */
const AUDIT_PAKET_PERJALANAN: Record<string, Pick<AktivitasItem, 'judul' | 'ikon' | 'nada'>> = {
    insert: { judul: 'Paket pengadaan dibentuk', ikon: 'pi pi-box', nada: 'info' },
    submit: { judul: 'Paket diajukan untuk review', ikon: 'pi pi-send', nada: 'warn' },
    cancel: { judul: 'Paket dibatalkan', ikon: 'pi pi-ban', nada: 'danger' },
    publish_schedule: { judul: 'Pengumuman paket dijadwalkan', ikon: 'pi pi-clock', nada: 'info' },
};

/**
 * Riwayat fase paket untuk satu Purchase Request: setiap paket yang memuat alokasi PR ini —
 * dibentuk, diajukan, keputusan approver, diumumkan, hingga tahap yang sedang/ sudah berjalan.
 */
export async function loadRequestPaketAktivitas(knex: Knex, tenantId: string, requestId: string): Promise<JourneyAktivitas[]> {
    if (!(await knex.schema.hasTable('paket_item_source'))) return [];
    // Paket yang memuat alokasi dari PR ini (satu PR bisa terbagi ke beberapa paket).
    const pakets = (await knex('paket_item_source as s')
        .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
        .join('paket as p', 'p.paket_id', 'i.paket_id')
        .join('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .where({ 'l.request_id': requestId, 'p.tenant_id': tenantId })
        .distinct('p.paket_id', 'p.paket_kode')) as { paket_id: string; paket_kode: string | null }[];

    const out: JourneyAktivitas[] = [];
    const hasAudit = await knex.schema.hasTable('audit_log');
    const hasHistory = await knex.schema.hasTable('paket_status_history');
    const hasTahap = await knex.schema.hasTable('paket_tahap');

    for (const pk of pakets) {
        const paketId = String(pk.paket_id);
        const label = String(pk.paket_kode ?? '').trim() || 'Paket';
        /** Tambah satu baris perjalanan fase paket dengan label kode paket. */
        const push = (a: Omit<JourneyAktivitas, 'fase' | 'sumber_label'>) =>
            out.push({ ...a, fase: 'paket', sumber_label: label, judul: `${label}: ${a.judul}` });

        // Audit paket (entitas lama `proc_req` + `paket`): pembentukan, pengajuan, jadwal publish, batal.
        if (hasAudit) {
            const rows = (await knex('audit_log as a')
                .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
                .where({ 'a.tenant_id': tenantId, 'a.audit_log_id_entitas': paketId })
                .whereIn('a.audit_log_tipe_entitas', ['proc_req', 'paket'])
                .whereIn('a.audit_log_aksi', Object.keys(AUDIT_PAKET_PERJALANAN))
                .select('a.audit_log_aksi', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Record<string, unknown>[];
            for (const r of rows) {
                const aksi = String(r.audit_log_aksi);
                push({
                    ...AUDIT_PAKET_PERJALANAN[aksi],
                    aksi,
                    aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
                    waktu: r.audit_log_waktu,
                });
            }
        }

        // Keputusan approver paket (aktor + waktu nyata dari tugas approval).
        const approval = await loadProcReqApprovalTimeline(knex, tenantId, paketId);
        for (const a of approvalStepsToAktivitas(approval.steps)) push(a);

        // Status pasca-persetujuan (diumumkan, berjalan, selesai, dst.) dari riwayat status.
        if (hasHistory) {
            const rows = (await knex('paket_status_history as h')
                .leftJoin('fw_users as u', 'u.user_id', 'h.user_id')
                .where({ 'h.tenant_id': tenantId, 'h.paket_id': paketId })
                .whereIn('h.status_ke', Object.keys(PAKET_STATUS_PERJALANAN))
                .select('h.status_ke', 'h.created_at', 'u.nama as aktor_nama')) as Record<string, unknown>[];
            for (const r of rows) {
                const ke = String(r.status_ke);
                push({
                    ...PAKET_STATUS_PERJALANAN[ke],
                    aksi: ke,
                    aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
                    waktu: r.created_at,
                });
            }
        }

        // Tahap pengadaan: sedang berjalan atau sudah ditutup (tahap menunggu tidak dicatat).
        if (hasTahap) {
            const rows = (await knex('paket_tahap as t')
                .leftJoin('md_tahap as mt', 'mt.tahap_id', 't.tahap_id')
                .where({ 't.tenant_id': tenantId, 't.paket_id': paketId })
                .whereIn('t.paket_tahap_status', ['ongoing', 'closed'])
                .orderBy('t.paket_tahap_urutan', 'asc')
                .select(
                    't.paket_tahap_status',
                    't.paket_tahap_dibuka_pada',
                    't.paket_tahap_ditutup_pada',
                    't.paket_tahap_mulai',
                    'mt.tahap_nama',
                )) as Record<string, unknown>[];
            for (const r of rows) {
                const nama = String(r.tahap_nama ?? 'Tahap');
                const tutup = String(r.paket_tahap_status) === 'closed';
                const waktu = tutup ? r.paket_tahap_ditutup_pada : (r.paket_tahap_dibuka_pada ?? r.paket_tahap_mulai);
                if (!waktu) continue;
                push({
                    judul: tutup ? `Tahap ${nama} selesai` : `Tahap ${nama} sedang berjalan`,
                    ikon: tutup ? 'pi pi-check' : 'pi pi-spinner',
                    nada: tutup ? 'success' : 'info',
                    aksi: tutup ? 'tahap_closed' : 'tahap_ongoing',
                    aktor_nama: null,
                    waktu,
                });
            }
        }
    }
    return out;
}
