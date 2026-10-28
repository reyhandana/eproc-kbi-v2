/**
 * Handler kalender paket — baca jadwal paket yang sudah diumumkan atau sedang berjalan.
 */
import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { listUserJabatanForRequest, resolveActorInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike, listResponse } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assembleKalenderRows,
    KALENDER_LIMIT,
    KALENDER_MSG,
    resolveKalenderTahun,
    type KalenderPaketIn,
    type KalenderTahapIn,
} from './helpers.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(KALENDER_MSG.TENANT);
    }
}

/** Daftar kalender: filter status + kata kunci, susun di memori, potong 200. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    let tahun: number;
    try {
        tahun = resolveKalenderTahun(params.tahun);
    } catch {
        throw errValidate(KALENDER_MSG.TAHUN);
    }
    const tenantId = await instansiOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where('p.instansi_id', tenantId)
        .whereIn('p.paket_status', ['published', 'berjalan'])
        .select(
            'p.paket_id',
            'p.paket_kode',
            'p.paket_judul',
            'p.paket_status',
            'm.metode_nama',
        );
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);
    const paketRows = (await q) as KalenderPaketIn[];

    const ids = paketRows.map((p) => p.paket_id);
    let tahapRows: KalenderTahapIn[] = [];
    if (ids.length) {
        tahapRows = (await knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .whereIn('pt.paket_id', ids)
            .select(
                'pt.paket_id',
                't.tahap_kode',
                't.tahap_nama',
                'pt.paket_tahap_mulai as mulai',
                'pt.paket_tahap_selesai as selesai',
                'pt.paket_tahap_dibuka_pada as dibuka',
                'pt.paket_tahap_ditutup_pada as ditutup',
                'pt.paket_tahap_status',
                'pt.paket_tahap_urutan as urutan',
            )) as KalenderTahapIn[];
    }

    const { rows, total } = assembleKalenderRows(paketRows, tahapRows, KALENDER_LIMIT);
    // Tahun ikut di tiap baris agar layar tidak bergantung pada jam klien untuk sumbu.
    const withYear = rows.map((r) => ({ ...r, tahun }));
    return listResponse(withYear, total, 1, KALENDER_LIMIT);
}

/** Modul Node kalender paket. */
const paketKalenderModule = {
    /** Otorisasi lalu dispatch. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        if (key === 'user_jabatan.list') {
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params ?? {});
        }
        if (key === 'data.list') {
            return dataList(knex, ctx, params ?? {});
        }
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default paketKalenderModule;
