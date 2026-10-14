import type { Knex } from 'knex';
import {
    dataList,
    lelangBidSubmit,
    lelangBuka,
    lelangGet,
    lelangKonfigurasi,
    lelangList,
    lelangTutup,
} from '../_shared/eprocLelangService.js';
import type { TahapCtx } from '../_shared/eprocTahapContext.js';

/** Handler modul reverse-auction: daftar lelang per paket + konfigurasi/buka/tutup (panitia), leaderboard (polling) dan bid (penyedia). */
export async function handle(
    knex: Knex,
    ctx: TahapCtx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    // RBAC wajib di setiap action; own-data penyedia ditegakkan di layanan (vendor_id dari vendor_user).
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList();
        case 'lelang_list':
            return lelangList(knex, ctx, params);
        case 'lelang_get':
            return lelangGet(knex, ctx, params);
        case 'lelang_konfigurasi':
            return lelangKonfigurasi(knex, ctx, params);
        case 'lelang_buka':
            return lelangBuka(knex, ctx, params);
        case 'lelang_tutup':
            return lelangTutup(knex, ctx, params);
        case 'lelang_bid_submit':
            return lelangBidSubmit(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
