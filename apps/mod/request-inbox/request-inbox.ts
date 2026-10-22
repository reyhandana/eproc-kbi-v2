import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { alokasiStatus, PROC_REQ_STATUS_LEPAS_ALOKASI } from '../_shared/eprocProcReqHelpers.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    canMarkReady,
    INBOX_MSG,
    INBOX_STATUS_ORDER,
    resolveInboxSort,
    resolveInboxStatus,
    type InboxStatus,
} from './helpers.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Payload bisnis. */
type Params = Record<string, unknown>;

/** Tahun PR: tanggal pengajuan, fallback created_at. */
const REQUEST_TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int';

/** tenant_id sesi. */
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

/** Pastikan tabel request tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('request'))) {
        throw errValidate(INBOX_MSG.NOT_AVAILABLE);
    }
}

/** Tulis jejak audit bila tabel ada. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    action: string,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, {
        tenantId,
        entity: 'request',
        id,
        action,
        before: null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Map alokasi aktif per request_id (qty dialokasi + status). */
async function loadAlokasiMap(
    knex: Knex,
    tenantId: string,
    requestIds: string[],
): Promise<Map<string, { qty: number; total: number; status: 'belum' | 'sebagian' | 'penuh' }>> {
    const map = new Map<string, { qty: number; total: number; status: 'belum' | 'sebagian' | 'penuh' }>();
    if (!requestIds.length) return map;

    const totals = (await knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .whereIn('l.request_id', requestIds)
        .groupBy('l.request_id')
        .select('l.request_id')
        .sum({ t: 'li.request_lingkup_item_qty' })) as Record<string, unknown>[];
    for (const row of totals) {
        const id = String(row.request_id);
        map.set(id, { qty: 0, total: Number(row.t ?? 0), status: 'belum' });
    }

    // Alokasi qty kini di paket_item_source (tabel proc_req* sudah di-drop).
    if (!(await knex.schema.hasTable('paket_item_source'))) {
        for (const [id, v] of map) {
            v.status = alokasiStatus(v.total, 0);
            map.set(id, v);
        }
        return map;
    }

    const allocated = (await knex('paket_item_source as s')
        .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
        .join('paket as p', 'p.paket_id', 'i.paket_id')
        .join('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .where({ 'p.tenant_id': tenantId })
        .whereIn('l.request_id', requestIds)
        .whereNotIn('p.paket_status', [...PROC_REQ_STATUS_LEPAS_ALOKASI])
        .groupBy('l.request_id')
        .select('l.request_id')
        .sum({ q: 's.qty_alokasi' })) as Record<string, unknown>[];

    for (const row of allocated) {
        const id = String(row.request_id);
        const cur = map.get(id) ?? { qty: 0, total: 0, status: 'belum' as const };
        cur.qty = Number(row.q ?? 0);
        cur.status = alokasiStatus(cur.total, cur.qty);
        map.set(id, cur);
    }
    for (const [id, v] of map) {
        if (v.status === 'belum' && v.qty === 0) {
            v.status = alokasiStatus(v.total, 0);
            map.set(id, v);
        }
    }
    return map;
}

/** Hitung jumlah jenis barang (baris item) per request. */
async function loadItemJenisMap(knex: Knex, requestIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!requestIds.length || !(await knex.schema.hasTable('request_lingkup_item'))) return map;
    const rows = (await knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .whereIn('l.request_id', requestIds)
        .groupBy('l.request_id')
        .select('l.request_id')
        .count({ c: '*' })) as Record<string, unknown>[];
    for (const r of rows) {
        map.set(String(r.request_id), countNum(r));
    }
    return map;
}

/** Enrich baris list dengan progres + status inbox. */
function enrichRow(
    row: Record<string, unknown>,
    alokasi: Map<string, { qty: number; total: number; status: 'belum' | 'sebagian' | 'penuh' }>,
    jenisMap: Map<string, number>,
): Record<string, unknown> {
    const id = String(row.request_id);
    const a = alokasi.get(id) ?? { qty: 0, total: 0, status: 'belum' as const };
    const inboxStatus = resolveInboxStatus(row.request_reviewed_at, a.status);
    return {
        ...row,
        jenis_barang: jenisMap.get(id) ?? 0,
        qty_total: a.total,
        qty_dialokasi: a.qty,
        alokasi_status: a.status,
        inbox_status: inboxStatus,
        selectable: inboxStatus === 'siap_dikonsolidasi',
    };
}

