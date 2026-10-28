import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { eprocNotify } from './eprocNotify.js';
import { resolveTenantFromUserInstansi } from './eprocRequestWorkContext.js';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';
import { resolveVendorId, resolveVendorTenantId } from './eprocVendorHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna umum untuk modul tahap pengadaan. */
export const TAHAP_MSG = {
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    VENDOR_REQUIRED: 'Pilih penyedia.',
    VENDOR_INACTIVE: 'Penyedia belum aktif.',
    TAHAP_NOT_FOUND: 'Tahap paket tidak ditemukan.',
    BUKAN_BERJALAN: 'Tahap ini sedang tidak berjalan.',
    BUKAN_PESERTA: 'Anda tidak terdaftar sebagai peserta paket ini.',
} as const;

/** Context dispatcher minimal untuk modul tahap (subset FwDispatchCtx). */
export type TahapCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Grup staf internal: bila user juga anggota salah satunya, ia bukan aktor penyedia murni. */
const STAF_GROUPS = ['developer', 'tim-pengadaan', 'executive', 'admin-master-data'] as const;

/** UUID v1–v8 (huruf besar/kecil). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Wajib UUID valid; selain itu galat pengguna dengan pesan yang diberikan. */
export function requireUuid(value: unknown, message: string = TAHAP_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '' || !UUID_RE.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional: kosong → null; tidak valid → galat pengguna. */
export function optUuid(value: unknown, message: string = TAHAP_MSG.REQUIRED_FIELD): string | null {
    return String(value ?? '').trim() === '' ? null : requireUuid(value, message);
}

/** tenant_id dari meta sesi JWT (vendor / legacy sync). */
export function tenantOfSession(ctx: TahapCtx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(TAHAP_MSG.TENANT);
    }
}

/**
 * Tenant konfigurasi modul tahap (`stage-*` + service _shared terkait).
 * Staf internal: `user_instansi` → `instansi.tenant_id`;
 * penyedia: `vendor_user` → `vendor.tenant_id` (bukan meta sesi / jabatan).
 */
export async function tenantOf(
    knex: Knex,
    ctx: TahapCtx,
    params: Record<string, unknown> = {},
): Promise<string> {
    const fromCtx = String((ctx as unknown as EprocCtx).tenantId ?? '').trim();
    if (fromCtx !== '') {
        return fromCtx;
    }
    if (await isVendorActor(knex, ctx.userId)) {
        return resolveVendorTenantId(knex, ctx.userId, TAHAP_MSG.TENANT);
    }
    try {
        return await resolveTenantFromUserInstansi(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(TAHAP_MSG.TENANT);
    }
}

/** Alias eksplisit — sama dengan `tenantOf` (instansi actor / meta vendor). */
export async function tenantOfActor(
    knex: Knex,
    ctx: TahapCtx,
    params: Record<string, unknown> = {},
): Promise<string> {
    return tenantOf(knex, ctx, params);
}

/** User anggota grup tertentu? */
async function hasGroup(knex: Knex, userId: string, groupId: string): Promise<boolean> {
    const row = await knex('fw_group_has_users').where({ user_id: userId, group_id: groupId }).first();
    return row !== undefined;
}

/** Aktor penyedia murni (own-data): grup vendor dan bukan staf internal. */
export async function isVendorActor(knex: Knex, userId: string): Promise<boolean> {
    if (!(await knex.schema.hasTable('fw_group_has_users')) || !(await hasGroup(knex, userId, 'vendor'))) {
        return false;
    }
    for (const g of STAF_GROUPS) {
        if (await hasGroup(knex, userId, g)) {
            return false;
        }
    }
    return true;
}

/** vendor_id milik user penyedia lewat `vendor_user` (null bila tidak terhubung). */
export async function ownVendorId(knex: Knex, userId: string): Promise<string | null> {
    return resolveVendorId(knex, userId);
}

/** URL berkas berada di folder penyimpanan penyedia tertentu (tanpa `..`). */
export function urlInVendorFolder(url: string | null, vendorId: string): boolean {
    return url !== null && url.startsWith(`/storage/vendor/${vendorId}/`) && !url.includes('..');
}

/** Putusan vendor_id aktor: penyedia hanya miliknya (permintaan klien lain ditolak); staf wajib menyebut vendor_id. */
export function pickActorVendor(opts: { vendorActor: boolean; own: string | null; requested: unknown }): string {
    if (opts.vendorActor) {
        const asked = String(opts.requested ?? '').trim();
        if (!opts.own || (asked !== '' && asked !== opts.own)) {
            throw errValidate(TAHAP_MSG.OWN_ONLY);
        }
        return opts.own;
    }
    return requireUuid(opts.requested, TAHAP_MSG.VENDOR_REQUIRED);
}

/** vendor_id yang boleh dipakai: penyedia hanya miliknya; staf wajib menyebut vendor_id. */
export async function resolveActorVendor(knex: Knex, ctx: TahapCtx, requested: unknown): Promise<string> {
    const vendorActor = await isVendorActor(knex, ctx.userId);
    const own = vendorActor ? await ownVendorId(knex, ctx.userId) : null;
    return pickActorVendor({ vendorActor, own, requested });
}

/** Pastikan penyedia aktif di tenant ini. */
export async function assertVendorActive(knex: Knex, tenantId: string, vendorId: string): Promise<void> {
    const v = (await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first('vendor_status')) as { vendor_status?: string } | undefined;
    if (!v || String(v.vendor_status ?? '').toLowerCase() !== 'active') {
        throw errValidate(TAHAP_MSG.VENDOR_INACTIVE);
    }
}

/** Aturan tulis: tahap harus berstatus `ongoing`. */
export function assertTahapOngoing(status: unknown): void {
    if (String(status ?? '') !== 'ongoing') {
        throw errValidate(TAHAP_MSG.BUKAN_BERJALAN);
    }
}

/** Jejak audit bila tabel audit tersedia. */
export async function auditSafe(knex: Knex, ctx: TahapCtx, tenantId: string, entity: string, id: string, action: string, before: unknown, after: unknown): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, { tenantId, entity, id, action, before: before ?? null, after: after ?? null, userId: ctx.userId });
}

