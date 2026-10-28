import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import { isVendorOwnDataActor, requireVendorActor, resolveVendorId } from '../_shared/eprocVendorHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    PPV_MSG,
    TAHAP_STATUS,
    UUID_RE,
    canAct,
    isInteraktif,
    moduleKerjaFor,
    pickTahapAktifId,
    tampilUntukVendor,
} from './helpers.js';

/** Context dispatcher modul. */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: EprocCtx['user'];
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Baris tahap kertas kerja penyedia. */
export type VendorProcessTahap = {
    paket_tahap_id: string;
    tahap_id: string | null;
    tahap_kode: string | null;
    tahap_nama: string;
    urutan: number;
    status: 'pending' | 'ongoing' | 'closed' | 'skipped';
    wajib: boolean;
    mulai: unknown;
    selesai: unknown;
    dibuka_pada: unknown;
    ditutup_pada: unknown;
    keterangan: string | null;
    interaktif: boolean;
    can_act: boolean;
    module_kerja: string | null;
    module_kerja_nama: string | null;
    module_kerja_icon: string | null;
    /** Untuk Beauty Contest: sesi milik penyedia (bila ada). */
    beauty_contest_sesi_id: string | null;
    /** Pesan kunci bila pending/skipped. */
    kunci_pesan: string | null;
};

/** Daftar baca-saja untuk pintu masuk modul. */
export async function dataList(): Promise<unknown[]> {
    return [];
}

/** Tenant dari tautan vendor_user, atau dari vendor uji (developer). */
async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        const link = await requireVendorActor(knex, ctx.userId);
        return link.tenant_id;
    }
    const asked = String(params.vendor_id ?? '').trim();
    if (asked && UUID_RE.test(asked)) {
        const row = (await knex('vendor').where({ vendor_id: asked }).first('tenant_id')) as
            | { tenant_id?: unknown }
            | undefined;
        const tenantId = String(row?.tenant_id ?? '').trim();
        if (tenantId) return tenantId;
    }
    throw errValidate(PPV_MSG.TENANT);
}

/**
 * Aktor: penyedia murni (vendor_id dari akun) atau developer (boleh vendor_id uji).
 * @param wajibVendor true → wajib punya vendor_id.
 */
async function resolveActor(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    wajibVendor: boolean,
): Promise<{ vendorId: string; own: boolean }> {
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        const own = await resolveVendorId(knex, ctx.userId);
        if (!own) throw errValidate(PPV_MSG.VENDOR_MISSING);
        return { vendorId: own, own: true };
    }
    const asked = String(params.vendor_id ?? '').trim();
    if (asked !== '') {
        if (!UUID_RE.test(asked)) throw errValidate(PPV_MSG.VENDOR_REQUIRED);
        return { vendorId: asked, own: false };
    }
    if (wajibVendor) throw errValidate(PPV_MSG.VENDOR_REQUIRED);
    throw errValidate(PPV_MSG.VENDOR_REQUIRED);
}

/** Penyedia harus ikut serta (undangan/apply) pada paket ini. */
async function assertPeserta(
    knex: Knex,
    tenantId: string,
    paketId: string,
    vendorId: string,
): Promise<void> {
    const r = await knex('tender_undangan')
        .where({ tenant_id: tenantId, paket_id: paketId, vendor_id: vendorId })
        .first('tender_undangan_id');
    if (!r) throw errValidate(PPV_MSG.NOT_PESERTA);
}

/** Pesan kunci UI untuk status yang belum bisa diikuti. */
function kunciPesan(status: string): string | null {
    if (status === 'pending') return 'Tahap belum dibuka oleh panitia.';
    if (status === 'skipped') return 'Tahap ini dilewati oleh panitia.';
    return null;
}

/**
 * Muat kertas kerja: paket ringkas (tanpa HPS) + tahap tampil vendor + flag can_act.
 */
