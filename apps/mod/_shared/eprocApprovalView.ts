import type { Knex } from 'knex';

/** Status tugas yang sudah diputuskan approver. */
const TUGAS_DIPUTUKAN = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Satu baris timeline approval untuk halaman detail dokumen. */
export type ApprovalStep = {
    approval_tugas_id: string;
    urutan: number;
    approver_user_id: string;
    approver_nama: string | null;
    status: string;
    catatan: string | null;
    langkah: string | null;
    diputuskan_pada: string | Date | null;
};

/** Timeline approval dokumen: instance terbaru + langkah berurutan. */
export type ApprovalTimeline = {
    approval_instance_id: string | null;
    status: string | null;
    alur_nama: string | null;
    steps: ApprovalStep[];
};

/** Timeline approval (langkah + approver + catatan) untuk dokumen bertipe `tipeDokumen`. */
export async function loadApprovalTimeline(
    knex: Knex,
    tenantId: string,
    tipeDokumen: string,
    dokumenId: string,
): Promise<ApprovalTimeline> {
    const empty: ApprovalTimeline = { approval_instance_id: null, status: null, alur_nama: null, steps: [] };
    if (!(await knex.schema.hasTable('approval_instance'))) {
        return empty;
    }
    const instance = (await knex('approval_instance')
        .where({
            tenant_id: tenantId,
            approval_instance_tipe_dokumen: tipeDokumen,
            approval_instance_dokumen_id: dokumenId,
        })
        .orderBy('created_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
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
                diputuskan_pada: (TUGAS_DIPUTUKAN as readonly string[]).includes(status)
                    ? ((r.updated_at as string | Date | null) ?? null)
                    : null,
            };
        }),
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

/** Judul aktivitas paket/request dari aksi audit (request: insert/update/submit/lampiran). */
export function describeRequestAktivitas(aksi: unknown, entity: unknown): Pick<AktivitasItem, 'judul' | 'ikon' | 'nada'> {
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

/** Aktivitas request dari audit_log (entity request + lampiran milik request), 10 terbaru. */
export async function loadRequestAktivitas(knex: Knex, tenantId: string, requestId: string): Promise<AktivitasItem[]> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return [];
    }
    const rows = (await knex('audit_log as a')
        .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
        .where('a.tenant_id', tenantId)
        .andWhere((b) => {
            void b
                .where({ 'a.audit_log_tipe_entitas': 'request', 'a.audit_log_id_entitas': requestId })
                .orWhere((c) => {
                    // Lampiran dicatat dengan id lampiran; payload sesudah/sebelum memuat request_id.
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
        .select(
            'a.audit_log_tipe_entitas',
            'a.audit_log_aksi',
            'a.audit_log_waktu',
            'u.nama as aktor_nama',
        )) as Record<string, unknown>[];
    return rows.map((r) => ({
        ...describeRequestAktivitas(r.audit_log_aksi, r.audit_log_tipe_entitas),
        aksi: String(r.audit_log_aksi ?? ''),
        aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null,
        waktu: r.audit_log_waktu,
    }));
}

/** Keputusan approver pada timeline → aktivitas (aktor dan waktu nyata dari tugas). */
export function approvalStepsToAktivitas(steps: ApprovalStep[]): AktivitasItem[] {
    const out: AktivitasItem[] = [];
    for (const s of steps) {
        if (!s.diputuskan_pada) continue;
        const nama = s.langkah || `Langkah ${s.urutan}`;
        if (s.status === 'disetujui') {
            out.push({ judul: `${nama} disetujui`, ikon: 'pi pi-check-circle', nada: 'success', aksi: 'approval_approve', aktor_nama: s.approver_nama, waktu: s.diputuskan_pada });
        } else if (s.status === 'ditolak') {
            out.push({ judul: `${nama} ditolak`, ikon: 'pi pi-times-circle', nada: 'danger', aksi: 'approval_reject', aktor_nama: s.approver_nama, waktu: s.diputuskan_pada });
        } else if (s.status === 'dikembalikan') {
            out.push({ judul: `${nama} dikembalikan untuk revisi`, ikon: 'pi pi-exclamation-circle', nada: 'danger', aksi: 'approval_kembali', aktor_nama: s.approver_nama, waktu: s.diputuskan_pada });
        }
    }
    return out;
}

/** Gabung dua daftar aktivitas, urut waktu terbaru dahulu, batasi `limit`. */
export function mergeAktivitas(a: AktivitasItem[], b: AktivitasItem[], limit = 10): AktivitasItem[] {
    const ms = (x: unknown) => {
        const t = x instanceof Date ? x.getTime() : Date.parse(String(x ?? ''));
        return Number.isFinite(t) ? t : 0;
    };
    return [...a, ...b].sort((x, y) => ms(y.waktu) - ms(x.waktu)).slice(0, limit);
}
