import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { FW_USER_PUBLIC_COLUMNS, type FwUserPublicRow } from '../auth/fwUserColumns.js';
import { resolveDefaultSessionGroupId } from './rbac.js';

/** Baris persona aktif untuk menu profil akun demo. */
export type FwDemoPersonaRow = {
    user_id: string;
    username: string;
    nama: string;
    label: string;
    avatar: string | null;
    sort_order: number;
};

/** Hasil resolve impersonasi untuk boot / dispatcher. */
export type FwDemoResolveResult = {
    /** Akun login asli (JWT sub). */
    actorUser: FwUserPublicRow;
    /** User efektif untuk RBAC + data (persona atau actor). */
    effectiveUser: FwUserPublicRow;
    impersonating: boolean;
    /** True bila mode ENV aktif dan username actor = FW_DEMO_USERNAME. */
    isDemoAccount: boolean;
};

/** Baca flag mode demo dari env. */
export function isDemoModeEnabled(env: AppEnv): boolean {
    return Boolean(env.demo?.enabled);
}

/** Username akun demo yang boleh impersonate. */
export function demoUsername(env: AppEnv): string {
    const u = String(env.demo?.username ?? 'demo').trim();

    return u !== '' ? u : 'demo';
}

/** True bila username cocok akun demo (tanpa cek ENV). */
export function isDemoUsername(env: AppEnv, user: Pick<FwUserPublicRow, 'username'>): boolean {
    return String(user.username ?? '').trim().toLowerCase() === demoUsername(env).toLowerCase();
}

/**
 * True bila user boleh memakai jalur impersonasi.
 * Wajib: FW_DEMO_MODE aktif DAN username = FW_DEMO_USERNAME.
 */
export function isDemoActorUser(env: AppEnv, user: Pick<FwUserPublicRow, 'username'>): boolean {
    if (!isDemoModeEnabled(env)) {
        return false;
    }

    return isDemoUsername(env, user);
}

/** Pastikan mode demo aktif — lempar 403 jika ENV mati. */
export function assertDemoModeEnabled(env: AppEnv): void {
    if (!isDemoModeEnabled(env)) {
        throw new Error('ERR_RBAC_403: Mode demo tidak aktif.');
    }
}

/** Cache hasil introspeksi kolom (hindari hasColumn tiap request). */
let impersonateColumnCached: boolean | null = null;

/** Kolom impersonate ada di fw_sessions (setelah skrip 342). */
async function hasImpersonateColumn(knex: Knex): Promise<boolean> {
    if (impersonateColumnCached !== null) {
        return impersonateColumnCached;
    }
    try {
        impersonateColumnCached = await knex.schema.hasColumn('fw_sessions', 'impersonate_user_id');
    } catch {
        impersonateColumnCached = false;
    }

    return impersonateColumnCached;
}

/** Reset cache kolom — hanya untuk unit test. */
export function resetFwDemoColumnCacheForTests(): void {
    impersonateColumnCached = null;
}

/**
 * Bersihkan pointer impersonasi pada sesi milik actor.
 * Dipakai saat mode mati (stale) atau stop eksplisit — tidak pernah menaikkan hak.
 */
export async function clearSessionImpersonation(
    knex: Knex,
    actorUserId: string,
    sessionId: string,
    opts?: { resetGroupId?: boolean },
): Promise<void> {
    if (!(await hasImpersonateColumn(knex))) {
        return;
    }

    const patch: Record<string, unknown> = {
        impersonate_user_id: null,
        time_updated: knex.fn.now(),
    };
    if (opts?.resetGroupId) {
        patch.group_id = null;
    }

    await knex('fw_sessions')
        .where({ session_id: sessionId, user_id: actorUserId })
        .whereNull('time_logout')
        .whereNotNull('impersonate_user_id')
        .update(patch);
}