export async function prosesGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const { vendorId } = await resolveActor(knex, ctx, params, true);

    const paketId = String(params.paket_id ?? '').trim();
    if (!paketId) throw errValidate(PPV_MSG.PAKET_REQUIRED);
    if (!UUID_RE.test(paketId)) throw errValidate(PPV_MSG.PAKET_NOT_FOUND);

    await assertPeserta(knex, tenantId, paketId, vendorId);

    // Header paket — tanpa HPS / nilai rahasia.
    const paket = (await knex('paket')
        .where({ paket_id: paketId, tenant_id: tenantId })
        .first(
            'paket_id',
            'paket_kode',
            'paket_judul',
            'paket_status',
            'metode_id',
        )) as Record<string, unknown> | undefined;
    if (!paket) throw errValidate(PPV_MSG.PAKET_NOT_FOUND);

    const metode = paket.metode_id
        ? ((await knex(MD_TABLE.metode)
              .where({ metode_id: paket.metode_id })
              .first('metode_nama', 'metode_kode')) as Record<string, unknown> | undefined)
        : undefined;

    // Sumber undangan untuk badge keikutsertaan.
    const undangan = (await knex('tender_undangan')
        .where({ tenant_id: tenantId, paket_id: paketId, vendor_id: vendorId })
        .first('tender_undangan_sumber', 'tender_undangan_diundang_pada')) as
        | Record<string, unknown>
        | undefined;

    const rows = (await knex('paket_tahap as x')
        .join('paket as p', 'p.paket_id', 'x.paket_id')
        .leftJoin(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'x.tahap_id')
        .leftJoin(`${MD_TABLE.metodeTahap} as mt`, function joinMt() {
            this.on('mt.metode_id', '=', 'p.metode_id').andOn('mt.tahap_id', '=', 'x.tahap_id');
        })
        .where('x.paket_id', paketId)
        .where('x.tenant_id', tenantId)
        .orderBy('x.paket_tahap_urutan', 'asc')
        .select(
            'x.paket_tahap_id',
            'x.tahap_id',
            'x.paket_tahap_urutan',
            'x.paket_tahap_status',
            'x.paket_tahap_wajib',
            'x.paket_tahap_mulai',
            'x.paket_tahap_selesai',
            'x.paket_tahap_dibuka_pada',
            'x.paket_tahap_ditutup_pada',
            'x.paket_tahap_keterangan',
            't.tahap_nama',
            't.tahap_kode',
            'mt.metode_tahap_tampil_vendor as tampil_vendor',
        )) as Record<string, unknown>[];

    // Sesi Beauty Contest milik penyedia (satu per tahap, non-batal).
    const bcSesiMap = new Map<string, string>();
    if (await knex.schema.hasTable('beauty_contest_sesi')) {
        const sesiRows = (await knex('beauty_contest_sesi')
            .where({ tenant_id: tenantId, vendor_id: vendorId })
            .whereIn(
                'paket_tahap_id',
                rows.map((r) => String(r.paket_tahap_id)),
            )
            .whereNot('sesi_status', 'dibatalkan')
            .select('paket_tahap_id', 'beauty_contest_sesi_id')) as {
            paket_tahap_id: string;
            beauty_contest_sesi_id: string;
        }[];
        for (const s of sesiRows) {
            bcSesiMap.set(String(s.paket_tahap_id), String(s.beauty_contest_sesi_id));
        }
    }

    const tahap: VendorProcessTahap[] = [];
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const kode = r.tahap_kode ? String(r.tahap_kode) : null;
        const tampil =
            r.tampil_vendor === true ? true : r.tampil_vendor === false ? false : null;
        if (!tampilUntukVendor(kode, tampil)) continue;

        const stRaw = String(r.paket_tahap_status ?? 'pending');
        const status = (TAHAP_STATUS.has(stRaw) ? stRaw : 'pending') as VendorProcessTahap['status'];
        const mk = moduleKerjaFor(kode);
        let moduleId = mk?.module_id ?? null;
        // Beauty Contest butuh sesi; tanpa sesi jangan tandai can_act ke process.
        const sesiId =
            kode === 'beauty_contest' ? (bcSesiMap.get(String(r.paket_tahap_id)) ?? null) : null;
        if (mk?.needs_sesi && !sesiId) {
            // Tetap tampilkan modul daftar alternatif: stage-beauty-contest
            moduleId = 'stage-beauty-contest';
        }
        const can = canAct(status, moduleId);

        tahap.push({
            paket_tahap_id: String(r.paket_tahap_id),
            tahap_id: r.tahap_id ? String(r.tahap_id) : null,
            tahap_kode: kode,
            tahap_nama: String(r.tahap_nama ?? `Tahap ${i + 1}`),
            urutan: Number(r.paket_tahap_urutan ?? i + 1),
            status,
            wajib: r.paket_tahap_wajib === true,
            mulai: r.paket_tahap_mulai ?? null,
            selesai: r.paket_tahap_selesai ?? null,
            dibuka_pada: r.paket_tahap_dibuka_pada ?? null,
            ditutup_pada: r.paket_tahap_ditutup_pada ?? null,
            keterangan: r.paket_tahap_keterangan ? String(r.paket_tahap_keterangan) : null,
            interaktif: isInteraktif(kode),
            can_act: can,
            module_kerja: moduleId,
            module_kerja_nama: mk?.name ?? (moduleId === 'stage-beauty-contest' ? 'Beauty Contest' : null),
            module_kerja_icon: mk?.icon ?? 'pi pi-external-link',
            beauty_contest_sesi_id: sesiId,
            kunci_pesan: kunciPesan(status),
        });
    }

    const aktifId = pickTahapAktifId(tahap);

    return {
        paket: {
            paket_id: String(paket.paket_id),
            paket_kode: paket.paket_kode ?? null,
            paket_judul: paket.paket_judul ?? null,
            paket_status: paket.paket_status ?? null,
            metode_nama: metode?.metode_nama ?? null,
            metode_kode: metode?.metode_kode ? String(metode.metode_kode) : null,
            metode_id: paket.metode_id ? String(paket.metode_id) : null,
            keikutsertaan_sumber: undangan?.tender_undangan_sumber
                ? String(undangan.tender_undangan_sumber)
                : null,
            keikutsertaan_pada: undangan?.tender_undangan_diundang_pada ?? null,
            vendor_id: vendorId,
        },
        tahap,
        tahap_aktif_id: aktifId,
    };
}
