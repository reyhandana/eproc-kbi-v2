import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    assertDefaultProfilJikaDiisi,
    assertHargaOtomatisBukanSkorManual,
    assertTotalBobotSkor,
    EVALUASI_METODE_STATUS,
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    KOMPONEN_SUMBER,
    KOMPONEN_TIPE,
    MASTER_DATA_MSG,
    MD_TABLE,
    mergeKomponenForSave,
    parseOptionalBobot,
    parseOptionalNumber,
    parseOptionalUuid,
    requireInt,
    requireText,
    requireUuid,
    type KomponenDraft,
} from '../_shared/eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorInstansiId(knex, ctx.userId, params);
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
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
        void q.where(`${table}.instansi_id`, opts.tenantId);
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
    const row = await knex(table).where({ [pk]: id, instansi_id: tenantId }).first();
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

/** Ringkasan jumlah baris untuk data_list. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    const countGlobal = async (table: string) => {
        if (!(await knex.schema.hasTable(table))) {
            return 0;
        }
        const row = await knex(table).count({ c: '*' }).first();
        return countNum(row as Record<string, unknown> | undefined);
    };
    return {
        evaluasi_metode: await countTenant(MD_TABLE.evaluasiMetode),
        evaluasi_formula: await countGlobal(MD_TABLE.evaluasiFormula),
        bidding_tipe_ronde: await countGlobal(MD_TABLE.biddingTipeRonde),
    };
}

/** Katalog formula (read-only). */
async function formulaList(knex: Knex, params: Record<string, unknown>) {
    return simpleList(knex, MD_TABLE.evaluasiFormula, params, {
        keywordCols: ['evaluasi_formula_kode', 'evaluasi_formula_nama'],
        orderBy: 'evaluasi_formula_kode',
    });
}