/** Bootstrap modul. */
async function dataList(knex: Knex, _ctx: Ctx) {
    await assertSchema(knex);
    return { ok: true };
}

/** Daftar PR disetujui + summary kartu / filter. */
async function inboxList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unitId = String(params.organisasi_id ?? '').trim();
    const prioritas = String(params.prioritas ?? '').trim();
    const inboxFilter = String(params.inbox_status ?? params.status ?? '').trim().toLowerCase() as InboxStatus | '';

    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasNomor = await knex.schema.hasColumn('request', 'request_nomor');
    const hasPrioritas = await knex.schema.hasColumn('request', 'request_prioritas');
    const hasReviewed = await knex.schema.hasColumn('request', 'request_reviewed_at');
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrgTable = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));

    let q = knex('request as r').where({ 'r.tenant_id': tenantId, 'r.request_status': 'disetujui' });
    if (hasOrgTable) {
        q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
    }
    if (unitId !== '' && hasOrgCol) {
        q = q.andWhere('r.organisasi_id', unitId);
    }
    if (prioritas !== '' && hasPrioritas) {
        q = q.andWhere('r.request_prioritas', prioritas);
    }
    const kwCols = ['r.request_judul', 'r.request_deskripsi'];
    if (hasNomor) kwCols.push('r.request_nomor');
    if (hasOrgTable) kwCols.push('org.organisasi_nama');
    q = applyKeywordIlike(q, keyword, kwCols);

    // Ambil semua id disetujui (filter ringan) untuk hitung summary inbox — tanpa filter inbox_status.
    const baseIds = ((await q
        .clone()
        .clearSelect()
        .clearOrder()
        .select('r.request_id', 'r.request_reviewed_at')
        .orderBy('r.updated_at', 'desc')) as {
        request_id: string;
        request_reviewed_at: unknown;
    }[]).map((r) => ({ id: String(r.request_id), reviewed: r.request_reviewed_at }));

    const allIds = baseIds.map((x) => x.id);
    const alokasiAll = await loadAlokasiMap(knex, tenantId, allIds);
    const statusCounts: Record<string, number> = {
        menunggu_review: 0,
        siap_dikonsolidasi: 0,
        diproses: 0,
    };
    for (const row of baseIds) {
        const a = alokasiAll.get(row.id)?.status ?? 'belum';
        const st = resolveInboxStatus(row.reviewed, a);
        statusCounts[st] = (statusCounts[st] ?? 0) + 1;
    }
    const totalDisetujui = allIds.length;

    // Filter status inbox di memori (status turunan).
    let filteredIds = allIds;
    if (inboxFilter && INBOX_STATUS_ORDER.includes(inboxFilter as InboxStatus)) {
        filteredIds = baseIds
            .filter((row) => {
                const a = alokasiAll.get(row.id)?.status ?? 'belum';
                return resolveInboxStatus(row.reviewed, a) === inboxFilter;
            })
            .map((x) => x.id);
    }

    /** Ringkasan kartu + opsi filter (tanpa filter status inbox). */
    const summary = {
        total_disetujui: totalDisetujui,
        status_counts: statusCounts,
        unit_options: await loadUnitOptions(knex, tenantId, hasOrgTable),
        prioritas_options: hasPrioritas ? await loadPrioritasOptions(knex, tenantId) : [],
    };

    const total = filteredIds.length;
    if (total === 0) {
        return { ...listResponse([], 0, page, limit), summary };
    }

    // Paginasi id lalu muat baris.
    const pageIds = filteredIds.slice(offset, offset + limit);
    let pageQ = knex('request as r').whereIn('r.request_id', pageIds).where('r.tenant_id', tenantId);
    if (hasOrgTable) {
        pageQ = pageQ.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
    }
    const sort = resolveInboxSort(params.sort_field, params.sort_order, {
        hasUnit: hasOrgTable,
        hasNomor,
        hasTanggal,
        hasPrioritas,
    });
    if (sort) {
        pageQ = pageQ.orderBy(sort.column, sort.dir).orderBy('r.request_id', 'asc');
    } else {
        // Pertahankan urutan pageIds.
        pageQ = pageQ.orderByRaw(
            `array_position(ARRAY[${pageIds.map(() => '?').join(',')}]::uuid[], r.request_id)`,
            pageIds,
        );
    }

    const selectCols = [
        'r.request_id',
        'r.request_judul',
        'r.request_deskripsi',
        'r.request_hps',
        'r.request_status',
        'r.updated_at',
        'r.created_at',
        'r.organisasi_id',
    ];
    if (hasNomor) selectCols.push('r.request_nomor');
    if (hasTanggal) selectCols.push('r.request_tanggal');
    if (hasPrioritas) selectCols.push('r.request_prioritas');
    if (hasReviewed) {
        selectCols.push('r.request_reviewed_at');
        if (await knex.schema.hasColumn('request', 'request_reviewed_by')) {
            selectCols.push('r.request_reviewed_by');
        }
    }
    if (hasOrgTable) selectCols.push(knex.raw('org.organisasi_nama as unit_nama') as unknown as string);

    const rows = (await pageQ.select(selectCols)) as Record<string, unknown>[];
    const jenisMap = await loadItemJenisMap(knex, pageIds);
    const alokasiPage = await loadAlokasiMap(knex, tenantId, pageIds);
    const enriched = rows.map((r) => enrichRow(r, alokasiPage, jenisMap));

    // Tanpa sort SQL eksplisit, susun ulang sesuai pageIds.
    if (!sort) {
        const byId = new Map(enriched.map((r) => [String(r.request_id), r]));
        const ordered = pageIds.map((id) => byId.get(id)).filter(Boolean) as Record<string, unknown>[];
        return { ...listResponse(ordered, total, page, limit), summary };
    }

    return { ...listResponse(enriched, total, page, limit), summary };
}

