import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { resolveActorInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { isVendorActor } from '../_shared/eprocTahapContext.js';
import {
    isPgUniqueViolation,
    parseOptionalText,
    requireText,
    requireUuid,
    VENDOR_MSG,
    resolveVendorInstansiId,
} from '../_shared/eprocVendorHelpers.js';
import { generateUniqueFwUserId } from '../_shared/fwUserId.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    parseBool,
    parseInsertMode,
    requirePeran,
    resolveVendorUserSort,
    VENDOR_USER_MSG,
} from './helpers.js';

/** Context dispatcher (subset + hashPassword untuk buat akun). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    hashPassword: (plain: string) => Promise<string>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    if (await isVendorActor(knex, ctx.userId)) {
        return resolveVendorInstansiId(knex, ctx.userId);
    }
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(VENDOR_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(VENDOR_USER_MSG.NOT_AVAILABLE);
    }
}

/** Angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Meta JSON untuk fw_users baru. */
function metaJsonForNewUser(tenantId: string): string {
    return JSON.stringify({ instansi_id: tenantId });
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity: 'vendor_user',
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Pastikan vendor ada di tenant. */
async function loadVendor(
    knex: Knex,
    tenantId: string,
    vendorId: string,
): Promise<{ vendor_id: string; vendor_status: string; vendor_nama: string }> {
    const row = (await knex('vendor')
        .where({ vendor_id: vendorId, instansi_id: tenantId })
        .first('vendor_id', 'vendor_status', 'vendor_nama')) as
        | { vendor_id: string; vendor_status: string; vendor_nama: string }
        | undefined;
    if (!row) {
        throw errValidate(VENDOR_USER_MSG.VENDOR_NOT_FOUND);
    }
    return row;
}

/** Pastikan user ada. */
async function loadUser(knex: Knex, userId: string): Promise<{ user_id: string; username: string }> {
    const row = (await knex('fw_users').where({ user_id: userId }).first('user_id', 'username')) as
        | { user_id: string; username: string }
        | undefined;
    if (!row) {
        throw errValidate(VENDOR_USER_MSG.USER_NOT_FOUND);
    }
    return row;
}

/** Pastikan grup vendor ada dan user menjadi anggotanya. */
async function ensureVendorGroup(trx: Knex.Transaction, userId: string): Promise<void> {
    const group = await trx('fw_groups').where({ group_id: 'vendor' }).first('group_id');
    if (!group) {
        throw errValidate(VENDOR_USER_MSG.GROUP_MISSING);
    }
    const existing = await trx('fw_group_has_users').where({ group_id: 'vendor', user_id: userId }).first();
    if (!existing) {
        const now = trx.fn.now();
        await trx('fw_group_has_users').insert({
            group_id: 'vendor',
            user_id: userId,
            created_at: now,
            updated_at: now,
        });
    }
}

/** Unset utama lain pada vendor yang sama (kecuali baris yang dikecualikan). */
async function clearOtherUtama(
    trx: Knex.Transaction | Knex,
    vendorId: string,
    exceptId: string | null,
): Promise<void> {
    const q = trx('vendor_user').where({ vendor_id: vendorId }).where('vendor_user_utama', true);
    if (exceptId) {
        void q.whereNot('vendor_user_id', exceptId);
    }
    await q.update({ vendor_user_utama: false, updated_at: trx.fn.now() });
}

/** Query dasar list dengan join vendor + user. */
function baseListQuery(knex: Knex, tenantId: string) {
    return knex('vendor_user as vu')
        .innerJoin('vendor as v', 'v.vendor_id', 'vu.vendor_id')
        .innerJoin('fw_users as u', 'u.user_id', 'vu.user_id')
        .where('vu.instansi_id', tenantId)
        .where('v.instansi_id', tenantId);
}

/** Terapkan filter list pada query join vendor_user. */
function applyListFilters(
    qb: Knex.QueryBuilder,
    params: {
        vendorId: string;
        userId: string;
        peranFilter: string;
        keyword: string;
    },
): Knex.QueryBuilder {
    let q = qb;
    if (params.vendorId) {
        q = q.where('vu.vendor_id', params.vendorId);
    }
    if (params.userId) {
        q = q.where('vu.user_id', params.userId);
    }
    if (params.peranFilter === 'pic' || params.peranFilter === 'staff') {
        q = q.where('vu.vendor_user_peran', params.peranFilter);
    }
    return applyKeywordIlike(q, params.keyword, [
        'v.vendor_nama',
        'v.vendor_kode',
        'u.username',
        'u.nama',
        'u.email',
    ]);
}

/** Daftar satu baris per penyedia + nested users; summary hitungan. */
export async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const tenantId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const filters = {
        vendorId: String(params.vendor_id ?? '').trim(),
        userId: String(params.user_id ?? '').trim(),
        peranFilter: String(params.vendor_user_peran ?? '').trim().toLowerCase(),
        keyword: String(params.keyword ?? '').trim(),
    };
    const { column, direction } = resolveVendorUserSort(params.sort_field, params.sort_order);

    // Vendor yang punya minimal satu pasangan sesuai filter.
    let matched = applyListFilters(baseListQuery(knex, tenantId), filters)
        .groupBy('v.vendor_id', 'v.vendor_nama', 'v.vendor_kode', 'v.vendor_status')
        .select(
            'v.vendor_id',
            'v.vendor_nama',
            'v.vendor_kode',
            'v.vendor_status',
            knex.raw('COUNT(vu.vendor_user_id)::int AS user_count'),
            knex.raw('MIN(vu.created_at) AS first_linked_at'),
        );

    const countRow = await knex
        .from(matched.clone().as('matched'))
        .count({ c: '*' })
        .first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const pageVendors = (await matched
        .clone()
        .orderBy(column, direction)
        .offset(offset)
        .limit(limit)) as {
        vendor_id: string;
        vendor_nama: string;
        vendor_kode: string;
        vendor_status: string;
        user_count: number;
        first_linked_at: string | Date | null;
    }[];

    const vendorIds = pageVendors.map((r) => r.vendor_id);
    /** Map vendor_id → daftar user tertaut (seluruh user vendor, bukan hanya filter peran). */
    const usersByVendor = new Map<string, Record<string, unknown>[]>();
    if (vendorIds.length > 0) {
        const userRows = await knex('vendor_user as vu')
            .innerJoin('fw_users as u', 'u.user_id', 'vu.user_id')
            .whereIn('vu.vendor_id', vendorIds)
            .where('vu.instansi_id', tenantId)
            .select(
                'vu.vendor_user_id',
                'vu.vendor_id',
                'vu.user_id',
                'vu.vendor_user_peran',
                'vu.vendor_user_utama',
                'vu.created_at',
                'u.username',
                'u.nama',
                'u.email',
                'u.active as user_active',
            )
            .orderByRaw('vu.vendor_user_utama DESC NULLS LAST')
            .orderBy('vu.created_at', 'asc');
        for (const ur of userRows as Record<string, unknown>[]) {
            const vid = String(ur.vendor_id);
            const list = usersByVendor.get(vid) ?? [];
            list.push(ur);
            usersByVendor.set(vid, list);
        }
    }

    const rows = pageVendors.map((v) => ({
        vendor_id: v.vendor_id,
        vendor_nama: v.vendor_nama,
        vendor_kode: v.vendor_kode,
        vendor_status: v.vendor_status,
        user_count: Number(v.user_count ?? 0),
        first_linked_at: v.first_linked_at,
        users: usersByVendor.get(v.vendor_id) ?? [],
    }));

    const summaryBase = knex('vendor_user as vu')
        .innerJoin('vendor as v', 'v.vendor_id', 'vu.vendor_id')
        .where('vu.instansi_id', tenantId)
        .where('v.instansi_id', tenantId);
    const peranRows = (await summaryBase
        .clone()
        .groupBy('vu.vendor_user_peran')
        .select('vu.vendor_user_peran')
        .count({ c: '*' })) as { vendor_user_peran: string; c: string | number }[];
    const peran_counts: Record<string, number> = { pic: 0, staff: 0 };
    for (const r of peranRows) {
        peran_counts[String(r.vendor_user_peran)] = countNum(r as unknown as Record<string, unknown>);
    }
    const utamaRow = await summaryBase.clone().where('vu.vendor_user_utama', true).count({ c: '*' }).first();
    const totalAll = await summaryBase.clone().count({ c: '*' }).first();
    const vendorCountRow = await summaryBase.clone().countDistinct({ c: 'vu.vendor_id' }).first();

    const wrapped = listResponse(rows, total, page, limit);
    return {
        ...wrapped,
        summary: {
            peran_counts,
            total_pasangan: countNum(totalAll as Record<string, unknown> | undefined),
            total_utama: countNum(utamaRow as Record<string, unknown> | undefined),
            total_penyedia: countNum(vendorCountRow as Record<string, unknown> | undefined),
        },
    };
}

