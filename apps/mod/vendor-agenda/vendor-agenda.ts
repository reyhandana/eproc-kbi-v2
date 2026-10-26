/**
 * Handler agenda penyedia — kalender baca-saja untuk paket yang mengundang penyedia (tahap + kegiatan agenda).
 */
import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import {
    AGENDA_MSG,
    manualToEvent,
    overlapsRange,
    parseRange,
    tahapToEvent,
    type AgendaManualRow,
    type AgendaTahapRow,
    type FcEvent,
} from '../_shared/eprocPaketAgendaHelpers.js';
import { ownVendorId, tenantOf, type TahapCtx } from '../_shared/eprocTahapContext.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan user-facing khusus modul ini. */
const VENDOR_AGENDA_MSG = {
    NOT_LINKED: 'Akun Anda belum terhubung dengan data penyedia. Hubungi pengelola pengadaan.',
} as const;

/** Subquery paket_id yang mengundang penyedia di tenant ini (own-data). */
function undanganPaketIds(knex: Knex, tenantId: string, vendorId: string): Knex.QueryBuilder {
    return knex('tender_undangan').where({ tenant_id: tenantId, vendor_id: vendorId }).select('paket_id');
}

/** Event tahap paket undangan penyedia yang beririsan dengan rentang kalender. */
async function loadTahapEvents(
    knex: Knex,
    tenantId: string,
    vendorId: string,
    range: { start: Date; end: Date },
    keyword: string,
): Promise<FcEvent[]> {
    // Filter SQL kasar: butuh minimal satu tanggal dan awal ≤ akhir rentang; irisan akurat di memori.
    let q = knex('paket_tahap as pt')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where('p.tenant_id', tenantId)
        .whereIn('pt.paket_id', undanganPaketIds(knex, tenantId, vendorId))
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

/** Event kegiatan agenda paket undangan penyedia dalam rentang kalender. */
async function loadManualEvents(
    knex: Knex,
    tenantId: string,
    vendorId: string,
    range: { start: Date; end: Date },
    keyword: string,
): Promise<FcEvent[]> {
    let q = knex('paket_agenda as a')
        .join('paket as p', 'p.paket_id', 'a.paket_id')
        .leftJoin('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
        .leftJoin(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where('a.tenant_id', tenantId)
        .whereIn('a.paket_id', undanganPaketIds(knex, tenantId, vendorId))
        .where('a.paket_agenda_mulai', '<=', range.end.toISOString())
        .where('a.paket_agenda_selesai', '>=', range.start.toISOString())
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
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 'a.paket_agenda_judul']);
    const rows = (await q) as AgendaManualRow[];

    return rows
        .map((r) => manualToEvent(r))
        .filter((ev) => overlapsRange(new Date(ev.start), new Date(ev.end), range.start, range.end));
}

/** Daftar event kalender penyedia: tahap + kegiatan paket undangan (array FcEvent, tidak dapat diubah). */
async function dataList(knex: Knex, ctx: TahapCtx, params: Record<string, unknown>): Promise<FcEvent[]> {
    let range: { start: Date; end: Date };
    try {
        range = parseRange(params);
    } catch {
        throw errValidate(AGENDA_MSG.RANGE);
    }
    const tenantId = tenantOf(ctx);
    // Own-data: hanya paket tempat penyedia akun ini diundang.
    const vendorId = await ownVendorId(knex, ctx.userId);
    if (!vendorId) throw errValidate(VENDOR_AGENDA_MSG.NOT_LINKED);
    if (!(await knex.schema.hasTable('tender_undangan'))) return [];
    const keyword = String(params.keyword ?? '').trim();

    const tahapEvents = await loadTahapEvents(knex, tenantId, vendorId, range, keyword);
    const manualEvents = await loadManualEvents(knex, tenantId, vendorId, range, keyword);
    // Kalender penyedia baca-saja: kunci semua event agar tidak bisa diseret.
    return [...tahapEvents, ...manualEvents].map((ev) => ({ ...ev, editable: false }));
}

/** Modul Node agenda penyedia (hanya data_list). */
const vendorAgendaModule = {
    /** Otorisasi lalu dispatch option/action. */
    async handle(knex: Knex, ctx: TahapCtx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        switch (`${option}.${action}`) {
            case 'data.list':
                return dataList(knex, ctx, params ?? {});
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default vendorAgendaModule;