/** Opsi unit yang punya PR disetujui. */
async function loadUnitOptions(
    knex: Knex,
    tenantId: string,
    hasOrgTable: boolean,
): Promise<{ organisasi_id: string; organisasi_nama: string }[]> {
    if (!hasOrgTable) return [];
    const rows = (await knex('request as r')
        .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
        .where({ 'r.tenant_id': tenantId, 'r.request_status': 'disetujui' })
        .whereNotNull('r.organisasi_id')
        .groupBy('org.organisasi_id', 'org.organisasi_nama')
        .orderBy('org.organisasi_nama', 'asc')
        .select('org.organisasi_id', 'org.organisasi_nama')) as {
        organisasi_id: string;
        organisasi_nama: string;
    }[];
    return rows;
}

/** Nilai prioritas unik pada PR disetujui. */
async function loadPrioritasOptions(knex: Knex, tenantId: string): Promise<string[]> {
    if (!(await knex.schema.hasColumn('request', 'request_prioritas'))) return [];
    const rows = (await knex('request')
        .where({ tenant_id: tenantId, request_status: 'disetujui' })
        .whereNotNull('request_prioritas')
        .where('request_prioritas', '!=', '')
        .distinct('request_prioritas')
        .orderBy('request_prioritas')
        .select('request_prioritas')) as { request_prioritas: string }[];
    return rows.map((r) => String(r.request_prioritas));
}

