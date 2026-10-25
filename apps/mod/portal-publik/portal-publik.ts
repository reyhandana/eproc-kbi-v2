import type { Knex } from 'knex';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    buildBeranda,
    getPengadaan,
    getPengumuman,
    kebijakanArtikel,
    listBlacklist,
    listPengadaan,
    listPengumuman,
    resolvePortalTenant,
    syaratArtikel,
} from './publicData.js';
import { publicBeritaKey, publicKode } from './publicShape.js';

/** Konteks jalur publik. Tanpa user dan tanpa authorize. */
type PublicCtx = {
    moduleId: string;
    requestPublicBaseUrl?: string;
    clientIp?: string;
};

/** Konteks dispatcher internal. Hanya dipakai `data_list`. */
type Ctx = {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/**
 * Peta action publik. Nama di URL hanya dicocokkan ke kunci ini.
 * Tidak memanggil fungsi lain berdasarkan string action.
 */
const PUBLIC_ACTIONS: Record<string, (knex: Knex, params: Record<string, unknown>) => Promise<unknown>> = {
    beranda_get: async (knex) => buildBeranda(knex, await resolvePortalTenant(knex)),
    pengadaan_list: async (knex, params) => listPengadaan(knex, await resolvePortalTenant(knex), params),
    pengadaan_get: async (knex, params) => {
        const kode = publicKode(params);
        if (kode === null) {
            throw errValidate('Data tidak ditemukan.');
        }
        const row = await getPengadaan(knex, await resolvePortalTenant(knex), kode);
        if (row === null) {
            throw errValidate('Data tidak ditemukan.');
        }
        return row;
    },
    pengumuman_list: async (knex, params) => listPengumuman(knex, await resolvePortalTenant(knex), params),
    pengumuman_get: async (knex, params) => {
        const key = publicBeritaKey(params);
        if (key === null) {
            throw errValidate('Data tidak ditemukan.');
        }
        const row = await getPengumuman(knex, await resolvePortalTenant(knex), key);
        if (row === null) {
            throw errValidate('Data tidak ditemukan.');
        }
        return row;
    },
    blacklist_list: async (knex, params) => listBlacklist(knex, await resolvePortalTenant(knex), params),
    kebijakan_get: async () => kebijakanArtikel(),
    syarat_get: async () => syaratArtikel(),
};

/** Jalankan action publik yang terdaftar. */
export async function dispatchPortalPublic(
    knex: Knex,
    option: string,
    action: string,
    params: Record<string, unknown>,
): Promise<unknown> {
    const run = PUBLIC_ACTIONS[`${option}_${action}`];
    if (run === undefined) {
        throw new Error('ERR_ACTION_404: Permintaan tidak dikenali.');
    }
    return run(knex, params);
}

const portalPublikModule = {
    /** Modul internal: hanya meta singkat setelah izin `data_list`. */
    async handle(_knex: Knex, ctx: Ctx, option: string, action: string) {
        await ctx.authorize(ctx.moduleId, `${option}_${action}`);
        if (option === 'data' && action === 'list') {
            return { public_path: '/front' };
        }
        throw new Error('ERR_ACTION_404: Permintaan tidak dikenali.');
    },

    /** Katalog untuk pengunjung. Hanya data yang sudah diumumkan, tanpa akun. */
    public(knex: Knex, _ctx: PublicCtx, option: string, action: string, params: Record<string, unknown>) {
        return dispatchPortalPublic(knex, option, action, params);
    },
};

export default portalPublikModule;