/** Detail satu baris pasangan. */
export async function dataGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.vendor_user_id, VENDOR_USER_MSG.NOT_FOUND);
    const row = await baseListQuery(knex, tenantId)
        .where('vu.vendor_user_id', id)
        .first(
            'vu.vendor_user_id',
            'vu.vendor_id',
            'vu.user_id',
            'vu.vendor_user_peran',
            'vu.vendor_user_utama',
            'vu.created_at',
            'vu.updated_at',
            'v.vendor_nama',
            'v.vendor_kode',
            'v.vendor_status',
            'u.username',
            'u.nama',
            'u.email',
            'u.no_hp',
            'u.active as user_active',
        );
    if (!row) {
        throw errValidate(VENDOR_USER_MSG.NOT_FOUND);
    }
    return row;
}

/** Insert: tautkan existing atau buat akun baru. */
export async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const tenantId = await instansiOf(knex, ctx, params);
    const vendorId = requireUuid(params.vendor_id, VENDOR_USER_MSG.VENDOR_REQUIRED);
    await loadVendor(knex, tenantId, vendorId);
    const mode = parseInsertMode(params.mode);
    const peran = requirePeran(params.vendor_user_peran);
    let wantUtama = parseBool(params.vendor_user_utama, false);
    const existingCount = countNum(
        (await knex('vendor_user').where({ vendor_id: vendorId }).count({ c: '*' }).first()) as
            | Record<string, unknown>
            | undefined,
    );
    if (existingCount === 0) {
        wantUtama = true;
    }

    let newUserId = '';
    let linkId = '';

    try {
        await knex.transaction(async (trx) => {
            if (mode === 'create') {
                const username = requireText(params.username ?? params.email, 'Nama pengguna atau email wajib diisi.');
                const password = String(params.password ?? '');
                if (password.length < 6) {
                    throw errValidate(VENDOR_MSG.PASSWORD_SHORT);
                }
                const nama = requireText(params.nama, 'Nama pengguna wajib diisi.');
                if ((await trx('fw_users').where({ username }).first()) !== undefined) {
                    throw errValidate(VENDOR_MSG.DUPLICATE_USER);
                }
                const hashed = await ctx.hashPassword(password);
                newUserId = await generateUniqueFwUserId(trx, { length: 40 });
                const now = trx.fn.now();
                await trx('fw_users').insert({
                    user_id: newUserId,
                    username,
                    password: hashed,
                    nama,
                    email: parseOptionalText(params.email),
                    no_hp: parseOptionalText(params.no_hp),
                    meta: metaJsonForNewUser(tenantId),
                    active: params.active === false || params.active === 0 ? 0 : 1,
                    isadmin: 0,
                    created_at: now,
                    updated_at: now,
                });
                await ensureVendorGroup(trx, newUserId);
            } else {
                newUserId = requireText(params.user_id, VENDOR_USER_MSG.USER_REQUIRED);
                await loadUser(trx, newUserId);
                const dup = await trx('vendor_user').where({ vendor_id: vendorId, user_id: newUserId }).first();
                if (dup) {
                    throw errValidate(VENDOR_USER_MSG.DUPLICATE_LINK);
                }
                await ensureVendorGroup(trx, newUserId);
            }

            linkId = randomUUID();
            if (wantUtama) {
                await clearOtherUtama(trx, vendorId, null);
            }
            const now = trx.fn.now();
            await trx('vendor_user').insert({
                vendor_user_id: linkId,
                instansi_id: tenantId,
                vendor_id: vendorId,
                user_id: newUserId,
                vendor_user_peran: peran,
                vendor_user_utama: wantUtama,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        });
    } catch (err) {
        if (isPgUniqueViolation(err)) {
            throw errValidate(VENDOR_USER_MSG.DUPLICATE_LINK);
        }
        throw err;
    }

    await audit(knex, ctx, tenantId, linkId, 'insert', null, {
        vendor_id: vendorId,
        user_id: newUserId,
        mode,
        peran,
        utama: wantUtama,
    });
    return {
        result: { ok: true, vendor_user_id: linkId, user_id: newUserId },
        message: mode === 'create' ? 'Akun dan pasangan berhasil ditambahkan.' : 'Pengguna berhasil ditautkan ke penyedia.',
    };
}

/** Ubah peran / flag utama. */
export async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.vendor_user_id, VENDOR_USER_MSG.NOT_FOUND);
    const link = (await knex('vendor_user').where({ vendor_user_id: id, instansi_id: tenantId }).first()) as
        | { vendor_user_id: string; vendor_id: string; vendor_user_peran: string; vendor_user_utama: boolean }
        | undefined;
    if (!link) {
        throw errValidate(VENDOR_USER_MSG.NOT_FOUND);
    }

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.vendor_user_peran !== undefined) {
        patch.vendor_user_peran = requirePeran(params.vendor_user_peran);
    }
    const setUtama = params.vendor_user_utama !== undefined ? parseBool(params.vendor_user_utama) : null;

    await knex.transaction(async (trx) => {
        if (setUtama === true) {
            await clearOtherUtama(trx, link.vendor_id, id);
            patch.vendor_user_utama = true;
        } else if (setUtama === false) {
            // Jangan biarkan vendor tanpa utama: tolak jika ini satu-satunya utama.
            if (link.vendor_user_utama) {
                const others = countNum(
                    (await trx('vendor_user')
                        .where({ vendor_id: link.vendor_id })
                        .whereNot('vendor_user_id', id)
                        .count({ c: '*' })
                        .first()) as Record<string, unknown> | undefined,
                );
                if (others > 0) {
                    // Promosi baris tertua lain sebagai utama.
                    const next = await trx('vendor_user')
                        .where({ vendor_id: link.vendor_id })
                        .whereNot('vendor_user_id', id)
                        .orderBy('created_at', 'asc')
                        .first('vendor_user_id');
                    if (next) {
                        await trx('vendor_user')
                            .where({ vendor_user_id: (next as { vendor_user_id: string }).vendor_user_id })
                            .update({ vendor_user_utama: true, updated_at: trx.fn.now() });
                    }
                }
            }
            patch.vendor_user_utama = false;
        }
        await trx('vendor_user').where({ vendor_user_id: id }).update(patch);
    });

    await audit(knex, ctx, tenantId, id, 'update', link, patch);
    return { result: { ok: true }, message: 'Pasangan diperbarui.' };
}

