import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { catalogInstansiLevelQuery } from '../_shared/eprocMasterConfigTenant.js';
import {
    configTenantForInstansiRow,
    masterInstansiId,
    masterInstansiIdList,
} from '../_shared/eprocMasterInstansiScope.js';
import { STR_TABLE, STRUKTUR_MSG, trimStr, uuidOrNull } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Katalog level instansi global (`instansi_id` NULL). */
function catalogInstansiLevel(knex: Knex) {
    return catalogInstansiLevelQuery(knex);
}


/** Payload instansi dari form. */
function parseInstansiPayload(raw: Record<string, unknown>) {
    const instansiKode = trimStr(raw.instansi_kode);
    const instansiNama = trimStr(raw.instansi_nama);
    if (!instansiKode) throw errValidate(STRUKTUR_MSG.KODE_REQUIRED);
    if (!instansiNama) throw errValidate(STRUKTUR_MSG.NAMA_REQUIRED);
    const levelInstansiId = uuidOrNull(raw.level_instansi_id);
    if (!levelInstansiId) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
    return {
        instansi_kode: instansiKode,
        instansi_nama: instansiNama,
        instansi_singkat: trimStr(raw.instansi_singkat) || null,
        instansi_alamat: trimStr(raw.instansi_alamat) || null,
        parent_id: uuidOrNull(raw.parent_id),
        level_instansi_id: levelInstansiId,
    };
}

/** Katalog default level instansi (Pusat / Regional / Cabang) per tenant. */
const DEFAULT_INSTANSI_LEVELS = [
    { nama: 'Pusat', sort: 1 },
    { nama: 'Regional', sort: 2 },
    { nama: 'Cabang', sort: 3 },
] as const;

/** Pastikan katalog Pusat/Regional/Cabang ada (instansi_id NULL). */
async function ensureDefaultInstansiLevels(knex: Knex, userId: string): Promise<void> {
    const now = knex.fn.now();
    for (const item of DEFAULT_INSTANSI_LEVELS) {
        const existing = await catalogInstansiLevel(knex)
            .where({ instansi_level_nama: item.nama })
            .first('instansi_level_id');
        if (existing) continue;
        try {
            await knex(STR_TABLE.instansiLevel).insert({
                instansi_level_id: randomUUID(),
                instansi_id: null,
                instansi_level_nama: item.nama,
                instansi_level_sort: item.sort,
                created_by: userId,
                updated_by: userId,
                created_at: now,
                updated_at: now,
            });
        } catch {
            const again = await catalogInstansiLevel(knex)
                .where({ instansi_level_nama: item.nama })
                .first('instansi_level_id');
            if (!again) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
        }
    }
}

/** Validasi level ada di katalog global. */
async function assertLevelInCatalog(knex: Knex, levelId: string): Promise<void> {
    const row = await catalogInstansiLevel(knex)
        .where({ instansi_level_id: levelId })
        .first('instansi_level_id');
    if (!row) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
}

/** Pastikan `instansi_id` ada dalam akses actor. */
async function assertInstansiInScope(
    knex: Knex,
    userId: string,
    instansiId: string,
    params: Record<string, unknown>,
): Promise<void> {
    const allowed = await masterInstansiIdList(knex, userId, params);
    if (!allowed.includes(instansiId)) throw errValidate('Data tidak ditemukan.');
}

/** Daftar instansi menurut `instansi_id` actor (bukan filter `tenant_id`). */
async function listInstansi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const scopeIds = await masterInstansiIdList(knex, ctx.userId, params);
    const keyword = trimStr(params.keyword);
    let qb = knex(`${STR_TABLE.instansi} as a`)
        .leftJoin(`${STR_TABLE.instansiLevel} as b`, 'b.instansi_level_id', 'a.level_instansi_id')
        .leftJoin(`${STR_TABLE.instansi} as c`, 'c.instansi_id', 'a.parent_id')
        .whereIn('a.instansi_id', scopeIds)
        .select(
            'a.instansi_id',
            'a.instansi_kode',
            'a.instansi_nama',
            'a.instansi_singkat',
            'a.instansi_alamat',
            'a.level_instansi_id',
            'a.parent_id',
            knex.raw('b.instansi_level_nama AS level_instansi'),
            knex.raw('b.instansi_level_sort AS level_sort'),
            knex.raw('c.instansi_nama AS parent_nama'),
        );
    if (keyword) {
        qb = applyKeywordIlike(qb, keyword, [
            'a.instansi_kode',
            'a.instansi_nama',
            'a.instansi_singkat',
            'a.instansi_alamat',
            'b.instansi_level_nama',
            'c.instansi_nama',
        ]);
    }
    return qb.orderByRaw('b.instansi_level_sort NULLS LAST, a.instansi_kode ASC');
}

