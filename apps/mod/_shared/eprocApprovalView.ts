import type { Knex } from 'knex';
import { workflowKeyForTipeDokumen } from './eprocApproval.js';
import { STR_TABLE } from './eprocStruktur.js';
import { mapInstanceStatusOut } from './eprocWorkflowEngine.js';
import { WF_TABLE } from './eprocWorkflowTypes.js';

/** Status tugas yang sudah diputuskan approver (label UI lama). */
const TUGAS_DIPUTUKAN = ['disetujui', 'ditolak', 'dikembalikan', 'COMPLETED'] as const;

/** Satu baris timeline approval untuk halaman detail dokumen. */
export type ApprovalStep = {
    approval_tugas_id: string;
    urutan: number;
    approver_user_id: string;
    approver_nama: string | null;
    /** Jabatan penempatan utama approver (user_jabatan). */
    approver_jabatan_nama: string | null;
    status: string;
    catatan: string | null;
    langkah: string | null;
    diputuskan_pada: string | Date | null;
};

/** Label langkah awal: konseptor (PR) atau pengusul. */
function labelKonseptor(tipeDokumen: string): string {
    return tipeDokumen === 'request' ? 'Konseptor' : 'Pengusul';
}

/** Langkah sintetis user yang mengajukan (bukan task WME). */
export function buildKonseptorApprovalStep(params: {
    instanceId: string;
    userId: string;
    nama: string | null;
    at: string | Date | null;
    tipeDokumen: string;
}): ApprovalStep {
    const userId = String(params.userId ?? '').trim();
    return {
        approval_tugas_id: `konseptor:${params.instanceId}`,
        urutan: 0,
        approver_user_id: userId,
        approver_nama: params.nama,
        approver_jabatan_nama: null,
        status: 'diajukan',
        catatan: null,
        langkah: labelKonseptor(params.tipeDokumen),
        diputuskan_pada: params.at,
    };
}

/** Sisipkan konseptor di depan langkah persetujuan. */
export function prependKonseptorStep(
    steps: ApprovalStep[],
    konseptor: ApprovalStep | null,
): ApprovalStep[] {
    if (!konseptor || !String(konseptor.approver_user_id ?? '').trim()) {
        return steps;
    }
    return [konseptor, ...steps];
}

/** Timeline approval dokumen: instance terbaru + langkah berurutan. */
export type ApprovalTimeline = {
    approval_instance_id: string | null;
    status: string | null;
    alur_nama: string | null;
    steps: ApprovalStep[];
};

/** Nama jabatan utama per user (penempatan aktif, prioritas is_primary). */
async function resolvePrimaryJabatanNames(
    knex: Knex,
    instansiId: string,
    userIds: string[],
): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const ids = [...new Set(userIds.map((id) => String(id).trim()).filter(Boolean))];
    if (!ids.length || !(await knex.schema.hasTable(STR_TABLE.userJabatan))) {
        return out;
    }
    const q = knex(`${STR_TABLE.userJabatan} as uj`).whereIn('uj.user_id', ids).where('uj.active', 1);
    if (await knex.schema.hasColumn(STR_TABLE.userJabatan, 'instansi_id')) {
        q.where('uj.instansi_id', instansiId);
    }
    const rows = (await q
        .orderBy('uj.is_primary', 'desc')
        .orderBy('uj.user_jabatan_id', 'desc')
        .select('uj.user_id', 'uj.jabatan_nama')) as { user_id?: unknown; jabatan_nama?: unknown }[];
    for (const r of rows) {
        const uid = String(r.user_id ?? '').trim();
        const nama = String(r.jabatan_nama ?? '').trim();
        if (uid && nama && !out.has(uid)) {
            out.set(uid, nama);
        }
    }
    return out;
}

/** Map status task WME → label UI. */
function mapTaskStatusUi(status: string): string {
    switch (status) {
        case 'OPEN':
        case 'CLAIMED':
            return 'menunggu';
        case 'PENDING':
            return 'tertunda';
        case 'COMPLETED':
            return 'disetujui';
        case 'SKIPPED':
            return 'dilewati';
        case 'PAUSED':
            return 'paused';
        case 'CANCELLED':
            return 'dibatalkan';
        default:
            return status.toLowerCase();
    }
}