/** Notifikasi non-kritis ke PIC penyedia (gagal dibiarkan senyap). */
export async function notifyVendorUser(knex: Knex, opts: { vendorId: string; moduleId: string; entityType: string; entityId: string; judul: string; pesan: string }): Promise<void> {
    try {
        if (!(await knex.schema.hasTable('vendor_user'))) {
            return;
        }
        const row = (await knex('vendor_user').where({ vendor_id: opts.vendorId }).orderBy('created_at', 'asc').first()) as { user_id?: string } | undefined;
        if (!row?.user_id) {
            return;
        }
        await eprocNotify(knex, { user_id: row.user_id, jenis: 'info', judul: opts.judul, pesan: opts.pesan.slice(0, 200), module_id: opts.moduleId, entity_type: opts.entityType, entity_id: opts.entityId });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Konteks satu paket_tahap untuk modul tahap (baca saja). */
export type TahapRow = {
    paket_tahap_id: string;
    paket_id: string;
    tahap_kode: string;
    tahap_nama: string;
    paket_tahap_status: string;
    paket_judul: string;
    paket_status: string;
};

/** Muat paket_tahap + kode tahap milik tenant; galat pengguna bila tidak ada. */
export async function loadTahapRow(knex: Knex, tenantId: string, paketTahapId: string): Promise<TahapRow> {
    const row = (await knex('paket_tahap as pt')
        .join('md_tahap as t', 't.tahap_id', 'pt.tahap_id')
        .join('paket as p', 'p.paket_id', 'pt.paket_id')
        .where({ 'pt.paket_tahap_id': paketTahapId, 'pt.tenant_id': tenantId })
        .first('pt.paket_tahap_id', 'pt.paket_id', 't.tahap_kode', 't.tahap_nama', 'pt.paket_tahap_status', 'p.paket_judul', 'p.paket_status')) as TahapRow | undefined;
    if (!row) {
        throw errValidate(TAHAP_MSG.TAHAP_NOT_FOUND);
    }
    return row;
}

/** Notifikasi non-kritis ke PIC paket (jatuh ke pelaku bila PIC belum diisi). */
export async function notifyPaketPic(knex: Knex, opts: { paketId: string; fallbackUserId: string; moduleId: string; entityType: string; entityId: string; judul: string; pesan: string }): Promise<void> {
    try {
        const pic = (await knex('paket').where({ paket_id: opts.paketId }).first('paket_pic_user_id')) as { paket_pic_user_id?: string } | undefined;
        await eprocNotify(knex, { user_id: String(pic?.paket_pic_user_id ?? opts.fallbackUserId), jenis: 'info', judul: opts.judul, pesan: opts.pesan.slice(0, 200), module_id: opts.moduleId, entity_type: opts.entityType, entity_id: opts.entityId });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}