/** Tambah instansi; level diambil dari katalog (bukan dibuat otomatis). */
async function insertInstansi(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const actorInstansiId = await masterInstansiId(knex, ctx.userId, raw);
    const configTenantId = await configTenantForInstansiRow(knex, actorInstansiId);
    const scopeIds = await masterInstansiIdList(knex, ctx.userId, raw);
    await ensureDefaultInstansiLevels(knex, ctx.userId);
    const payload = parseInstansiPayload(raw);
    await assertLevelInCatalog(knex, payload.level_instansi_id);
    const dup = await knex(STR_TABLE.instansi)
        .whereIn('instansi_id', scopeIds)
        .where({ instansi_kode: payload.instansi_kode })
        .first('instansi_id');
    if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);

    const instansiId = randomUUID();
    const now = knex.fn.now();
    await knex.transaction(async (trx) => {
        await trx(STR_TABLE.instansi).insert({
            instansi_id: instansiId,
            tenant_id: configTenantId,
            instansi_kode: payload.instansi_kode,
            instansi_nama: payload.instansi_nama,
            instansi_singkat: payload.instansi_singkat,
            instansi_alamat: payload.instansi_alamat,
            parent_id: payload.parent_id,
            level_instansi_id: payload.level_instansi_id,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await writeAudit(trx, {
            tenantId: configTenantId,
            entity: 'instansi',
            id: instansiId,
            action: 'insert',
            after: payload,
            userId: ctx.userId,
        });
    });
    return { ok: true, instansi_id: instansiId };
}

/** Ubah instansi. */
async function updateInstansi(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const instansiId = uuidOrNull(raw.instansi_id);
    if (!instansiId) throw errValidate('Instansi wajib dipilih.');
    await assertInstansiInScope(knex, ctx.userId, instansiId, raw);
    const configTenantId = await configTenantForInstansiRow(knex, instansiId);
    const scopeIds = await masterInstansiIdList(knex, ctx.userId, raw);
    const payload = parseInstansiPayload(raw);
    await assertLevelInCatalog(knex, payload.level_instansi_id);
    if (payload.parent_id === instansiId) throw errValidate(STRUKTUR_MSG.PARENT_SELF);
    const dup = await knex(STR_TABLE.instansi)
        .whereIn('instansi_id', scopeIds)
        .where({ instansi_kode: payload.instansi_kode })
        .whereNot('instansi_id', instansiId)
        .first('instansi_id');
    if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
    const n = await knex(STR_TABLE.instansi)
        .where({ instansi_id: instansiId })
        .update({
            ...payload,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    if (!n) throw errValidate('Data tidak ditemukan.');
    await writeAudit(knex, {
        tenantId: configTenantId,
        entity: 'instansi',
        id: instansiId,
        action: 'update',
        after: payload,
        userId: ctx.userId,
    });
    return { ok: true, instansi_id: instansiId };
}

/** Hapus instansi jika tidak ada rujukan. */
async function deleteInstansi(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const instansiId = uuidOrNull(raw.instansi_id);
    if (!instansiId) throw errValidate('Instansi wajib dipilih.');
    await assertInstansiInScope(knex, ctx.userId, instansiId, raw);
    const configTenantId = await configTenantForInstansiRow(knex, instansiId);
    const orgN = Number(
        (await knex(STR_TABLE.organisasi).where({ instansi_id: instansiId }).count('* as c').first())?.c ?? 0,
    );
    if (orgN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const uiN = Number(
        (await knex(STR_TABLE.userInstansi).where({ instansi_id: instansiId }).count('* as c').first())?.c ?? 0,
    );
    if (uiN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const childN = Number(
        (await knex(STR_TABLE.instansi).where({ parent_id: instansiId }).count('* as c').first())?.c ?? 0,
    );
    if (childN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.instansi).where({ instansi_id: instansiId }).del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    await writeAudit(knex, {
        tenantId: configTenantId,
        entity: 'instansi',
        id: instansiId,
        action: 'delete',
        userId: ctx.userId,
    });
    return { ok: true };
}

/** Picklist katalog level instansi (urut sort), alias kolom selaras eoffice. */
async function picklistLevelInstansi(knex: Knex, ctx: Ctx, _params: Record<string, unknown> = {}) {
    await ensureDefaultInstansiLevels(knex, ctx.userId);
    return catalogInstansiLevel(knex)
        .select(
            'instansi_level_id',
            'instansi_level_nama',
            'instansi_level_sort',
            knex.raw('instansi_level_nama AS level_instansi'),
            knex.raw('instansi_level_sort AS sort'),
        )
        .orderBy('instansi_level_sort')
        .orderBy('instansi_level_nama');
}

/** Picklist parent: instansi dengan sort level di bawah level terpilih. */
async function picklistParent(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const scopeIds = await masterInstansiIdList(knex, ctx.userId, params);
    const levelId = uuidOrNull(params.level_instansi_id);
    const excludeId = uuidOrNull(params.exclude_id);
    if (!levelId) return [];
    const lvl = await catalogInstansiLevel(knex)
        .where({ instansi_level_id: levelId })
        .first('instansi_level_sort');
    const sort = lvl?.instansi_level_sort != null ? Number(lvl.instansi_level_sort) : null;
    if (sort == null) return [];

    let q = knex(`${STR_TABLE.instansi} as a`)
        .innerJoin(`${STR_TABLE.instansiLevel} as b`, 'b.instansi_level_id', 'a.level_instansi_id')
        .whereIn('a.instansi_id', scopeIds)
        .where('b.instansi_level_sort', '<', sort)
        .select(
            'a.instansi_id',
            'a.instansi_nama',
            'a.instansi_kode',
            knex.raw('b.instansi_level_nama AS level_instansi'),
            knex.raw('b.instansi_level_sort AS sort'),
        )
        .orderBy('b.instansi_level_sort')
        .orderBy('a.instansi_kode');
    if (excludeId) q = q.whereNot('a.instansi_id', excludeId);
    return q;
}

/** Handler modul master-instansi. */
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
        case 'data_list':
            return await listInstansi(knex, ctx, params);
        case 'data_insert':
            return { result: await insertInstansi(knex, ctx, params), message: 'Instansi berhasil ditambahkan' };
        case 'data_update':
            return { result: await updateInstansi(knex, ctx, params), message: 'Instansi berhasil diubah' };
        case 'data_delete':
            return { result: await deleteInstansi(knex, ctx, params), message: 'Instansi dihapus' };
        case 'picklist_level_instansi':
            return await picklistLevelInstansi(knex, ctx);
        case 'picklist_parent':
            return await picklistParent(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
