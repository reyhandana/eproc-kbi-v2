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
import { resolveActorTenantId } from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { resolveJabatanKode } from './jabatanKode.js';

/** Context dispatcher. */
export type OrgCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
};

/** tenant_id konfigurasi dari jabatan aktif. */
export async function tenantOf(
    knex: Knex,
    ctx: OrgCtx,
    params: Record<string, unknown> = {},
): Promise<string> {
    return resolveActorTenantId(knex, ctx.userId, params);
}

/** Daftar unit kerja per instansi. */
export async function listOrganisasi(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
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
    const tenantId = await tenantOf(knex, ctx, raw);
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
    const tenantId = await tenantOf(knex, ctx, {});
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
    const tenantId = await tenantOf(knex, ctx, raw);
    const organisasiId = uuidOrNull(raw.organisasi_id);
    const nama = trimStr(raw.jabatan_nama);
    if (!organisasiId) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
    if (!nama) throw errValidate(STRUKTUR_MSG.NAMA_REQUIRED);
    const org = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: organisasiId, tenant_id: tenantId })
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
        return { ok: true, jabatan_id: newId, jabatan_kode: kode };
    }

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
    return { ok: true, jabatan_id: jabatanId, jabatan_kode: kode };
}

/** Hapus jabatan jika tidak ada pejabat aktif. */
export async function deleteJabatan(knex: Knex, ctx: OrgCtx, jabatanId: string) {
    const tenantId = await tenantOf(knex, ctx, {});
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
    const tenantId = await tenantOf(knex, ctx, raw);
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
    await refreshUserInstansi(knex, userId, tenantId);
    return { ok: true, user_jabatan_id: id };
}

/** Akhiri penugasan. */
export async function deleteUserJabatan(knex: Knex, ctx: OrgCtx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const userJabatanId = uuidOrNull(raw.user_jabatan_id);
    if (!userJabatanId) throw errValidate('Penugasan wajib dipilih.');
    const row = await knex(STR_TABLE.userJabatan).where({ user_jabatan_id: userJabatanId }).first();
    if (!row) throw errValidate('Data tidak ditemukan.');
    // Batasi hapus ke penempatan di instansi yang sama dengan unit jabatan (bukan tenant_id).
    if (row.instansi_id != null) {
        const orgOfRow = await knex(STR_TABLE.organisasi)
            .where({ organisasi_id: row.organisasi_id, tenant_id: tenantId })
            .first('organisasi_id');
        if (!orgOfRow) throw errValidate('Data tidak ditemukan.');
    }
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

/** Cari jabatan / pejabat se-instansi (nama/kode jabatan, unit, atau nama pejabat). */
export async function searchJabatan(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    const keyword = trimStr(params.keyword);
    if (!keyword) return [];

    /** Hit dari nama/kode jabatan atau unit. */
    const jabRows = await applyKeywordIlike(
        knex(`${STR_TABLE.jabatan} as j`)
            .innerJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'j.organisasi_id')
            .where('j.tenant_id', tenantId)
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
            .where('j.tenant_id', tenantId)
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
    const tenantId = await tenantOf(knex, ctx, params);
    return knex(STR_TABLE.instansi)
        .where({ tenant_id: tenantId })
        .select('instansi_id', 'instansi_kode', 'instansi_nama', 'instansi_singkat')
        .orderBy('instansi_kode');
}

/** Picklist jenjang unit — filter `level_instansi_id` instansi (katalog), bukan instansi_id. */
export async function picklistLevel(knex: Knex, ctx: OrgCtx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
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
    const tenantId = await tenantOf(knex, ctx, params);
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
