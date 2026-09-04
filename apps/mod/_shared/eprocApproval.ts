import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';

/** Keputusan approver pada satu tugas approval. */
export type ApprovalKeputusan = 'approve' | 'reject' | 'kembali';

/** Baris tugas approval untuk daftar pending user. */
export type ApprovalTugas = {
    approval_tugas_id: string;
    tenant_id: string;
    approval_instance_id: string;
    approval_tugas_urutan: number;
    approval_tugas_user_id: string;
    approval_tugas_status: string;
    approval_tugas_catatan: string | null;
    approval_tugas_kanal: string;
};

/** Parameter submit approval baru dari modul domain. */
export type StartApprovalParams = {
    tipeDokumen: string;
    dokumenId: string;
    snapshot: unknown;
};

/** Parameter keputusan approver pada satu tugas. */
export type DecideApprovalParams = {
    tugasId: string;
    keputusan: ApprovalKeputusan;
    catatan?: string | null;
};

type ApprovalMatrixRow = {
    approval_matrix_id: string;
    tenant_id: string;
    approval_matrix_tipe_dokumen: string;
};

type ApprovalLevelRow = {
    approval_level_id: string;
    tenant_id: string;
    approval_matrix_id: string;
    approval_level_urutan: number;
    approval_level_tipe: string;
    approval_level_referensi: string;
};

type ApprovalInstanceRow = {
    approval_instance_id: string;
    tenant_id: string;
    approval_instance_tipe_dokumen: string;
    approval_instance_dokumen_id: string;
    approval_instance_snapshot: unknown;
    approval_instance_status: string;
};

type ApprovalTugasRow = ApprovalTugas;

/** Map keputusan UI ke status domain approval_tugas / instance. */
function mapKeputusanToStatus(keputusan: ApprovalKeputusan): string {
    if (keputusan === 'approve') {
        return 'disetujui';
    }
    if (keputusan === 'reject') {
        return 'ditolak';
    }
    return 'dikembalikan';
}

/** Status tugas yang menunggu giliran approver aktif. */
const TUGAS_STATUS_AKTIF = 'menunggu';

/** Status tugas level berikutnya yang belum giliran. */
const TUGAS_STATUS_TERTUNDA = 'tertunda';

/** Cek apakah user login boleh memutuskan tugas (pemilik atau delegasi aktif). */
async function canActOnTugas(
    knex: Knex,
    tenantId: string,
    tugasOwnerId: string,
    actorUserId: string,
): Promise<boolean> {
    if (actorUserId === tugasOwnerId) {
        return true;
    }

    const now = new Date();
    const delegasi = (await knex('approval_delegasi')
        .where({
            tenant_id: tenantId,
            user_id_pendelegasi: tugasOwnerId,
            user_id_delegasi: actorUserId,
        })
        .where('approval_delegasi_mulai', '<=', now)
        .where('approval_delegasi_selesai', '>=', now)
        .first()) as { approval_delegasi_id?: string } | undefined;

    return delegasi !== undefined;
}

/** Resolve user approver dari definisi level matrix (jabatan/alur, bukan hardcode nama). */
async function resolveLevelUserId(knex: Knex, level: ApprovalLevelRow): Promise<string> {
    const tipe = String(level.approval_level_tipe ?? '').trim().toLowerCase();
    const referensi = String(level.approval_level_referensi ?? '').trim();
    if (referensi === '') {
        throw new Error('ERR_VALIDATE_422: referensi level approval tidak valid');
    }

    if (tipe === 'user') {
        return referensi;
    }

    const groupRow = (await knex('fw_group_has_users')
        .where({ group_id: referensi })
        .orderBy('user_id', 'asc')
        .first()) as { user_id?: string } | undefined;

    const userId = String(groupRow?.user_id ?? '').trim();
    if (userId === '') {
        throw new Error('ERR_VALIDATE_422: approver level approval tidak ditemukan');
    }
    return userId;
}

