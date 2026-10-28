import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import {
    listUserJabatanForRequest,
    resolveRequestWorkContext,
} from '../_shared/eprocRequestWorkContext.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { applyPlanOrganisasiVisibility } from '../_shared/eprocPlanHelpers.js';
import {
    parseRkapKategori,
    parseRkapStatus,
    parseRkapTahun,
    resolveRkapSort,
    rkapSyncMessage,
    RKAP_MSG,
    RKAP_TABLE,
} from './helpers.js';

/** Konteks dispatcher untuk modul ini. */
type Ctx = EprocCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Kolom yang dikembalikan ke daftar. */
const LIST_COLUMNS = [
    'r.plan_rkap_id',
    'r.plan_rkap_tahun',
    'r.plan_rkap_kode',
    'r.plan_rkap_nama',
    'r.plan_rkap_uraian',
    'r.plan_rkap_unit',
    'r.organisasi_id',
    'r.organisasi_kode',
    'r.organisasi_nama',
    'r.plan_rkap_kategori',
    'r.plan_rkap_akun',
    'r.plan_rkap_pagu',
    'r.plan_rkap_realisasi',
    'r.plan_rkap_saldo',
    'r.plan_rkap_status',
    'r.plan_rkap_sumber',
    'r.plan_rkap_sumber_id',
    'r.plan_rkap_disinkronkan_pada',
] as const;

/** Kolom pencarian kata kunci. */
const KEYWORD_COLUMNS = [
    'r.plan_rkap_kode',
    'r.plan_rkap_nama',
    'r.plan_rkap_unit',
    'r.organisasi_kode',
    'r.organisasi_nama',
    'r.plan_rkap_akun',
    'r.plan_rkap_uraian',
] as const;

/** Angka hitung dari hasil agregat Knex. */
function countNum(row: Record<string, unknown> | undefined): number {
    return Number(row?.c ?? 0);
}

/** Nilai uang dari numeric Postgres. */
function moneyNum(value: unknown): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
}

/** Pastikan cermin anggaran sudah ada di schema sesi. */
async function assertRkapTable(knex: Knex): Promise<void> {
    /** Rel tabel di schema koneksi; kosong bila skrip belum dijalankan. */
    const found = (await knex
        .select(knex.raw(`to_regclass(current_schema() || '.${RKAP_TABLE}') as rel`))
        .first()) as { rel?: string | null } | undefined;
    if (!found?.rel) {
        throw errValidate(RKAP_MSG.BELUM_TERSEDIA);
    }
}

/** Meta akses: angka tidak diubah dari layar; pembaruan lewat Sinkronkan. */
function dataList() {
    return { read_only: true };
}

/** Instansi actor dari konteks jabatan aktif. */
async function instansiIdOf(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown> = {},
): Promise<string> {
    const work = await resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
    const id = String(work.instansi_id ?? '').trim();
    if (id === '') {
        throw errValidate(RKAP_MSG.BELUM_TERSEDIA);
    }
    return id;
}

/** Tandai ulang waktu sinkron seluruh pos instansi. Angka pagu tidak diubah. */
async function rkapSync(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    await assertRkapTable(knex);
    const instansiId = await instansiIdOf(knex, ctx, params);
    /** Jumlah baris yang waktu sinkronnya diperbarui. */
    const jumlah = Number(
        await knex(RKAP_TABLE)
            .where({ instansi_id: instansiId })
            .update({
                plan_rkap_disinkronkan_pada: knex.fn.now(),
                updated_at: knex.fn.now(),
                updated_by: ctx.userId,
            }),
    );
    return {
        result: { ok: true, jumlah },
        message: rkapSyncMessage(jumlah),
    };
}

