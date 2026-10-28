import type { Knex } from 'knex';
import { STR_TABLE } from './eprocStruktur.js';

/** Katalog `instansi_level` global (`instansi_id` NULL). */
export function catalogInstansiLevelQuery(knex: Knex) {
    return knex(STR_TABLE.instansiLevel).whereNull('instansi_id');
}