/** Mulai instance approval — snapshot matrix + tugas per level terurut. */
export async function startApproval(
    knex: Knex,
    ctx: EprocCtx,
    params: StartApprovalParams,
): Promise<{ approval_instance_id: string }> {
    const tenantId = resolveTenantId(ctx);
    const tipeDokumen = String(params.tipeDokumen ?? '').trim();
    if (tipeDokumen === '') {
        throw new Error('ERR_VALIDATE_422: tipe dokumen wajib');
    }
    const dokumenId = String(params.dokumenId ?? '').trim();
    if (dokumenId === '') {
        throw new Error('ERR_VALIDATE_422: dokumen_id wajib');
    }

    const matrix = (await knex('approval_matrix')
        .where({
            tenant_id: tenantId,
            approval_matrix_tipe_dokumen: tipeDokumen,
        })
        .first()) as ApprovalMatrixRow | undefined;

    if (matrix === undefined) {
        throw new Error('ERR_VALIDATE_422: matrix approval tidak ditemukan');
    }

    const levels = (await knex('approval_level')
        .where({
            tenant_id: tenantId,
            approval_matrix_id: matrix.approval_matrix_id,
        })
        .orderBy('approval_level_urutan', 'asc')) as ApprovalLevelRow[];

    if (levels.length === 0) {
        throw new Error('ERR_VALIDATE_422: level approval tidak ditemukan');
    }

    const approvalInstanceId = randomUUID();
    const now = new Date();

    await knex('approval_instance').insert({
        approval_instance_id: approvalInstanceId,
        tenant_id: tenantId,
        approval_instance_tipe_dokumen: tipeDokumen,
        approval_instance_dokumen_id: dokumenId,
        approval_instance_snapshot: params.snapshot ?? {},
        approval_instance_status: 'menunggu',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    });

    for (let i = 0; i < levels.length; i++) {
        const level = levels[i]!;
        const assigneeUserId = await resolveLevelUserId(knex, level);
        const tugasStatus = i === 0 ? TUGAS_STATUS_AKTIF : TUGAS_STATUS_TERTUNDA;
        await knex('approval_tugas').insert({
            approval_tugas_id: randomUUID(),
            tenant_id: tenantId,
            approval_instance_id: approvalInstanceId,
            approval_tugas_urutan: level.approval_level_urutan,
            approval_tugas_user_id: assigneeUserId,
            approval_tugas_status: tugasStatus,
            approval_tugas_catatan: null,
            approval_tugas_kanal: 'in_app',
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    }

    return { approval_instance_id: approvalInstanceId };
}

/** Terapkan keputusan approver — tolak double-approval; tutup instance bila final. */
export async function decideApproval(
    knex: Knex,
    ctx: EprocCtx,
    params: DecideApprovalParams,
): Promise<void> {
    const tenantId = resolveTenantId(ctx);
    const tugasId = String(params.tugasId ?? '').trim();
    if (tugasId === '') {
        throw new Error('ERR_VALIDATE_422: tugas_id wajib');
    }

    const tugas = (await knex('approval_tugas')
        .where({
            approval_tugas_id: tugasId,
            tenant_id: tenantId,
        })
        .first()) as ApprovalTugasRow | undefined;

    if (tugas === undefined) {
        throw new Error('ERR_VALIDATE_422: tugas approval tidak ditemukan');
    }
    if (tugas.approval_tugas_status !== TUGAS_STATUS_AKTIF) {
        throw new Error('ERR_VALIDATE_422: tugas approval sudah diputuskan');
    }

    const priorBelumSelesai = (await knex('approval_tugas')
        .where({
            approval_instance_id: tugas.approval_instance_id,
            tenant_id: tenantId,
        })
        .where('approval_tugas_urutan', '<', tugas.approval_tugas_urutan)
        .whereNot('approval_tugas_status', 'disetujui')
        .first()) as ApprovalTugasRow | undefined;

    if (priorBelumSelesai !== undefined) {
        throw new Error('ERR_VALIDATE_422: level approval sebelumnya belum selesai');
    }

    const bolehMemutuskan = await canActOnTugas(
        knex,
        tenantId,
        tugas.approval_tugas_user_id,
        ctx.userId,
    );
    if (!bolehMemutuskan) {
        throw new Error('ERR_VALIDATE_422: tugas approval bukan milik user');
    }

    const statusBaru = mapKeputusanToStatus(params.keputusan);
    const now = new Date();

    await knex('approval_tugas')
        .where({ approval_tugas_id: tugasId })
        .update({
            approval_tugas_status: statusBaru,
            approval_tugas_catatan: params.catatan ?? null,
            updated_by: ctx.userId,
            updated_at: now,
        });

    const instance = (await knex('approval_instance')
        .where({
            approval_instance_id: tugas.approval_instance_id,
            tenant_id: tenantId,
        })
        .first()) as ApprovalInstanceRow | undefined;

    if (instance === undefined) {
        throw new Error('ERR_VALIDATE_422: instance approval tidak ditemukan');
    }

    if (params.keputusan === 'reject') {
        await knex('approval_instance')
            .where({ approval_instance_id: instance.approval_instance_id })
            .update({
                approval_instance_status: 'ditolak',
                updated_by: ctx.userId,
                updated_at: now,
            });
        return;
    }

    if (params.keputusan === 'kembali') {
        await knex('approval_instance')
            .where({ approval_instance_id: instance.approval_instance_id })
            .update({
                approval_instance_status: 'dikembalikan',
                updated_by: ctx.userId,
                updated_at: now,
            });
        return;
    }

    const nextTugas = (await knex('approval_tugas')
        .where({
            approval_instance_id: instance.approval_instance_id,
            tenant_id: tenantId,
            approval_tugas_status: TUGAS_STATUS_TERTUNDA,
        })
        .orderBy('approval_tugas_urutan', 'asc')
        .first()) as ApprovalTugasRow | undefined;

    if (nextTugas !== undefined) {
        await knex('approval_tugas')
            .where({ approval_tugas_id: nextTugas.approval_tugas_id })
            .update({
                approval_tugas_status: TUGAS_STATUS_AKTIF,
                updated_by: ctx.userId,
                updated_at: now,
            });
        return;
    }

    await knex('approval_instance')
        .where({ approval_instance_id: instance.approval_instance_id })
        .update({
            approval_instance_status: 'disetujui',
            updated_by: ctx.userId,
            updated_at: now,
        });
}

/** Daftar tugas approval in-app yang masih menunggu keputusan user login. */
export async function listPendingForUser(knex: Knex, ctx: EprocCtx): Promise<ApprovalTugas[]> {
    const tenantId = resolveTenantId(ctx);
    const rows = (await knex('approval_tugas')
        .where({
            tenant_id: tenantId,
            approval_tugas_user_id: ctx.userId,
            approval_tugas_status: 'menunggu',
        })
        .orderBy('approval_tugas_urutan', 'asc')) as ApprovalTugasRow[];

    return rows.map((row) => ({
        approval_tugas_id: String(row.approval_tugas_id),
        tenant_id: String(row.tenant_id),
        approval_instance_id: String(row.approval_instance_id),
        approval_tugas_urutan: Number(row.approval_tugas_urutan),
        approval_tugas_user_id: String(row.approval_tugas_user_id),
        approval_tugas_status: String(row.approval_tugas_status),
        approval_tugas_catatan:
            row.approval_tugas_catatan === null || row.approval_tugas_catatan === undefined
                ? null
                : String(row.approval_tugas_catatan),
        approval_tugas_kanal: String(row.approval_tugas_kanal),
    }));
}

/** Stub tautan publik + OTP — aktif di Fase 2. */
export async function createPublicLink(): Promise<never> {
    throw new Error('ERR_VALIDATE_422: belum aktif');
}