/** Lepas pasangan (tidak menonaktifkan fw_users). */
export async function dataDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor_user');
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.vendor_user_id, VENDOR_USER_MSG.NOT_FOUND);
    const link = (await knex('vendor_user').where({ vendor_user_id: id, instansi_id: tenantId }).first()) as
        | {
              vendor_user_id: string;
              vendor_id: string;
              user_id: string;
              vendor_user_utama: boolean;
          }
        | undefined;
    if (!link) {
        throw errValidate(VENDOR_USER_MSG.NOT_FOUND);
    }

    await knex.transaction(async (trx) => {
        await trx('vendor_user').where({ vendor_user_id: id }).del();
        if (link.vendor_user_utama) {
            const next = await trx('vendor_user')
                .where({ vendor_id: link.vendor_id })
                .orderBy('created_at', 'asc')
                .first('vendor_user_id');
            if (next) {
                await trx('vendor_user')
                    .where({ vendor_user_id: (next as { vendor_user_id: string }).vendor_user_id })
                    .update({ vendor_user_utama: true, updated_at: trx.fn.now() });
            }
        }
    });

    await audit(knex, ctx, tenantId, id, 'delete', { user_id: link.user_id, vendor_id: link.vendor_id }, null);
    return { result: { ok: true }, message: 'Pasangan dilepas.' };
}

