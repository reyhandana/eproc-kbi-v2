import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import {
    resolveActorTenantId,
    userJabatanListForModule,
} from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    buildDasarRanking,
    canApplyRekomendasi,
    canApplyTetapkan,
    PENETAPAN_MSG,
    fase2Stub,
    isPgCheckViolation,
    isPgUniqueViolation,
    parseOptionalUuid,
    requireText,
    requireUuid,
    type RankingRowSnapshot,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Tenant konfigurasi dari penempatan jabatan aktif. */
async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    try {
        return await resolveActorTenantId(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(PENETAPAN_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(PENETAPAN_MSG.NOT_AVAILABLE);
    }
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(PENETAPAN_MSG.UNIQUE_CONFLICT);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(PENETAPAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entity: string,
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
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Notifikasi non-kritis. */
async function notifySafe(
    knex: Knex,
    params: {
        user_id: string;
        judul: string;
        pesan?: string;
        entity_type?: string;
        entity_id?: string;
    },
): Promise<void> {
    try {
        await eprocNotify(knex, {
            user_id: params.user_id,
            jenis: 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'penetapan',
            entity_type: params.entity_type ?? 'penetapan',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Ambil paket milik tenant. */
async function fetchPaket(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'paket');
    const row = await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(PENETAPAN_MSG.PAKET_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ambil baris evaluasi_hasil paket (ranking). */
async function fetchEvaluasiHasilRows(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<RankingRowSnapshot[]> {
    await assertTable(knex, 'evaluasi_hasil');
    const rows = await knex('evaluasi_hasil as eh')
        .leftJoin('vendor as v', 'v.vendor_id', 'eh.vendor_id')
        .where({ 'eh.tenant_id': tenantId, 'eh.paket_id': paketId })
        .orderBy('eh.evaluasi_hasil_rank', 'asc')
        .select(
            'eh.evaluasi_hasil_id',
            'eh.vendor_id',
            'eh.evaluasi_hasil_rank',
            'eh.evaluasi_hasil_nilai_akhir',
            'v.vendor_nama',
        );
    return rows as RankingRowSnapshot[];
}

/** Pastikan minimal satu evaluasi_hasil untuk paket. */
async function assertHasEvaluasiHasil(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<RankingRowSnapshot[]> {
    const rows = await fetchEvaluasiHasilRows(knex, tenantId, paketId);
    if (rows.length === 0) {
        throw errValidate(PENETAPAN_MSG.EVALUASI_HASIL_REQUIRED);
    }
    return rows;
}

/** Pastikan vendor ada di evaluasi_hasil paket. */
function assertVendorInHasil(rows: RankingRowSnapshot[], vendorId: string): RankingRowSnapshot {
    const hit = rows.find((r) => String(r.vendor_id) === vendorId);
    if (!hit) {
        throw errValidate(PENETAPAN_MSG.EVALUASI_VENDOR_REQUIRED);
    }
    return hit;
}

/** Parse dasar ranking JSONB (string | object). */
function parseDasarRanking(raw: unknown): unknown {
    if (raw == null) {
        return null;
    }
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        } catch {
            return raw;
        }
    }
    return raw;
}

/** Ringkasan modul + list penetapan paginasi. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();

    let penetapanCount = 0;
    let picAktifCount = 0;
    if (await knex.schema.hasTable('penetapan')) {
        const row = await knex('penetapan')
            .where({ tenant_id: tenantId })
            .count('* as c')
            .first();
        penetapanCount = Number((row as { c?: unknown })?.c ?? 0);
    }
    if (await knex.schema.hasTable('pic')) {
        const row = await knex('pic')
            .where({ tenant_id: tenantId, pic_status: 'aktif' })
            .count('* as c')
            .first();
        picAktifCount = Number((row as { c?: unknown })?.c ?? 0);
    }

    if (!(await knex.schema.hasTable('penetapan'))) {
        return {
            summary: { penetapan: penetapanCount, pic_aktif: picAktifCount },
            ...listResponse([], 0, page, limit),
        };
    }

    let q = knex('penetapan as pn')
        .leftJoin('paket as p', 'p.paket_id', 'pn.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
        .where({ 'pn.tenant_id': tenantId });
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'v.vendor_nama', 'pn.penetapan_status']);

    const countRow = await q.clone().countDistinct('pn.penetapan_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('pn.updated_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'pn.penetapan_id',
            'pn.paket_id',
            'pn.vendor_id_pemenang',
            'pn.penetapan_status',
            'pn.updated_at',
            'p.paket_judul',
            'v.vendor_nama',
        );

    return {
        summary: { penetapan: penetapanCount, pic_aktif: picAktifCount },
        result: rows,
        total,
        page,
        limit,
        pages: limit > 0 ? Math.ceil(total / limit) : 0,
    };
}

/** Daftar penetapan (filter paket opsional). */
async function penetapanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'penetapan');
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const paketId = parseOptionalUuid(params.paket_id);
    const status = String(params.penetapan_status ?? '').trim();

    let q = knex('penetapan as pn')
        .leftJoin('paket as p', 'p.paket_id', 'pn.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
        .where({ 'pn.tenant_id': tenantId });

    if (paketId) {
        q = q.andWhere({ 'pn.paket_id': paketId });
    }
    if (status !== '') {
        q = q.andWhere({ 'pn.penetapan_status': status });
    }
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'v.vendor_nama']);

    const countRow = await q.clone().countDistinct('pn.penetapan_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);

    const rows = await q
        .clone()
        .orderBy('pn.updated_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'pn.penetapan_id',
            'pn.paket_id',
            'pn.vendor_id_pemenang',
            'pn.penetapan_status',
            'pn.updated_at',
            'pn.created_at',
            'p.paket_judul',
            'v.vendor_nama',
        );

    return listResponse(rows, total, page, limit);
}

/** Detail penetapan + dasar ranking. */
async function penetapanGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'penetapan');
    const tenantId = await tenantOf(knex, ctx, params);
    const penetapanId = parseOptionalUuid(params.penetapan_id);
    const paketId = parseOptionalUuid(params.paket_id);

    if (!penetapanId && !paketId) {
        throw errValidate(PENETAPAN_MSG.REQUIRED_FIELD);
    }

    let q = knex('penetapan as pn')
        .leftJoin('paket as p', 'p.paket_id', 'pn.paket_id')
        .leftJoin('vendor as v', 'v.vendor_id', 'pn.vendor_id_pemenang')
        .where({ 'pn.tenant_id': tenantId });

    if (penetapanId) {
        q = q.andWhere({ 'pn.penetapan_id': penetapanId });
    } else if (paketId) {
        q = q.andWhere({ 'pn.paket_id': paketId });
    }

    const row = await q
        .select(
            'pn.penetapan_id',
            'pn.tenant_id',
            'pn.paket_id',
            'pn.vendor_id_pemenang',
            'pn.penetapan_dasar_ranking',
            'pn.penetapan_status',
            'pn.created_by',
            'pn.updated_by',
            'pn.approved_by',
            'pn.created_at',
            'pn.updated_at',
            'p.paket_judul',
            'v.vendor_nama',
        )
        .first();

    if (!row) {
        throw errValidate(PENETAPAN_MSG.NOT_FOUND);
    }

    return {
        ...row,
        penetapan_dasar_ranking: parseDasarRanking(
            (row as { penetapan_dasar_ranking?: unknown }).penetapan_dasar_ranking,
        ),
    };
}

/** Ajukan/ubah rekomendasi pemenang — wajib evaluasi_hasil untuk vendor. */
async function penetapanRekomendasi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'penetapan');
    const tenantId = await tenantOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const vendorId = requireUuid(params.vendor_id_pemenang, PENETAPAN_MSG.VENDOR_REQUIRED);
    await fetchPaket(knex, tenantId, paketId);

    const hasilRows = await assertHasEvaluasiHasil(knex, tenantId, paketId);
    assertVendorInHasil(hasilRows, vendorId);

    const dasar = buildDasarRanking(hasilRows, { paket_id: paketId });
    const now = new Date();

    const existing = await knex('penetapan')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first();

    try {
        if (existing) {
            const status = String(
                (existing as { penetapan_status?: string }).penetapan_status ?? '',
            );
            if (!canApplyRekomendasi(status)) {
                throw errValidate(
                    status === 'ditetapkan'
                        ? PENETAPAN_MSG.ALREADY_DITETAPKAN
                        : PENETAPAN_MSG.STATUS_ILLEGAL,
                );
            }

            const id = (existing as { penetapan_id: string }).penetapan_id;
            await knex('penetapan').where({ penetapan_id: id }).update({
                vendor_id_pemenang: vendorId,
                penetapan_dasar_ranking: JSON.stringify(dasar),
                penetapan_status: 'direkomendasikan',
                updated_by: ctx.userId,
                updated_at: now,
            });

            await audit(knex, ctx, tenantId, 'penetapan', id, 'rekomendasi', existing, {
                vendor_id_pemenang: vendorId,
                penetapan_status: 'direkomendasikan',
            });

            return {
                result: {
                    ok: true,
                    penetapan_id: id,
                    penetapan_status: 'direkomendasikan',
                },
                message: 'Rekomendasi pemenang disimpan.',
            };
        }

        const id = randomUUID();
        await knex('penetapan').insert({
            penetapan_id: id,
            tenant_id: tenantId,
            paket_id: paketId,
            vendor_id_pemenang: vendorId,
            penetapan_dasar_ranking: JSON.stringify(dasar),
            penetapan_status: 'direkomendasikan',
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        await audit(knex, ctx, tenantId, 'penetapan', id, 'rekomendasi', null, {
            vendor_id_pemenang: vendorId,
            penetapan_status: 'direkomendasikan',
        });

        return {
            result: {
                ok: true,
                penetapan_id: id,
                penetapan_status: 'direkomendasikan',
            },
            message: 'Rekomendasi pemenang disimpan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Tetapkan pemenang — wajib ada evaluasi_hasil paket; tidak dari lelang otomatis. */
async function penetapanTetapkan(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'penetapan');
    const tenantId = await tenantOf(knex, ctx, params);
    const penetapanId = parseOptionalUuid(params.penetapan_id);
    const paketIdParam = parseOptionalUuid(params.paket_id);

    if (!penetapanId && !paketIdParam) {
        throw errValidate(PENETAPAN_MSG.REQUIRED_FIELD);
    }

    let q = knex('penetapan').where({ tenant_id: tenantId });
    if (penetapanId) {
        q = q.andWhere({ penetapan_id: penetapanId });
    } else {
        q = q.andWhere({ paket_id: paketIdParam });
    }

    const existing = await q.first();
    if (!existing) {
        throw errValidate(PENETAPAN_MSG.NOT_FOUND);
    }

    const row = existing as {
        penetapan_id: string;
        paket_id: string;
        vendor_id_pemenang: string;
        penetapan_status: string;
    };

    if (row.penetapan_status === 'ditetapkan') {
        throw errValidate(PENETAPAN_MSG.ALREADY_DITETAPKAN);
    }
    if (!canApplyTetapkan(row.penetapan_status)) {
        throw errValidate(PENETAPAN_MSG.STATUS_ILLEGAL);
    }

    const hasilRows = await assertHasEvaluasiHasil(knex, tenantId, row.paket_id);
    assertVendorInHasil(hasilRows, row.vendor_id_pemenang);

    /** Refresh dasar ranking dari snapshot evaluasi_hasil terkini. */
    const dasar = buildDasarRanking(hasilRows, { paket_id: row.paket_id });
    const now = new Date();

    await knex('penetapan').where({ penetapan_id: row.penetapan_id }).update({
        penetapan_status: 'ditetapkan',
        penetapan_dasar_ranking: JSON.stringify(dasar),
        updated_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'penetapan', row.penetapan_id, 'tetapkan', existing, {
        penetapan_status: 'ditetapkan',
        vendor_id_pemenang: row.vendor_id_pemenang,
    });

    await notifySafe(knex, {
        user_id: ctx.userId,
        judul: 'Pemenang ditetapkan',
        pesan: 'Pemenang paket telah ditetapkan berdasarkan hasil evaluasi.',
        entity_type: 'penetapan',
        entity_id: row.penetapan_id,
    });

    /** Notifikasi PIC aktif paket bila ada. */
    if (await knex.schema.hasTable('pic')) {
        const pics = await knex('pic')
            .where({
                paket_id: row.paket_id,
                tenant_id: tenantId,
                pic_status: 'aktif',
            })
            .select('user_id');
        for (const pic of pics as { user_id: string }[]) {
            if (pic.user_id && pic.user_id !== ctx.userId) {
                await notifySafe(knex, {
                    user_id: pic.user_id,
                    judul: 'Pemenang ditetapkan',
                    pesan: 'Pemenang paket yang Anda tangani telah ditetapkan.',
                    entity_type: 'penetapan',
                    entity_id: row.penetapan_id,
                });
            }
        }
    }

    return {
        result: {
            ok: true,
            penetapan_id: row.penetapan_id,
            penetapan_status: 'ditetapkan',
            vendor_id_pemenang: row.vendor_id_pemenang,
        },
        message: 'Pemenang ditetapkan.',
    };
}

/** Daftar PIC per paket. */
async function picList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'pic');
    const tenantId = await tenantOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);

    return knex('pic as pc')
        .leftJoin('fw_users as u', 'u.user_id', 'pc.user_id')
        .where({ 'pc.tenant_id': tenantId, 'pc.paket_id': paketId })
        .orderByRaw(
            `CASE WHEN pc.pic_status = 'aktif' THEN 0 ELSE 1 END ASC, pc.updated_at DESC`,
        )
        .select(
            'pc.pic_id',
            'pc.paket_id',
            'pc.user_id',
            'pc.pic_status',
            'pc.updated_at',
            'pc.created_at',
            knex.raw('COALESCE(u.nama, u.username, pc.user_id) as user_nama'),
        );
}

/** Assign / ganti PIC aktif — paling banyak satu aktif per paket. */
async function picAssign(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'pic');
    const tenantId = await tenantOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const userId = requireText(params.user_id, PENETAPAN_MSG.PIC_USER_REQUIRED);
    await fetchPaket(knex, tenantId, paketId);

    if (await knex.schema.hasTable('fw_users')) {
        const user = await knex('fw_users').where({ user_id: userId }).first();
        if (!user) {
            throw errValidate(PENETAPAN_MSG.PIC_USER_NOT_FOUND);
        }
    }

    const now = new Date();

    try {
        const result = await knex.transaction(async (trx) => {
            /** Nonaktifkan semua PIC aktif paket lain sebelum set baru. */
            await trx('pic')
                .where({
                    paket_id: paketId,
                    tenant_id: tenantId,
                    pic_status: 'aktif',
                })
                .whereNot({ user_id: userId })
                .update({
                    pic_status: 'nonaktif',
                    updated_by: ctx.userId,
                    updated_at: now,
                });

            const existing = await trx('pic')
                .where({ paket_id: paketId, user_id: userId })
                .first();

            if (existing) {
                const id = (existing as { pic_id: string }).pic_id;
                await trx('pic').where({ pic_id: id }).update({
                    pic_status: 'aktif',
                    updated_by: ctx.userId,
                    updated_at: now,
                });
                return { pic_id: id, created: false };
            }

            const id = randomUUID();
            await trx('pic').insert({
                pic_id: id,
                tenant_id: tenantId,
                paket_id: paketId,
                user_id: userId,
                pic_status: 'aktif',
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
            return { pic_id: id, created: true };
        });

        await audit(knex, ctx, tenantId, 'pic', result.pic_id, 'assign', null, {
            paket_id: paketId,
            user_id: userId,
            pic_status: 'aktif',
        });

        await notifySafe(knex, {
            user_id: userId,
            judul: 'Ditugaskan sebagai PIC',
            pesan: 'Anda ditugaskan sebagai PIC pelaksana paket.',
            entity_type: 'pic',
            entity_id: result.pic_id,
        });

        return {
            result: {
                ok: true,
                pic_id: result.pic_id,
                paket_id: paketId,
                user_id: userId,
                pic_status: 'aktif',
            },
            message: 'PIC ditugaskan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Picklist paket untuk penetapan. */
async function penetapanPaketPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'paket');
    const tenantId = await tenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('paket as p').where({ 'p.tenant_id': tenantId });
    q = applyKeywordIlike(q, keyword, ['p.paket_judul']);

    /** Sertakan flag punya evaluasi_hasil / penetapan bila tabel ada. */
    const hasHasil = await knex.schema.hasTable('evaluasi_hasil');
    const hasPenetapan = await knex.schema.hasTable('penetapan');

    const selectCols: (string | Knex.Raw)[] = [
        'p.paket_id',
        'p.paket_judul',
        'p.paket_status',
        'p.updated_at',
    ];

    if (hasHasil) {
        selectCols.push(
            knex.raw(
                `(EXISTS (SELECT 1 FROM evaluasi_hasil eh WHERE eh.paket_id = p.paket_id AND eh.tenant_id = p.tenant_id)) as punya_evaluasi_hasil`,
            ),
        );
    }
    if (hasPenetapan) {
        selectCols.push(
            knex.raw(
                `(SELECT pn.penetapan_status FROM penetapan pn WHERE pn.paket_id = p.paket_id AND pn.tenant_id = p.tenant_id LIMIT 1) as penetapan_status`,
            ),
        );
    }

    return q.orderBy('p.paket_judul', 'asc').limit(100).select(selectCols);
}

/** Picklist ranking evaluasi_hasil per paket. */
async function penetapanHasilPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    await fetchPaket(knex, tenantId, paketId);
    return fetchEvaluasiHasilRows(knex, tenantId, paketId);
}

/** Handler modul penetapan. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'user_jabatan_list':
            return userJabatanListForModule(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return dataList(knex, ctx, params);
        case 'penetapan_list':
            return penetapanList(knex, ctx, params);
        case 'penetapan_get':
            return penetapanGet(knex, ctx, params);
        case 'penetapan_rekomendasi':
            return penetapanRekomendasi(knex, ctx, params);
        case 'penetapan_tetapkan':
            return penetapanTetapkan(knex, ctx, params);
        case 'penetapan_approve':
        case 'penetapan_reject':
            return fase2Stub();
        case 'pic_list':
            return picList(knex, ctx, params);
        case 'pic_assign':
            return picAssign(knex, ctx, params);
        case 'penetapan_paket_picklist':
            return penetapanPaketPicklist(knex, ctx, params);
        case 'penetapan_hasil_picklist':
            return penetapanHasilPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
