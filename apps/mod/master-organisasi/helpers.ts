import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    listStrukturJabatan,
    picklistFwUsers,
    picklistInstansiForActor,
    refreshUserInstansi,
    STR_TABLE,
    STRUKTUR_MSG,
    trimStr,
    uuidOrNull,
} from '../_shared/eprocStruktur.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher. */
export type OrgCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
};

/** tenant_id sesi. */
export function tenantOf(ctx: OrgCtx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Daftar unit kerja per instansi. */
export async function listOrganisasi(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    return knex(`${STR_TABLE.organisasi} as o`)
        .leftJoin(`${STR_TABLE.organisasi} as p`, 'p.organisasi_id', 'o.parent_id')
        .where('o.tenant_id', tenantId)
        .where('o.instansi_id', instansiId)
        .select(
            'o.organisasi_id',
            'o.instansi_id',
            'o.parent_id',
            'o.organisasi_kode',
            'o.organisasi_nama',
            'o.organisasi_nama_singkat',
            'o.level_sort',
            'o.active',
            knex.raw('p.organisasi_nama AS nama_parent'),
        )
        .orderBy('o.organisasi_kode');
}

/** Simpan unit kerja. */
export async function saveOrganisasi(
    knex: Knex,
    ctx: OrgCtx,
    mode: 'insert' | 'update',
    raw: Record<string, unknown>,
) {
    const tenantId = tenantOf(ctx);
    const instansiId = uuidOrNull(raw.instansi_id);
    const kode = trimStr(raw.organisasi_kode);
    const nama = trimStr(raw.organisasi_nama);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    if (!kode) throw errValidate(STRUKTUR_MSG.KODE_REQUIRED);
    if (!nama) throw errValidate(STRUKTUR_MSG.NAMA_REQUIRED);
    const parentId = uuidOrNull(raw.parent_id);
    const levelSort = raw.level_sort != null && raw.level_sort !== '' ? Number(raw.level_sort) : 1;
    const inst = await knex(STR_TABLE.instansi)
        .where({ instansi_id: instansiId, tenant_id: tenantId })
        .first('instansi_id', 'level_instansi_id');
    if (!inst) throw errValidate('Instansi tidak ditemukan.');

    if (mode === 'insert') {
        const dup = await knex(STR_TABLE.organisasi)
            .where({ instansi_id: instansiId, organisasi_kode: kode })
            .first('organisasi_id');
        if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
        const organisasiId = randomUUID();
        await knex(STR_TABLE.organisasi).insert({
            organisasi_id: organisasiId,
            tenant_id: tenantId,
            instansi_id: instansiId,
            instansi_level_id: inst.level_instansi_id ?? null,
            parent_id: parentId,
            organisasi_kode: kode,
            organisasi_nama: nama,
            organisasi_nama_singkat: trimStr(raw.organisasi_nama_singkat) || null,
            level_sort: Number.isFinite(levelSort) ? levelSort : 1,
            active: 1,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        });
        await writeAudit(knex, {
            tenantId,
            entity: 'organisasi',
            id: organisasiId,
            action: 'insert',
            after: { kode, nama },
            userId: ctx.userId,
        });
        return { ok: true, organisasi_id: organisasiId };
    }

    const organisasiId = uuidOrNull(raw.organisasi_id);
    if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
    if (parentId === organisasiId) throw errValidate(STRUKTUR_MSG.PARENT_SELF);
    const dup = await knex(STR_TABLE.organisasi)
        .where({ instansi_id: instansiId, organisasi_kode: kode })
        .whereNot('organisasi_id', organisasiId)
        .first('organisasi_id');
    if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
    const n = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, tenant_id: tenantId })
        .update({
            parent_id: parentId,
            organisasi_kode: kode,
            organisasi_nama: nama,
            organisasi_nama_singkat: trimStr(raw.organisasi_nama_singkat) || null,
            level_sort: Number.isFinite(levelSort) ? levelSort : 1,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    if (!n) throw errValidate('Data tidak ditemukan.');
    return { ok: true, organisasi_id: organisasiId };
}

/** Hapus unit jika tidak punya anak/jabatan. */
export async function deleteOrganisasi(knex: Knex, ctx: OrgCtx, organisasiId: string) {
    const tenantId = tenantOf(ctx);
    const childN = Number(
        (await knex(STR_TABLE.organisasi).where({ parent_id: organisasiId }).count('* as c').first())?.c ?? 0,
    );
    if (childN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const jabN = Number(
        (await knex(STR_TABLE.jabatan).where({ organisasi_id: organisasiId }).count('* as c').first())?.c ?? 0,
    );
    if (jabN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.organisasi).where({ organisasi_id: organisasiId, tenant_id: tenantId }).del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    return { ok: true };
}

/** Simpan jabatan. */
export async function saveJabatan(
    knex: Knex,
    ctx: OrgCtx,
    mode: 'insert' | 'update',
    raw: Record<string, unknown>,
) {
    const tenantId = tenantOf(ctx);
    const organisasiId = uuidOrNull(raw.organisasi_id);
    const kode = trimStr(raw.jabatan_kode);
    const nama = trimStr(raw.jabatan_nama);
    if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
    if (!kode) throw errValidate(STRUKTUR_MSG.KODE_REQUIRED);
    if (!nama) throw errValidate(STRUKTUR_MSG.NAMA_REQUIRED);
    const org = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, tenant_id: tenantId })
        .first();
    if (!org) throw errValidate('Unit kerja tidak ditemukan.');
    const statusKepala = Number(raw.status_kepala) === 1 ? 1 : 0;
    const levelSort = raw.level_sort != null && raw.level_sort !== '' ? Number(raw.level_sort) : org.level_sort;

    if (mode === 'insert') {
        const dup = await knex(STR_TABLE.jabatan)
            .where({ instansi_id: org.instansi_id, jabatan_kode: kode })
            .first('jabatan_id');
        if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
        const jabatanId = randomUUID();
        await knex(STR_TABLE.jabatan).insert({
            jabatan_id: jabatanId,
            tenant_id: tenantId,
            instansi_id: org.instansi_id,
            organisasi_id: organisasiId,
            organisasi_kode: org.organisasi_kode,
            jabatan_kode: kode,
            jabatan_nama: nama,
            jabatan_singkat: trimStr(raw.jabatan_singkat) || null,
            status_kepala: statusKepala,
            level_sort: levelSort,
            active: 1,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        });
        return { ok: true, jabatan_id: jabatanId };
    }

    const jabatanId = uuidOrNull(raw.jabatan_id);
    if (!jabatanId) throw errValidate(STRUKTUR_MSG.JABATAN_ID_REQUIRED);
    const dup = await knex(STR_TABLE.jabatan)
        .where({ instansi_id: org.instansi_id, jabatan_kode: kode })
        .whereNot('jabatan_id', jabatanId)
        .first('jabatan_id');
    if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
    const n = await knex(STR_TABLE.jabatan)
        .where({ jabatan_id: jabatanId, tenant_id: tenantId })
        .update({
            jabatan_kode: kode,
            jabatan_nama: nama,
            jabatan_singkat: trimStr(raw.jabatan_singkat) || null,
            status_kepala: statusKepala,
            level_sort: levelSort,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    if (!n) throw errValidate('Data tidak ditemukan.');
    return { ok: true, jabatan_id: jabatanId };
}

/** Hapus jabatan jika tidak ada pejabat aktif. */
export async function deleteJabatan(knex: Knex, ctx: OrgCtx, jabatanId: string) {
    const tenantId = tenantOf(ctx);
    const ujN = Number(
        (await knex(STR_TABLE.userJabatan).where({ jabatan_id: jabatanId, active: 1 }).count('* as c').first())?.c ?? 0,
    );
    if (ujN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.jabatan).where({ jabatan_id: jabatanId, tenant_id: tenantId }).del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    return { ok: true };
}

/** Assign pejabat ke jabatan. */
export async function insertUserJabatan(knex: Knex, ctx: OrgCtx, raw: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const userId = trimStr(raw.user_id);
    const jabatanId = uuidOrNull(raw.jabatan_id);
    const organisasiId = uuidOrNull(raw.organisasi_id);
    if (!userId) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
    if (!jabatanId) throw errValidate(STRUKTUR_MSG.JABATAN_ID_REQUIRED);
    if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
    const jab = await knex(STR_TABLE.jabatan).where({ jabatan_id: jabatanId, tenant_id: tenantId }).first();
    const org = await knex(STR_TABLE.organisasi).where({ organisasi_id: organisasiId, tenant_id: tenantId }).first();
    if (!jab || !org) throw errValidate('Jabatan atau unit tidak ditemukan.');

    const existingPrimary = await knex(STR_TABLE.userJabatan)
        .where({ user_id: userId, tenant_id: tenantId, active: 1, is_primary: 1 })
        .first('user_jabatan_id');
    const isPrimary = existingPrimary ? 0 : 1;
    const id = randomUUID();
    await knex(STR_TABLE.userJabatan).insert({
        user_jabatan_id: id,
        tenant_id: tenantId,
        user_id: userId,
        instansi_id: org.instansi_id,
        organisasi_id: organisasiId,
        jabatan_id: jabatanId,
        waktu_mulai: new Date(),
        active: 1,
        is_primary: isPrimary,
        jabatan_nama: jab.jabatan_nama,
        jabatan_kode: jab.jabatan_kode,
        organisasi_nama: org.organisasi_nama,
        organisasi_kode: org.organisasi_kode,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    await refreshUserInstansi(knex, userId, tenantId);
    return { ok: true, user_jabatan_id: id };
}

/** Akhiri penugasan. */
export async function deleteUserJabatan(knex: Knex, ctx: OrgCtx, raw: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const userJabatanId = uuidOrNull(raw.user_jabatan_id);
    if (!userJabatanId) throw errValidate('Penugasan wajib dipilih.');
    const row = await knex(STR_TABLE.userJabatan)
        .where({ user_jabatan_id: userJabatanId, tenant_id: tenantId })
        .first();
    if (!row) throw errValidate('Data tidak ditemukan.');
    await knex(STR_TABLE.userJabatan)
        .where({ user_jabatan_id: userJabatanId })
        .update({
            active: 0,
            waktu_selesai: knex.fn.now(),
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    await refreshUserInstansi(knex, String(row.user_id), tenantId);
    return { ok: true };
}

/** Cari jabatan se-instansi. */
export async function searchJabatan(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    const keyword = trimStr(params.keyword);
    let q = knex(`${STR_TABLE.jabatan} as j`)
        .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'j.organisasi_id')
        .where('j.tenant_id', tenantId)
        .where('j.instansi_id', instansiId)
        .where('j.active', 1)
        .select('j.jabatan_id', 'j.jabatan_kode', 'j.jabatan_nama', 'o.organisasi_nama', 'o.organisasi_id');
    if (keyword) {
        q = applyKeywordIlike(q, keyword, ['j.jabatan_nama', 'j.jabatan_kode', 'o.organisasi_nama']);
    }
    return q.orderBy('j.jabatan_kode').limit(50);
}

/** Picklist instansi tenant. */
export async function picklistInstansiTenant(knex: Knex, ctx: OrgCtx) {
    const tenantId = tenantOf(ctx);
    return knex(STR_TABLE.instansi)
        .where({ tenant_id: tenantId })
        .select('instansi_id', 'instansi_kode', 'instansi_nama', 'instansi_singkat')
        .orderBy('instansi_kode');
}

/** Picklist jenjang unit — filter `level_instansi_id` instansi (katalog), bukan instansi_id. */
export async function picklistLevel(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    let levelId = uuidOrNull(params.level_instansi_id);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!levelId && instansiId) {
        const inst = await knex(STR_TABLE.instansi)
            .where({ instansi_id: instansiId, tenant_id: tenantId })
            .first('level_instansi_id');
        levelId = inst?.level_instansi_id != null ? String(inst.level_instansi_id) : null;
    }
    let q = knex(`${STR_TABLE.organisasiLevel} as ol`)
        .innerJoin(`${STR_TABLE.instansiLevel} as il`, 'il.instansi_level_id', 'ol.instansi_level_id')
        .where('ol.tenant_id', tenantId)
        .select(
            'ol.organisasi_level_id',
            'ol.organisasi_level_nama',
            'ol.organisasi_level_sort',
            'ol.instansi_level_id',
            'il.instansi_id',
        );
    if (levelId) q = q.andWhere('ol.instansi_level_id', levelId);
    return q.orderBy('ol.organisasi_level_sort');
}

/** Picklist parent unit. */
export async function picklistParentOrg(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    const excludeId = uuidOrNull(params.exclude_id);
    let q = knex(STR_TABLE.organisasi)
        .where({ tenant_id: tenantId, instansi_id: instansiId, active: 1 })
        .select('organisasi_id', 'organisasi_kode', 'organisasi_nama')
        .orderBy('organisasi_kode');
    if (excludeId) q = q.whereNot('organisasi_id', excludeId);
    return q;
}

export { listStrukturJabatan, picklistFwUsers, picklistInstansiForActor };
