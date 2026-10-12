import { randomUUID } from 'node:crypto';
import { MD_TABLE } from '../../../_shared/eprocMdHelpers.js';
import type { StageContext } from '../types.js';

/**
 * Saat tahap SPH dibuka: bila belum ada ronde, buat satu ronde standar (tipe harga, wajib harga + dokumen)
 * dan ikutsertakan penyedia undangan/apply/kandidat sebagai peserta, agar penyedia dapat memasukkan penawaran.
 */
export async function ensureRondeStandar(ctx: StageContext): Promise<void> {
    const { knex } = ctx;
    if (!(await knex.schema.hasTable('bidding_ronde')) || !(await knex.schema.hasTable('bidding_ronde_peserta'))) {
        return;
    }
    const ada = await knex('bidding_ronde').where({ paket_tahap_id: ctx.paketTahapId }).first('bidding_ronde_id');
    if (ada) {
        return;
    }
    const tipe = (await knex(MD_TABLE.biddingTipeRonde).where({ bidding_tipe_ronde_kode: 'harga' }).first('bidding_tipe_ronde_id')) as { bidding_tipe_ronde_id?: string } | undefined;
    if (!tipe?.bidding_tipe_ronde_id) {
        return;
    }
    const tahap = (await knex('paket_tahap').where({ paket_tahap_id: ctx.paketTahapId }).first('paket_tahap_mulai', 'paket_tahap_selesai')) as { paket_tahap_mulai?: Date | null; paket_tahap_selesai?: Date | null } | undefined;
    const rondeId = randomUUID();
    const now = knex.fn.now();
    await knex('bidding_ronde').insert({
        bidding_ronde_id: rondeId,
        tenant_id: ctx.tenantId,
        paket_tahap_id: ctx.paketTahapId,
        bidding_ronde_urutan: 1,
        bidding_ronde_label: 'Pemasukan SPH',
        bidding_tipe_ronde_id: tipe.bidding_tipe_ronde_id,
        bidding_ronde_wajib_dokumen: true,
        bidding_ronde_wajib_harga: true,
        bidding_ronde_ceiling_otomatis: false,
        bidding_ronde_wajib_perbaikan_harga: false,
        bidding_ronde_mulai: tahap?.paket_tahap_mulai ?? null,
        bidding_ronde_selesai: tahap?.paket_tahap_selesai ?? null,
        bidding_ronde_status: 'ongoing',
        created_by: ctx.currentUser.userId,
        updated_by: ctx.currentUser.userId,
        created_at: now,
        updated_at: now,
    });
    const rows = (await knex.raw(
        `SELECT vendor_id FROM tender_undangan WHERE paket_id = ? AND tenant_id = ?
         UNION SELECT vendor_id FROM paket_vendor WHERE paket_id = ? AND tenant_id = ?`,
        [ctx.paketId, ctx.tenantId, ctx.paketId, ctx.tenantId],
    )) as { rows?: { vendor_id: string }[] };
    const peserta = (rows.rows ?? []).map((r) => ({
        bidding_ronde_peserta_id: randomUUID(),
        tenant_id: ctx.tenantId,
        bidding_ronde_id: rondeId,
        vendor_id: r.vendor_id,
        bidding_ronde_peserta_status: 'included',
        created_by: ctx.currentUser.userId,
        updated_by: ctx.currentUser.userId,
    }));
    if (peserta.length > 0) {
        await knex('bidding_ronde_peserta').insert(peserta).onConflict(['bidding_ronde_id', 'vendor_id']).ignore();
    }
}

/** Saat tahap SPH ditutup: ronde yang masih berjalan ikut ditutup (penawaran tidak bisa dikirim lagi). */
export async function tutupRonde(ctx: StageContext): Promise<void> {
    if (!(await ctx.knex.schema.hasTable('bidding_ronde'))) {
        return;
    }
    await ctx.knex('bidding_ronde')
        .where({ paket_tahap_id: ctx.paketTahapId, bidding_ronde_status: 'ongoing' })
        .update({ bidding_ronde_status: 'closed', updated_by: ctx.currentUser.userId, updated_at: ctx.knex.fn.now() });
}
