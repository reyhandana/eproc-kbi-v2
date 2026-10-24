/**
 * Agregasi live dashboard-eksekutif — diisi Task 5 (query Knex).
 */

import type { Knex } from 'knex';

/** Ringkasan KPI dan chart (stub sampai query live). */
export async function getEksekutifLive(
    _knex: Knex,
    _tenantId: string,
    _params: Record<string, unknown>,
) {
    throw new Error('ERR_RUNTIME_500');
}

/** Opsi filter distinct (stub sampai query live). */
export async function getOptionsLive(
    _knex: Knex,
    _tenantId: string,
    _params: Record<string, unknown>,
) {
    throw new Error('ERR_RUNTIME_500');
}

/** Daftar paket dalam proses (stub sampai query live). */
export async function getListAktifLive(
    _knex: Knex,
    _tenantId: string,
    _params: Record<string, unknown>,
) {
    throw new Error('ERR_RUNTIME_500');
}

/** Daftar penetapan belum berkontrak (stub sampai query live). */
export async function getListBelumLive(
    _knex: Knex,
    _tenantId: string,
    _params: Record<string, unknown>,
) {
    throw new Error('ERR_RUNTIME_500');
}
