/**
 * Helper lokal modul dashboard-procurement (pesan + deep-link + own-data).
 */

import type { Knex } from 'knex';

/** Pesan user-facing modul. */
export const DASH_PROC_MSG = {
    TENANT: 'Sesi organisasi tidak ditemukan. Silakan masuk ulang.',
    NOT_AVAILABLE: 'Data dashboard belum siap. Hubungi administrator.',
    VENDOR_OWN: 'Data vendor Anda tidak ditemukan.',
} as const;

/** Pemetaan tipe dokumen approval → module_id FW untuk deep-link. */
const TIPE_TO_MODULE: Record<string, string> = {
    request: 'request',
    plan: 'plan',
    bast: 'contract-bast',
    kontrak: 'contract-closure',
    po_spk: 'contract-closure',
    agreement: 'contract-closure',
    evaluasi: 'evaluasi',
    penetapan: 'penetapan',
    vendor_blacklist: 'vendor',
    blacklist: 'vendor',
    vendor: 'vendor',
    paket: 'paket',
};

/** Ubah tipe dokumen approval menjadi path deep-link modul FW. */
export function deepLinkForTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '')
        .trim()
        .toLowerCase();
    const moduleId = TIPE_TO_MODULE[key] ?? 'dashboard-procurement';
    return `/m/${moduleId}`;
}

/** Label tampilan tipe dokumen. */
export function labelTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim();
    if (!key) return 'Dokumen';
    return key.replace(/_/g, ' ');
}

/** Ambil angka dari hasil count/sum Knex. */
export function num(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Apakah user masuk group vendor. */
export async function isVendorGroupUser(knex: Knex, userId: string): Promise<boolean> {
    if (!userId) return false;
    if (!(await knex.schema.hasTable('fw_group_has_users'))) return false;
    const row = await knex('fw_group_has_users')
        .where({ user_id: userId, group_id: 'vendor' })
        .first();
    return Boolean(row);
}

/** vendor_id milik user lewat vendor_user (null bila tidak terhubung). */
export async function resolveOwnVendorId(knex: Knex, userId: string): Promise<string | null> {
    if (!userId) return null;
    if (!(await knex.schema.hasTable('vendor_user'))) return null;
    const row = (await knex('vendor_user').where({ user_id: userId }).first()) as
        | { vendor_id?: string }
        | undefined;
    return row?.vendor_id ? String(row.vendor_id) : null;
}
