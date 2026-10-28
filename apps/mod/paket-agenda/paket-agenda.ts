/**
 * Handler agenda paket — event tahap (baca) + kegiatan manual (CRUD) untuk kalender.
 */
import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import {
    AGENDA_MSG,
    manualToEvent,
    overlapsRange,
    parseRange,
    tahapToEvent,
    validateAgendaFields,
    type AgendaManualRow,
    type AgendaTahapRow,
    type FcEvent,
} from '../_shared/eprocPaketAgendaHelpers.js';
import { listUserJabatanForRequest, resolveActorTenantId } from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Batas baris picklist paket. */
const PICKLIST_LIMIT = 50;

/** Pesan user-facing khusus modul ini (melengkapi AGENDA_MSG). */
const PAKET_AGENDA_MSG = {
    NOT_FOUND: 'Kegiatan tidak ditemukan.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan atau bukan milik organisasi Anda.',
    TAHAP_MISMATCH: 'Tahap yang dipilih tidak termasuk dalam paket ini.',
    ID_REQUIRED: 'Kegiatan belum dipilih.',
} as const;

/** tenant_id sesi, pesan tanpa nama kolom. */
async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorTenantId(knex, ctx.userId, params);
    } catch {
        throw errValidate(AGENDA_MSG.TENANT);
    }
}

/** Cocokkan kata kunci (case-insensitive) pada gabungan teks. */
function matchKeyword(keyword: string, ...texts: Array<string | null | undefined>): boolean {
    if (!keyword) return true;
    const k = keyword.toLowerCase();
    return texts.some((t) => String(t ?? '').toLowerCase().includes(k));
}

/** Ambil id kegiatan dari params atau lempar validasi. */
function agendaIdOf(params: Record<string, unknown>): string {
    const id = String(params.paket_agenda_id ?? '').trim();
    if (!id) throw errValidate(PAKET_AGENDA_MSG.ID_REQUIRED);
    return id;
}

/** Event tahap paket tenant yang beririsan dengan rentang kalender. */
async function loadTahapEvents(
    knex: Knex,
    tenantId: string,
    range: { start: Date; end: Date },
    keyword: string,
): Promise<FcEvent[]> {
    // Filter SQL kasar: butuh minimal satu tanggal dan awal ≤ akhir rentang; irisan akurat di memori.
    let q = knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where('p.tenant_id', tenantId)
        .where((b) =>
            b
                .whereNotNull('pt.paket_tahap_mulai')
                .orWhereNotNull('pt.paket_tahap_selesai')
                .orWhereNotNull('pt.paket_tahap_dibuka_pada')
                .orWhereNotNull('pt.paket_tahap_ditutup_pada'),
        )
        .whereRaw(
            'COALESCE(pt.paket_tahap_mulai, pt.paket_tahap_selesai, pt.paket_tahap_dibuka_pada, pt.paket_tahap_ditutup_pada) <= ?',
            [range.end.toISOString()],
        )
        .select(
            'pt.paket_tahap_id',
            'pt.paket_id',
            'p.paket_judul',
            'p.paket_kode',
            't.tahap_kode',
            't.tahap_nama',
            'pt.paket_tahap_mulai',
            'pt.paket_tahap_selesai',
            'pt.paket_tahap_dibuka_pada',
            'pt.paket_tahap_ditutup_pada',
            'pt.paket_tahap_status',
        );
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);
    const rows = (await q) as AgendaTahapRow[];

    const now = new Date();
    const events: FcEvent[] = [];
    for (const row of rows) {
        const ev = tahapToEvent(row, now);
        if (!ev) continue;
        if (overlapsRange(new Date(ev.start), new Date(ev.end), range.start, range.end)) {
            events.push(ev);
        }
    }
    return events;
}

