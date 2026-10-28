import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    getActorInstansiId,
    listStrukturJabatan,
    picklistFwUsers,
    picklistInstansiForActor,
    refreshUserInstansi,
    STR_TABLE,
    STRUKTUR_MSG,
    trimStr,
    uuidOrNull,
} from '../_shared/eprocStruktur.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { resolveJabatanKode } from './jabatanKode.js';

/** Context dispatcher. */
export type OrgCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
};

/** Tenant konfigurasi MD dari instansi actor (`user_instansi`), bukan jabatan aktif. */
async function configTenantOf(
    knex: Knex,
    ctx: OrgCtx,
    params: Record<string, unknown> = {},
): Promise<string> {
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: uuidOrNull(params.instansi_id),
    });
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    const row = await knex(STR_TABLE.instansi)
        .where({ instansi_id: instansiId })
        .first('tenant_id');
    const tid = trimStr(row?.tenant_id);
    if (!tid) throw errValidate('Instansi tidak ditemukan.');
    return tid;
}

/**
 * Instansi efektif untuk baca/tulis organisasi & jabatan:
 * `instansi_id` payload bila diizinkan `user_instansi`, else dari login.
 */
async function scopeInstansiId(
    knex: Knex,
    ctx: OrgCtx,
    params: Record<string, unknown>,
): Promise<string> {
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: uuidOrNull(params.instansi_id),
    });
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    return instansiId;
}