/** Muat daftar persona aktif (untuk boot / menu profil). */
export async function listActiveDemoPersonas(knex: Knex): Promise<FwDemoPersonaRow[]> {
    const hasTable = await knex.schema.hasTable('fw_demo_persona');
    if (!hasTable) {
        return [];
    }

    const rows = (await knex('fw_demo_persona as p')
        .join('fw_users as u', 'u.user_id', 'p.user_id')
        .where('p.active', 1)
        .where('u.active', 1)
        .orderBy([
            { column: 'p.sort_order', order: 'asc' },
            { column: 'p.persona_id', order: 'asc' },
        ])
        .select(
            'p.user_id',
            'u.username',
            'u.nama',
            'p.label',
            'u.avatar',
            'p.sort_order',
        )) as Array<{
        user_id: string;
        username: string;
        nama: string;
        label: string | null;
        avatar: string | null;
        sort_order: number;
    }>;

    return rows.map((r) => {
        const nama = String(r.nama ?? '').trim() || String(r.username ?? '');
        const label = String(r.label ?? '').trim() || nama;

        return {
            user_id: String(r.user_id),
            username: String(r.username ?? ''),
            nama,
            label,
            avatar: r.avatar != null ? String(r.avatar) : null,
            sort_order: Number(r.sort_order) || 0,
        };
    });
}

/** Cek target ada di daftar persona aktif. */
export async function isActiveDemoPersonaUserId(knex: Knex, userId: string): Promise<boolean> {
    const uid = String(userId ?? '').trim();
    if (uid === '') {
        return false;
    }
    const hasTable = await knex.schema.hasTable('fw_demo_persona');
    if (!hasTable) {
        return false;
    }
    const row = await knex('fw_demo_persona as p')
        .join('fw_users as u', 'u.user_id', 'p.user_id')
        .where({ 'p.user_id': uid, 'p.active': 1, 'u.active': 1 })
        .first('p.user_id');

    return row !== undefined;
}

/**
 * Resolve user efektif dari sesi.
 * JWT tetap actor; persona hanya dipakai jika FW_DEMO_MODE aktif + actor = akun demo.
 * Saat mode mati: tidak pernah elevate; bersihkan pointer sesi yang basi.
 */
export async function resolveDemoImpersonation(
    knex: Knex,
    env: AppEnv,
    actorUser: FwUserPublicRow,
    sessionId: string,
): Promise<FwDemoResolveResult> {
    /** Hard gate: ENV mati → tidak pernah elevate (kolom sesi diabaikan). */
    if (!isDemoModeEnabled(env)) {
        /** Cleanup pointer hanya untuk akun demo (satu-satunya yang bisa set lewat API). */
        if (isDemoUsername(env, actorUser)) {
            await clearSessionImpersonation(knex, actorUser.user_id, sessionId, {
                resetGroupId: true,
            });
        }

        return {
            actorUser,
            effectiveUser: actorUser,
            impersonating: false,
            isDemoAccount: false,
        };
    }

    if (!isDemoUsername(env, actorUser)) {
        /**
         * Mode on tetapi bukan akun demo — jangan elevate.
         * Bersihkan pointer asing jika ada (tamper DB / bug lama).
         */
        await clearSessionImpersonation(knex, actorUser.user_id, sessionId);

        return {
            actorUser,
            effectiveUser: actorUser,
            impersonating: false,
            isDemoAccount: false,
        };
    }

    if (!(await hasImpersonateColumn(knex))) {
        return {
            actorUser,
            effectiveUser: actorUser,
            impersonating: false,
            isDemoAccount: true,
        };
    }

    const sess = await knex('fw_sessions')
        .where({ session_id: sessionId, user_id: actorUser.user_id })
        .whereNull('time_logout')
        .first('impersonate_user_id');

    const targetId =
        sess !== undefined && sess.impersonate_user_id != null
            ? String(sess.impersonate_user_id).trim()
            : '';

    if (targetId === '') {
        return {
            actorUser,
            effectiveUser: actorUser,
            impersonating: false,
            isDemoAccount: true,
        };
    }

    const okPersona = await isActiveDemoPersonaUserId(knex, targetId);
    if (!okPersona) {
        await clearSessionImpersonation(knex, actorUser.user_id, sessionId, { resetGroupId: true });

        return {
            actorUser,
            effectiveUser: actorUser,
            impersonating: false,
            isDemoAccount: true,
        };
    }

    const target = (await knex('fw_users')
        .where({ user_id: targetId })
        .select(FW_USER_PUBLIC_COLUMNS)
        .first()) as FwUserPublicRow | undefined;

    if (target === undefined || !target.active) {
        await clearSessionImpersonation(knex, actorUser.user_id, sessionId, { resetGroupId: true });

        return {
            actorUser,
            effectiveUser: actorUser,
            impersonating: false,
            isDemoAccount: true,
        };
    }

    return {
        actorUser,
        effectiveUser: target,
        impersonating: true,
        isDemoAccount: true,
    };
}