/** Query dasar kegiatan manual + paket (+ kode tahap bila terkait). */
function manualBaseQuery(knex: Knex, tenantId: string): Knex.QueryBuilder {
    return knex('paket_agenda as a')
        .join('paket as p', 'p.paket_id', 'a.paket_id')
        .leftJoin('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
        .leftJoin(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where('a.tenant_id', tenantId)
        .select(
            'a.paket_agenda_id',
            'a.paket_id',
            'p.paket_judul',
            'p.paket_kode',
            'a.paket_tahap_id',
            't.tahap_kode',
            'a.paket_agenda_judul',
            'a.paket_agenda_uraian',
            'a.paket_agenda_mulai',
            'a.paket_agenda_selesai',
            'a.paket_agenda_all_day',
            'a.paket_agenda_warna',
        );
}

/** Event kegiatan manual tenant yang beririsan dengan rentang dan kata kunci. */
async function loadManualEvents(
    knex: Knex,
    tenantId: string,
    range: { start: Date; end: Date },
    keyword: string,
): Promise<FcEvent[]> {
    const rows = (await manualBaseQuery(knex, tenantId)
        .where('a.paket_agenda_mulai', '<=', range.end.toISOString())
        .where('a.paket_agenda_selesai', '>=', range.start.toISOString())) as AgendaManualRow[];

    return rows
        .filter((r) => matchKeyword(keyword, r.paket_judul, r.paket_kode, r.paket_agenda_judul))
        .map((r) => manualToEvent(r))
        .filter((ev) => overlapsRange(new Date(ev.start), new Date(ev.end), range.start, range.end));
}

/** Daftar event kalender: tahap paket + kegiatan manual dalam rentang (array FcEvent). */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<FcEvent[]> {
    let range: { start: Date; end: Date };
    try {
        range = parseRange(params);
    } catch {
        throw errValidate(AGENDA_MSG.RANGE);
    }
    const tenantId = await tenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();

    const tahapEvents = await loadTahapEvents(knex, tenantId, range, keyword);
    const manualEvents = await loadManualEvents(knex, tenantId, range, keyword);
    return [...tahapEvents, ...manualEvents];
}

/** Detail satu kegiatan manual (field mentah untuk form edit). */
async function agendaGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = agendaIdOf(params);
    const tenantId = await tenantOf(knex, ctx, params);
    const row = await manualBaseQuery(knex, tenantId).where('a.paket_agenda_id', id).first();
    if (!row) throw errValidate(PAKET_AGENDA_MSG.NOT_FOUND);
    return row;
}

/** Pastikan paket milik tenant dan (bila ada) tahap milik paket yang sama. */
async function assertPaketDanTahap(
    knex: Knex,
    tenantId: string,
    paketId: string,
    paketTahapId: string | null,
): Promise<void> {
    const paket = await knex('paket').where({ paket_id: paketId, tenant_id: tenantId }).first('paket_id');
    if (!paket) throw errValidate(PAKET_AGENDA_MSG.PAKET_NOT_FOUND);
    if (paketTahapId) {
        const tahap = await knex('paket_tahap')
            .where({ paket_tahap_id: paketTahapId, paket_id: paketId })
            .first('paket_tahap_id');
        if (!tahap) throw errValidate(PAKET_AGENDA_MSG.TAHAP_MISMATCH);
    }
}

/** Validasi input form menjadi nilai siap simpan; lempar pesan user-facing bila gagal. */
function validatedValues(params: Record<string, unknown>) {
    const res = validateAgendaFields({
        judul: params.paket_agenda_judul ?? params.judul,
        mulai: params.paket_agenda_mulai ?? params.mulai,
        selesai: params.paket_agenda_selesai ?? params.selesai,
        paket_id: params.paket_id,
        uraian: params.paket_agenda_uraian ?? params.uraian,
        all_day: params.paket_agenda_all_day ?? params.all_day,
        warna: params.paket_agenda_warna ?? params.warna,
        paket_tahap_id: params.paket_tahap_id,
    });
    if (!res.ok) throw errValidate(res.message);
    return res.values;
}

/** Tambah kegiatan manual. */
async function agendaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const v = validatedValues(params);
    await assertPaketDanTahap(knex, tenantId, v.paket_id, v.paket_tahap_id);

    const [row] = await knex('paket_agenda')
        .insert({
            tenant_id: tenantId,
            paket_id: v.paket_id,
            paket_tahap_id: v.paket_tahap_id,
            paket_agenda_judul: v.judul,
            paket_agenda_uraian: v.uraian,
            paket_agenda_mulai: v.mulai,
            paket_agenda_selesai: v.selesai,
            paket_agenda_all_day: v.all_day,
            paket_agenda_warna: v.warna,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        })
        .returning('paket_agenda_id');
    const paketAgendaId = typeof row === 'object' ? row.paket_agenda_id : row;
    return { result: { ok: true, paket_agenda_id: paketAgendaId }, message: 'Kegiatan berhasil ditambahkan.' };
}

/** Ubah kegiatan manual milik tenant. */
async function agendaUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = agendaIdOf(params);
    const tenantId = await tenantOf(knex, ctx, params);
    const v = validatedValues(params);
    await assertPaketDanTahap(knex, tenantId, v.paket_id, v.paket_tahap_id);

    const n = await knex('paket_agenda')
        .where({ paket_agenda_id: id, tenant_id: tenantId })
        .update({
            paket_id: v.paket_id,
            paket_tahap_id: v.paket_tahap_id,
            paket_agenda_judul: v.judul,
            paket_agenda_uraian: v.uraian,
            paket_agenda_mulai: v.mulai,
            paket_agenda_selesai: v.selesai,
            paket_agenda_all_day: v.all_day,
            paket_agenda_warna: v.warna,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    if (!n) throw errValidate(PAKET_AGENDA_MSG.NOT_FOUND);
    return { result: { ok: true, paket_agenda_id: id }, message: 'Kegiatan berhasil diperbarui.' };
}

/** Hapus permanen kegiatan manual milik tenant. */
async function agendaDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const id = agendaIdOf(params);
    const tenantId = await tenantOf(knex, ctx, params);
    const n = await knex('paket_agenda').where({ paket_agenda_id: id, tenant_id: tenantId }).del();
    if (!n) throw errValidate(PAKET_AGENDA_MSG.NOT_FOUND);
    return { result: { ok: true, paket_agenda_id: id }, message: 'Kegiatan berhasil dihapus.' };
}

/** Picklist paket tenant untuk form kegiatan (maks. 50, filter kata kunci). */
async function paketPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('paket as p')
        .where('p.tenant_id', tenantId)
        .select('p.paket_id', 'p.paket_kode', 'p.paket_judul')
        .orderBy('p.paket_judul', 'asc')
        .limit(PICKLIST_LIMIT);
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);
    return await q;
}

/** Modul Node agenda paket. */
const paketAgendaModule = {
    /** Otorisasi lalu dispatch option/action. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const p = params ?? {};
        switch (`${option}.${action}`) {
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, p);
            case 'data.list':
                return dataList(knex, ctx, p);
            case 'agenda.get':
                return agendaGet(knex, ctx, p);
            case 'agenda.insert':
                return agendaInsert(knex, ctx, p);
            case 'agenda.update':
                return agendaUpdate(knex, ctx, p);
            case 'agenda.delete':
                return agendaDelete(knex, ctx, p);
            case 'paket.picklist':
                return paketPicklist(knex, ctx, p);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default paketAgendaModule;
