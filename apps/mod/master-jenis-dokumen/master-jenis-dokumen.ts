import type { Knex } from 'knex';
import { resolveMasterDataInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    parseBoolean,
    requireText,
    requireUuid,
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

/** `instansi_id` actor dari user_instansi (selaras seed GTN). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveMasterDataInstansiId(knex, ctx.userId, params);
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

/** Flag pemakaian baku: kelengkapan, persyaratan tender, dokumen proses. */
const FLAG_BAKU = ['dokumen-pengadaan', 'kelengkapan-vendor', 'persyaratan-tender'] as const;

/** Kode jenis dokumen: huruf besar, angka, garis bawah. */
function requireKode(value: unknown): string {
    const raw = requireText(value, 'Kode wajib diisi.');
    const kode = raw.toUpperCase().trim().replace(/\s+/g, '_').replace(/-+/g, '_').replace(/_+/g, '_');
    if (!/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/.test(kode) || kode.length > 64) {
        throw errValidate('Kode harus huruf besar, angka, dan garis bawah.');
    }
    return kode;
}

/** Jenis dokumen masih dirujuk kelengkapan atau persyaratan. */
async function assertKodeBebas(knex: Knex, instansiId: string, kode: string): Promise<void> {
    for (const table of ['vendor_requirement_type', 'tender_requirement_type']) {
        if (!(await knex.schema.hasColumn(table, 'jenis_dokumen_kode'))) continue;
        const hit = await knex(table).where({ instansi_id: instansiId, jenis_dokumen_kode: kode }).first();
        if (hit) {
            throw errValidate('Jenis dokumen ini masih dipakai kelengkapan atau persyaratan. Lepas tautannya terlebih dahulu.');
        }
    }
}

/** Normalisasi kode flag: huruf kecil, tanpa spasi, hanya a-z 0-9 dan minus. */
function requireFlag(value: unknown): string {
    const raw = requireText(value, 'Flag wajib diisi.');
    const flag = raw
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/_/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
    if (flag === '' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(flag) || flag.length > 64) {
        throw errValidate('Flag harus huruf kecil tanpa spasi; tanda baca hanya minus (-).');
    }
    return flag;
}

/** Draft flag dari form (satu jenis, banyak flag). */
type FlagDraft = {
    jenis_dokumen_flag_id?: string;
    jenis_dokumen_flag: string;
    jenis_dokumen_required: boolean;
};

/** Baca array flags dari payload form; baris kosong diabaikan. */
function parseFlags(raw: unknown): FlagDraft[] {
    let list: unknown[] = [];
    if (Array.isArray(raw)) {
        list = raw;
    } else if (typeof raw === 'string' && raw.trim() !== '') {
        try {
            const parsed = JSON.parse(raw) as unknown;
            list = Array.isArray(parsed) ? parsed : [];
        } catch {
            throw errValidate('Daftar flag tidak valid.');
        }
    }
    const out: FlagDraft[] = [];
    const seen = new Set<string>();
    for (const item of list) {
        if (!item || typeof item !== 'object') {
            continue;
        }
        const rec = item as Record<string, unknown>;
        const flagRaw = String(rec.jenis_dokumen_flag ?? '').trim();
        if (flagRaw === '') {
            continue;
        }
        const flag = requireFlag(flagRaw);
        if (seen.has(flag)) {
            throw errValidate('Flag tidak boleh dobel pada jenis yang sama.');
        }
        seen.add(flag);
        const id = String(rec.jenis_dokumen_flag_id ?? '').trim();
        out.push({
            jenis_dokumen_flag_id: id || undefined,
            jenis_dokumen_flag: flag,
            jenis_dokumen_required: parseBoolean(rec.jenis_dokumen_required, false),
        });
    }
    return out;
}

/** Sinkronisasi flag anak: hapus yang hilang, insert/update sisanya. */
async function syncFlags(
    trx: Knex,
    tenantId: string,
    jenisId: string,
    flags: FlagDraft[],
    userId: string,
): Promise<void> {
    const existing = (await trx(MD_TABLE.jenisDokumenFlag).where({
        instansi_id: tenantId,
        jenis_dokumen_id: jenisId,
    })) as Array<Record<string, unknown>>;
    const existingIds = new Set(existing.map((row) => String(row.jenis_dokumen_flag_id)));
    const keepIds = new Set(
        flags
            .map((f) => f.jenis_dokumen_flag_id)
            .filter((id): id is string => typeof id === 'string' && id !== '' && existingIds.has(id)),
    );
    const toDelete = existing.filter((row) => !keepIds.has(String(row.jenis_dokumen_flag_id)));
    if (toDelete.length > 0) {
        await trx(MD_TABLE.jenisDokumenFlag)
            .where({ instansi_id: tenantId, jenis_dokumen_id: jenisId })
            .whereIn(
                'jenis_dokumen_flag_id',
                toDelete.map((row) => String(row.jenis_dokumen_flag_id)),
            )
            .delete();
    }
    for (const flag of flags) {
        const id = flag.jenis_dokumen_flag_id;
        if (id && existingIds.has(id)) {
            await trx(MD_TABLE.jenisDokumenFlag)
                .where({ jenis_dokumen_flag_id: id, instansi_id: tenantId, jenis_dokumen_id: jenisId })
                .update({
                    jenis_dokumen_flag: flag.jenis_dokumen_flag,
                    jenis_dokumen_required: flag.jenis_dokumen_required,
                    updated_by: userId,
                    updated_at: trx.fn.now(),
                });
        } else {
            await trx(MD_TABLE.jenisDokumenFlag).insert({
                instansi_id: tenantId,
                jenis_dokumen_id: jenisId,
                jenis_dokumen_flag: flag.jenis_dokumen_flag,
                jenis_dokumen_required: flag.jenis_dokumen_required,
                created_by: userId,
                updated_by: userId,
            });
        }
    }
}

/** Ringkasan jumlah jenis & flag untuk data_list. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    return {
        jenis_dokumen: await countTenant(MD_TABLE.jenisDokumen),
        jenis_dokumen_flag: await countTenant(MD_TABLE.jenisDokumenFlag),
    };
}

/** Daftar jenis dokumen + ringkasan flag (wajib/opsional). */
async function jenisList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.jenisDokumen))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.jenisDokumen} as j`).where('j.instansi_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['j.jenis_dokumen_kode', 'j.jenis_dokumen_nama', 'j.jenis_dokumen_keterangan']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'j.jenis_dokumen_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const flagAgg = knex(`${MD_TABLE.jenisDokumenFlag} as f`)
        .select('f.jenis_dokumen_id')
        .select(
            knex.raw(
                `string_agg(f.jenis_dokumen_flag || CASE WHEN f.jenis_dokumen_required THEN ' (wajib)' ELSE ' (opsional)' END, ', ' ORDER BY f.jenis_dokumen_flag) as jenis_dokumen_flag_ringkas`,
            ),
        )
        .groupBy('f.jenis_dokumen_id')
        .as('flags');
    const rows = await q
        .clone()
        .leftJoin(flagAgg, 'flags.jenis_dokumen_id', 'j.jenis_dokumen_id')
        .select(
            'j.*',
            'flags.jenis_dokumen_flag_ringkas',
            knex.raw(
                `coalesce((
                    SELECT json_agg(json_build_object(
                        'jenis_dokumen_flag_id', f2.jenis_dokumen_flag_id,
                        'jenis_dokumen_flag', f2.jenis_dokumen_flag,
                        'jenis_dokumen_required', f2.jenis_dokumen_required
                    ) ORDER BY f2.jenis_dokumen_flag)
                    FROM ${MD_TABLE.jenisDokumenFlag} f2
                    WHERE f2.jenis_dokumen_id = j.jenis_dokumen_id
                ), '[]'::json) as flags`,
            ),
        )
        .orderBy('j.jenis_dokumen_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah jenis dokumen + flag dalam satu transaksi. */
async function jenisInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.jenisDokumen);
    await assertTable(knex, MD_TABLE.jenisDokumenFlag);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = parseFlags(params.flags);
    const row = {
        instansi_id: tenantId,
        jenis_dokumen_kode: requireKode(params.jenis_dokumen_kode),
        jenis_dokumen_nama: requireText(params.jenis_dokumen_nama, 'Dokumen wajib diisi.'),
        jenis_dokumen_keterangan: String(params.jenis_dokumen_keterangan ?? '').trim() || null,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = await knex.transaction(async (trx) => {
            const created = firstReturning(await trx(MD_TABLE.jenisDokumen).insert(row).returning('*'));
            const jenisId = String(created.jenis_dokumen_id);
            await syncFlags(trx, tenantId, jenisId, flags, ctx.userId);
            await audit(trx, ctx, tenantId, 'jenis_dokumen', jenisId, 'insert', null, { ...created, flags });
            return created;
        });
        return { result: { ok: true, jenis_dokumen_id: inserted.jenis_dokumen_id }, message: 'Jenis dokumen disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah jenis dokumen + sinkron flag. */
async function jenisUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_dokumen_id, 'Jenis dokumen belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.jenisDokumen, 'jenis_dokumen_id', id, tenantId);
    const flags = parseFlags(params.flags);
    const kodeBaru = requireKode(params.jenis_dokumen_kode);
    const kodeLama = String(before.jenis_dokumen_kode ?? '').trim();
    if (kodeLama !== '' && kodeLama !== kodeBaru) {
        await assertKodeBebas(knex, tenantId, kodeLama);
    }
    const patch = {
        jenis_dokumen_kode: kodeBaru,
        jenis_dokumen_nama: requireText(params.jenis_dokumen_nama, 'Dokumen wajib diisi.'),
        jenis_dokumen_keterangan: String(params.jenis_dokumen_keterangan ?? '').trim() || null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        await knex.transaction(async (trx) => {
            const after = firstReturning(
                await trx(MD_TABLE.jenisDokumen).where({ jenis_dokumen_id: id, instansi_id: tenantId }).update(patch).returning('*'),
            );
            await syncFlags(trx, tenantId, id, flags, ctx.userId);
            await audit(trx, ctx, tenantId, 'jenis_dokumen', id, 'update', before, { ...after, flags });
        });
        return { result: { ok: true, jenis_dokumen_id: id }, message: 'Jenis dokumen diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus jenis beserta flag-nya. */
async function jenisDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_dokumen_id, 'Jenis dokumen belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.jenisDokumen, 'jenis_dokumen_id', id, tenantId);
    const kode = String(before.jenis_dokumen_kode ?? '').trim();
    if (kode !== '') {
        await assertKodeBebas(knex, tenantId, kode);
    }
    try {
        await knex.transaction(async (trx) => {
            await trx(MD_TABLE.jenisDokumenFlag).where({ jenis_dokumen_id: id, instansi_id: tenantId }).delete();
            await trx(MD_TABLE.jenisDokumen).where({ jenis_dokumen_id: id, instansi_id: tenantId }).delete();
            await audit(trx, ctx, tenantId, 'jenis_dokumen', id, 'delete', before, null);
        });
        return { result: { ok: true }, message: 'Jenis dokumen dihapus.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** True bila list flag diminta sebagai picklist kode unik. */
function isFlagPicklist(params: Record<string, unknown>): boolean {
    const pick = params.picklist;
    const distinct = params.distinct;
    return pick === true || pick === 1 || pick === '1' || pick === 'true'
        || distinct === true || distinct === 1 || distinct === '1' || distinct === 'true';
}

/** Daftar flag per jenis dokumen, atau picklist kode unik. */
async function flagList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.jenisDokumenFlag))) {
        if (isFlagPicklist(params)) {
            return [];
        }
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    if (isFlagPicklist(params)) {
        const rows = await knex(MD_TABLE.jenisDokumenFlag)
            .where({ instansi_id: tenantId })
            .distinct('jenis_dokumen_flag')
            .orderBy('jenis_dokumen_flag', 'asc');
        const ada = rows.map((row) => String((row as { jenis_dokumen_flag: string }).jenis_dokumen_flag));
        return [...new Set<string>([...FLAG_BAKU, ...ada])].sort((a, b) => a.localeCompare(b));
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.jenisDokumenFlag} as f`)
        .join(`${MD_TABLE.jenisDokumen} as j`, 'j.jenis_dokumen_id', 'f.jenis_dokumen_id')
        .where('f.instansi_id', tenantId);
    const jenisId = String(params.jenis_dokumen_id ?? '').trim();
    if (jenisId !== '') {
        void q.where('f.jenis_dokumen_id', requireUuid(jenisId, 'Jenis dokumen belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['f.jenis_dokumen_flag', 'j.jenis_dokumen_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'f.jenis_dokumen_flag_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('f.*', 'j.jenis_dokumen_nama')
        .orderBy('f.jenis_dokumen_flag', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah flag + required pada jenis. */
async function flagInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.jenisDokumenFlag);
    const tenantId = await instansiOf(knex, ctx, params);
    const jenisId = requireUuid(params.jenis_dokumen_id, 'Jenis dokumen belum dipilih.');
    await getTenantRow(knex, MD_TABLE.jenisDokumen, 'jenis_dokumen_id', jenisId, tenantId);
    const row = {
        instansi_id: tenantId,
        jenis_dokumen_id: jenisId,
        jenis_dokumen_flag: requireFlag(params.jenis_dokumen_flag),
        jenis_dokumen_required: parseBoolean(params.jenis_dokumen_required, false),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex(MD_TABLE.jenisDokumenFlag).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'jenis_dokumen_flag', String(inserted.jenis_dokumen_flag_id), 'insert', null, inserted);
        return { result: { ok: true, jenis_dokumen_flag_id: inserted.jenis_dokumen_flag_id }, message: 'Flag disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah flag + required. */
async function flagUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_dokumen_flag_id, 'Flag belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.jenisDokumenFlag, 'jenis_dokumen_flag_id', id, tenantId);
    const jenisId = requireUuid(params.jenis_dokumen_id ?? before.jenis_dokumen_id, 'Jenis dokumen belum dipilih.');
    await getTenantRow(knex, MD_TABLE.jenisDokumen, 'jenis_dokumen_id', jenisId, tenantId);
    const patch = {
        jenis_dokumen_id: jenisId,
        jenis_dokumen_flag: requireFlag(params.jenis_dokumen_flag),
        jenis_dokumen_required: parseBoolean(params.jenis_dokumen_required, Boolean(before.jenis_dokumen_required)),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex(MD_TABLE.jenisDokumenFlag)
                .where({ jenis_dokumen_flag_id: id, instansi_id: tenantId })
                .update(patch)
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'jenis_dokumen_flag', id, 'update', before, after);
        return { result: { ok: true, jenis_dokumen_flag_id: id }, message: 'Flag diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus satu flag. */
async function flagDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_dokumen_flag_id, 'Flag belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.jenisDokumenFlag, 'jenis_dokumen_flag_id', id, tenantId);
    await knex(MD_TABLE.jenisDokumenFlag).where({ jenis_dokumen_flag_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'jenis_dokumen_flag', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Flag dihapus.' };
}

const masterJenisDokumenModule = {
    module_id: 'master-jenis-dokumen' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'jenis_dokumen.list':
                return jenisList(knex, ctx, params);
            case 'jenis_dokumen.insert':
                return jenisInsert(knex, ctx, params);
            case 'jenis_dokumen.update':
                return jenisUpdate(knex, ctx, params);
            case 'jenis_dokumen.delete':
                return jenisDelete(knex, ctx, params);
            case 'jenis_dokumen_flag.list':
                return flagList(knex, ctx, params);
            case 'jenis_dokumen_flag.insert':
                return flagInsert(knex, ctx, params);
            case 'jenis_dokumen_flag.update':
                return flagUpdate(knex, ctx, params);
            case 'jenis_dokumen_flag.delete':
                return flagDelete(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterJenisDokumenModule;
