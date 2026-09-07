import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertDefaultProfilJikaDiisi,
    assertHargaOtomatisBukanSkorManual,
    assertTotalBobotSkor,
    MASTER_DATA_MSG,
    EVALUASI_METODE_STATUS,
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    KOMPONEN_SUMBER,
    KOMPONEN_TIPE,
    mergeKomponenForSave,
    parseBoolean,
    parseOptionalBobot,
    parseOptionalNumber,
    parseOptionalUuid,
    requireInt,
    requireText,
    requireUuid,
    TAHAP_KATEGORI,
    type KomponenDraft,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
}

/** Hitung baris dengan where; 0 bila tabel belum ada. */
async function countIfTable(
    knex: Knex,
    table: string,
    where: Record<string, unknown>,
): Promise<number> {
    if (!(await knex.schema.hasTable(table))) {
        return 0;
    }
    const row = await knex(table).where(where).count({ c: '*' }).first();
    return countNum(row as Record<string, unknown> | undefined);
}

/** Tolak hapus bila masih ada rujukan. */
async function assertNotReferenced(
    knex: Knex,
    checks: Array<{ table: string; where: Record<string, unknown> }>,
): Promise<void> {
    for (const check of checks) {
        const n = await countIfTable(knex, check.table, check.where);
        if (n > 0) {
            throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
        }
    }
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

/** Ubah error unik/FK/CHECK Postgres menjadi pesan pengguna (422). */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.DUPLICATE);
    }
    if (isPgForeignKeyViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Baris pertama hasil returning Knex. */
function firstReturning(rows: unknown): Record<string, unknown> {
    const list = Array.isArray(rows) ? rows : [];
    const row = list[0] as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row;
}

/** Keyword dari payload list. */
function keywordOf(params: Record<string, unknown>): string {
    return String(params.keyword ?? '').trim();
}

/** List paginasi tabel sederhana (opsional tenant + keyword). */
async function simpleList(
    knex: Knex,
    table: string,
    params: Record<string, unknown>,
    opts: {
        tenantId?: string;
        keywordCols: readonly string[];
        orderBy: string;
        extraWhere?: (q: Knex.QueryBuilder) => void;
    },
) {
    if (!(await knex.schema.hasTable(table))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(table);
    if (opts.tenantId) {
        void q.where(`${table}.tenant_id`, opts.tenantId);
    }
    opts.extraWhere?.(q);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, opts.keywordCols);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q.clone().select('*').orderBy(opts.orderBy, 'asc').offset(offset).limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Ambil satu baris tenant-scoped. */
async function getTenantRow(
    knex: Knex,
    table: string,
    pk: string,
    id: string,
    tenantId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, table);
    const row = await knex(table).where({ [pk]: id, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ambil satu baris katalog global. */
async function getGlobalRow(
    knex: Knex,
    table: string,
    pk: string,
    id: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, table);
    const row = await knex(table).where({ [pk]: id }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Jika evaluasi_metode_id diisi: milik tenant ini + boleh jadi default. */
async function assertEvaluasiMetodeDefaultFk(
    knex: Knex,
    evaluasiMetodeId: string | null,
    tenantId: string,
): Promise<void> {
    if (!evaluasiMetodeId) {
        return;
    }
    /** Profil tenant — tolak ID milik tenant lain atau yang tidak ada. */
    const profil = await getTenantRow(
        knex,
        'evaluasi_metode',
        'evaluasi_metode_id',
        evaluasiMetodeId,
        tenantId,
    );
    assertDefaultProfilJikaDiisi(evaluasiMetodeId, String(profil.evaluasi_metode_status ?? ''));
}

/** Ringkasan jumlah baris untuk data_list. */
async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const countTenant = async (table: string) => countIfTable(knex, table, { tenant_id: tenantId });
    const countGlobal = async (table: string) => {
        if (!(await knex.schema.hasTable(table))) {
            return 0;
        }
        const row = await knex(table).count({ c: '*' }).first();
        return countNum(row as Record<string, unknown> | undefined);
    };
    return {
        metode: await countTenant('metode'),
        tahap: await countGlobal('tahap'),
        metode_tahap: await countTenant('metode_tahap'),
        jenis_pengadaan: await countTenant('jenis_pengadaan'),
        kbli: await countTenant('kbli'),
        kriteria_evaluasi: await countTenant('kriteria_evaluasi'),
        dokumen_metode: await countTenant('dokumen_metode'),
        evaluasi_metode: await countTenant('evaluasi_metode'),
        evaluasi_formula: await countGlobal('evaluasi_formula'),
        bidding_tipe_ronde: await countGlobal('bidding_tipe_ronde'),
    };
}

/** Daftar metode + nama profil default. */
async function metodeList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('metode'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('metode as m')
        .leftJoin('evaluasi_metode as em', 'em.evaluasi_metode_id', 'm.evaluasi_metode_id')
        .where('m.tenant_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['m.metode_kode', 'm.metode_nama', 'm.metode_deskripsi']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'm.metode_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('m.*', 'em.evaluasi_metode_nama')
        .orderBy('m.metode_urutan', 'asc')
        .orderBy('m.metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah metode pengadaan. */
async function metodeInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'metode');
    const tenantId = tenantOf(ctx);
    const row = {
        tenant_id: tenantId,
        metode_kode: requireText(params.metode_kode, 'Kode metode wajib diisi.'),
        metode_nama: requireText(params.metode_nama, 'Nama metode wajib diisi.'),
        metode_deskripsi: String(params.metode_deskripsi ?? '').trim() || null,
        metode_urutan: params.metode_urutan === undefined || params.metode_urutan === ''
            ? 0
            : requireInt(params.metode_urutan, 'Urutan metode tidak valid.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    await assertEvaluasiMetodeDefaultFk(knex, row.evaluasi_metode_id, tenantId);
    try {
        const inserted = firstReturning(await knex('metode').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'metode', String(inserted.metode_id), 'insert', null, inserted);
        return { result: { ok: true, metode_id: inserted.metode_id }, message: 'Metode pengadaan disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah metode pengadaan. */
async function metodeUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.metode_id, 'Metode belum dipilih.');
    const before = await getTenantRow(knex, 'metode', 'metode_id', id, tenantId);
    const patch = {
        metode_kode: requireText(params.metode_kode, 'Kode metode wajib diisi.'),
        metode_nama: requireText(params.metode_nama, 'Nama metode wajib diisi.'),
        metode_deskripsi: String(params.metode_deskripsi ?? '').trim() || null,
        metode_urutan: params.metode_urutan === undefined || params.metode_urutan === ''
            ? Number(before.metode_urutan ?? 0)
            : requireInt(params.metode_urutan, 'Urutan metode tidak valid.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await assertEvaluasiMetodeDefaultFk(knex, patch.evaluasi_metode_id, tenantId);
    try {
        const after = firstReturning(
            await knex('metode').where({ metode_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'metode', id, 'update', before, after);
        return { result: { ok: true, metode_id: id }, message: 'Metode pengadaan diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus metode bila tidak dirujuk pemetaan/dokumen/transaksi. */
async function metodeDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.metode_id, 'Metode belum dipilih.');
    const before = await getTenantRow(knex, 'metode', 'metode_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: 'metode_tahap', where: { metode_id: id } },
        { table: 'dokumen_metode', where: { metode_id: id } },
        { table: 'usulan', where: { metode_id: id } },
        { table: 'paket', where: { metode_id: id } },
    ]);
    await knex('metode').where({ metode_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'metode', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Metode pengadaan dihapus.' };
}

/** Daftar tahap katalog global. */
async function tahapList(knex: Knex, params: Record<string, unknown>) {
    return simpleList(knex, 'tahap', params, {
        keywordCols: ['tahap_kode', 'tahap_nama', 'tahap_kategori'],
        orderBy: 'tahap_kode',
    });
}

/** Validasi kategori tahap DDL. */
function requireTahapKategori(raw: unknown): string {
    const v = requireText(raw, 'Kategori tahap wajib dipilih.');
    if (!(TAHAP_KATEGORI as readonly string[]).includes(v)) {
        throw errValidate(MASTER_DATA_MSG.INVALID_KATEGORI);
    }
    return v;
}

/** Tambah tahap katalog. */
async function tahapInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'tahap');
    const tenantId = tenantOf(ctx);
    const row = {
        tahap_kode: requireText(params.tahap_kode, 'Kode tahap wajib diisi.'),
        tahap_nama: requireText(params.tahap_nama, 'Nama tahap wajib diisi.'),
        tahap_kategori: requireTahapKategori(params.tahap_kategori),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex('tahap').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'tahap', String(inserted.tahap_id), 'insert', null, inserted);
        return { result: { ok: true, tahap_id: inserted.tahap_id }, message: 'Tahap disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah tahap katalog. */
async function tahapUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.tahap_id, 'Tahap belum dipilih.');
    const before = await getGlobalRow(knex, 'tahap', 'tahap_id', id);
    const patch = {
        tahap_kode: requireText(params.tahap_kode, 'Kode tahap wajib diisi.'),
        tahap_nama: requireText(params.tahap_nama, 'Nama tahap wajib diisi.'),
        tahap_kategori: requireTahapKategori(params.tahap_kategori),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(await knex('tahap').where({ tahap_id: id }).update(patch).returning('*'));
        await audit(knex, ctx, tenantId, 'tahap', id, 'update', before, after);
        return { result: { ok: true, tahap_id: id }, message: 'Tahap diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus tahap bila tidak terpetakan / tidak punya kriteria. */
async function tahapDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.tahap_id, 'Tahap belum dipilih.');
    const before = await getGlobalRow(knex, 'tahap', 'tahap_id', id);
    await assertNotReferenced(knex, [
        { table: 'metode_tahap', where: { tahap_id: id } },
        { table: 'kriteria_evaluasi', where: { tahap_id: id } },
        { table: 'paket_tahap', where: { tahap_id: id } },
    ]);
    try {
        await knex('tahap').where({ tahap_id: id }).delete();
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'tahap', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Tahap dihapus.' };
}

/** Daftar pemetaan metode–tahap. */
async function metodeTahapList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('metode_tahap'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('metode_tahap as mt')
        .join('tahap as t', 't.tahap_id', 'mt.tahap_id')
        .join('metode as m', 'm.metode_id', 'mt.metode_id')
        .where('mt.tenant_id', tenantId);
    const metodeId = String(params.metode_id ?? '').trim();
    if (metodeId !== '') {
        void q.where('mt.metode_id', requireUuid(metodeId, 'Metode belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['t.tahap_kode', 't.tahap_nama', 'm.metode_nama', 'm.metode_kode']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'mt.metode_tahap_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select(
            'mt.*',
            't.tahap_kode',
            't.tahap_nama',
            't.tahap_kategori',
            'm.metode_kode',
            'm.metode_nama',
        )
        .orderBy('m.metode_urutan', 'asc')
        .orderBy('mt.metode_tahap_urutan', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Payload pemetaan metode–tahap. */
function metodeTahapPayload(params: Record<string, unknown>, tenantId: string, userId: string) {
    return {
        tenant_id: tenantId,
        metode_id: requireUuid(params.metode_id, 'Metode belum dipilih.'),
        tahap_id: requireUuid(params.tahap_id, 'Tahap belum dipilih.'),
        metode_tahap_urutan: requireInt(params.metode_tahap_urutan, 'Urutan tahap tidak valid.'),
        metode_tahap_wajib: parseBoolean(params.metode_tahap_wajib, true),
        metode_tahap_tampil_vendor: parseBoolean(params.metode_tahap_tampil_vendor, true),
        created_by: userId,
        updated_by: userId,
    };
}

/** Tambah pemetaan tahap ke metode. */
async function metodeTahapInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'metode_tahap');
    const tenantId = tenantOf(ctx);
    await getTenantRow(knex, 'metode', 'metode_id', requireUuid(params.metode_id, 'Metode belum dipilih.'), tenantId);
    await getGlobalRow(knex, 'tahap', 'tahap_id', requireUuid(params.tahap_id, 'Tahap belum dipilih.'));
    const row = metodeTahapPayload(params, tenantId, ctx.userId);
    try {
        const inserted = firstReturning(await knex('metode_tahap').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'metode_tahap', String(inserted.metode_tahap_id), 'insert', null, inserted);
        return { result: { ok: true, metode_tahap_id: inserted.metode_tahap_id }, message: 'Pemetaan tahap disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah urutan/wajib/tampil vendor. */
async function metodeTahapUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.metode_tahap_id, 'Pemetaan belum dipilih.');
    const before = await getTenantRow(knex, 'metode_tahap', 'metode_tahap_id', id, tenantId);
    const patch = {
        metode_id: requireUuid(params.metode_id ?? before.metode_id, 'Metode belum dipilih.'),
        tahap_id: requireUuid(params.tahap_id ?? before.tahap_id, 'Tahap belum dipilih.'),
        metode_tahap_urutan: requireInt(
            params.metode_tahap_urutan ?? before.metode_tahap_urutan,
            'Urutan tahap tidak valid.',
        ),
        metode_tahap_wajib: parseBoolean(params.metode_tahap_wajib, Boolean(before.metode_tahap_wajib)),
        metode_tahap_tampil_vendor: parseBoolean(
            params.metode_tahap_tampil_vendor,
            Boolean(before.metode_tahap_tampil_vendor),
        ),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await getTenantRow(knex, 'metode', 'metode_id', patch.metode_id, tenantId);
    await getGlobalRow(knex, 'tahap', 'tahap_id', patch.tahap_id);
    try {
        const after = firstReturning(
            await knex('metode_tahap').where({ metode_tahap_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'metode_tahap', id, 'update', before, after);
        return { result: { ok: true, metode_tahap_id: id }, message: 'Pemetaan tahap diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus pemetaan metode–tahap. */
async function metodeTahapDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.metode_tahap_id, 'Pemetaan belum dipilih.');
    const before = await getTenantRow(knex, 'metode_tahap', 'metode_tahap_id', id, tenantId);
    await knex('metode_tahap').where({ metode_tahap_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'metode_tahap', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Pemetaan tahap dihapus.' };
}

/** Daftar jenis pengadaan. */
async function jenisList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('jenis_pengadaan'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('jenis_pengadaan as j')
        .leftJoin('evaluasi_metode as em', 'em.evaluasi_metode_id', 'j.evaluasi_metode_id')
        .where('j.tenant_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['j.jenis_pengadaan_nama', 'em.evaluasi_metode_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'j.jenis_pengadaan_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('j.*', 'em.evaluasi_metode_nama')
        .orderBy('j.jenis_pengadaan_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah jenis pengadaan. */
async function jenisInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'jenis_pengadaan');
    const tenantId = tenantOf(ctx);
    const row = {
        tenant_id: tenantId,
        jenis_pengadaan_nama: requireText(params.jenis_pengadaan_nama, 'Nama jenis pengadaan wajib diisi.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    await assertEvaluasiMetodeDefaultFk(knex, row.evaluasi_metode_id, tenantId);
    try {
        const inserted = firstReturning(await knex('jenis_pengadaan').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'jenis_pengadaan', String(inserted.jenis_pengadaan_id), 'insert', null, inserted);
        return { result: { ok: true, jenis_pengadaan_id: inserted.jenis_pengadaan_id }, message: 'Jenis pengadaan disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah jenis pengadaan. */
async function jenisUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.jenis_pengadaan_id, 'Jenis pengadaan belum dipilih.');
    const before = await getTenantRow(knex, 'jenis_pengadaan', 'jenis_pengadaan_id', id, tenantId);
    const patch = {
        jenis_pengadaan_nama: requireText(params.jenis_pengadaan_nama, 'Nama jenis pengadaan wajib diisi.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await assertEvaluasiMetodeDefaultFk(knex, patch.evaluasi_metode_id, tenantId);
    try {
        const after = firstReturning(
            await knex('jenis_pengadaan').where({ jenis_pengadaan_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'jenis_pengadaan', id, 'update', before, after);
        return { result: { ok: true, jenis_pengadaan_id: id }, message: 'Jenis pengadaan diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus jenis pengadaan. */
async function jenisDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.jenis_pengadaan_id, 'Jenis pengadaan belum dipilih.');
    const before = await getTenantRow(knex, 'jenis_pengadaan', 'jenis_pengadaan_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: 'usulan', where: { jenis_pengadaan_id: id } },
        { table: 'paket', where: { jenis_pengadaan_id: id } },
    ]);
    await knex('jenis_pengadaan').where({ jenis_pengadaan_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'jenis_pengadaan', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Jenis pengadaan dihapus.' };
}

/** Daftar KBLI + nama induk. */
async function kbliList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('kbli'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('kbli as k').leftJoin('kbli as induk', 'induk.kbli_id', 'k.kbli_induk_id').where('k.tenant_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['k.kbli_kode', 'k.kbli_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'k.kbli_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('k.*', 'induk.kbli_kode as kbli_induk_kode', 'induk.kbli_nama as kbli_induk_nama')
        .orderBy('k.kbli_kode', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah KBLI. */
async function kbliInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'kbli');
    const tenantId = tenantOf(ctx);
    const indukId = parseOptionalUuid(params.kbli_induk_id);
    if (indukId) {
        await getTenantRow(knex, 'kbli', 'kbli_id', indukId, tenantId);
    }
    const row = {
        tenant_id: tenantId,
        kbli_kode: requireText(params.kbli_kode, 'Kode KBLI wajib diisi.'),
        kbli_nama: requireText(params.kbli_nama, 'Nama KBLI wajib diisi.'),
        kbli_induk_id: indukId,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex('kbli').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'kbli', String(inserted.kbli_id), 'insert', null, inserted);
        return { result: { ok: true, kbli_id: inserted.kbli_id }, message: 'KBLI disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah KBLI. */
async function kbliUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.kbli_id, 'KBLI belum dipilih.');
    const before = await getTenantRow(knex, 'kbli', 'kbli_id', id, tenantId);
    const indukId = parseOptionalUuid(params.kbli_induk_id);
    if (indukId === id) {
        throw errValidate(MASTER_DATA_MSG.SELF_PARENT);
    }
    if (indukId) {
        await getTenantRow(knex, 'kbli', 'kbli_id', indukId, tenantId);
    }
    const patch = {
        kbli_kode: requireText(params.kbli_kode, 'Kode KBLI wajib diisi.'),
        kbli_nama: requireText(params.kbli_nama, 'Nama KBLI wajib diisi.'),
        kbli_induk_id: indukId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex('kbli').where({ kbli_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'kbli', id, 'update', before, after);
        return { result: { ok: true, kbli_id: id }, message: 'KBLI diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus KBLI bila tidak punya anak / tidak dipakai vendor. */
async function kbliDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.kbli_id, 'KBLI belum dipilih.');
    const before = await getTenantRow(knex, 'kbli', 'kbli_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: 'kbli', where: { kbli_induk_id: id } },
        { table: 'vendor', where: { kbli_id: id } },
        { table: 'usulan', where: { kbli_id: id } },
    ]);
    await knex('kbli').where({ kbli_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'kbli', id, 'delete', before, null);
    return { result: { ok: true }, message: 'KBLI dihapus.' };
}

/** Daftar kriteria per tahap. */
async function kriteriaList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('kriteria_evaluasi'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('kriteria_evaluasi as ke')
        .join('tahap as t', 't.tahap_id', 'ke.tahap_id')
        .where('ke.tenant_id', tenantId);
    const tahapId = String(params.tahap_id ?? '').trim();
    if (tahapId !== '') {
        void q.where('ke.tahap_id', requireUuid(tahapId, 'Tahap belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['ke.kriteria_nama', 'ke.kriteria_kategori', 't.tahap_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'ke.kriteria_evaluasi_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('ke.*', 't.tahap_kode', 't.tahap_nama')
        .orderBy('t.tahap_kode', 'asc')
        .orderBy('ke.kriteria_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah kriteria tahap. */
async function kriteriaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'kriteria_evaluasi');
    const tenantId = tenantOf(ctx);
    const tahapId = requireUuid(params.tahap_id, 'Tahap belum dipilih.');
    await getGlobalRow(knex, 'tahap', 'tahap_id', tahapId);
    const row = {
        tenant_id: tenantId,
        tahap_id: tahapId,
        kriteria_nama: requireText(params.kriteria_nama, 'Nama kriteria wajib diisi.'),
        kriteria_bobot: parseOptionalBobot(params.kriteria_bobot),
        kriteria_kategori: String(params.kriteria_kategori ?? '').trim() || null,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex('kriteria_evaluasi').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'kriteria_evaluasi', String(inserted.kriteria_evaluasi_id), 'insert', null, inserted);
        return { result: { ok: true, kriteria_evaluasi_id: inserted.kriteria_evaluasi_id }, message: 'Kriteria disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah kriteria tahap. */
async function kriteriaUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.kriteria_evaluasi_id, 'Kriteria belum dipilih.');
    const before = await getTenantRow(knex, 'kriteria_evaluasi', 'kriteria_evaluasi_id', id, tenantId);
    const tahapId = requireUuid(params.tahap_id ?? before.tahap_id, 'Tahap belum dipilih.');
    await getGlobalRow(knex, 'tahap', 'tahap_id', tahapId);
    const patch = {
        tahap_id: tahapId,
        kriteria_nama: requireText(params.kriteria_nama, 'Nama kriteria wajib diisi.'),
        kriteria_bobot: parseOptionalBobot(params.kriteria_bobot),
        kriteria_kategori: String(params.kriteria_kategori ?? '').trim() || null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex('kriteria_evaluasi')
                .where({ kriteria_evaluasi_id: id, tenant_id: tenantId })
                .update(patch)
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'kriteria_evaluasi', id, 'update', before, after);
        return { result: { ok: true, kriteria_evaluasi_id: id }, message: 'Kriteria diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus kriteria tahap. */
async function kriteriaDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.kriteria_evaluasi_id, 'Kriteria belum dipilih.');
    const before = await getTenantRow(knex, 'kriteria_evaluasi', 'kriteria_evaluasi_id', id, tenantId);
    await knex('kriteria_evaluasi').where({ kriteria_evaluasi_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'kriteria_evaluasi', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Kriteria dihapus.' };
}

/** Daftar dokumen per metode. */
async function dokumenList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('dokumen_metode'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('dokumen_metode as d')
        .join('metode as m', 'm.metode_id', 'd.metode_id')
        .where('d.tenant_id', tenantId);
    const metodeId = String(params.metode_id ?? '').trim();
    if (metodeId !== '') {
        void q.where('d.metode_id', requireUuid(metodeId, 'Metode belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['d.dokumen_metode_nama', 'm.metode_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'd.dokumen_metode_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('d.*', 'm.metode_kode', 'm.metode_nama')
        .orderBy('m.metode_nama', 'asc')
        .orderBy('d.dokumen_metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah dokumen metode. */
async function dokumenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'dokumen_metode');
    const tenantId = tenantOf(ctx);
    const metodeId = requireUuid(params.metode_id, 'Metode belum dipilih.');
    await getTenantRow(knex, 'metode', 'metode_id', metodeId, tenantId);
    const row = {
        tenant_id: tenantId,
        metode_id: metodeId,
        dokumen_metode_nama: requireText(params.dokumen_metode_nama, 'Nama dokumen wajib diisi.'),
        dokumen_metode_wajib: parseBoolean(params.dokumen_metode_wajib, false),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex('dokumen_metode').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'dokumen_metode', String(inserted.dokumen_metode_id), 'insert', null, inserted);
        return { result: { ok: true, dokumen_metode_id: inserted.dokumen_metode_id }, message: 'Dokumen metode disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah dokumen metode. */
async function dokumenUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.dokumen_metode_id, 'Dokumen belum dipilih.');
    const before = await getTenantRow(knex, 'dokumen_metode', 'dokumen_metode_id', id, tenantId);
    const metodeId = requireUuid(params.metode_id ?? before.metode_id, 'Metode belum dipilih.');
    await getTenantRow(knex, 'metode', 'metode_id', metodeId, tenantId);
    const patch = {
        metode_id: metodeId,
        dokumen_metode_nama: requireText(params.dokumen_metode_nama, 'Nama dokumen wajib diisi.'),
        dokumen_metode_wajib: parseBoolean(params.dokumen_metode_wajib, Boolean(before.dokumen_metode_wajib)),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex('dokumen_metode').where({ dokumen_metode_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'dokumen_metode', id, 'update', before, after);
        return { result: { ok: true, dokumen_metode_id: id }, message: 'Dokumen metode diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus dokumen metode. */
async function dokumenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.dokumen_metode_id, 'Dokumen belum dipilih.');
    const before = await getTenantRow(knex, 'dokumen_metode', 'dokumen_metode_id', id, tenantId);
    await knex('dokumen_metode').where({ dokumen_metode_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'dokumen_metode', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Dokumen metode dihapus.' };
}

/** Katalog formula (read-only). */
async function formulaList(knex: Knex, params: Record<string, unknown>) {
    return simpleList(knex, 'evaluasi_formula', params, {
        keywordCols: ['evaluasi_formula_kode', 'evaluasi_formula_nama'],
        orderBy: 'evaluasi_formula_kode',
    });
}

/** Katalog tipe ronde bidding (read-only). */
async function biddingTipeList(knex: Knex, params: Record<string, unknown>) {
    return simpleList(knex, 'bidding_tipe_ronde', params, {
        keywordCols: ['bidding_tipe_ronde_kode', 'bidding_tipe_ronde_nama'],
        orderBy: 'bidding_tipe_ronde_kode',
    });
}

/** Validasi status profil. */
function requireProfilStatus(raw: unknown, fallback = 'draft'): string {
    const v = String(raw ?? fallback).trim() || fallback;
    if (!(EVALUASI_METODE_STATUS as readonly string[]).includes(v)) {
        throw errValidate(MASTER_DATA_MSG.INVALID_STATUS);
    }
    return v;
}

/** Daftar profil evaluasi + formula. */
async function evaluasiMetodeList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable('evaluasi_metode'))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('evaluasi_metode as em')
        .join('evaluasi_formula as f', 'f.evaluasi_formula_id', 'em.evaluasi_formula_id')
        .where('em.tenant_id', tenantId);
    const status = String(params.evaluasi_metode_status ?? '').trim();
    if (status !== '') {
        void q.where('em.evaluasi_metode_status', requireProfilStatus(status));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['em.evaluasi_metode_nama', 'f.evaluasi_formula_kode', 'f.evaluasi_formula_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'em.evaluasi_metode_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select(
            'em.*',
            'f.evaluasi_formula_kode',
            'f.evaluasi_formula_nama',
            'f.evaluasi_formula_butuh_komponen',
        )
        .orderBy('em.evaluasi_metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah profil evaluasi. */
async function evaluasiMetodeInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'evaluasi_metode');
    const tenantId = tenantOf(ctx);
    const formulaId = requireUuid(params.evaluasi_formula_id, 'Formula evaluasi wajib dipilih.');
    await getGlobalRow(knex, 'evaluasi_formula', 'evaluasi_formula_id', formulaId);
    const row = {
        tenant_id: tenantId,
        evaluasi_formula_id: formulaId,
        evaluasi_metode_nama: requireText(params.evaluasi_metode_nama, 'Nama profil wajib diisi.'),
        evaluasi_metode_min_skor_teknis: parseOptionalNumber(params.evaluasi_metode_min_skor_teknis),
        evaluasi_metode_preferensi_tkdn_maksimal: parseOptionalNumber(params.evaluasi_metode_preferensi_tkdn_maksimal),
        evaluasi_metode_status: requireProfilStatus(params.evaluasi_metode_status, 'draft'),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex('evaluasi_metode').insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'evaluasi_metode', String(inserted.evaluasi_metode_id), 'insert', null, inserted);
        return { result: { ok: true, evaluasi_metode_id: inserted.evaluasi_metode_id }, message: 'Profil evaluasi disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah profil evaluasi. */
async function evaluasiMetodeUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const before = await getTenantRow(knex, 'evaluasi_metode', 'evaluasi_metode_id', id, tenantId);
    const formulaId = requireUuid(params.evaluasi_formula_id ?? before.evaluasi_formula_id, 'Formula evaluasi wajib dipilih.');
    await getGlobalRow(knex, 'evaluasi_formula', 'evaluasi_formula_id', formulaId);
    const patch = {
        evaluasi_formula_id: formulaId,
        evaluasi_metode_nama: requireText(params.evaluasi_metode_nama, 'Nama profil wajib diisi.'),
        evaluasi_metode_min_skor_teknis: parseOptionalNumber(params.evaluasi_metode_min_skor_teknis),
        evaluasi_metode_preferensi_tkdn_maksimal: parseOptionalNumber(params.evaluasi_metode_preferensi_tkdn_maksimal),
        evaluasi_metode_status: requireProfilStatus(params.evaluasi_metode_status, String(before.evaluasi_metode_status)),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex('evaluasi_metode').where({ evaluasi_metode_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'evaluasi_metode', id, 'update', before, after);
        return { result: { ok: true, evaluasi_metode_id: id }, message: 'Profil evaluasi diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus profil evaluasi. */
async function evaluasiMetodeDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const before = await getTenantRow(knex, 'evaluasi_metode', 'evaluasi_metode_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: 'metode', where: { evaluasi_metode_id: id } },
        { table: 'jenis_pengadaan', where: { evaluasi_metode_id: id } },
        { table: 'paket', where: { evaluasi_metode_id: id } },
    ]);
    await knex('evaluasi_metode').where({ evaluasi_metode_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'evaluasi_metode', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Profil evaluasi dihapus.' };
}

/** Muat draft komponen satu profil; forUpdate mengunci baris dalam transaksi. */
async function loadKomponenDrafts(
    knex: Knex,
    evaluasiMetodeId: string,
    tenantId: string,
    opts?: { forUpdate?: boolean },
): Promise<KomponenDraft[]> {
    const q = knex('evaluasi_metode_komponen')
        .where({ evaluasi_metode_id: evaluasiMetodeId, tenant_id: tenantId })
        .select(
            'evaluasi_metode_komponen_id',
            'evaluasi_metode_komponen_tipe',
            'evaluasi_metode_komponen_sumber',
            'evaluasi_metode_komponen_bobot',
        );
    if (opts?.forUpdate) {
        void q.forUpdate();
    }
    const rows = await q;
    return rows as KomponenDraft[];
}

/** Kunci profil induk lalu seluruh komponennya (urutan tetap: parent → children). */
async function lockProfilKomponen(
    trx: Knex.Transaction,
    parentId: string,
    tenantId: string,
): Promise<KomponenDraft[]> {
    /** Profil terkunci agar mutasi komponen serial per tenant. */
    const parent = await trx('evaluasi_metode')
        .where({ evaluasi_metode_id: parentId, tenant_id: tenantId })
        .forUpdate()
        .first();
    if (!parent) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return loadKomponenDrafts(trx, parentId, tenantId, { forUpdate: true });
}

/** Validasi enum tipe/sumber + bobot skor 0–100. */
function komponenFromParams(params: Record<string, unknown>): KomponenDraft {
    const tipe = requireText(params.evaluasi_metode_komponen_tipe, 'Tipe komponen wajib dipilih.');
    if (!(KOMPONEN_TIPE as readonly string[]).includes(tipe)) {
        throw errValidate(MASTER_DATA_MSG.INVALID_TIPE);
    }
    const sumber = requireText(params.evaluasi_metode_komponen_sumber, 'Sumber komponen wajib dipilih.');
    if (!(KOMPONEN_SUMBER as readonly string[]).includes(sumber)) {
        throw errValidate(MASTER_DATA_MSG.INVALID_SUMBER);
    }
    const bobot = parseOptionalBobot(params.evaluasi_metode_komponen_bobot);
    if (tipe === 'skor' && bobot === null) {
        throw errValidate('Bobot wajib diisi untuk komponen bertipe skor.');
    }
    const draft: KomponenDraft = {
        evaluasi_metode_komponen_id: String(params.evaluasi_metode_komponen_id ?? '').trim() || undefined,
        evaluasi_metode_komponen_tipe: tipe,
        evaluasi_metode_komponen_sumber: sumber,
        evaluasi_metode_komponen_bobot: tipe === 'pass_fail' ? null : bobot,
    };
    assertHargaOtomatisBukanSkorManual(draft);
    return draft;
}

/** Daftar komponen per profil. */
async function komponenList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const evaluasiMetodeId = String(params.evaluasi_metode_id ?? '').trim();
    return simpleList(knex, 'evaluasi_metode_komponen', params, {
        tenantId,
        keywordCols: ['evaluasi_metode_komponen_nama'],
        orderBy: 'evaluasi_metode_komponen_urutan',
        extraWhere: evaluasiMetodeId
            ? (q) => {
                  void q.where('evaluasi_metode_id', requireUuid(evaluasiMetodeId, 'Profil belum dipilih.'));
              }
            : undefined,
    });
}

/** Tambah komponen profil; total bobot skor = 100 (transaksi + lock). */
async function komponenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'evaluasi_metode');
    await assertTable(knex, 'evaluasi_metode_komponen');
    const tenantId = tenantOf(ctx);
    const parentId = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const draft = komponenFromParams(params);
    const rowBase = {
        tenant_id: tenantId,
        evaluasi_metode_id: parentId,
        evaluasi_metode_komponen_nama: requireText(params.evaluasi_metode_komponen_nama, 'Nama komponen wajib diisi.'),
        evaluasi_metode_komponen_tipe: draft.evaluasi_metode_komponen_tipe,
        evaluasi_metode_komponen_sumber: draft.evaluasi_metode_komponen_sumber,
        evaluasi_metode_komponen_bobot: draft.evaluasi_metode_komponen_bobot,
        evaluasi_metode_komponen_urutan: requireInt(params.evaluasi_metode_komponen_urutan, 'Urutan komponen tidak valid.'),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = await knex.transaction(async (trx) => {
            /** Komponen terkunci bersama profil induk. */
            const existing = await lockProfilKomponen(trx, parentId, tenantId);
            const merged = mergeKomponenForSave(existing, { kind: 'insert', row: draft });
            assertTotalBobotSkor(merged);
            return firstReturning(await trx('evaluasi_metode_komponen').insert(rowBase).returning('*'));
        });
        await audit(
            knex,
            ctx,
            tenantId,
            'evaluasi_metode_komponen',
            String(inserted.evaluasi_metode_komponen_id),
            'insert',
            null,
            inserted,
        );
        return {
            result: { ok: true, evaluasi_metode_komponen_id: inserted.evaluasi_metode_komponen_id },
            message: 'Komponen profil disimpan.',
        };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah komponen profil (transaksi + lock). */
async function komponenUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.evaluasi_metode_komponen_id, 'Komponen belum dipilih.');
    /** Baris komponen (tenant) untuk parent_id sebelum kunci transaksi. */
    const peek = await getTenantRow(knex, 'evaluasi_metode_komponen', 'evaluasi_metode_komponen_id', id, tenantId);
    const parentId = String(peek.evaluasi_metode_id);
    const draft = komponenFromParams({ ...params, evaluasi_metode_komponen_id: id });
    try {
        const { before, after } = await knex.transaction(async (trx) => {
            /** Komponen terkunci bersama profil induk. */
            const existing = await lockProfilKomponen(trx, parentId, tenantId);
            const before = await trx('evaluasi_metode_komponen')
                .where({ evaluasi_metode_komponen_id: id, tenant_id: tenantId })
                .first();
            if (!before) {
                throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
            }
            const merged = mergeKomponenForSave(existing, { kind: 'update', row: draft });
            assertTotalBobotSkor(merged);
            const patch = {
                evaluasi_metode_komponen_nama: requireText(
                    params.evaluasi_metode_komponen_nama,
                    'Nama komponen wajib diisi.',
                ),
                evaluasi_metode_komponen_tipe: draft.evaluasi_metode_komponen_tipe,
                evaluasi_metode_komponen_sumber: draft.evaluasi_metode_komponen_sumber,
                evaluasi_metode_komponen_bobot: draft.evaluasi_metode_komponen_bobot,
                evaluasi_metode_komponen_urutan: requireInt(
                    params.evaluasi_metode_komponen_urutan ?? before.evaluasi_metode_komponen_urutan,
                    'Urutan komponen tidak valid.',
                ),
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            };
            const after = firstReturning(
                await trx('evaluasi_metode_komponen')
                    .where({ evaluasi_metode_komponen_id: id, tenant_id: tenantId })
                    .update(patch)
                    .returning('*'),
            );
            return { before: before as Record<string, unknown>, after };
        });
        await audit(knex, ctx, tenantId, 'evaluasi_metode_komponen', id, 'update', before, after);
        return { result: { ok: true, evaluasi_metode_komponen_id: id }, message: 'Komponen profil diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus komponen; sisa skor tetap harus 100 bila masih ada (transaksi + lock). */
async function komponenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.evaluasi_metode_komponen_id, 'Komponen belum dipilih.');
    /** Baris komponen (tenant) untuk parent_id sebelum kunci transaksi. */
    const peek = await getTenantRow(knex, 'evaluasi_metode_komponen', 'evaluasi_metode_komponen_id', id, tenantId);
    const parentId = String(peek.evaluasi_metode_id);
    try {
        const before = await knex.transaction(async (trx) => {
            /** Komponen terkunci bersama profil induk. */
            const existing = await lockProfilKomponen(trx, parentId, tenantId);
            const before = await trx('evaluasi_metode_komponen')
                .where({ evaluasi_metode_komponen_id: id, tenant_id: tenantId })
                .first();
            if (!before) {
                throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
            }
            const merged = mergeKomponenForSave(existing, {
                kind: 'delete',
                row: {
                    evaluasi_metode_komponen_id: id,
                    evaluasi_metode_komponen_tipe: '',
                    evaluasi_metode_komponen_sumber: '',
                    evaluasi_metode_komponen_bobot: null,
                },
            });
            assertTotalBobotSkor(merged);
            await trx('evaluasi_metode_komponen')
                .where({ evaluasi_metode_komponen_id: id, tenant_id: tenantId })
                .delete();
            return before as Record<string, unknown>;
        });
        await audit(knex, ctx, tenantId, 'evaluasi_metode_komponen', id, 'delete', before, null);
        return { result: { ok: true }, message: 'Komponen profil dihapus.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Tetapkan profil default pada metode dan/atau jenis pengadaan. */
async function evaluasiMetodeSetDefault(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const profilId = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const profil = await getTenantRow(knex, 'evaluasi_metode', 'evaluasi_metode_id', profilId, tenantId);
    assertDefaultProfilJikaDiisi(profilId, String(profil.evaluasi_metode_status ?? ''));
    const metodeId = parseOptionalUuid(params.metode_id);
    const jenisId = parseOptionalUuid(params.jenis_pengadaan_id);
    if (!metodeId && !jenisId) {
        throw errValidate(MASTER_DATA_MSG.SET_DEFAULT_TARGET);
    }
    const after: Record<string, unknown> = { evaluasi_metode_id: profilId };
    if (metodeId) {
        await getTenantRow(knex, 'metode', 'metode_id', metodeId, tenantId);
        await knex('metode')
            .where({ metode_id: metodeId, tenant_id: tenantId })
            .update({ evaluasi_metode_id: profilId, updated_by: ctx.userId, updated_at: knex.fn.now() });
        after.metode_id = metodeId;
    }
    if (jenisId) {
        await getTenantRow(knex, 'jenis_pengadaan', 'jenis_pengadaan_id', jenisId, tenantId);
        await knex('jenis_pengadaan')
            .where({ jenis_pengadaan_id: jenisId, tenant_id: tenantId })
            .update({ evaluasi_metode_id: profilId, updated_by: ctx.userId, updated_at: knex.fn.now() });
        after.jenis_pengadaan_id = jenisId;
    }
    await audit(knex, ctx, tenantId, 'evaluasi_metode', profilId, 'set_default', null, after);
    return { result: { ok: true }, message: 'Profil default ditetapkan.' };
}

const eprocMasterDataModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx);
            case 'metode.list':
                return metodeList(knex, ctx, params);
            case 'metode.insert':
                return metodeInsert(knex, ctx, params);
            case 'metode.update':
                return metodeUpdate(knex, ctx, params);
            case 'metode.delete':
                return metodeDelete(knex, ctx, params);
            case 'tahap.list':
                return tahapList(knex, params);
            case 'tahap.insert':
                return tahapInsert(knex, ctx, params);
            case 'tahap.update':
                return tahapUpdate(knex, ctx, params);
            case 'tahap.delete':
                return tahapDelete(knex, ctx, params);
            case 'metode_tahap.list':
                return metodeTahapList(knex, ctx, params);
            case 'metode_tahap.insert':
                return metodeTahapInsert(knex, ctx, params);
            case 'metode_tahap.update':
                return metodeTahapUpdate(knex, ctx, params);
            case 'metode_tahap.delete':
                return metodeTahapDelete(knex, ctx, params);
            case 'jenis_pengadaan.list':
                return jenisList(knex, ctx, params);
            case 'jenis_pengadaan.insert':
                return jenisInsert(knex, ctx, params);
            case 'jenis_pengadaan.update':
                return jenisUpdate(knex, ctx, params);
            case 'jenis_pengadaan.delete':
                return jenisDelete(knex, ctx, params);
            case 'kbli.list':
                return kbliList(knex, ctx, params);
            case 'kbli.insert':
                return kbliInsert(knex, ctx, params);
            case 'kbli.update':
                return kbliUpdate(knex, ctx, params);
            case 'kbli.delete':
                return kbliDelete(knex, ctx, params);
            case 'kriteria_evaluasi.list':
                return kriteriaList(knex, ctx, params);
            case 'kriteria_evaluasi.insert':
                return kriteriaInsert(knex, ctx, params);
            case 'kriteria_evaluasi.update':
                return kriteriaUpdate(knex, ctx, params);
            case 'kriteria_evaluasi.delete':
                return kriteriaDelete(knex, ctx, params);
            case 'dokumen_metode.list':
                return dokumenList(knex, ctx, params);
            case 'dokumen_metode.insert':
                return dokumenInsert(knex, ctx, params);
            case 'dokumen_metode.update':
                return dokumenUpdate(knex, ctx, params);
            case 'dokumen_metode.delete':
                return dokumenDelete(knex, ctx, params);
            case 'evaluasi_formula.list':
                return formulaList(knex, params);
            case 'evaluasi_metode.list':
                return evaluasiMetodeList(knex, ctx, params);
            case 'evaluasi_metode.insert':
                return evaluasiMetodeInsert(knex, ctx, params);
            case 'evaluasi_metode.update':
                return evaluasiMetodeUpdate(knex, ctx, params);
            case 'evaluasi_metode.delete':
                return evaluasiMetodeDelete(knex, ctx, params);
            case 'evaluasi_metode.set_default':
                return evaluasiMetodeSetDefault(knex, ctx, params);
            case 'evaluasi_metode_komponen.list':
                return komponenList(knex, ctx, params);
            case 'evaluasi_metode_komponen.insert':
                return komponenInsert(knex, ctx, params);
            case 'evaluasi_metode_komponen.update':
                return komponenUpdate(knex, ctx, params);
            case 'evaluasi_metode_komponen.delete':
                return komponenDelete(knex, ctx, params);
            case 'bidding_tipe_ronde.list':
                return biddingTipeList(knex, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default eprocMasterDataModule;