/** Detail satu PR + item + progres. */
async function inboxGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const requestId = String(params.request_id ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
        throw errValidate(INBOX_MSG.CHECK_FAILED);
    }

    const hasOrgTable =
        (await knex.schema.hasColumn('request', 'organisasi_id')) &&
        (await knex.schema.hasTable(STR_TABLE.organisasi));

    let q = knex('request as r').where({ 'r.request_id': requestId, 'r.tenant_id': tenantId });
    if (hasOrgTable) {
        q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
    }
    const row = (await q
        .first(
            'r.*',
            ...(hasOrgTable ? [knex.raw('org.organisasi_nama as unit_nama')] : []),
        )) as Record<string, unknown> | undefined;

    if (!row) throw errValidate(INBOX_MSG.NOT_FOUND);
    if (String(row.request_status) !== 'disetujui') {
        throw errValidate(INBOX_MSG.NOT_APPROVED);
    }

    const alokasi = await loadAlokasiMap(knex, tenantId, [requestId]);
    const jenisMap = await loadItemJenisMap(knex, [requestId]);
    const header = enrichRow(row, alokasi, jenisMap);

    // Item rincian + qty dialokasi per baris.
    let items: Record<string, unknown>[] = [];
    if (await knex.schema.hasTable('request_lingkup_item')) {
        const itemRows = (await knex('request_lingkup_item as li')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .where('l.request_id', requestId)
            .orderBy('l.request_lingkup_urutan', 'asc')
            .orderBy('li.request_lingkup_item_urutan', 'asc')
            .select(
                'li.*',
                'l.request_lingkup_nama',
                'l.request_lingkup_id',
            )) as Record<string, unknown>[];

        const itemIds = itemRows.map((r) => String(r.request_lingkup_item_id));
        const qtyByItem = new Map<string, number>();
        if (itemIds.length && (await knex.schema.hasTable('paket_item_source'))) {
            const alloc = (await knex('paket_item_source as s')
                .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
                .join('paket as p', 'p.paket_id', 'i.paket_id')
                .whereIn('s.request_lingkup_item_id', itemIds)
                .where({ 'p.tenant_id': tenantId })
                .whereNotIn('p.paket_status', [...PROC_REQ_STATUS_LEPAS_ALOKASI])
                .groupBy('s.request_lingkup_item_id')
                .select('s.request_lingkup_item_id')
                .sum({ q: 's.qty_alokasi' })) as Record<string, unknown>[];
            for (const a of alloc) {
                qtyByItem.set(String(a.request_lingkup_item_id), Number(a.q ?? 0));
            }
        }
        items = itemRows.map((r) => {
            const id = String(r.request_lingkup_item_id);
            const qty = Number(r.request_lingkup_item_qty ?? 0);
            const dialokasi = qtyByItem.get(id) ?? 0;
            return {
                ...r,
                qty_total: qty,
                qty_dialokasi: dialokasi,
                sisa_qty: Math.max(0, qty - dialokasi),
            };
        });
    }

    let dokumen: Record<string, unknown>[] = [];
    if (await knex.schema.hasTable('request_dokumen')) {
        let dq = knex('request_dokumen').where({ request_id: requestId });
        if (await knex.schema.hasColumn('request_dokumen', 'tenant_id')) {
            dq = dq.andWhere({ tenant_id: tenantId });
        }
        dokumen = (await dq.orderBy('created_at', 'asc')) as Record<string, unknown>[];
    }

    return { ...header, items, dokumen };
}

/** Tandai PR siap dikonsolidasi. */
async function inboxMarkReady(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    if (!(await knex.schema.hasColumn('request', 'request_reviewed_at'))) {
        throw errValidate(INBOX_MSG.NOT_AVAILABLE);
    }
    const tenantId = tenantOf(ctx);
    const requestId = String(params.request_id ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
        throw errValidate(INBOX_MSG.CHECK_FAILED);
    }

    const row = (await knex('request')
        .where({ request_id: requestId, tenant_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!row) throw errValidate(INBOX_MSG.NOT_FOUND);
    if (String(row.request_status) !== 'disetujui') {
        throw errValidate(INBOX_MSG.NOT_APPROVED);
    }

    const alokasi = await loadAlokasiMap(knex, tenantId, [requestId]);
    const a = alokasi.get(requestId)?.status ?? 'belum';
    const inboxStatus = resolveInboxStatus(row.request_reviewed_at, a);
    if (!canMarkReady(inboxStatus)) {
        if (inboxStatus === 'siap_dikonsolidasi') throw errValidate(INBOX_MSG.ALREADY_READY);
        throw errValidate(INBOX_MSG.ALREADY_ALLOCATED);
    }

    const now = knex.fn.now();
    await knex('request')
        .where({ request_id: requestId, tenant_id: tenantId })
        .update({
            request_reviewed_at: now,
            request_reviewed_by: ctx.userId,
            updated_at: now,
            updated_by: ctx.userId,
        });

    await audit(knex, ctx, tenantId, requestId, 'inbox_mark_ready', {
        request_reviewed_by: ctx.userId,
    });

    return { result: { ok: true, request_id: requestId }, message: 'Purchase Request ditandai siap dikonsolidasi.' };
}

/** Modul PR Masuk (inbox pengadaan). */
const requestInboxModule = {
    module_id: 'request-inbox' as const,

    /** Dispatch option/action. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Params = {}) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx);
            case 'inbox.list':
                return inboxList(knex, ctx, params);
            case 'inbox.get':
                return inboxGet(knex, ctx, params);
            case 'inbox.mark_ready':
                return inboxMarkReady(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default requestInboxModule;
