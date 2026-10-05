import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    parseBoolean,
    parseOptionalUuid,
    requireText,
    requireUuid,
} from '../_shared/eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    ALUR_MSG,
    parseAlurFlags,
    parseJenisDokumenPicks,
    parseLevelPayload,
    parseNilaiRange,
    planReorder,
    rangesOverlap,
    type JenisDokumenPick,
    type NilaiRange,
} from './alur-helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** Tipe dokumen approval yang dikenal engine (saran flag alur). */
const APPROVAL_TIPE_DOKUMEN = ['request', 'procurement_request', 'vendor_onboarding', 'prinsip', 'anggaran', 'bast', 'negosiasi_ba'] as const;

/** UUID nol: pengganti instansi NULL ("semua instansi") saat membandingkan alur bawaan. */
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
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
    const row = (Array.isArray(rows) ? rows : [])[0] as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row;
}

/** Keyword dari payload list. */
function keywordOf(params: Params): string {
    return String(params.keyword ?? '').trim();
}

/** Ambil alur milik tenant (422 bila tidak ada). */
async function getAlur(knex: Knex | Knex.Transaction, id: string, tenantId: string): Promise<Record<string, unknown>> {
    const row = await knex(MD_TABLE.alur).where({ alur_id: id, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Instansi opsional: kosong = semua instansi; bila diisi harus milik tenant. */
async function resolveInstansi(knex: Knex | Knex.Transaction, tenantId: string, raw: unknown): Promise<string | null> {
    const id = parseOptionalUuid(raw);
    if (!id) {
        return null;
    }
    const ok = await knex(STR_TABLE.instansi).where({ instansi_id: id, tenant_id: tenantId }).first('instansi_id');
    if (!ok) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return id;
}

/** Pastikan referensi penerima langkah (level/organisasi/jabatan) milik tenant. */
async function assertLevelRefs(
    knex: Knex | Knex.Transaction,
    tenantId: string,
    p: { organisasi_level_id: string | null; organisasi_id: string | null; jabatan_id: string | null },
): Promise<void> {
    const checks: [string, string, string | null][] = [
        [STR_TABLE.organisasiLevel, 'organisasi_level_id', p.organisasi_level_id],
        [STR_TABLE.organisasi, 'organisasi_id', p.organisasi_id],
        [STR_TABLE.jabatan, 'jabatan_id', p.jabatan_id],
    ];
    for (const [table, col, id] of checks) {
        if (!id) continue;
        const ok = await knex(table).where({ [col]: id, tenant_id: tenantId }).first(col);
        if (!ok) {
            throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
        }
    }
}

/** Sinkronkan jenis dokumen pemakai alur; alur bawaan lama jenis dokumen yang sama dicabut lebih dulu. */
async function syncJenisDokumen(
    trx: Knex.Transaction,
    ctx: Ctx,
    tenantId: string,
    alurId: string,
    instansiId: string | null,
    flags: string[],
    picks: JenisDokumenPick[],
): Promise<void> {
    if (picks.length > 0 && flags.length === 0) {
        throw errValidate(ALUR_MSG.FLAG_KOSONG_JENIS_DOKUMEN);
    }
    await trx(MD_TABLE.alurJenisDokumen).where({ alur_id: alurId, tenant_id: tenantId }).delete();
    if (picks.length === 0) {
        return;
    }
    const ids = picks.map((p) => p.jenis_dokumen_id);
    const found = await trx(MD_TABLE.jenisDokumen)
        .where({ tenant_id: tenantId })
        .whereIn('jenis_dokumen_id', ids)
        .select('jenis_dokumen_id');
    if (found.length !== ids.length) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    const rows: Record<string, unknown>[] = [];
    for (const flag of flags) {
        for (const pick of picks) {
            if (pick.as_default) {
                // Satu alur bawaan per jenis dokumen + flag + instansi (NULL = semua instansi).
                await trx(MD_TABLE.alurJenisDokumen)
                    .where({ tenant_id: tenantId, alur_flag: flag, jenis_dokumen_id: pick.jenis_dokumen_id, as_default: true })
                    .whereRaw('COALESCE(instansi_id, ?::uuid) = COALESCE(?::uuid, ?::uuid)', [ZERO_UUID, instansiId, ZERO_UUID])
                    .whereNot({ alur_id: alurId })
                    .update({ as_default: false, updated_by: ctx.userId, updated_at: trx.fn.now() });
            }
            rows.push({
                tenant_id: tenantId,
                alur_id: alurId,
                jenis_dokumen_id: pick.jenis_dokumen_id,
                alur_flag: flag,
                instansi_id: instansiId,
                as_default: pick.as_default,
                created_by: ctx.userId,
                updated_by: ctx.userId,
            });
        }
    }
    await trx(MD_TABLE.alurJenisDokumen).insert(rows);
}

/** Payload header alur (rentang nilai dipisah karena kolomnya baru ada setelah skrip 119). */
function parseAlurPayload(params: Params) {
    return {
        alur_nama: requireText(params.alur_nama, ALUR_MSG.NAMA_REQUIRED).slice(0, 255),
        alur_keterangan: String(params.alur_keterangan ?? '').trim() || null,
        alur_flag: parseAlurFlags(params.alur_flag),
        alur_active: parseBoolean(params.alur_active, true) ? 1 : 0,
        alur_autofill: parseBoolean(params.alur_autofill, false) ? 1 : 0,
        nilai: parseNilaiRange(params.alur_nilai_min, params.alur_nilai_max),
    };
}

/** Cache ada-tidaknya kolom rentang nilai md_alur (skrip 119). */
let nilaiColumnsCache: boolean | null = null;

/** Apakah md_alur sudah punya kolom alur_nilai_min/max. */
async function hasNilaiColumns(knex: Knex | Knex.Transaction): Promise<boolean> {
    if (nilaiColumnsCache === null) {
        nilaiColumnsCache = await knex.schema.hasColumn(MD_TABLE.alur, 'alur_nilai_min');
    }
    return nilaiColumnsCache;
}

/** Kolom rentang nilai untuk insert/update; tanpa kolom + rentang diisi → pesan "belum tersedia". */
async function nilaiColumnsForSave(knex: Knex | Knex.Transaction, range: NilaiRange): Promise<Record<string, unknown>> {
    if (await hasNilaiColumns(knex)) {
        return { alur_nilai_min: range.min, alur_nilai_max: range.max };
    }
    if (range.min !== null || range.max !== null) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
    return {};
}

/** Tolak rentang yang bertabrakan dengan alur aktif lain (flag + instansi sama). */
async function assertNoRangeOverlap(
    trx: Knex.Transaction,
    tenantId: string,
    alurId: string | null,
    instansiId: string | null,
    flags: string[],
    active: number,
    range: NilaiRange,
): Promise<void> {
    if (active !== 1 || (range.min === null && range.max === null) || flags.length === 0) {
        return;
    }
    if (!(await hasNilaiColumns(trx))) {
        return;
    }
    const q = trx(MD_TABLE.alur)
        .where({ tenant_id: tenantId, alur_active: 1 })
        .whereRaw('instansi_id IS NOT DISTINCT FROM ?::uuid', [instansiId])
        .whereRaw('jsonb_exists_any(alur_flag, ?::text[])', [flags])
        .select('alur_nilai_min', 'alur_nilai_max');
    if (alurId) {
        q.whereNot({ alur_id: alurId });
    }
    const others = (await q) as Record<string, unknown>[];
    const toNum = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    for (const o of others) {
        if (rangesOverlap(range, { min: toNum(o.alur_nilai_min), max: toNum(o.alur_nilai_max) })) {
            throw errValidate(ALUR_MSG.NILAI_TUMPANG_TINDIH);
        }
    }
}

// ── ALUR ──────────────────────────────────────────────────────────────────────

/** Daftar alur (paginasi) + jumlah langkah + jenis dokumen terpilih. */
async function alurList(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    if (!(await knex.schema.hasTable(MD_TABLE.alur))) {
        return listResponse([], 0, page, limit);
    }
    const q = knex(`${MD_TABLE.alur} as a`).where('a.tenant_id', tenantId);

    // 'semua' = hanya alur berlaku semua instansi; uuid = alur instansi itu; kosong = tanpa filter.
    const instansiRaw = String(params.instansi_id ?? '').trim();
    if (instansiRaw === 'semua') {
        q.whereNull('a.instansi_id');
    } else if (instansiRaw !== '') {
        q.where('a.instansi_id', requireUuid(instansiRaw, MASTER_DATA_MSG.NOT_FOUND));
    }
    const flag = String(params.flag ?? '').trim().toLowerCase();
    if (flag !== '') {
        q.whereRaw('a.alur_flag @> ?::jsonb', [JSON.stringify([flag])]);
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['a.alur_nama', 'a.alur_keterangan']);
    }

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const nilaiCols = (await hasNilaiColumns(knex)) ? ['a.alur_nilai_min', 'a.alur_nilai_max'] : [];
    const rows = (await q
        .clone()
        .leftJoin(`${STR_TABLE.instansi} as i`, 'i.instansi_id', 'a.instansi_id')
        .select(
            ...nilaiCols,
            'a.alur_id',
            'a.instansi_id',
            'i.instansi_nama',
            'a.alur_nama',
            'a.alur_keterangan',
            'a.alur_flag',
            'a.alur_active',
            'a.alur_autofill',
            'a.updated_at',
            knex.raw(
                `(SELECT count(*)::int FROM ${MD_TABLE.alurLevel} l WHERE l.alur_id = a.alur_id) AS jumlah_level`,
            ),
        )
        .orderBy('a.alur_active', 'desc')
        .orderBy('a.alur_nama', 'asc')
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];

    // Jenis dokumen terpilih per alur (satu baris per jenis dokumen; default bila salah satu flag default).
    const alurIds = rows.map((r) => String(r.alur_id));
    const jdMap = new Map<string, { jenis_dokumen_id: string; jenis_dokumen_nama: string; as_default: boolean }[]>();
    if (alurIds.length > 0) {
        const jd = (await knex(`${MD_TABLE.alurJenisDokumen} as x`)
            .join(`${MD_TABLE.jenisDokumen} as d`, 'd.jenis_dokumen_id', 'x.jenis_dokumen_id')
            .where('x.tenant_id', tenantId)
            .whereIn('x.alur_id', alurIds)
            .groupBy('x.alur_id', 'x.jenis_dokumen_id', 'd.jenis_dokumen_nama')
            .select(
                'x.alur_id',
                'x.jenis_dokumen_id',
                'd.jenis_dokumen_nama',
                knex.raw('bool_or(x.as_default) AS as_default'),
            )
            .orderBy('d.jenis_dokumen_nama')) as Record<string, unknown>[];
        for (const r of jd) {
            const key = String(r.alur_id);
            const list = jdMap.get(key) ?? [];
            list.push({
                jenis_dokumen_id: String(r.jenis_dokumen_id),
                jenis_dokumen_nama: String(r.jenis_dokumen_nama),
                as_default: Boolean(r.as_default),
            });
            jdMap.set(key, list);
        }
    }
    const data = rows.map((r) => ({ ...r, jenis_dokumen: jdMap.get(String(r.alur_id)) ?? [] }));
    return listResponse(data, total, page, limit);
}

/** Tambah alur + jenis dokumen pemakainya. */
async function alurInsert(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, MD_TABLE.alur);
    const tenantId = tenantOf(ctx);
    const payload = parseAlurPayload(params);
    const picks = parseJenisDokumenPicks(params.jenis_dokumen);
    try {
        const inserted = await knex.transaction(async (trx) => {
            const instansiId = await resolveInstansi(trx, tenantId, params.instansi_id);
            await assertNoRangeOverlap(trx, tenantId, null, instansiId, payload.alur_flag, payload.alur_active, payload.nilai);
            const { nilai, ...header } = payload;
            const row = firstReturning(
                await trx(MD_TABLE.alur)
                    .insert({
                        tenant_id: tenantId,
                        instansi_id: instansiId,
                        ...header,
                        ...(await nilaiColumnsForSave(trx, nilai)),
                        alur_flag: JSON.stringify(payload.alur_flag),
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('*'),
            );
            await syncJenisDokumen(trx, ctx, tenantId, String(row.alur_id), instansiId, payload.alur_flag, picks);
            return row;
        });
        await audit(knex, ctx, tenantId, 'alur', String(inserted.alur_id), 'insert', null, inserted);
        return { result: { ok: true, alur_id: inserted.alur_id }, message: 'Alur disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah alur + sinkron jenis dokumen pemakainya. */
async function alurUpdate(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.alur_id, ALUR_MSG.ALUR_REQUIRED);
    const payload = parseAlurPayload(params);
    const picks = parseJenisDokumenPicks(params.jenis_dokumen);
    try {
        const { before, after } = await knex.transaction(async (trx) => {
            const prev = await getAlur(trx, id, tenantId);
            const instansiId = await resolveInstansi(trx, tenantId, params.instansi_id);
            await assertNoRangeOverlap(trx, tenantId, id, instansiId, payload.alur_flag, payload.alur_active, payload.nilai);
            const { nilai, ...header } = payload;
            const next = firstReturning(
                await trx(MD_TABLE.alur)
                    .where({ alur_id: id, tenant_id: tenantId })
                    .update({
                        instansi_id: instansiId,
                        ...header,
                        ...(await nilaiColumnsForSave(trx, nilai)),
                        alur_flag: JSON.stringify(payload.alur_flag),
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    })
                    .returning('*'),
            );
            await syncJenisDokumen(trx, ctx, tenantId, id, instansiId, payload.alur_flag, picks);
            return { before: prev, after: next };
        });
        await audit(knex, ctx, tenantId, 'alur', id, 'update', before, after);
        return { result: { ok: true, alur_id: id }, message: 'Alur diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus alur beserta langkah dan pilihan jenis dokumennya (cascade). */
async function alurDelete(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.alur_id, ALUR_MSG.ALUR_REQUIRED);
    const before = await getAlur(knex, id, tenantId);
    try {
        await knex(MD_TABLE.alur).where({ alur_id: id, tenant_id: tenantId }).delete();
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'alur', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Alur dihapus.' };
}

/** Salin alur: header, langkah, dan pemakai jenis dokumen (bukan penanda bawaan). */
async function alurCopy(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.alur_id, ALUR_MSG.ALUR_REQUIRED);
    try {
        const created = await knex.transaction(async (trx) => {
            const src = await getAlur(trx, id, tenantId);
            const copy = firstReturning(
                await trx(MD_TABLE.alur)
                    .insert({
                        tenant_id: tenantId,
                        instansi_id: src.instansi_id,
                        alur_nama: `${String(src.alur_nama).slice(0, 240)} (salinan)`,
                        alur_keterangan: src.alur_keterangan,
                        alur_flag: JSON.stringify(src.alur_flag ?? []),
                        alur_active: src.alur_active,
                        alur_autofill: src.alur_autofill,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('*'),
            );
            const levels = (await trx(MD_TABLE.alurLevel)
                .where({ alur_id: id, tenant_id: tenantId })
                .orderBy('alur_level_sort')) as Record<string, unknown>[];
            if (levels.length > 0) {
                await trx(MD_TABLE.alurLevel).insert(
                    levels.map((l) => ({
                        tenant_id: tenantId,
                        alur_id: copy.alur_id,
                        alur_level_sort: l.alur_level_sort,
                        alur_level_deskripsi: l.alur_level_deskripsi,
                        alur_step: l.alur_step,
                        organisasi_level_id: l.organisasi_level_id,
                        organisasi_id: l.organisasi_id,
                        jabatan_id: l.jabatan_id,
                        pilihan_flag: l.pilihan_flag,
                        approval: l.approval,
                        edit_all: l.edit_all,
                        tembusan: l.tembusan,
                        sign: l.sign,
                        alur_aksi: l.alur_aksi,
                        alur_keterangan: l.alur_keterangan,
                        alur_level_active: l.alur_level_active,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })),
                );
            }
            const jd = (await trx(MD_TABLE.alurJenisDokumen).where({ alur_id: id, tenant_id: tenantId })) as Record<
                string,
                unknown
            >[];
            if (jd.length > 0) {
                await trx(MD_TABLE.alurJenisDokumen).insert(
                    jd.map((j) => ({
                        tenant_id: tenantId,
                        alur_id: copy.alur_id,
                        jenis_dokumen_id: j.jenis_dokumen_id,
                        alur_flag: j.alur_flag,
                        instansi_id: j.instansi_id,
                        as_default: false,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })),
                );
            }
            return copy;
        });
        await audit(knex, ctx, tenantId, 'alur', String(created.alur_id), 'copy', { source: id }, created);
        return { result: { ok: true, alur_id: created.alur_id }, message: 'Alur disalin.' };
    } catch (e) {
        reraiseDb(e);
    }
}

// ── LEVEL (langkah) ───────────────────────────────────────────────────────────

/** Daftar langkah satu alur (urut), lengkap dengan label penerima. */
async function levelList(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const alurId = requireUuid(params.alur_id, ALUR_MSG.ALUR_REQUIRED);
    if (!(await knex.schema.hasTable(MD_TABLE.alurLevel))) {
        return [];
    }
    const q = knex(`${MD_TABLE.alurLevel} as l`)
        .leftJoin(`${STR_TABLE.organisasiLevel} as ol`, 'ol.organisasi_level_id', 'l.organisasi_level_id')
        .leftJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'l.organisasi_id')
        .leftJoin(`${STR_TABLE.jabatan} as j`, 'j.jabatan_id', 'l.jabatan_id')
        .where({ 'l.tenant_id': tenantId, 'l.alur_id': alurId })
        .select(
            'l.*',
            'ol.organisasi_level_nama',
            'o.organisasi_nama',
            'j.jabatan_nama',
        )
        .orderBy('l.alur_level_sort', 'asc');
    if (!parseBoolean(params.include_inactive, false)) {
        q.where('l.alur_level_active', 1);
    }
    return await q;
}

/** Tambah langkah di urutan terakhir alur. */
async function levelInsert(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const alurId = requireUuid(params.alur_id, ALUR_MSG.ALUR_REQUIRED);
    const payload = parseLevelPayload(params);
    try {
        const inserted = await knex.transaction(async (trx) => {
            await getAlur(trx, alurId, tenantId);
            await assertLevelRefs(trx, tenantId, payload);
            const maxRow = await trx(MD_TABLE.alurLevel)
                .where({ alur_id: alurId, tenant_id: tenantId })
                .max({ m: 'alur_level_sort' })
                .first();
            const sort = Number((maxRow as Record<string, unknown> | undefined)?.m ?? 0) + 1;
            return firstReturning(
                await trx(MD_TABLE.alurLevel)
                    .insert({
                        tenant_id: tenantId,
                        alur_id: alurId,
                        alur_level_sort: sort,
                        ...payload,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                    })
                    .returning('*'),
            );
        });
        await audit(knex, ctx, tenantId, 'alur_level', String(inserted.alur_level_id), 'insert', null, inserted);
        return { result: { ok: true, alur_level_id: inserted.alur_level_id }, message: 'Langkah alur disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah langkah (urutan diubah lewat reorder). */
async function levelUpdate(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.alur_level_id, ALUR_MSG.LEVEL_REQUIRED);
    const payload = parseLevelPayload(params);
    const before = await knex(MD_TABLE.alurLevel).where({ alur_level_id: id, tenant_id: tenantId }).first();
    if (!before) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    try {
        await assertLevelRefs(knex, tenantId, payload);
        const after = firstReturning(
            await knex(MD_TABLE.alurLevel)
                .where({ alur_level_id: id, tenant_id: tenantId })
                .update({ ...payload, updated_by: ctx.userId, updated_at: knex.fn.now() })
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'alur_level', id, 'update', before, after);
        return { result: { ok: true, alur_level_id: id }, message: 'Langkah alur diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus langkah lalu nomori ulang sisa langkah agar urutan tetap rapat 1..n. */
async function levelDelete(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.alur_level_id, ALUR_MSG.LEVEL_REQUIRED);
    const before = await knex(MD_TABLE.alurLevel).where({ alur_level_id: id, tenant_id: tenantId }).first();
    if (!before) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    try {
        await knex.transaction(async (trx) => {
            await trx(MD_TABLE.alurLevel).where({ alur_level_id: id, tenant_id: tenantId }).delete();
            const rest = (await trx(MD_TABLE.alurLevel)
                .where({ alur_id: before.alur_id, tenant_id: tenantId })
                .orderBy('alur_level_sort')
                .select('alur_level_id')) as { alur_level_id: string }[];
            for (let i = 0; i < rest.length; i += 1) {
                await trx(MD_TABLE.alurLevel)
                    .where({ alur_level_id: rest[i]!.alur_level_id, tenant_id: tenantId })
                    .update({ alur_level_sort: i + 1 });
            }
        });
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'alur_level', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Langkah alur dihapus.' };
}

/** Simpan urutan baru: daftar id harus persis himpunan langkah alur; unik urutan bersifat deferred. */
async function levelReorder(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const alurId = requireUuid(params.alur_id, ALUR_MSG.ALUR_REQUIRED);
    try {
        await knex.transaction(async (trx) => {
            await getAlur(trx, alurId, tenantId);
            const existing = (await trx(MD_TABLE.alurLevel)
                .where({ alur_id: alurId, tenant_id: tenantId })
                .select('alur_level_id')) as { alur_level_id: string }[];
            const plan = planReorder(
                params.urutan,
                existing.map((r) => String(r.alur_level_id)),
            );
            for (const item of plan) {
                await trx(MD_TABLE.alurLevel)
                    .where({ alur_level_id: item.id, tenant_id: tenantId, alur_id: alurId })
                    .update({ alur_level_sort: item.sort, updated_by: ctx.userId, updated_at: trx.fn.now() });
            }
        });
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'alur', alurId, 'reorder', null, { urutan: params.urutan });
    return { result: { ok: true }, message: 'Urutan langkah disimpan.' };
}

// ── PICKLIST ──────────────────────────────────────────────────────────────────

/** Pilihan instansi tenant. */
async function pickInstansi(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    return await knex(STR_TABLE.instansi)
        .where({ tenant_id: tenantId })
        .select('instansi_id', 'instansi_kode', 'instansi_nama')
        .orderBy('instansi_nama');
}

/** Pilihan jenis dokumen tenant. */
async function pickJenisDokumen(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable(MD_TABLE.jenisDokumen))) {
        return [];
    }
    return await knex(MD_TABLE.jenisDokumen)
        .where({ tenant_id: tenantId })
        .select('jenis_dokumen_id', 'jenis_dokumen_nama')
        .orderBy('jenis_dokumen_nama');
}

/** Pilihan level organisasi (opsional per instansi lewat level instansi). */
async function pickOrganisasiLevel(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const q = knex(`${STR_TABLE.organisasiLevel} as ol`)
        .where('ol.tenant_id', tenantId)
        .select('ol.organisasi_level_id', 'ol.organisasi_level_nama', 'ol.organisasi_level_sort')
        .orderBy('ol.organisasi_level_sort')
        .orderBy('ol.organisasi_level_nama');
    const instansiId = parseOptionalUuid(params.instansi_id);
    if (instansiId) {
        q.join(`${STR_TABLE.instansiLevel} as il`, 'il.instansi_level_id', 'ol.instansi_level_id').where(
            'il.instansi_id',
            instansiId,
        );
    }
    return await q;
}

/** Pilihan unit organisasi aktif (opsional per instansi). */
async function pickOrganisasi(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const q = knex(STR_TABLE.organisasi)
        .where({ tenant_id: tenantId, active: 1 })
        .select('organisasi_id', 'organisasi_kode', 'organisasi_nama')
        .orderBy('organisasi_kode');
    const instansiId = parseOptionalUuid(params.instansi_id);
    if (instansiId) {
        q.where({ instansi_id: instansiId });
    }
    return await q;
}

/** Pilihan jabatan aktif (opsional per instansi). */
async function pickJabatan(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const q = knex(STR_TABLE.jabatan)
        .where({ tenant_id: tenantId, active: 1 })
        .select('jabatan_id', 'jabatan_kode', 'jabatan_nama')
        .orderBy('jabatan_kode');
    const instansiId = parseOptionalUuid(params.instansi_id);
    if (instansiId) {
        q.where({ instansi_id: instansiId });
    }
    return await q;
}

/** Flag yang sudah dipakai alur atau ditetapkan pada jenis dokumen (untuk saran isian). */
async function pickFlag(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    // Tipe dokumen yang memakai approval berjenjang — flag alur harus sama agar alur terpakai.
    const flags = new Set<string>(APPROVAL_TIPE_DOKUMEN);
    if (await knex.schema.hasTable(MD_TABLE.alur)) {
        const r = await knex.raw(
            `SELECT DISTINCT jsonb_array_elements_text(alur_flag) AS f FROM ${MD_TABLE.alur} WHERE tenant_id = ?`,
            [tenantId],
        );
        for (const row of (r.rows ?? []) as { f: string }[]) flags.add(String(row.f));
    }
    if (await knex.schema.hasTable(MD_TABLE.jenisDokumenFlag)) {
        const rows = await knex(MD_TABLE.jenisDokumenFlag)
            .where({ tenant_id: tenantId })
            .distinct('jenis_dokumen_flag');
        for (const row of rows as { jenis_dokumen_flag: string }[]) flags.add(String(row.jenis_dokumen_flag));
    }
    return [...flags].sort().map((f) => ({ flag: f }));
}

/** Modul master alur sistem. */
const masterAlurSistemModule = {
    module_id: 'master-alur-sistem' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Params) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'alur.list':
                return alurList(knex, ctx, params);
            case 'alur.insert':
                return alurInsert(knex, ctx, params);
            case 'alur.update':
                return alurUpdate(knex, ctx, params);
            case 'alur.delete':
                return alurDelete(knex, ctx, params);
            case 'alur.copy':
                return alurCopy(knex, ctx, params);
            case 'level.list':
                return levelList(knex, ctx, params);
            case 'level.insert':
                return levelInsert(knex, ctx, params);
            case 'level.update':
                return levelUpdate(knex, ctx, params);
            case 'level.delete':
                return levelDelete(knex, ctx, params);
            case 'level.reorder':
                return levelReorder(knex, ctx, params);
            case 'picklist.instansi':
                return pickInstansi(knex, ctx);
            case 'picklist.jenis_dokumen':
                return pickJenisDokumen(knex, ctx);
            case 'picklist.organisasi_level':
                return pickOrganisasiLevel(knex, ctx, params);
            case 'picklist.organisasi':
                return pickOrganisasi(knex, ctx, params);
            case 'picklist.jabatan':
                return pickJabatan(knex, ctx, params);
            case 'picklist.flag':
                return pickFlag(knex, ctx);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterAlurSistemModule;
