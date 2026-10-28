import type { Knex } from 'knex';
import {
    applyInstansiVisibility,
    listUserJabatanForRequest,
    resolveRequestWorkContext,
    type RequestWorkContext,
} from '../_shared/eprocRequestWorkContext.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    isJenisKontrakLumpsum,
    parseJenisKontrakFilter,
    resolveSummarySort,
    SUMMARY_MSG,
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

/** Tahun PR. */
const REQUEST_TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int';

/** Konteks jabatan aktif dari payload. */
async function workOf(knex: Knex, ctx: Ctx, params: Params = {}): Promise<RequestWorkContext> {
    return resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
}

/** Ambil angka count/sum Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel item tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['request', 'request_lingkup', 'request_lingkup_item']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(SUMMARY_MSG.NOT_AVAILABLE);
        }
    }
}

/** Bootstrap. */
async function dataList(_knex: Knex, _ctx: Ctx) {
    return { ok: true };
}

/** Query item kebutuhan dari PR disetujui se-instansi (join `org` wajib). */
function baseApprovedItemsAtInstansi(knex: Knex, instansiId: string): Knex.QueryBuilder {
    return applyInstansiVisibility(
        knex('request_lingkup_item as li')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .join('request as r', 'r.request_id', 'l.request_id')
            .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
            .where({ 'r.request_status': 'disetujui' }),
        instansiId,
    );
}