/** Set impersonasi ke user target; sesuaikan group_id ke default membership persona. */
export async function startDemoImpersonation(
    knex: Knex,
    env: AppEnv,
    actorUser: FwUserPublicRow,
    sessionId: string,
    targetUserId: string,
): Promise<FwUserPublicRow> {
    assertDemoModeEnabled(env);

    if (!isDemoUsername(env, actorUser)) {
        throw new Error('ERR_RBAC_403: Hanya akun demo yang boleh memakai impersonasi.');
    }

    if (!(await hasImpersonateColumn(knex))) {
        throw new Error('ERR_VALIDATE_422: Fitur demo belum siap di database.');
    }

    const targetId = String(targetUserId ?? '').trim();
    if (targetId === '') {
        throw new Error('ERR_VALIDATE_422: user_id persona wajib diisi.');
    }
    if (targetId === actorUser.user_id) {
        throw new Error('ERR_VALIDATE_422: Tidak dapat memakai akun demo sebagai persona.');
    }

    const ok = await isActiveDemoPersonaUserId(knex, targetId);
    if (!ok) {
        throw new Error('ERR_VALIDATE_422: User tidak ada di daftar persona demo.');
    }

    const target = (await knex('fw_users')
        .where({ user_id: targetId })
        .select(FW_USER_PUBLIC_COLUMNS)
        .first()) as FwUserPublicRow | undefined;
    if (target === undefined || !target.active) {
        throw new Error('ERR_VALIDATE_422: User persona tidak aktif.');
    }

    const membership = await knex('fw_group_has_users')
        .where('user_id', targetId)
        .orderBy('group_id')
        .select('group_id');
    const groupIds = membership.map((r) => String((r as { group_id: string }).group_id));
    const groupId = groupIds.length > 0 ? resolveDefaultSessionGroupId(groupIds) : null;

    const updated = await knex('fw_sessions')
        .where({ session_id: sessionId, user_id: actorUser.user_id })
        .whereNull('time_logout')
        .update({
            impersonate_user_id: targetId,
            group_id: groupId,
            time_updated: knex.fn.now(),
        });

    if (updated === 0) {
        throw new Error('ERR_AUTH_401: Sesi tidak ditemukan.');
    }

    return target;
}

/**
 * Hentikan impersonasi pada sesi sendiri.
 * Boleh dipanggil meski mode ENV sudah mati (cleanup pointer basi).
 */
export async function stopDemoImpersonation(
    knex: Knex,
    env: AppEnv,
    actorUser: FwUserPublicRow,
    sessionId: string,
): Promise<void> {
    /** Stop = cleanup; tidak require mode ON. Tetap batasi ke sesi milik caller. */
    if (!(await hasImpersonateColumn(knex))) {
        return;
    }

    const updated = await knex('fw_sessions')
        .where({ session_id: sessionId, user_id: actorUser.user_id })
        .whereNull('time_logout')
        .update({
            impersonate_user_id: null,
            /** Akun demo tanpa grup; user biasa jangan di-reset group di sini bila mode off. */
            ...(isDemoUsername(env, actorUser) ? { group_id: null } : {}),
            time_updated: knex.fn.now(),
        });

    if (updated === 0) {
        throw new Error('ERR_AUTH_401: Sesi tidak ditemukan.');
    }
}

/** Payload `demo` untuk boot (klien: menu persona + badge). */
export async function buildDemoBootSection(
    knex: Knex,
    env: AppEnv,
    resolved: FwDemoResolveResult,
): Promise<Record<string, unknown>> {
    /** ENV mati: jangan kirim daftar persona / flag akun demo. */
    if (!isDemoModeEnabled(env)) {
        return {
            mode_enabled: false,
            is_demo_account: false,
            impersonating: false,
            personas: [],
        };
    }

    if (!resolved.isDemoAccount) {
        return {
            mode_enabled: true,
            is_demo_account: false,
            impersonating: false,
            personas: [],
        };
    }

    const personas = await listActiveDemoPersonas(knex);

    return {
        mode_enabled: true,
        is_demo_account: true,
        impersonating: resolved.impersonating,
        actor_user_id: resolved.actorUser.user_id,
        actor_username: resolved.actorUser.username,
        personas,
    };
}
