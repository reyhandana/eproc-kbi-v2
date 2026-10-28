import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { listMdItemPicklist, listMdJenisNomorOrder } from '../_shared/eprocMdItemService.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    domainTableExists,
    MASTER_DATA_MSG,
    MD_TABLE,
    mdKnexTable,
    mdPgTableHasColumn,
    parseOptionalUuid,
    requireText,
    requireUuid,
} from '../_shared/eprocMdHelpers.js';
import { applyKeywordIlike, listResponse } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    ITEM_TREE_MSG,
    descendantIds,
    filterItemRows,
    nextSiblingUrut,
    parentCreatesCycle,
    parentKey,
    parseItemTipe,
    parseItemUrut,
    withItemNomor,
    type ItemNodeRef,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris pohon yang dikirim sekaligus. */
const TREE_CAP = 5000;

/** Kolom pohon ada sekaligus (migrasi 327). */
type TreeFlags = {
    parent: boolean;
    tipe: boolean;
    urut: boolean;
    jenis: boolean;
    ready: boolean;
};

/** Isian form sebelum induk dan jenis diselesaikan. */
type ItemBody = {
    item_kode: string;
    item_nama: string;
    item_spesifikasi: string | null;
    item_satuan: string;
    item_harga_satuan: number;
    item_aktif: number;
    item_tipe: 'kelompok' | 'item';
    parent_item_id: string | null;
    item_urut: number | null;
    jenis_pengadaan_id: string | null;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorInstansiId(knex, ctx.userId, params);
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel domain ada (termasuk schema `DB_PG_SCHEMA` / to_regclass). */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await domainTableExists(knex, table))) {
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

/** Flag aktif 0/1. */
function parseFlag01(raw: unknown): number {
    if (raw === true || raw === 1 || raw === '1') return 1;
    return 0;
}

/** Normalisasi kode item. */
function normalizeKode(raw: unknown): string {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/-+/g, '_');
}

/** Parse harga non-negatif. */
function parseHarga(raw: unknown): number {
    const n = Number(raw ?? 0);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate('Harga satuan tidak valid.');
    }
    return Math.round(n * 100) / 100;
}

/** Kolom subkategori dan jenis pengadaan. */
async function treeFlags(knex: Knex): Promise<TreeFlags> {
    const table = MD_TABLE.item;
    const [parent, tipe, urut, jenis] = await Promise.all([
        mdPgTableHasColumn(knex, table, 'parent_item_id'),
        mdPgTableHasColumn(knex, table, 'item_tipe'),
        mdPgTableHasColumn(knex, table, 'item_urut'),
        mdPgTableHasColumn(knex, table, 'jenis_pengadaan_id'),
    ]);
    return { parent, tipe, urut, jenis, ready: parent && tipe && urut };
}

