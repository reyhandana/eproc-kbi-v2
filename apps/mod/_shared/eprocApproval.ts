import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Knex } from 'knex';
import { knexAlurStore, resolveAlurForApproval, type AlurApprovalPlan } from './eprocAlurResolver.js';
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
    /** Nilai dokumen (mis. HPS) untuk memilih alur master menurut rentang nilai; kosong = alur tanpa rentang. */
    nilai?: number | null;
};

/** Parameter keputusan approver pada satu tugas. */
export type DecideApprovalParams = {
    tugasId: string;
    keputusan: ApprovalKeputusan;
    catatan?: string | null;
};

/** Parameter pembuatan tautan publik + OTP sekali pakai. */
export type CreatePublicLinkParams = {
    approvalTugasId: string;
    ttlMinutes?: number;
    otpLength?: number;
};

/** Hasil createPublicLink — OTP hanya dikembalikan sekali (kirim email/notifikasi). */
export type CreatePublicLinkResult = {
    token: string;
    otp: string;
    expires_at: string;
    public_path: string;
};

/** Parameter keputusan approver lewat tautan publik + OTP. */
export type VerifyPublicOtpParams = {
    token: string;
    otp: string;
    decision: ApprovalKeputusan;
    catatan?: string | null;
    actorLabel?: string | null;
};

/** Info non-sensitif tautan publik (preview GET). */
export type PublicApprovalInfo = {
    token: string;
    expires_at: string;
    approval_tugas_urutan: number;
    approval_instance_tipe_dokumen: string;
    approval_instance_status: string;
    kanal: string;
};

