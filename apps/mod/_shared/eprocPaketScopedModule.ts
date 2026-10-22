/**
 * Factory handler modul paket scoped (filter metode tetap).
 * Hanya aksi daftar — detail/proses dibuka di modul `paket`.
 */
import type { Knex } from 'knex';
import { paketListPage } from './eprocPaketService.js';
import type { PaketMetodeKode } from './eprocPaketScope.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Payload bisnis. */
type Params = Record<string, unknown>;

/** Pastikan tabel paket ada. */
async function assertPaketTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('paket'))) {
        throw errValidate('Data paket belum tersedia.');
    }
}

/**
 * Buat eksporter modul list-only dengan metode_kode terkunci.
 */
export function createPaketScopedModule(opts: { metodeKode: PaketMetodeKode }) {
    const { metodeKode } = opts;

    /** Handler dispatcher. */
    async function handle(
        knex: Knex,
        ctx: Ctx,
        option: string,
        action: string,
        params: Params = {},
    ): Promise<unknown> {
        const key = `${option}.${action}`;
        if (key === 'data.list') {
            await ctx.authorize(ctx.moduleId, 'data_list');
            return { ok: true };
        }
        if (key === 'paket.list') {
            await ctx.authorize(ctx.moduleId, 'paket_list');
            await assertPaketTable(knex);
            return paketListPage(knex, ctx, { ...params, metode_kode: metodeKode });
        }
        throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }

    return { handle };
}