/** Daftar unit kerja per instansi. */
export async function listOrganisasi(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const instansiId = await scopeInstansiId(knex, ctx, params);
    return knex(`${STR_TABLE.organisasi} as o`)
        .leftJoin(`${STR_TABLE.organisasi} as p`, 'p.organisasi_id', 'o.parent_id')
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
    const configTenantId = await configTenantOf(knex, ctx, raw);
    const instansiId = await scopeInstansiId(knex, ctx, raw);
    const kode = trimStr(raw.organisasi_kode);
    const nama = trimStr(raw.organisasi_nama);
    if (!kode) throw errValidate(STRUKTUR_MSG.KODE_REQUIRED);
    if (!nama) throw errValidate(STRUKTUR_MSG.NAMA_REQUIRED);
    const parentId = uuidOrNull(raw.parent_id);
    const levelSort = raw.level_sort != null && raw.level_sort !== '' ? Number(raw.level_sort) : 1;
    const inst = await knex(STR_TABLE.instansi)
        .where({ instansi_id: instansiId })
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
            tenantId: configTenantId,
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
        .where({ organisasi_id: organisasiId, instansi_id: instansiId })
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
export async function deleteOrganisasi(
    knex: Knex,
    ctx: OrgCtx,
    organisasiId: string,
    params: Record<string, unknown> = {},
) {
    const instansiId = await scopeInstansiId(knex, ctx, params);
    const childN = Number(
        (await knex(STR_TABLE.organisasi).where({ parent_id: organisasiId }).count('* as c').first())?.c ?? 0,
    );
    if (childN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const jabN = Number(
        (await knex(STR_TABLE.jabatan).where({ organisasi_id: organisasiId }).count('* as c').first())?.c ?? 0,
    );
    if (jabN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, instansi_id: instansiId })
        .del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    return { ok: true };
}

/** Daftar jabatan_kode pada unit (untuk auto-suffix). */
async function listJabatanKodeInUnit(
    knex: Knex,
    organisasiId: string,
    excludeJabatanId: string | null,
) {
    let q = knex(STR_TABLE.jabatan).where({ organisasi_id: organisasiId }).select('jabatan_kode');
    if (excludeJabatanId) q = q.whereNot('jabatan_id', excludeJabatanId);
    const rows = await q;
    return rows.map((r) => String(r.jabatan_kode ?? ''));
}

/** Simpan jabatan (kode: kepala = unit; non-kepala = unit.XXXX). */
export async function saveJabatan(
    knex: Knex,
    ctx: OrgCtx,
    mode: 'insert' | 'update',
    raw: Record<string, unknown>,
) {
    const instansiId = await scopeInstansiId(knex, ctx, raw);
    const organisasiId = uuidOrNull(raw.organisasi_id);
    const nama = trimStr(raw.jabatan_nama);
    if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
    if (!nama) throw errValidate(STRUKTUR_MSG.NAMA_REQUIRED);
    const org = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, instansi_id: instansiId })
        .first();
    if (!org) throw errValidate('Unit kerja tidak ditemukan.');
    const statusKepala = Number(raw.status_kepala) === 1 ? 1 : 0;
    const levelSort = raw.level_sort != null && raw.level_sort !== '' ? Number(raw.level_sort) : org.level_sort;
    const jabatanId = mode === 'update' ? uuidOrNull(raw.jabatan_id) : null;
    if (mode === 'update' && !jabatanId) throw errValidate(STRUKTUR_MSG.JABATAN_ID_REQUIRED);

    // Satu kepala per unit.
    if (statusKepala === 1) {
        let kepalaQ = knex(STR_TABLE.jabatan).where({
            organisasi_id: organisasiId,
            status_kepala: 1,
        });
        if (jabatanId) kepalaQ = kepalaQ.whereNot('jabatan_id', jabatanId);
        const otherKepala = await kepalaQ.first('jabatan_id');
        if (otherKepala) {
            throw errValidate('Unit ini sudah punya jabatan kepala. Ubah atau hapus yang lama terlebih dahulu.');
        }
    }

    const existingKodes = await listJabatanKodeInUnit(knex, organisasiId, jabatanId);
    const resolved = resolveJabatanKode({
        orgKode: String(org.organisasi_kode ?? ''),
        statusKepala,
        jabatanKode: raw.jabatan_kode,
        jabatanKodeSuffix: raw.jabatan_kode_suffix,
        existingKodes,
    });
    if (!resolved.ok) throw errValidate(resolved.message);
    const kode = resolved.kode;

    if (mode === 'insert') {
        const dup = await knex(STR_TABLE.jabatan)
            .where({ instansi_id: org.instansi_id, jabatan_kode: kode })
            .first('jabatan_id');
        if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
        const newId = randomUUID();
        await knex(STR_TABLE.jabatan).insert({
            jabatan_id: newId,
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
        return { ok: true, jabatan_id: newId, jabatan_kode: kode };
    }

    const dup = await knex(STR_TABLE.jabatan)
        .where({ instansi_id: org.instansi_id, jabatan_kode: kode })
        .whereNot('jabatan_id', jabatanId)
        .first('jabatan_id');
    if (dup) throw errValidate(STRUKTUR_MSG.DUP_KODE);
    const n = await knex(STR_TABLE.jabatan)
        .where({ jabatan_id: jabatanId, instansi_id: instansiId })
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
    return { ok: true, jabatan_id: jabatanId, jabatan_kode: kode };
}

/** Hapus jabatan jika tidak ada pejabat aktif. */
export async function deleteJabatan(
    knex: Knex,
    ctx: OrgCtx,
    jabatanId: string,
    params: Record<string, unknown> = {},
) {
    const instansiId = await scopeInstansiId(knex, ctx, params);
    const ujN = Number(
        (await knex(STR_TABLE.userJabatan).where({ jabatan_id: jabatanId, active: 1 }).count('* as c').first())?.c ?? 0,
    );
    if (ujN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.jabatan).where({ jabatan_id: jabatanId, instansi_id: instansiId }).del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    return { ok: true };
}

/** Assign pejabat ke jabatan. */
export async function insertUserJabatan(knex: Knex, ctx: OrgCtx, raw: Record<string, unknown>) {
    const instansiId = await scopeInstansiId(knex, ctx, raw);
    const configTenantId = await configTenantOf(knex, ctx, raw);
    const userId = trimStr(raw.user_id);
    const jabatanId = uuidOrNull(raw.jabatan_id);
    const organisasiId = uuidOrNull(raw.organisasi_id);
    if (!userId) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
    if (!jabatanId) throw errValidate(STRUKTUR_MSG.JABATAN_ID_REQUIRED);
    if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
    const jab = await knex(STR_TABLE.jabatan)
        .where({ jabatan_id: jabatanId, instansi_id: instansiId })
        .first();
    const org = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, instansi_id: instansiId })
        .first();
    if (!jab || !org) throw errValidate('Jabatan atau unit tidak ditemukan.');

    const existingPrimary = await knex(STR_TABLE.userJabatan)
        .where({ user_id: userId, active: 1, is_primary: 1 })
        .first('user_jabatan_id');
    const isPrimary = existingPrimary ? 0 : 1;
    const id = randomUUID();
    await knex(STR_TABLE.userJabatan).insert({
        user_jabatan_id: id,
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
    await refreshUserInstansi(knex, userId, configTenantId);
    return { ok: true, user_jabatan_id: id };
}

/** Akhiri penugasan. */
export async function deleteUserJabatan(knex: Knex, ctx: OrgCtx, raw: Record<string, unknown>) {
    const instansiId = await scopeInstansiId(knex, ctx, raw);
    const configTenantId = await configTenantOf(knex, ctx, raw);
    const userJabatanId = uuidOrNull(raw.user_jabatan_id);
    if (!userJabatanId) throw errValidate('Penugasan wajib dipilih.');
    const row = await knex(STR_TABLE.userJabatan).where({ user_jabatan_id: userJabatanId }).first();
    if (!row) throw errValidate('Data tidak ditemukan.');
    if (row.instansi_id != null && String(row.instansi_id) !== instansiId) {
        throw errValidate('Data tidak ditemukan.');
    }
    await knex(STR_TABLE.userJabatan)
        .where({ user_jabatan_id: userJabatanId })
        .update({
            active: 0,
            waktu_selesai: knex.fn.now(),
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    await refreshUserInstansi(knex, String(row.user_id), configTenantId);
    return { ok: true };
}

/** Cari jabatan / pejabat se-instansi (nama/kode jabatan, unit, atau nama pejabat). */
export async function searchJabatan(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const instansiId = await scopeInstansiId(knex, ctx, params);
    const keyword = trimStr(params.keyword);
    if (!keyword) return [];

    /** Hit dari nama/kode jabatan atau unit. */
    const jabRows = await applyKeywordIlike(
        knex(`${STR_TABLE.jabatan} as j`)
            .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'j.organisasi_id')
            .where('j.instansi_id', instansiId)
            .where('j.active', 1)
            .select(
                'j.jabatan_id',
                'j.jabatan_kode',
                'j.jabatan_nama',
                'j.status_kepala',
                'o.organisasi_nama',
                'o.organisasi_kode',
                'o.organisasi_id',
                knex.raw('NULL AS pejabat_nama'),
                knex.raw('NULL AS user_jabatan_id'),
                knex.raw(`'jabatan' AS hit_kind`),
            ),
        keyword,
        ['j.jabatan_nama', 'j.jabatan_kode', 'o.organisasi_nama', 'o.organisasi_kode'],
    )
        .orderBy('j.jabatan_kode')
        .limit(30);

    /** Hit dari nama pejabat aktif. */
    const pejRows = await applyKeywordIlike(
        knex(`${STR_TABLE.userJabatan} as uj`)
            .innerJoin(`${STR_TABLE.jabatan} as j`, 'j.jabatan_id', 'uj.jabatan_id')
            .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'j.organisasi_id')
            .innerJoin('fw_users as fu', 'fu.user_id', 'uj.user_id')
            .where('uj.instansi_id', instansiId)
            .where('uj.active', 1)
            .where('j.instansi_id', instansiId)
            .where('j.active', 1)
            .select(
                'j.jabatan_id',
                'j.jabatan_kode',
                'j.jabatan_nama',
                'j.status_kepala',
                'o.organisasi_nama',
                'o.organisasi_kode',
                'o.organisasi_id',
                knex.raw('fu.nama AS pejabat_nama'),
                'uj.user_jabatan_id',
                knex.raw(`'pejabat' AS hit_kind`),
            ),
        keyword,
        ['fu.nama'],
    )
        .orderBy('fu.nama')
        .limit(30);

    const seen = new Set<string>();
    const out: Array<Record<string, unknown>> = [];
    for (const row of [...pejRows, ...jabRows]) {
        const key =
            row.hit_kind === 'pejabat'
                ? `p-${row.user_jabatan_id}`
                : `j-${row.jabatan_id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(row);
        if (out.length >= 40) break;
    }
    return out;
}

/** Picklist instansi tenant. */
export async function picklistInstansiTenant(knex: Knex, ctx: OrgCtx, params: Record<string, unknown> = {}) {
    const configTenantId = await configTenantOf(knex, ctx, params);
    return knex(STR_TABLE.instansi)
        .where({ instansi_id: configTenantId })
        .select('instansi_id', 'instansi_kode', 'instansi_nama', 'instansi_singkat')
        .orderBy('instansi_kode');
}

/** Picklist jenjang unit — filter `level_instansi_id` instansi (katalog), bukan instansi_id. */
export async function picklistLevel(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const configTenantId = await configTenantOf(knex, ctx, params);
    let levelId = uuidOrNull(params.level_instansi_id);
    const instansiId =
        uuidOrNull(params.instansi_id) ?? (await getActorInstansiId(knex, ctx.userId, {}));
    if (!levelId && instansiId) {
        const inst = await knex(STR_TABLE.instansi)
            .where({ instansi_id: instansiId })
            .first('level_instansi_id');
        levelId = inst?.level_instansi_id != null ? String(inst.level_instansi_id) : null;
    }
    let q = knex(`${STR_TABLE.organisasiLevel} as ol`)
        .innerJoin(`${STR_TABLE.instansiLevel} as il`, 'il.instansi_level_id', 'ol.instansi_level_id')
        .where('ol.instansi_id', configTenantId)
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
    const instansiId = await scopeInstansiId(knex, ctx, params);
    const excludeId = uuidOrNull(params.exclude_id);
    let q = knex(STR_TABLE.organisasi)
        .where({ instansi_id: instansiId, active: 1 })
        .select('organisasi_id', 'organisasi_kode', 'organisasi_nama')
        .orderBy('organisasi_kode');
    if (excludeId) q = q.whereNot('organisasi_id', excludeId);
    return q;
}

export { listStrukturJabatan, picklistFwUsers, picklistInstansiForActor };
