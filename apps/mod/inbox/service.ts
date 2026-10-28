import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    BERITA_MSG,
    beritaTrim,
    beritaUuid,
    classifyInboxSumber,
    describeAudiens,
    normalizeInboxBaca,
    normalizeInboxCakupan,
    resolveBeritaSort,
    inboxSumberLabel,
} from '../_shared/eprocBeritaHelpers.js';
import {
    applyReaderScope,
    loadAudiensMap,
    loadReaderLens,
} from '../_shared/eprocBeritaService.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Konteks dispatcher kotak masuk. */
export type InboxCtx = EprocCtx;

/** Pesan untuk pemakai kotak masuk. */
const INBOX_MSG = {
    NOT_READY: 'Kotak masuk belum aktif.',
    NONE: 'Tidak ada berita yang belum dibaca pada saringan ini.',
    READ: 'Ditandai sudah dibaca.',
} as const;

/** Ukuran sisipan tanda baca agar tidak memuat ribuan baris sekaligus. */
const BACA_CHUNK = 200;

/** Tolak bila jejak baca belum tersedia. */
async function assertBacaTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('berita_baca'))) {
        throw errValidate(INBOX_MSG.NOT_READY);
    }
}

/** Hitung baris berbeda pada kueri yang sudah disaring. */
async function countRows(query: Knex.QueryBuilder): Promise<number> {
    const row = await query.clone().clearSelect().clearOrder().countDistinct('b.berita_id as c').first();
    return Number((row as { c?: unknown } | undefined)?.c ?? 0);
}

/** Batasi ke tulisan yang belum atau sudah dibaca pemakai ini (`user_id` saja). */
function applyBacaFilter(query: Knex.QueryBuilder, knex: Knex, userId: string, baca: '' | 'belum' | 'sudah'): void {
    if (baca === '') {
        return;
    }
    const exists = function bacaExists(this: Knex.QueryBuilder) {
        void this.select(knex.raw('1'))
            .from('berita_baca as rb')
            .whereRaw('rb.berita_id = b.berita_id')
            .where('rb.user_id', userId);
    };
    if (baca === 'sudah') {
        void query.whereExists(exists);
        return;
    }
    void query.whereNotExists(exists);
}

/** Tulisan terbit pada cakupan ini, plus jenis dan kata kunci. Lensa dari `user_id`. */
function readerQuery(
    knex: Knex,
    lens: Awaited<ReturnType<typeof loadReaderLens>>,
    params: Record<string, unknown>,
    cakupan: ReturnType<typeof normalizeInboxCakupan>,
): Knex.QueryBuilder {
    const jenis = beritaTrim(params.jenis).toLowerCase();
    const keyword = beritaTrim(params.keyword);
    const query = knex('berita as b');
    applyReaderScope(query, knex, null, lens, cakupan);
    if (jenis === 'berita' || jenis === 'pengumuman') {
        void query.where('b.berita_jenis', jenis);
    }
    return applyKeywordIlike(query, keyword, ['b.berita_judul', 'b.berita_ringkasan']);
}

/** Daftar berita yang masuk untuk pemakai: publik dan yang ditujukan kepadanya. */
export async function inboxList(knex: Knex, ctx: InboxCtx, params: Record<string, unknown>) {
    await assertBacaTable(knex);
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const capped = Math.min(Math.max(Number(params.limit ?? 10) || 10, 1), 50);
    const offset = (page - 1) * capped;
    const lens = await loadReaderLens(knex, null, ctx.userId);
    const cakupan = normalizeInboxCakupan(params.cakupan);
    const baca = normalizeInboxBaca(params.baca);
    const sort = resolveBeritaSort(params.sort_field, params.sort_order);
    const query = readerQuery(knex, lens, params, cakupan);
    applyBacaFilter(query, knex, ctx.userId, baca);

    const summarySemua = readerQuery(knex, lens, params, 'semua');
    const summaryPublik = readerQuery(knex, lens, params, 'publik');
    const summaryAnda = readerQuery(knex, lens, params, 'untuk_anda');
    const belumQuery = summarySemua.clone();
    applyBacaFilter(belumQuery, knex, ctx.userId, 'belum');

    const [totalSemua, belum, publik, untukAnda, total] = await Promise.all([
        countRows(summarySemua),
        countRows(belumQuery),
        countRows(summaryPublik),
        countRows(summaryAnda),
        countRows(query),
    ]);

    const rows = (await query
        .clone()
        .leftJoin('berita_kategori as k', 'k.berita_kategori_id', 'b.berita_kategori_id')
        .leftJoin('fw_users as u', 'u.user_id', 'b.created_by')
        .orderBy('b.berita_sematkan', 'desc')
        .orderBy(sort.column, sort.dir)
        .orderBy('b.created_at', 'desc')
        .limit(capped)
        .offset(offset)
        .select(
            'b.berita_id',
            'b.berita_nomor',
            'b.berita_jenis',
            'b.berita_judul',
            'b.berita_ringkasan',
            'b.berita_sampul',
            'b.berita_sematkan',
            'b.berita_terbit_pada',
            'b.created_at',
            'k.berita_kategori_nama as kategori_nama',
            'u.nama as pembuat_nama',
        )) as Record<string, unknown>[];

    const ids = rows.map((row) => String(row.berita_id));
    const audiensMap = await loadAudiensMap(knex, null, ids);
    const readIds = ids.length === 0
        ? []
        : ((await knex('berita_baca')
            .where({ user_id: ctx.userId })
            .whereIn('berita_id', ids)
            .pluck('berita_id')) as string[]);
    const readSet = new Set(readIds.map((id) => String(id)));

    const mapped = rows.map((row) => {
        const audiens = audiensMap.get(String(row.berita_id)) ?? [];
        const sumber = classifyInboxSumber(audiens, lens);
        return {
            berita_id: row.berita_id,
            berita_nomor: row.berita_nomor ?? '',
            berita_jenis: row.berita_jenis ?? 'berita',
            berita_judul: row.berita_judul ?? '',
            berita_ringkasan: row.berita_ringkasan ?? '',
            berita_sampul: row.berita_sampul ?? '',
            berita_sematkan: Number(row.berita_sematkan) === 1,
            berita_terbit_pada: row.berita_terbit_pada ?? null,
            created_at: row.created_at ?? null,
            kategori_nama: row.kategori_nama ?? '',
            pembuat_nama: beritaTrim(row.pembuat_nama) || 'Pengelola',
            audiens_ringkas: describeAudiens(audiens),
            sumber,
            sumber_label: inboxSumberLabel(sumber),
            sudah_dibaca: readSet.has(String(row.berita_id)),
        };
    });

    return {
        ...listResponse(mapped, total, page, capped),
        summary: {
            total: totalSemua,
            belum_dibaca: belum,
            publik,
            untuk_anda: untukAnda,
        },
    };
}