/** Daftar baris kebutuhan lintas PR + summary kartu (seluruh unit se-instansi). */
async function summaryList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const work = await workOf(knex, ctx, params);
    if (!work.instansi_id) {
        throw errValidate(SUMMARY_MSG.TENANT_MISSING);
    }
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrgTable = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    if (!hasOrgTable) {
        throw errValidate(SUMMARY_MSG.NOT_AVAILABLE);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unitId = String(params.organisasi_id ?? '').trim();
    const tahunRaw = String(params.tahun ?? '').trim();
    const jenisFilter = parseJenisKontrakFilter(params.jenis_kontrak ?? params.jenis_baris);

    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasNomor = await knex.schema.hasColumn('request', 'request_nomor');
    const hasDetail = await knex.schema.hasTable('request_detail');
    const hasJenisCol = hasDetail && (await knex.schema.hasColumn('request_detail', 'request_jenis_kontrak'));
    const hasSpec = await knex.schema.hasColumn('request_lingkup_item', 'request_lingkup_item_spesifikasi');

    // Hanya PR yang sudah disetujui (sumber kebutuhan untuk pengadaan), lintas unit se-instansi.
    let q = baseApprovedItemsAtInstansi(knex, work.instansi_id);
    if (hasDetail) {
        q = q.leftJoin('request_detail as d', 'd.request_id', 'r.request_id');
    }

    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) {
            throw errValidate(SUMMARY_MSG.CHECK_FAILED);
        }
        q = q.whereRaw(
            hasTanggal ? `${REQUEST_TAHUN_SQL} = ?` : 'EXTRACT(YEAR FROM r.created_at)::int = ?',
            [tahun],
        );
    }
    if (unitId !== '') {
        q = q.andWhere('r.organisasi_id', unitId);
    }

    // Filter lumpsum / rincian (selaras isJenisKontrakLumpsum).
    if (hasJenisCol && jenisFilter === 'lumpsum') {
        q = q.andWhereRaw(
            "LOWER(TRIM(COALESCE(d.request_jenis_kontrak, ''))) IN ('lumpsum', 'lumsum')",
        );
    } else if (hasJenisCol && jenisFilter === 'rincian') {
        q = q.andWhereRaw(
            "LOWER(TRIM(COALESCE(d.request_jenis_kontrak, ''))) NOT IN ('lumpsum', 'lumsum')",
        );
    }

    const kwCols = [
        'li.request_lingkup_item_nama',
        'l.request_lingkup_nama',
        'r.request_judul',
        'org.organisasi_nama',
    ];
    if (hasNomor) kwCols.push('r.request_nomor');
    if (hasSpec) kwCols.push('li.request_lingkup_item_spesifikasi');
    q = applyKeywordIlike(q, keyword, kwCols);

    // Ringkasan kartu: PR disetujui saja + filter aktif (kecuali jenis kontrak).
    let sumQ = baseApprovedItemsAtInstansi(knex, work.instansi_id);
    if (hasDetail) {
        sumQ = sumQ.leftJoin('request_detail as d', 'd.request_id', 'r.request_id');
    }
    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        sumQ = sumQ.whereRaw(
            hasTanggal ? `${REQUEST_TAHUN_SQL} = ?` : 'EXTRACT(YEAR FROM r.created_at)::int = ?',
            [tahun],
        );
    }
    if (unitId !== '') {
        sumQ = sumQ.andWhere('r.organisasi_id', unitId);
    }
    sumQ = applyKeywordIlike(sumQ, keyword, kwCols);

    const totalNilaiRow = (await sumQ
        .clone()
        .clearSelect()
        .clearOrder()
        .sum({ s: 'li.request_lingkup_item_subtotal' })
        .first()) as Record<string, unknown> | undefined;
    const totalNilai = Number(totalNilaiRow?.s ?? 0);

    const countItemsRow = (await sumQ.clone().clearSelect().clearOrder().count({ c: '*' }).first()) as
        | Record<string, unknown>
        | undefined;
    const totalItemsAll = countNum(countItemsRow);

    const countPrRow = (await sumQ
        .clone()
        .clearSelect()
        .clearOrder()
        .countDistinct({ c: 'r.request_id' })
        .first()) as Record<string, unknown> | undefined;
    const totalPr = countNum(countPrRow);

    // Hitungan lumpsum vs rincian (perlu jenis kontrak).
    let lumpsumCount = 0;
    let rincianCount = 0;
    if (hasJenisCol) {
        const jenisRows = (await sumQ
            .clone()
            .clearSelect()
            .clearOrder()
            .select('d.request_jenis_kontrak')
            .select(knex.raw('COUNT(*)::int as c'))
            .groupBy('d.request_jenis_kontrak')) as { request_jenis_kontrak: unknown; c: number }[];
        for (const row of jenisRows) {
            const n = Number(row.c ?? 0);
            if (isJenisKontrakLumpsum(row.request_jenis_kontrak)) lumpsumCount += n;
            else rincianCount += n;
        }
    } else {
        rincianCount = totalItemsAll;
    }

    const statusCountsRaw = (await sumQ
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('r.request_status')
        .select('r.request_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of statusCountsRaw) {
        statusCounts[String(r.request_status)] = countNum(r);
    }

    // Opsi filter (se-instansi).
    const tahunOpts = hasTanggal
        ? ((await applyInstansiVisibility(
              knex('request as r')
                  .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
                  .where({ 'r.request_status': 'disetujui' })
                  .whereNotNull('r.request_tanggal'),
              work.instansi_id,
          )
              .distinct(knex.raw(`${REQUEST_TAHUN_SQL} as tahun`))
              .orderBy('tahun', 'desc')) as { tahun: number }[])
        : [];
    const tahun_options = tahunOpts.map((t) => Number(t.tahun)).filter((n) => Number.isFinite(n));

    const unit_options = (await applyInstansiVisibility(
        knex('request as r')
            .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
            .where({ 'r.request_status': 'disetujui' })
            .whereNotNull('r.organisasi_id'),
        work.instansi_id,
    )
        .groupBy('org.organisasi_id', 'org.organisasi_nama')
        .orderBy('org.organisasi_nama')
        .select('org.organisasi_id', 'org.organisasi_nama')) as {
        organisasi_id: string;
        organisasi_nama: string;
    }[];

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveSummarySort(params.sort_field, params.sort_order, {
        hasUnit: true,
        hasNomor,
        hasTanggal,
    });
    let ordered = q.clone();
    if (sort) {
        ordered = ordered.orderBy(sort.column, sort.dir).orderBy('li.request_lingkup_item_id', 'asc');
    } else {
        ordered = ordered
            .orderBy('r.updated_at', 'desc')
            .orderBy('l.request_lingkup_urutan', 'asc')
            .orderBy('li.request_lingkup_item_urutan', 'asc');
    }

    const selectCols: (string | Knex.Raw)[] = [
        'li.request_lingkup_item_id',
        'li.request_lingkup_item_nama',
        'li.request_lingkup_item_qty',
        'li.request_lingkup_item_satuan',
        'li.request_lingkup_item_harga_satuan',
        'li.request_lingkup_item_subtotal',
        'li.request_lingkup_item_urutan',
        'l.request_lingkup_id',
        'l.request_lingkup_nama',
        'r.request_id',
        'r.request_judul',
        'r.request_status',
        'r.request_hps',
        'r.updated_at',
        'r.created_at',
        'r.organisasi_id',
    ];
    if (hasSpec) selectCols.push('li.request_lingkup_item_spesifikasi');
    if (hasNomor) selectCols.push('r.request_nomor');
    if (hasTanggal) selectCols.push('r.request_tanggal');
    if (await knex.schema.hasColumn('request', 'request_prioritas')) {
        selectCols.push('r.request_prioritas');
    }
    if (hasJenisCol) selectCols.push('d.request_jenis_kontrak');
    selectCols.push(knex.raw('org.organisasi_nama as unit_nama'));

    const rows = (await ordered
        .clone()
        .clearSelect()
        .select(selectCols)
        .offset(offset)
        .limit(limit)) as Record<string, unknown>[];

    const enriched = rows.map((row) => ({
        ...row,
        jenis_baris: isJenisKontrakLumpsum(row.request_jenis_kontrak) ? 'lumpsum' : 'rincian',
        jenis_baris_label: isJenisKontrakLumpsum(row.request_jenis_kontrak) ? 'Lumpsum' : 'Rincian',
    }));

    return {
        ...listResponse(enriched, total, page, limit),
        summary: {
            total_items: totalItemsAll,
            total_pr: totalPr,
            total_nilai: totalNilai,
            lumpsum_count: lumpsumCount,
            rincian_count: rincianCount,
            status_counts: statusCounts,
            tahun_options,
            unit_options,
        },
    };
}

/** Modul Summary Kebutuhan. */
const requestSummaryModule = {
    module_id: 'request-summary' as const,

    /** Dispatch option/action. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Params = {}) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        switch (key) {
            case 'data.list':
                return dataList(knex, ctx);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            case 'summary.list':
                return summaryList(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default requestSummaryModule;