/** Picklist penyedia (tenant). */
export async function vendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = await instansiOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    const limit = Math.min(Math.max(Number(params.limit ?? 50) || 50, 1), 200);
    let qb = knex('vendor')
        .where({ instansi_id: tenantId })
        .select('vendor_id', 'vendor_kode', 'vendor_nama', 'vendor_status')
        .orderBy('vendor_nama')
        .limit(limit);
    qb = applyKeywordIlike(qb, keyword, ['vendor_nama', 'vendor_kode', 'vendor_npwp']);
    const rows = await qb;
    return rows.map((r) => ({
        ...r,
        label: `${(r as { vendor_kode?: string }).vendor_kode ?? ''} — ${(r as { vendor_nama?: string }).vendor_nama ?? ''}`.replace(
            /^ — /,
            '',
        ),
    }));
}

/** Picklist user untuk tautkan. */
export async function userPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const keyword = String(params.keyword ?? '').trim();
    const limit = Math.min(Math.max(Number(params.limit ?? 50) || 50, 1), 200);
    const excludeVendorId = String(params.exclude_vendor_id ?? params.vendor_id ?? '').trim();
    let qb = knex('fw_users as u')
        .select('u.user_id', 'u.username', 'u.nama', 'u.email', 'u.active')
        .where('u.active', 1)
        .orderBy('u.nama')
        .orderBy('u.username')
        .limit(limit);
    qb = applyKeywordIlike(qb, keyword, ['u.username', 'u.nama', 'u.email']);
    if (excludeVendorId && (await knex.schema.hasTable('vendor_user'))) {
        qb = qb.whereNotExists(function notLinked() {
            this.select(knex.raw('1'))
                .from('vendor_user as vu')
                .whereRaw('vu.user_id = u.user_id')
                .where('vu.vendor_id', excludeVendorId);
        });
    }
    const rows = await qb;
    return rows.map((r) => {
        const row = r as { user_id: string; username: string; nama?: string; email?: string };
        const nama = String(row.nama ?? '').trim();
        return {
            ...row,
            label: nama ? `${nama} (${row.username})` : row.username,
        };
    });
}