/** Daftar pos anggaran sesuai filter, urutan, dan halaman. */
async function rkapList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertRkapTable(knex);
    /** Instansi sesi; baris anggaran tidak dicampur antar instansi. */
    const work = await resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
    const instansiId = String(work.instansi_id ?? '').trim();
    if (instansiId === '') {
        throw errValidate(RKAP_MSG.BELUM_TERSEDIA);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unit = String(params.unit ?? '').trim();
    const tahunRaw = params.tahun ?? params.plan_rkap_tahun;
    const kategoriRaw = String(params.kategori ?? '').trim();
    const statusRaw = String(params.status ?? '').trim();

    let q = knex(`${RKAP_TABLE} as r`).where('r.instansi_id', instansiId);
    q = applyPlanOrganisasiVisibility(q, work);
    if (tahunRaw !== undefined && tahunRaw !== null && String(tahunRaw).trim() !== '') {
        q = q.andWhere('r.plan_rkap_tahun', parseRkapTahun(tahunRaw));
    }
    if (unit !== '') {
        q = q.andWhere('r.plan_rkap_unit', unit);
    }
    if (kategoriRaw !== '') {
        q = q.andWhere('r.plan_rkap_kategori', parseRkapKategori(kategoriRaw));
    }
    q = applyKeywordIlike(q, keyword, KEYWORD_COLUMNS);

    /** Jumlah uang kartu ringkasan (filter aktif, tanpa filter status). */
    const sumRow = (await q
        .clone()
        .sum({
            pagu: 'r.plan_rkap_pagu',
            realisasi: 'r.plan_rkap_realisasi',
            saldo: 'r.plan_rkap_saldo',
        })
        .first()) as Record<string, unknown> | undefined;

    /** Hitungan per status untuk kartu, sebelum filter status diterapkan. */
    const countsRaw = (await q
        .clone()
        .groupBy('r.plan_rkap_status')
        .select('r.plan_rkap_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const row of countsRaw) {
        statusCounts[String(row.plan_rkap_status)] = countNum(row);
    }

    if (statusRaw !== '') {
        q = q.andWhere('r.plan_rkap_status', parseRkapStatus(statusRaw));
    }

    /** Total baris halaman setelah filter status. */
    const countRow = (await q.clone().count({ c: '*' }).first()) as Record<string, unknown> | undefined;
    const total = countNum(countRow);
    /** Urutan kolom dari whitelist; kosong = tahun lalu kode. */
    const sort = resolveRkapSort(params.sort_field, params.sort_order);
    const hasOrgKode = await knex.schema.hasColumn(RKAP_TABLE, 'organisasi_kode');
    const listCols = hasOrgKode
        ? LIST_COLUMNS
        : LIST_COLUMNS.filter((c) => !c.includes('organisasi_'));
    let ordered = q.clone().select(listCols);
    if (sort) {
        ordered = ordered.orderBy(sort.column, sort.dir).orderBy('r.plan_rkap_kode', 'asc');
    } else {
        ordered = ordered.orderBy('r.plan_rkap_tahun', 'desc').orderBy('r.plan_rkap_kode', 'asc');
    }
    /** Halaman baris yang dikirim ke tabel. */
    const fetched = (await ordered.limit(limit).offset(offset)) as Record<string, unknown>[];
    const rows = fetched.map((row) => ({
        ...row,
        plan_rkap_tahun: Number(row.plan_rkap_tahun),
        plan_rkap_pagu: moneyNum(row.plan_rkap_pagu),
        plan_rkap_realisasi: moneyNum(row.plan_rkap_realisasi),
        plan_rkap_saldo: moneyNum(row.plan_rkap_saldo),
    }));

    /** Tahun yang ada di cermin, untuk isian filter. */
    const tahunRows = (await knex(RKAP_TABLE)
        .where({ instansi_id: instansiId })
        .distinct('plan_rkap_tahun')
        .orderBy('plan_rkap_tahun', 'desc')) as Record<string, unknown>[];

    let unitQuery = knex(RKAP_TABLE)
        .where({ instansi_id: instansiId })
        .whereNot('plan_rkap_unit', '')
        .distinct('plan_rkap_unit')
        .orderBy('plan_rkap_unit', 'asc');
    if (tahunRaw !== undefined && tahunRaw !== null && String(tahunRaw).trim() !== '') {
        unitQuery = unitQuery.andWhere({ plan_rkap_tahun: parseRkapTahun(tahunRaw) });
    }
    /** Unit pada tahun terpilih (atau semua tahun bila filter tahun kosong). */
    const unitRows = (await unitQuery) as Record<string, unknown>[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            total_pagu: moneyNum(sumRow?.pagu),
            total_realisasi: moneyNum(sumRow?.realisasi),
            total_saldo: moneyNum(sumRow?.saldo),
            tahun_options: tahunRows.map((row) => Number(row.plan_rkap_tahun)),
            unit_options: unitRows.map((row) => String(row.plan_rkap_unit ?? '')).filter(Boolean),
        },
    };
}

/** Handler modul plan-rkap. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'user_jabatan_list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'rkap_list':
            return rkapList(knex, ctx, params);
        case 'rkap_sync':
            return rkapSync(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