/** Katalog tipe ronde bidding (read-only). */
async function biddingTipeList(knex: Knex, params: Record<string, unknown>) {
    return simpleList(knex, MD_TABLE.biddingTipeRonde, params, {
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
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.evaluasiMetode))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.evaluasiMetode} as em`)
        .join(`${MD_TABLE.evaluasiFormula} as f`, 'f.evaluasi_formula_id', 'em.evaluasi_formula_id')
        .where('em.instansi_id', tenantId);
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
    await assertTable(knex, MD_TABLE.evaluasiMetode);
    const tenantId = await instansiOf(knex, ctx, params);
    const formulaId = requireUuid(params.evaluasi_formula_id, 'Formula evaluasi wajib dipilih.');
    await getGlobalRow(knex, MD_TABLE.evaluasiFormula, 'evaluasi_formula_id', formulaId);
    const row = {
        instansi_id: tenantId,
        evaluasi_formula_id: formulaId,
        evaluasi_metode_nama: requireText(params.evaluasi_metode_nama, 'Nama profil wajib diisi.'),
        evaluasi_metode_min_skor_teknis: parseOptionalNumber(params.evaluasi_metode_min_skor_teknis),
        evaluasi_metode_preferensi_tkdn_maksimal: parseOptionalNumber(params.evaluasi_metode_preferensi_tkdn_maksimal),
        evaluasi_metode_status: requireProfilStatus(params.evaluasi_metode_status, 'draft'),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex(MD_TABLE.evaluasiMetode).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'evaluasi_metode', String(inserted.evaluasi_metode_id), 'insert', null, inserted);
        return { result: { ok: true, evaluasi_metode_id: inserted.evaluasi_metode_id }, message: 'Profil evaluasi disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah profil evaluasi. */
async function evaluasiMetodeUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.evaluasiMetode, 'evaluasi_metode_id', id, tenantId);
    const formulaId = requireUuid(params.evaluasi_formula_id ?? before.evaluasi_formula_id, 'Formula evaluasi wajib dipilih.');
    await getGlobalRow(knex, MD_TABLE.evaluasiFormula, 'evaluasi_formula_id', formulaId);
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
            await knex(MD_TABLE.evaluasiMetode).where({ evaluasi_metode_id: id, instansi_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'evaluasi_metode', id, 'update', before, after);
        return { result: { ok: true, evaluasi_metode_id: id }, message: 'Profil evaluasi diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus profil evaluasi. */
async function evaluasiMetodeDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.evaluasiMetode, 'evaluasi_metode_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: MD_TABLE.metode, where: { evaluasi_metode_id: id } },
        { table: MD_TABLE.jenisPengadaan, where: { evaluasi_metode_id: id } },
        { table: 'paket', where: { evaluasi_metode_id: id } },
    ]);
    await knex(MD_TABLE.evaluasiMetode).where({ evaluasi_metode_id: id, instansi_id: tenantId }).delete();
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
    const q = knex(MD_TABLE.evaluasiMetodeKomponen)
        .where({ evaluasi_metode_id: evaluasiMetodeId, instansi_id: tenantId })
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
    const parent = await trx(MD_TABLE.evaluasiMetode)
        .where({ evaluasi_metode_id: parentId, instansi_id: tenantId })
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
    const tenantId = await instansiOf(knex, ctx, params);
    const evaluasiMetodeId = String(params.evaluasi_metode_id ?? '').trim();
    return simpleList(knex, MD_TABLE.evaluasiMetodeKomponen, params, {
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
    await assertTable(knex, MD_TABLE.evaluasiMetode);
    await assertTable(knex, MD_TABLE.evaluasiMetodeKomponen);
    const tenantId = await instansiOf(knex, ctx, params);
    const parentId = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const draft = komponenFromParams(params);
    const rowBase = {
        instansi_id: tenantId,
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
            const existing = await lockProfilKomponen(trx, parentId, tenantId);
            const merged = mergeKomponenForSave(existing, { kind: 'insert', row: draft });
            assertTotalBobotSkor(merged);
            return firstReturning(await trx(MD_TABLE.evaluasiMetodeKomponen).insert(rowBase).returning('*'));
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
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.evaluasi_metode_komponen_id, 'Komponen belum dipilih.');
    const peek = await getTenantRow(knex, MD_TABLE.evaluasiMetodeKomponen, 'evaluasi_metode_komponen_id', id, tenantId);
    const parentId = String(peek.evaluasi_metode_id);
    const draft = komponenFromParams({ ...params, evaluasi_metode_komponen_id: id });
    try {
        const { before, after } = await knex.transaction(async (trx) => {
            const existing = await lockProfilKomponen(trx, parentId, tenantId);
            const before = await trx(MD_TABLE.evaluasiMetodeKomponen)
                .where({ evaluasi_metode_komponen_id: id, instansi_id: tenantId })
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
                await trx(MD_TABLE.evaluasiMetodeKomponen)
                    .where({ evaluasi_metode_komponen_id: id, instansi_id: tenantId })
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
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.evaluasi_metode_komponen_id, 'Komponen belum dipilih.');
    const peek = await getTenantRow(knex, MD_TABLE.evaluasiMetodeKomponen, 'evaluasi_metode_komponen_id', id, tenantId);
    const parentId = String(peek.evaluasi_metode_id);
    try {
        const before = await knex.transaction(async (trx) => {
            const existing = await lockProfilKomponen(trx, parentId, tenantId);
            const before = await trx(MD_TABLE.evaluasiMetodeKomponen)
                .where({ evaluasi_metode_komponen_id: id, instansi_id: tenantId })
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
            await trx(MD_TABLE.evaluasiMetodeKomponen)
                .where({ evaluasi_metode_komponen_id: id, instansi_id: tenantId })
                .delete();
            return before as Record<string, unknown>;
        });
        await audit(knex, ctx, tenantId, 'evaluasi_metode_komponen', id, 'delete', before, null);
        return { result: { ok: true }, message: 'Komponen profil dihapus.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Tetapkan profil default pada metode dan/atau jenis pengadaan (Knex update md_metode / md_jenis_pengadaan). */
async function evaluasiMetodeSetDefault(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const profilId = requireUuid(params.evaluasi_metode_id, 'Profil belum dipilih.');
    const profil = await getTenantRow(knex, MD_TABLE.evaluasiMetode, 'evaluasi_metode_id', profilId, tenantId);
    assertDefaultProfilJikaDiisi(profilId, String(profil.evaluasi_metode_status ?? ''));
    const metodeId = parseOptionalUuid(params.metode_id);
    const jenisId = parseOptionalUuid(params.jenis_pengadaan_id);
    if (!metodeId && !jenisId) {
        throw errValidate(MASTER_DATA_MSG.SET_DEFAULT_TARGET);
    }
    const after: Record<string, unknown> = { evaluasi_metode_id: profilId };
    if (metodeId) {
        await getTenantRow(knex, MD_TABLE.metode, 'metode_id', metodeId, tenantId);
        await knex(MD_TABLE.metode)
            .where({ metode_id: metodeId, instansi_id: tenantId })
            .update({ evaluasi_metode_id: profilId, updated_by: ctx.userId, updated_at: knex.fn.now() });
        after.metode_id = metodeId;
    }
    if (jenisId) {
        await getTenantRow(knex, MD_TABLE.jenisPengadaan, 'jenis_pengadaan_id', jenisId, tenantId);
        await knex(MD_TABLE.jenisPengadaan)
            .where({ jenis_pengadaan_id: jenisId, instansi_id: tenantId })
            .update({ evaluasi_metode_id: profilId, updated_by: ctx.userId, updated_at: knex.fn.now() });
        after.jenis_pengadaan_id = jenisId;
    }
    await audit(knex, ctx, tenantId, 'evaluasi_metode', profilId, 'set_default', null, after);
    return { result: { ok: true }, message: 'Profil default ditetapkan.' };
}

/** Picklist metode pengadaan untuk dialog set default. */
async function picklistMetode(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.metode))) {
        return [];
    }
    const { limit, offset } = parsePageLimit(params);
    return knex(MD_TABLE.metode)
        .where({ instansi_id: tenantId })
        .select('metode_id', 'metode_kode', 'metode_nama', 'metode_urutan')
        .orderBy('metode_urutan', 'asc')
        .orderBy('metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
}

/** Picklist jenis pengadaan untuk dialog set default. */
async function picklistJenisPengadaan(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.jenisPengadaan))) {
        return [];
    }
    const { limit, offset } = parsePageLimit(params);
    return knex(MD_TABLE.jenisPengadaan)
        .where({ instansi_id: tenantId })
        .select('jenis_pengadaan_id', 'jenis_pengadaan_kode', 'jenis_pengadaan_nama')
        .orderBy('jenis_pengadaan_nama', 'asc')
        .offset(offset)
        .limit(limit);
}

const masterDataProfilEvaluasiModule = {
    module_id: 'master-profil-evaluasi' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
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
            case 'picklist.metode':
                return picklistMetode(knex, ctx, params);
            case 'picklist.jenis_pengadaan':
                return picklistJenisPengadaan(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataProfilEvaluasiModule;
