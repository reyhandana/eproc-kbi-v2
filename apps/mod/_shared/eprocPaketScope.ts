/**
 * Scope metode untuk modul paket terfilter
 * (tender / tender terbatas / penunjukan / pengadaan langsung).
 * Dipakai handler list agar filter metode tidak bisa dilepas dari klien.
 */
import type { Knex } from 'knex';
import { MD_TABLE } from './eprocMdHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Kode metode master (`md_metode.metode_kode`) yang dikunci per modul scoped. */
export const PAKET_METODE_KODE = {
    tender: 'tender',
    tenderTerbatas: 'tender-terbatas',
    penunjukan: 'penunjukan-langsung',
    pengadaanLangsung: 'pengadaan-langsung',
} as const;

/** Alias tipe kode metode yang dikunci. */
export type PaketMetodeKode = (typeof PAKET_METODE_KODE)[keyof typeof PAKET_METODE_KODE];

/** Pesan bila metode master tidak ditemukan / tidak aktif. */
const MSG_METODE =
    'Metode pengadaan untuk filter modul ini belum tersedia. Hubungi administrator.';

/**
 * Resolusi metode_id dari kode metode (unik per `md_metode.instansi_id`).
 * @param instansiId — instansi actor (selaras master-metode / seed GTN), bukan tenant konfigurasi.
 * @throws errValidate bila tidak ada
 */
export async function resolveMetodeIdByKode(
    knex: Knex,
    instansiId: string,
    metodeKode: string,
): Promise<string> {
    const kode = String(metodeKode ?? '').trim();
    if (!kode) {
        throw errValidate(MSG_METODE);
    }
    const row = (await knex(MD_TABLE.metode)
        .where({ instansi_id: instansiId, metode_kode: kode })
        .first('metode_id')) as { metode_id?: string } | undefined;
    const id = String(row?.metode_id ?? '').trim();
    if (!id) {
        throw errValidate(MSG_METODE);
    }
    return id;
}