/** Opsi internal decideApproval — jalur OTP publik lewati cek kepemilikan in-app. */
type DecideApprovalOptions = {
    bypassOwnership?: boolean;
    actorUserId?: string;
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

type ApprovalTautanPublikRow = {
    approval_tautan_publik_id: string;
    tenant_id: string;
    approval_tugas_id: string;
    approval_tautan_token: string;
    approval_tautan_otp_hash: string;
    approval_tautan_kadaluarsa_pada: Date | string;
};

/** Prefix path SPA/API publik untuk tautan approval eksternal. */
const PUBLIC_APPROVAL_PATH_PREFIX = '/public/approval/';

/** TTL default tautan OTP (menit). */
const DEFAULT_PUBLIC_LINK_TTL_MINUTES = 60;

/** Panjang default OTP numerik. */
const DEFAULT_OTP_LENGTH = 6;

/** Nilai keputusan yang diizinkan pada runtime. */
const VALID_KEPUTUSAN: readonly ApprovalKeputusan[] = ['approve', 'reject', 'kembali'];

/** Status instance yang dianggap selesai (terminal). */
const INSTANCE_STATUS_TERMINAL = ['disetujui', 'ditolak', 'dikembalikan'] as const;

/** Status tugas yang dilewati saat instance ditutup non-approve. */
const TUGAS_STATUS_DILEWATI = 'dilewati';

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

/** Validasi keputusan approver — hanya approve|reject|kembali. */
function assertValidKeputusan(keputusan: unknown): asserts keputusan is ApprovalKeputusan {
    const value = String(keputusan ?? '').trim();
    if (!VALID_KEPUTUSAN.includes(value as ApprovalKeputusan)) {
        throw new Error('ERR_VALIDATE_422: keputusan approval tidak valid');
    }
}

/** Jalankan callback dalam transaksi — pakai trx pemanggil bila sudah ada. */
async function withTransaction<T>(knex: Knex, fn: (trx: Knex) => Promise<T>): Promise<T> {
    if (knex.isTransaction) {
        return fn(knex);
    }
    return knex.transaction((trx) => fn(trx));
}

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

    if (tipe === 'jabatan') {
        const pejabat = (await knex('user_jabatan')
            .where({ jabatan_id: referensi, active: 1 })
            .orderBy('is_primary', 'desc')
            .orderBy('user_id', 'asc')
            .first()) as { user_id?: string } | undefined;
        const jabatanUserId = String(pejabat?.user_id ?? '').trim();
        if (jabatanUserId === '') {
            throw new Error('ERR_VALIDATE_422: approver level approval tidak ditemukan');
        }
        return jabatanUserId;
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

/** Tandai sisa tugas tertunda/menunggu sebagai dilewati saat instance ditutup non-approve. */
async function skipRemainingTugas(
    knex: Knex,
    tenantId: string,
    instanceId: string,
    userId: string,
    now: Date,
): Promise<void> {
    await knex('approval_tugas')
        .where({
            approval_instance_id: instanceId,
            tenant_id: tenantId,
        })
        .whereIn('approval_tugas_status', [TUGAS_STATUS_AKTIF, TUGAS_STATUS_TERTUNDA])
        .update({
            approval_tugas_status: TUGAS_STATUS_DILEWATI,
            updated_by: userId,
            updated_at: now,
        });
}

/** Cache ada-tidaknya kolom tautan alur (skrip 119 mungkin belum dijalankan). */
let alurLinkColumnsCache: boolean | null = null;

/** Buat instance + tugas dari rencana alur master; kolom tautan diisi bila skrip 119 sudah ada. */
async function createInstanceFromAlur(
    knex: Knex,
    ctx: EprocCtx,
    tenantId: string,
    params: StartApprovalParams,
    plan: AlurApprovalPlan,
): Promise<{ approval_instance_id: string }> {
    if (alurLinkColumnsCache === null) {
        alurLinkColumnsCache = await knex.schema.hasColumn('approval_instance', 'approval_instance_alur_id');
    }
    const linkCols = alurLinkColumnsCache;
    const approvalInstanceId = randomUUID();
    const now = new Date();

    // Ringkasan alur ikut snapshot agar riwayat tetap terbaca walau alur diedit/dihapus.
    const base = params.snapshot ?? {};
    const snapshot =
        typeof base === 'object' && base !== null && !Array.isArray(base)
            ? { ...(base as Record<string, unknown>), _alur: plan.snapshot }
            : { value: base, _alur: plan.snapshot };

    await knex('approval_instance').insert({
        approval_instance_id: approvalInstanceId,
        tenant_id: tenantId,
        approval_instance_tipe_dokumen: String(params.tipeDokumen).trim(),
        approval_instance_dokumen_id: String(params.dokumenId).trim(),
        approval_instance_snapshot: snapshot,
        approval_instance_status: 'menunggu',
        ...(linkCols ? { approval_instance_alur_id: plan.alur.alur_id } : {}),
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    });

    for (const t of plan.tugas) {
        await knex('approval_tugas').insert({
            approval_tugas_id: randomUUID(),
            tenant_id: tenantId,
            approval_instance_id: approvalInstanceId,
            approval_tugas_urutan: t.urutan,
            approval_tugas_user_id: t.userId,
            approval_tugas_status: t.urutan === 1 ? TUGAS_STATUS_AKTIF : TUGAS_STATUS_TERTUNDA,
            approval_tugas_catatan: null,
            approval_tugas_kanal: 'in_app',
            ...(linkCols ? { approval_tugas_alur_level_id: t.alurLevelId } : {}),
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    }
    return { approval_instance_id: approvalInstanceId };
}

/** Isi startApproval — dijalankan dalam transaksi (trx pemanggil atau baru). */
async function startApprovalInTrx(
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

    const activeInstance = (await knex('approval_instance')
        .where({
            tenant_id: tenantId,
            approval_instance_tipe_dokumen: tipeDokumen,
            approval_instance_dokumen_id: dokumenId,
        })
        .whereNotIn('approval_instance_status', [...INSTANCE_STATUS_TERMINAL])
        .first()) as ApprovalInstanceRow | undefined;

    if (activeInstance !== undefined) {
        throw new Error('ERR_VALIDATE_422: instance approval aktif sudah ada');
    }

    // Alur master (md_alur) jadi sumber utama; tanpa alur yang cocok → approval_matrix lama (fallback).
    const alurPlan = await resolveAlurForApproval(knexAlurStore(knex, tenantId), ctx.userId, {
        tipeDokumen,
        nilai: params.nilai ?? null,
    });
    if (alurPlan !== null) {
        return createInstanceFromAlur(knex, ctx, tenantId, params, alurPlan);
    }

    const matrix = (await knex('approval_matrix')
        .where({
            tenant_id: tenantId,
            approval_matrix_tipe_dokumen: tipeDokumen,
        })
        .orderBy('approval_matrix_id', 'asc')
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

/** Mulai instance approval — snapshot dokumen + tugas per level terurut (dalam transaksi). */
export async function startApproval(
    knex: Knex,
    ctx: EprocCtx,
    params: StartApprovalParams,
): Promise<{ approval_instance_id: string }> {
    return withTransaction(knex, (trx) => startApprovalInTrx(trx, ctx, params));
}

/** Hash OTP publik — SHA-256(tenant:otp:token), tidak disimpan plain di DB/log. */
function hashPublicOtp(tenantId: string, otp: string, token: string): string {
    return createHash('sha256').update(`${tenantId}:${otp}:${token}`, 'utf8').digest('hex');
}

/** Bandingkan hash OTP secara timing-safe. */
function verifyPublicOtpHash(storedHash: string, tenantId: string, otp: string, token: string): boolean {
    const computed = hashPublicOtp(tenantId, otp, token);
    const left = Buffer.from(storedHash, 'utf8');
    const right = Buffer.from(computed, 'utf8');
    if (left.length !== right.length) {
        return false;
    }
    return timingSafeEqual(left, right);
}

/** Generate OTP numerik dengan panjang tetap (leading zero diizinkan). */
function generateNumericOtp(length: number): string {
    const max = 10 ** length;
    const value = randomInt(0, max);
    return String(value).padStart(length, '0');
}

/** Gabungkan label aktor eksternal ke catatan approval bila ada. */
function mergeActorCatatan(actorLabel: string | null | undefined, catatan: string | null | undefined): string | null {
    const label = String(actorLabel ?? '').trim();
    const note = String(catatan ?? '').trim();
    if (label === '' && note === '') {
        return null;
    }
    if (label === '') {
        return note;
    }
    if (note === '') {
        return `[${label}]`;
    }
    return `[${label}] ${note}`;
}

/** Isi decideApproval — dijalankan dalam transaksi (trx pemanggil atau baru). */
async function decideApprovalInTrx(
    knex: Knex,
    ctx: EprocCtx,
    params: DecideApprovalParams,
    options?: DecideApprovalOptions,
): Promise<void> {
    const tenantId = resolveTenantId(ctx);
    const actorUserId = String(options?.actorUserId ?? ctx.userId).trim();
    const tugasId = String(params.tugasId ?? '').trim();
    if (tugasId === '') {
        throw new Error('ERR_VALIDATE_422: tugas_id wajib');
    }

    assertValidKeputusan(params.keputusan);

    const tugas = (await knex('approval_tugas')
        .where({
            approval_tugas_id: tugasId,
            tenant_id: tenantId,
        })
        .first()) as ApprovalTugasRow | undefined;

    if (tugas === undefined) {
        throw new Error('ERR_VALIDATE_422: tugas approval tidak ditemukan');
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

    if (options?.bypassOwnership !== true) {
        const bolehMemutuskan = await canActOnTugas(
            knex,
            tenantId,
            tugas.approval_tugas_user_id,
            ctx.userId,
        );
        if (!bolehMemutuskan) {
            throw new Error('ERR_VALIDATE_422: tugas approval bukan milik user');
        }
    }

    const statusBaru = mapKeputusanToStatus(params.keputusan);
    const now = new Date();

    const updatedCount = await knex('approval_tugas')
        .where({
            approval_tugas_id: tugasId,
            approval_tugas_status: TUGAS_STATUS_AKTIF,
        })
        .update({
            approval_tugas_status: statusBaru,
            approval_tugas_catatan: params.catatan ?? null,
            updated_by: actorUserId,
            updated_at: now,
        });

    if (updatedCount === 0) {
        throw new Error('ERR_VALIDATE_422: tugas approval sudah diputuskan');
    }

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
                updated_by: actorUserId,
                updated_at: now,
            });
        await skipRemainingTugas(knex, tenantId, instance.approval_instance_id, actorUserId, now);
        return;
    }

    if (params.keputusan === 'kembali') {
        await knex('approval_instance')
            .where({ approval_instance_id: instance.approval_instance_id })
            .update({
                approval_instance_status: 'dikembalikan',
                updated_by: actorUserId,
                updated_at: now,
            });
        await skipRemainingTugas(knex, tenantId, instance.approval_instance_id, actorUserId, now);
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
                updated_by: actorUserId,
                updated_at: now,
            });
        return;
    }

    await knex('approval_instance')
        .where({ approval_instance_id: instance.approval_instance_id })
        .update({
            approval_instance_status: 'disetujui',
            updated_by: actorUserId,
            updated_at: now,
        });
}

/** Terapkan keputusan approver — atomic update; tutup instance bila final (dalam transaksi). */
export async function decideApproval(
    knex: Knex,
    ctx: EprocCtx,
    params: DecideApprovalParams,
): Promise<void> {
    return withTransaction(knex, (trx) => decideApprovalInTrx(trx, ctx, params));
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

/** Isi createPublicLink — token + OTP hash + kanal public_otp. */
async function createPublicLinkInTrx(
    knex: Knex,
    ctx: EprocCtx,
    params: CreatePublicLinkParams,
): Promise<CreatePublicLinkResult> {
    const tenantId = resolveTenantId(ctx);
    const tugasId = String(params.approvalTugasId ?? '').trim();
    if (tugasId === '') {
        throw new Error('ERR_VALIDATE_422: approval_tugas_id wajib');
    }

    const ttlMinutes = Number(params.ttlMinutes ?? DEFAULT_PUBLIC_LINK_TTL_MINUTES);
    if (!Number.isFinite(ttlMinutes) || ttlMinutes < 1 || ttlMinutes > 10_080) {
        throw new Error('ERR_VALIDATE_422: masa berlaku tautan tidak valid');
    }

    const otpLength = Number(params.otpLength ?? DEFAULT_OTP_LENGTH);
    if (!Number.isInteger(otpLength) || otpLength < 4 || otpLength > 8) {
        throw new Error('ERR_VALIDATE_422: panjang OTP tidak valid');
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
        throw new Error('ERR_VALIDATE_422: tugas approval tidak menunggu keputusan');
    }

    const token = randomUUID().replace(/-/g, '');
    const otp = generateNumericOtp(otpLength);
    const otpHash = hashPublicOtp(tenantId, otp, token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);

    await knex('approval_tautan_publik')
        .where({ approval_tugas_id: tugasId, tenant_id: tenantId })
        .del();

    await knex('approval_tautan_publik').insert({
        tenant_id: tenantId,
        approval_tugas_id: tugasId,
        approval_tautan_token: token,
        approval_tautan_otp_hash: otpHash,
        approval_tautan_kadaluarsa_pada: expiresAt,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    });

    await knex('approval_tugas')
        .where({ approval_tugas_id: tugasId, tenant_id: tenantId })
        .update({
            approval_tugas_kanal: 'public_otp',
            updated_by: ctx.userId,
            updated_at: now,
        });

    return {
        token,
        otp,
        expires_at: expiresAt.toISOString(),
        public_path: `${PUBLIC_APPROVAL_PATH_PREFIX}${token}`,
    };
}

/** Buat tautan publik + OTP sekali tampil — kirim OTP lewat email/notifikasi (bukan log). */
export async function createPublicLink(
    knex: Knex,
    ctx: EprocCtx,
    params: CreatePublicLinkParams,
): Promise<CreatePublicLinkResult> {
    return withTransaction(knex, (trx) => createPublicLinkInTrx(trx, ctx, params));
}

/** Ambil baris tautan publik aktif dari token — pesan generik bila tidak valid. */
async function loadActivePublicLinkByToken(
    knex: Knex,
    token: string,
): Promise<{ link: ApprovalTautanPublikRow; tugas: ApprovalTugasRow; instance: ApprovalInstanceRow }> {
    const normalizedToken = String(token ?? '').trim();
    if (normalizedToken === '') {
        throw new Error('ERR_VALIDATE_422: tautan atau kode OTP tidak valid');
    }

    const link = (await knex('approval_tautan_publik')
        .where({ approval_tautan_token: normalizedToken })
        .first()) as ApprovalTautanPublikRow | undefined;

    if (link === undefined) {
        throw new Error('ERR_VALIDATE_422: tautan atau kode OTP tidak valid');
    }

    const expiresAt = new Date(link.approval_tautan_kadaluarsa_pada);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        throw new Error('ERR_VALIDATE_422: tautan approval sudah kadaluarsa');
    }

    const tugas = (await knex('approval_tugas')
        .where({
            approval_tugas_id: link.approval_tugas_id,
            tenant_id: link.tenant_id,
        })
        .first()) as ApprovalTugasRow | undefined;

    if (tugas === undefined) {
        throw new Error('ERR_VALIDATE_422: tautan atau kode OTP tidak valid');
    }

    const instance = (await knex('approval_instance')
        .where({
            approval_instance_id: tugas.approval_instance_id,
            tenant_id: link.tenant_id,
        })
        .first()) as ApprovalInstanceRow | undefined;

    if (instance === undefined) {
        throw new Error('ERR_VALIDATE_422: tautan atau kode OTP tidak valid');
    }

    return { link, tugas, instance };
}

/** Info non-sensitif untuk preview tautan publik (GET tanpa JWT). */
export async function getPublicApprovalInfo(knex: Knex, token: string): Promise<PublicApprovalInfo> {
    const { link, tugas, instance } = await loadActivePublicLinkByToken(knex, token);
    const expiresAt = new Date(link.approval_tautan_kadaluarsa_pada);

    return {
        token: link.approval_tautan_token,
        expires_at: expiresAt.toISOString(),
        approval_tugas_urutan: tugas.approval_tugas_urutan,
        approval_instance_tipe_dokumen: instance.approval_instance_tipe_dokumen,
        approval_instance_status: instance.approval_instance_status,
        kanal: tugas.approval_tugas_kanal,
    };
}

/** Validasi OTP + terapkan keputusan approval (tanpa JWT, ownership via OTP). */
export async function verifyPublicOtpAndDecide(
    knex: Knex,
    params: VerifyPublicOtpParams,
): Promise<void> {
    return withTransaction(knex, async (trx) => {
        const token = String(params.token ?? '').trim();
        const otp = String(params.otp ?? '').trim();
        if (otp === '') {
            throw new Error('ERR_VALIDATE_422: kode OTP wajib');
        }

        assertValidKeputusan(params.decision);

        const { link, tugas } = await loadActivePublicLinkByToken(trx, token);
        const otpOk = verifyPublicOtpHash(
            String(link.approval_tautan_otp_hash),
            String(link.tenant_id),
            otp,
            token,
        );
        if (!otpOk) {
            throw new Error('ERR_VALIDATE_422: tautan atau kode OTP tidak valid');
        }

        const ctx: EprocCtx = {
            userId: tugas.approval_tugas_user_id,
            user: {
                user_id: tugas.approval_tugas_user_id,
                meta: { tenant_id: link.tenant_id },
            },
        };

        await decideApprovalInTrx(
            trx,
            ctx,
            {
                tugasId: tugas.approval_tugas_id,
                keputusan: params.decision,
                catatan: mergeActorCatatan(params.actorLabel, params.catatan),
            },
            {
                bypassOwnership: true,
                actorUserId: tugas.approval_tugas_user_id,
            },
        );

        const now = new Date();
        await trx('approval_tautan_publik')
            .where({ approval_tautan_publik_id: link.approval_tautan_publik_id })
            .update({
                approved_by: tugas.approval_tugas_user_id,
                updated_at: now,
            });
    });
}
