import type { Knex } from 'knex';
import { MD_TABLE } from '../eprocMdHelpers.js';
import { errValidate } from '../fwUserFacingErrors.js';
import { needUuid, resolveActor, tenantOf, type Ctx } from './common.js';
import { PP_MSG } from './helpers.js';
import './stages/bootstrap.js';
import { STAGE_MSG } from './stages/common.js';
import { vendorStageRegistry } from './stages/registry.js';
import type { VendorStageContext, VendorStageModule } from './stages/types.js';

/** Baris tahap paket yang diikuti penyedia (tanpa HPS). */
type TahapRow = {
    paket_tahap_id: string;
    paket_id: string;
    tahap_kode: string;
    tahap_nama: string;
    paket_tahap_urutan: number;
    paket_tahap_status: string;
    paket_tahap_mulai: Date | null;
    paket_tahap_selesai: Date | null;
    tampil_vendor: boolean | null;
};

/** Penyedia harus ikut serta (undangan/apply) pada paket ini. */
async function assertPeserta(knex: Knex, tenantId: string, paketId: string, vendorId: string): Promise<void> {
    const r = await knex('tender_undangan').where({ tenant_id: tenantId, paket_id: paketId, vendor_id: vendorId }).first('tender_undangan_id');
    if (!r) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
}

/** Tahap tampil untuk penyedia: ada modulnya dan (ditandai tampil vendor atau interaktif). */
function tampil(row: TahapRow, m: VendorStageModule | undefined): m is VendorStageModule {
    return m !== undefined && (row.tampil_vendor !== false || m.interaktif);
}

/** Query tahap paket + flag tampil vendor dari pemetaan metode. */
function tahapQuery(knex: Knex, tenantId: string) {
    return knex('paket_tahap as x')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'x.tahap_id')
        .join('paket as p', 'p.paket_id', 'x.paket_id')
        .leftJoin(`${MD_TABLE.metodeTahap} as mt`, function joinMt() {
            this.on('mt.metode_id', '=', 'p.metode_id').andOn('mt.tahap_id', '=', 'x.tahap_id');
        })
        .where('x.tenant_id', tenantId)
        .select('x.paket_tahap_id', 'x.paket_id', 't.tahap_kode', 't.tahap_nama', 'x.paket_tahap_urutan', 'x.paket_tahap_status', 'x.paket_tahap_mulai', 'x.paket_tahap_selesai', 'mt.metode_tahap_tampil_vendor as tampil_vendor');
}

/** Bentuk ringkas tahap untuk stepper. */
function toTahap(row: TahapRow, m: VendorStageModule) {
    return {
        paket_tahap_id: row.paket_tahap_id,
        kode: row.tahap_kode,
        nama: row.tahap_nama,
        urutan: row.paket_tahap_urutan,
        status: row.paket_tahap_status,
        mulai: row.paket_tahap_mulai,
        selesai: row.paket_tahap_selesai,
        interaktif: m.interaktif,
        ui_component: m.uiComponent,
    };
}

/** tahap.list — tahapan paket yang diikuti penyedia (hanya yang tampil untuk penyedia). */
export async function tahapList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const paketId = needUuid(params.paket_id);
    await assertPeserta(knex, tenantId, paketId, actor.vendorId as string);
    const rows = (await tahapQuery(knex, tenantId).where('x.paket_id', paketId).orderBy('x.paket_tahap_urutan', 'asc')) as TahapRow[];
    return rows.flatMap((r) => {
        const m = vendorStageRegistry.find(r.tahap_kode);
        return tampil(r, m) ? [toTahap(r, m)] : [];
    });
}

/** Muat satu tahap + modul + konteks setelah memastikan penyedia peserta dan tahap tampil. */
async function siapkan(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<{ c: VendorStageContext; m: VendorStageModule; row: TahapRow }> {
    const tenantId = await tenantOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const row = (await tahapQuery(knex, tenantId).where('x.paket_tahap_id', needUuid(params.paket_tahap_id)).first()) as TahapRow | undefined;
    if (!row) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    await assertPeserta(knex, tenantId, row.paket_id, vendorId);
    const m = vendorStageRegistry.find(row.tahap_kode);
    if (!tampil(row, m)) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    return { c: { knex, ctx, tenantId, vendorId, paketId: row.paket_id, paketTahapId: row.paket_tahap_id, tahapStatus: row.paket_tahap_status, params }, m, row };
}

/** tahap.get — tampilan satu tahap milik penyedia (RBAC `tahap_{kode}_get`). */
export async function tahapGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { c, m, row } = await siapkan(knex, ctx, params);
    await ctx.authorize(ctx.moduleId, `tahap_${row.tahap_kode}_get`);
    return { tahap: toTahap(row, m), data: await m.get(c) };
}

/** tahap.act — aksi tulis penyedia pada satu tahap (RBAC `tahap_{kode}_act`; `op` harus terdaftar). */
export async function tahapAct(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { c, m, row } = await siapkan(knex, ctx, params);
    await ctx.authorize(ctx.moduleId, `tahap_${row.tahap_kode}_act`);
    const op = String(params.op ?? '').trim();
    const fn = Object.prototype.hasOwnProperty.call(m.ops, op) ? m.ops[op] : undefined;
    if (!fn) {
        throw errValidate(STAGE_MSG.OP_TIDAK_DIKENAL);
    }
    return fn(c);
}