/** Pastikan tulisan ini memang masuk kotak pemakai. */
async function assertVisible(knex: Knex, ctx: InboxCtx, beritaId: string): Promise<void> {
    const lens = await loadReaderLens(knex, null, ctx.userId);
    const visible = knex('berita as b').where('b.berita_id', beritaId);
    applyReaderScope(visible, knex, null, lens, 'semua');
    const row = await visible.first('b.berita_id');
    if (!row) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
}

/** Simpan jejak baca. Bentrok unik diabaikan. `instansi_id` dari baris berita, bukan actor. */
async function insertBaca(knex: Knex, userId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) {
        return;
    }
    const instansiRows = (await knex('berita')
        .whereIn('berita_id', ids)
        .select('berita_id', 'instansi_id')) as { berita_id: string; instansi_id: string }[];
    const instansiById = new Map(instansiRows.map((row) => [String(row.berita_id), String(row.instansi_id ?? '')]));
    for (let offset = 0; offset < ids.length; offset += BACA_CHUNK) {
        const slice = ids.slice(offset, offset + BACA_CHUNK);
        const payload = slice
            .map((beritaId) => ({
                berita_baca_id: randomUUID(),
                instansi_id: instansiById.get(beritaId) ?? '',
                berita_id: beritaId,
                user_id: userId,
            }))
            .filter((row) => row.instansi_id !== '');
        if (payload.length === 0) {
            continue;
        }
        await knex('berita_baca')
            .insert(payload)
            .onConflict(['instansi_id', 'berita_id', 'user_id'])
            .ignore();
    }
}

/** Tandai satu tulisan sudah dibaca. */
export async function inboxTandaiBaca(knex: Knex, ctx: InboxCtx, params: Record<string, unknown>) {
    await assertBacaTable(knex);
    const beritaId = beritaUuid(params.berita_id);
    if (beritaId === null) {
        throw errValidate(BERITA_MSG.NOT_FOUND);
    }
    await assertVisible(knex, ctx, beritaId);
    await insertBaca(knex, ctx.userId, [beritaId]);
    return { result: { ok: true }, message: INBOX_MSG.READ };
}

/** Tandai semua yang belum dibaca pada saringan jenis, kata kunci, dan cakupan. */
export async function inboxTandaiSemua(knex: Knex, ctx: InboxCtx, params: Record<string, unknown>) {
    await assertBacaTable(knex);
    const lens = await loadReaderLens(knex, null, ctx.userId);
    const cakupan = normalizeInboxCakupan(params.cakupan);
    const query = readerQuery(knex, lens, params, cakupan);
    applyBacaFilter(query, knex, ctx.userId, 'belum');
    const ids = (await query.clone().clearSelect().clearOrder().pluck('b.berita_id')) as string[];
    if (ids.length === 0) {
        return { result: { ok: true, jumlah: 0 }, message: INBOX_MSG.NONE };
    }
    const cleanIds = ids.map((id) => String(id));
    await insertBaca(knex, ctx.userId, cleanIds);
    return { result: { ok: true, jumlah: cleanIds.length }, message: `${cleanIds.length} berita ditandai sudah dibaca.` };
}