/** Ambil satu baris tenant-scoped. */
async function getTenantRow(knex: Knex, id: string, tenantId: string): Promise<Record<string, unknown>> {
    await assertTable(knex, MD_TABLE.item);
    const row = await mdKnexTable(knex, MD_TABLE.item).where({ item_id: id, instansi_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Semua simpul tenant untuk nomor, siklus, dan warisan jenis. */
async function loadTreeRefs(knex: Knex, tenantId: string, flags: TreeFlags): Promise<ItemNodeRef[]> {
    const cols = ['item_id', 'item_nama', 'item_kode'];
    if (flags.parent) cols.push('parent_item_id');
    if (flags.urut) cols.push('item_urut');
    if (flags.jenis) cols.push('jenis_pengadaan_id');
    const rows = (await mdKnexTable(knex, MD_TABLE.item).where({ instansi_id: tenantId }).select(cols)) as Record<
        string,
        unknown
    >[];
    return rows.map((row) => ({
        item_id: String(row.item_id),
        parent_item_id: flags.parent ? parentKey(row) : null,
        item_urut: flags.urut ? Number(row.item_urut ?? 0) : 0,
        item_nama: String(row.item_nama ?? ''),
        item_kode: String(row.item_kode ?? ''),
        jenis_pengadaan_id: flags.jenis && row.jenis_pengadaan_id != null ? String(row.jenis_pengadaan_id) : null,
    }));
}

/** Pastikan jenis pengadaan milik tenant (bila diisi). */
async function assertJenisPengadaan(knex: Knex, tenantId: string, jenisId: string | null): Promise<void> {
    if (!jenisId) {
        return;
    }
    if (!(await domainTableExists(knex, MD_TABLE.jenisPengadaan))) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
    const row = await mdKnexTable(knex, MD_TABLE.jenisPengadaan)
        .where({ jenis_pengadaan_id: jenisId, instansi_id: tenantId })
        .first('jenis_pengadaan_id');
    if (!row) {
        throw errValidate('Jenis pengadaan tidak ditemukan.');
    }
}

/** Isian form sebelum induk dan jenis diselesaikan. */
function parseBody(params: Record<string, unknown>, hierarchy: boolean): ItemBody {
    const kode = normalizeKode(params.item_kode);
    if (!kode) {
        throw errValidate('Kode item wajib diisi.');
    }
    const nama = requireText(params.item_nama, 'Nama item wajib diisi.');
    const tipe = hierarchy ? parseItemTipe(params.item_tipe) : 'item';
    const spesifikasi = String(params.item_spesifikasi ?? '').trim() || null;
    const satuan = tipe === 'kelompok' ? '' : requireText(params.item_satuan, 'Satuan wajib diisi.');
    const harga = tipe === 'kelompok' ? 0 : parseHarga(params.item_harga_satuan);
    return {
        item_kode: kode,
        item_nama: nama,
        item_spesifikasi: spesifikasi,
        item_satuan: satuan,
        item_harga_satuan: harga,
        item_aktif: parseFlag01(params.item_aktif ?? 1),
        item_tipe: tipe,
        parent_item_id: hierarchy ? parseOptionalUuid(params.parent_item_id) : null,
        item_urut: hierarchy ? parseItemUrut(params.item_urut) : 0,
        jenis_pengadaan_id: parseOptionalUuid(params.jenis_pengadaan_id),
    };
}

/** Kunci jenis ke induk, tolak siklus, isi urutan bila kosong. */
async function resolveTree(knex: Knex, tenantId: string, flags: TreeFlags, body: ItemBody, selfId: string | null): Promise<ItemBody> {
    let jenisId = body.jenis_pengadaan_id;
    const parentId = body.parent_item_id;
    let urut = body.item_urut;
    if (!flags.ready) {
        if (!jenisId) {
            throw errValidate('Jenis pengadaan wajib dipilih.');
        }
        await assertJenisPengadaan(knex, tenantId, jenisId);
        return { ...body, jenis_pengadaan_id: jenisId, parent_item_id: null, item_urut: 0, item_tipe: 'item' };
    }
    const refs = await loadTreeRefs(knex, tenantId, flags);
    if (parentId) {
        if (parentCreatesCycle(refs, selfId, parentId)) {
            throw errValidate(selfId && parentId === selfId ? ITEM_TREE_MSG.PARENT_SELF : ITEM_TREE_MSG.PARENT_CYCLE);
        }
        const parent = refs.find((row) => row.item_id === parentId);
        if (!parent) {
            throw errValidate(ITEM_TREE_MSG.PARENT_MISSING);
        }
        if (!parent.jenis_pengadaan_id) {
            throw errValidate(ITEM_TREE_MSG.JENIS_PARENT);
        }
        jenisId = parent.jenis_pengadaan_id;
    } else if (!jenisId) {
        throw errValidate(ITEM_TREE_MSG.JENIS_ROOT);
    }
    await assertJenisPengadaan(knex, tenantId, jenisId);
    if (urut == null) {
        urut = nextSiblingUrut(
            selfId ? refs.filter((row) => row.item_id !== selfId) : refs,
            parentId,
        );
    }
    return { ...body, jenis_pengadaan_id: jenisId, parent_item_id: parentId, item_urut: urut };
}

/** Samakan jenis pengadaan seluruh keturunan dengan simpul yang baru disimpan. */
async function cascadeJenis(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    flags: TreeFlags,
    itemId: string,
    jenisId: string,
): Promise<void> {
    if (!flags.ready || !flags.jenis) return;
    const refs = await loadTreeRefs(knex, tenantId, flags);
    const ids = [...descendantIds(refs, itemId)];
    if (ids.length === 0) return;
    await mdKnexTable(knex, MD_TABLE.item)
        .where({ instansi_id: tenantId })
        .whereIn('item_id', ids)
        .update({
            jenis_pengadaan_id: jenisId,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
}

/** Kolom tulis pohon hanya bila migrasi sudah jalan. */
function treePatch(flags: TreeFlags, body: ItemBody): Record<string, unknown> {
    if (!flags.ready) return {};
    return {
        parent_item_id: body.parent_item_id,
        item_tipe: body.item_tipe,
        item_urut: body.item_urut ?? 0,
    };
}

/** Daftar pohon item. Nomor dihitung dari katalog utuh, lalu disaring. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const table = MD_TABLE.item;
    if (!(await domainTableExists(knex, table))) {
        return { ...listResponse([], 0, 1, 1), summary: { hierarchy_ready: false, truncated: false } };
    }
    const flags = await treeFlags(knex);
    const hasJenis = await domainTableExists(knex, MD_TABLE.jenisPengadaan);
    let q = mdKnexTable(knex, table).where({ [`${table}.instansi_id`]: tenantId });
    if (hasJenis && flags.jenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, function joinJenis() {
            this.on('jp.jenis_pengadaan_id', '=', `${table}.jenis_pengadaan_id`).andOn(
                'jp.instansi_id',
                '=',
                `${table}.instansi_id`,
            );
        });
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: `${table}.item_id` }).first();
    const totalAll = countNum(countRow as Record<string, unknown> | undefined);
    const selectCols = [
        `${table}.item_id`,
        `${table}.item_kode`,
        `${table}.item_nama`,
        `${table}.item_spesifikasi`,
        `${table}.item_satuan`,
        `${table}.item_harga_satuan`,
        `${table}.item_aktif`,
        flags.jenis ? `${table}.jenis_pengadaan_id` : knex.raw('NULL::uuid AS jenis_pengadaan_id'),
        hasJenis && flags.jenis ? 'jp.jenis_pengadaan_nama' : knex.raw('NULL::text AS jenis_pengadaan_nama'),
        flags.parent ? `${table}.parent_item_id` : knex.raw('NULL::uuid AS parent_item_id'),
        flags.tipe ? `${table}.item_tipe` : knex.raw(`'item'::text AS item_tipe`),
        flags.urut ? `${table}.item_urut` : knex.raw('0 AS item_urut'),
    ];
    const rawRows = (await q.clone().select(selectCols).orderBy(`${table}.item_nama`, 'asc').limit(TREE_CAP)) as Record<
        string,
        unknown
    >[];
    const mapped: ItemNodeRef[] = rawRows.map((row) => ({
        ...row,
        item_id: String(row.item_id),
        parent_item_id: parentKey(row),
        item_urut: Number(row.item_urut ?? 0),
        item_nama: String(row.item_nama ?? ''),
        item_kode: String(row.item_kode ?? ''),
        item_satuan: row.item_satuan != null ? String(row.item_satuan) : '',
        item_tipe: String(row.item_tipe ?? 'item') === 'kelompok' ? 'kelompok' : 'item',
        item_harga_satuan: Number(row.item_harga_satuan ?? 0),
        item_aktif: Number(row.item_aktif ?? 0),
        jenis_pengadaan_id: row.jenis_pengadaan_id != null ? String(row.jenis_pengadaan_id) : null,
        jenis_pengadaan_nama: row.jenis_pengadaan_nama != null ? String(row.jenis_pengadaan_nama) : '',
    })) as ItemNodeRef[];
    const jenisOrder = await listMdJenisNomorOrder(knex, tenantId);
    const numbered = withItemNomor(mapped, jenisOrder);
    const filtered = filterItemRows(numbered, {
        jenisId: parseOptionalUuid(params.jenis_pengadaan_id),
        keyword: keywordOf(params),
    });
    return {
        ...listResponse(filtered, filtered.length, 1, Math.max(filtered.length, 1)),
        summary: {
            hierarchy_ready: flags.ready,
            truncated: totalAll > TREE_CAP,
        },
    };
}

/** Picklist item aktif (kelompok tidak ikut). */
async function dataPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    return listMdItemPicklist(knex, tenantId, params);
}

/** Picklist jenis pengadaan tenant (form item). */
async function picklistJenisPengadaan(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await domainTableExists(knex, MD_TABLE.jenisPengadaan))) {
        return [];
    }
    const kw = keywordOf(params);
    const q = mdKnexTable(knex, MD_TABLE.jenisPengadaan)
        .where({ instansi_id: tenantId })
        .select('jenis_pengadaan_id', 'jenis_pengadaan_nama')
        .orderBy('jenis_pengadaan_nama', 'asc')
        .limit(100);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['jenis_pengadaan_nama']);
    }
    return q;
}