/** Timeline approval dari workflow_instances / workflow_tasks. */
export async function loadApprovalTimeline(
    knex: Knex,
    tenantId: string,
    tipeDokumen: string,
    dokumenId: string,
): Promise<ApprovalTimeline> {
    const empty: ApprovalTimeline = { approval_instance_id: null, status: null, alur_nama: null, steps: [] };
    if (!(await knex.schema.hasTable(WF_TABLE.instances))) {
        return empty;
    }
    const workflowKey = workflowKeyForTipeDokumen(tipeDokumen);
    const instance = (await knex(WF_TABLE.instances)
        .where({ instansi_id: tenantId, workflow_key: workflowKey, entity_id: dokumenId })
        .orderBy('started_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
    if (!instance) {
        return empty;
    }

    const def = (await knex(WF_TABLE.definitions).where({ id: instance.definition_id }).first()) as
        | { name?: string }
        | undefined;

    const rows = (await knex(`${WF_TABLE.tasks} as t`)
        .leftJoin('fw_users as u', 'u.user_id', 't.assigned_user_id')
        .leftJoin(`${WF_TABLE.instanceNodes} as n`, 'n.id', 't.instance_node_id')
        .where({ 't.instansi_id': tenantId, 't.instance_id': instance.id })
        .orderBy('t.urutan', 'asc')
        .select(
            't.id as task_id',
            't.urutan',
            't.assigned_user_id',
            't.status',
            't.comment',
            't.completed_at',
            't.updated_at',
            'u.nama as approver_nama',
            'n.label as langkah',
        )) as Record<string, unknown>[];

    const startedBy = String(instance.started_by ?? '').trim();
    const konseptorUser = startedBy
        ? ((await knex('fw_users').where({ user_id: startedBy }).first('nama')) as { nama?: unknown } | undefined)
        : undefined;
    const konseptor = startedBy
        ? buildKonseptorApprovalStep({
              instanceId: String(instance.id),
              userId: startedBy,
              nama: konseptorUser?.nama != null ? String(konseptorUser.nama) : null,
              at: (instance.started_at as string | Date | null) ?? null,
              tipeDokumen,
          })
        : null;

    const steps = prependKonseptorStep(
        rows.map((r) => {
            const status = mapTaskStatusUi(String(r.status ?? ''));
            const decided =
                String(r.status) === 'COMPLETED' || (TUGAS_DIPUTUKAN as readonly string[]).includes(status);
            return {
                approval_tugas_id: String(r.task_id),
                urutan: Number(r.urutan),
                approver_user_id: String(r.assigned_user_id ?? ''),
                approver_nama: r.approver_nama ? String(r.approver_nama) : null,
                approver_jabatan_nama: null,
                status,
                catatan: r.comment ? String(r.comment) : null,
                langkah: r.langkah ? String(r.langkah) : null,
                diputuskan_pada: decided
                    ? ((r.completed_at as string | Date | null) ??
                      (r.updated_at as string | Date | null) ??
                      null)
                    : null,
            };
        }),
        konseptor,
    );
    const jabatanByUser = await resolvePrimaryJabatanNames(
        knex,
        tenantId,
        steps.map((s) => s.approver_user_id),
    );
    for (const step of steps) {
        step.approver_jabatan_nama = jabatanByUser.get(step.approver_user_id) ?? null;
    }

    return {
        approval_instance_id: String(instance.id),
        status: mapInstanceStatusOut(String(instance.status), instance.outcome as string | null),
        alur_nama: def?.name ? String(def.name) : null,
        steps,
    };
}

/** Satu aktivitas untuk daftar "Aktivitas Terakhir". */
export type AktivitasItem = {
    judul: string;
    ikon: string;
    nada: 'info' | 'success' | 'danger' | 'warn';
    aksi: string;
    aktor_nama: string | null;
    waktu: unknown;
};

/** Judul aktivitas paket/request dari aksi audit. */
export function describeRequestAktivitas(
    aksi: unknown,
    entity: unknown,
): Pick<AktivitasItem, 'judul' | 'ikon' | 'nada'> {
    const a = String(aksi ?? '').trim();
    const e = String(entity ?? '').trim();
    if (e === 'request_dokumen') {
        return a === 'delete'
            ? { judul: 'Lampiran dihapus', ikon: 'pi pi-trash', nada: 'danger' }
            : { judul: 'Lampiran ditambahkan', ikon: 'pi pi-paperclip', nada: 'info' };
    }
    if (a === 'insert') return { judul: 'Request dibuat', ikon: 'pi pi-plus', nada: 'info' };
    if (a === 'update') return { judul: 'Data request diperbarui', ikon: 'pi pi-pencil', nada: 'info' };
    if (a === 'submit') return { judul: 'Diajukan untuk persetujuan', ikon: 'pi pi-send', nada: 'warn' };
    return { judul: 'Aktivitas request', ikon: 'pi pi-circle', nada: 'info' };
}

/** Aktivitas request dari audit_log. */
export async function loadRequestAktivitas(
    knex: Knex,
    tenantId: string,
    requestId: string,
): Promise<AktivitasItem[]> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return [];
    }
    const rows = (await knex('audit_log as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
        .where('a.instansi_id', tenantId)
        .andWhere((b) => {
            void b
                .where({ 'a.audit_log_tipe_entitas': 'request', 'a.audit_log_id_entitas': requestId })
                .orWhere((c) => {
                    void c
                        .where('a.audit_log_tipe_entitas', 'request_dokumen')
                        .andWhereRaw(
                            "(a.audit_log_sesudah->>'request_id' = ? OR a.audit_log_sebelum->>'request_id' = ?)",
                            [requestId, requestId],
                        );
                });
        })
        .orderBy('a.audit_log_waktu', 'desc')
        .limit(10)
        .select('a.audit_log_tipe_entitas', 'a.audit_log_aksi', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Record<
        string,
        unknown
    >[];
    return rows.map((r) => ({
        ...describeRequestAktivitas(r.audit_log_aksi, r.audit_log_tipe_entitas),
        aksi: String(r.audit_log_aksi ?? ''),
        aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
        waktu: r.audit_log_waktu,
    }));
}

/** Keputusan approver pada timeline → aktivitas. */
export function approvalStepsToAktivitas(steps: ApprovalStep[]): AktivitasItem[] {
    const out: AktivitasItem[] = [];
    for (const s of steps) {
        if (!s.diputuskan_pada) continue;
        const nama = s.langkah || `Langkah ${s.urutan}`;
        if (s.status === 'disetujui') {
            out.push({
                judul: `${nama} disetujui`,
                ikon: 'pi pi-check-circle',
                nada: 'success',
                aksi: 'approval_approve',
                aktor_nama: s.approver_nama,
                waktu: s.diputuskan_pada,
            });
        } else if (s.status === 'ditolak') {
            out.push({
                judul: `${nama} ditolak`,
                ikon: 'pi pi-times-circle',
                nada: 'danger',
                aksi: 'approval_reject',
                aktor_nama: s.approver_nama,
                waktu: s.diputuskan_pada,
            });
        } else if (s.status === 'dikembalikan') {
            out.push({
                judul: `${nama} dikembalikan untuk revisi`,
                ikon: 'pi pi-exclamation-circle',
                nada: 'danger',
                aksi: 'approval_kembali',
                aktor_nama: s.approver_nama,
                waktu: s.diputuskan_pada,
            });
        }
    }
    return out;
}

/** Gabung dua daftar aktivitas, urut waktu terbaru dahulu. */
export function mergeAktivitas(a: AktivitasItem[], b: AktivitasItem[], limit = 10): AktivitasItem[] {
    const ms = (x: unknown) => {
        const t = x instanceof Date ? x.getTime() : Date.parse(String(x ?? ''));
        return Number.isFinite(t) ? t : 0;
    };
    return [...a, ...b].sort((x, y) => ms(y.waktu) - ms(x.waktu)).slice(0, limit);
}