/** Tambah kelompok atau item. */
async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.item);
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await treeFlags(knex);
    const body = await resolveTree(knex, tenantId, flags, parseBody(params, flags.ready), null);
    const row = {
        instansi_id: tenantId,
        item_kode: body.item_kode,
        item_nama: body.item_nama,
        item_spesifikasi: body.item_spesifikasi,
        item_satuan: body.item_satuan,
        item_harga_satuan: body.item_harga_satuan,
        item_aktif: body.item_aktif,
        jenis_pengadaan_id: body.jenis_pengadaan_id,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        ...treePatch(flags, body),
    };
    try {
        const inserted = firstReturning(await mdKnexTable(knex, MD_TABLE.item).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'md_item', String(inserted.item_id), 'insert', null, inserted);
        return { result: { ok: true, item_id: inserted.item_id }, message: 'Data disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah kelompok atau item, lalu turunkan jenis pengadaan ke subkategori. */
async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.item_id, 'Item belum dipilih.');
    const flags = await treeFlags(knex);
    const before = await getTenantRow(knex, id, tenantId);
    const body = await resolveTree(knex, tenantId, flags, parseBody(params, flags.ready), id);
    const patch = {
        item_kode: body.item_kode,
        item_nama: body.item_nama,
        item_spesifikasi: body.item_spesifikasi,
        item_satuan: body.item_satuan,
        item_harga_satuan: body.item_harga_satuan,
        item_aktif: body.item_aktif,
        jenis_pengadaan_id: body.jenis_pengadaan_id,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
        ...treePatch(flags, body),
    };
    try {
        await knex.transaction(async (trx) => {
            const after = firstReturning(
                await mdKnexTable(trx, MD_TABLE.item).where({ item_id: id, instansi_id: tenantId }).update(patch).returning('*'),
            );
            if (body.jenis_pengadaan_id) {
                await cascadeJenis(trx, ctx, tenantId, flags, id, body.jenis_pengadaan_id);
            }
            await audit(trx, ctx, tenantId, 'md_item', id, 'update', before, after);
        });
        return { result: { ok: true, item_id: id }, message: 'Data diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus bila belum punya subkategori dan belum dipakai transaksi. */
async function dataDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.item_id, 'Item belum dipilih.');
    const flags = await treeFlags(knex);
    const before = await getTenantRow(knex, id, tenantId);

    if (flags.parent) {
        const child = await mdKnexTable(knex, MD_TABLE.item)
            .where({ parent_item_id: id, instansi_id: tenantId })
            .count({ c: '*' })
            .first();
        if (countNum(child as Record<string, unknown> | undefined) > 0) {
            throw errValidate(ITEM_TREE_MSG.HAS_CHILDREN);
        }
    }

    if (await knex.schema.hasTable('request_lingkup_item')) {
        const col = await knex.schema.hasColumn('request_lingkup_item', 'item_id');
        if (col) {
            const n = await knex('request_lingkup_item').where({ item_id: id, instansi_id: tenantId }).count({ c: '*' }).first();
            if (countNum(n as Record<string, unknown> | undefined) > 0) {
                throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
            }
        }
    }
    if (await knex.schema.hasTable('proc_req_item')) {
        const col = await knex.schema.hasColumn('proc_req_item', 'item_id');
        if (col) {
            const n = await knex('proc_req_item').where({ item_id: id, instansi_id: tenantId }).count({ c: '*' }).first();
            if (countNum(n as Record<string, unknown> | undefined) > 0) {
                throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
            }
        }
    }

    await mdKnexTable(knex, MD_TABLE.item).where({ item_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'md_item', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Data dihapus.' };
}

/** Modul master item. */
const masterItemModule = {
    module_id: 'master-item' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.insert':
                return dataInsert(knex, ctx, params);
            case 'data.update':
                return dataUpdate(knex, ctx, params);
            case 'data.delete':
                return dataDelete(knex, ctx, params);
            case 'data.picklist':
                return dataPicklist(knex, ctx, params);
            case 'picklist.jenis_pengadaan':
                return picklistJenisPengadaan(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterItemModule;
