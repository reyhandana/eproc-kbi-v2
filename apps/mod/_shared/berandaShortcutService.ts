/**
 * Shortcut beranda — CRUD `fw_beranda_shortcut`.
 * First-load grup dan param10 pengguna tidak diubah di sini.
 */
import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';

/** Baris shortcut untuk API. */
export type BerandaShortcutRow = {
    shortcut_id: number;
    shortcut_jenis: 'module' | 'link';
    shortcut_name: string;
    shortcut_icon: string | null;
    shortcut_color: string | null;
    shortcut_data: string | null;
    module_id: string | null;
    sort_order: number;
    active: number;
};

function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Pastikan tabel shortcut sudah ada. */
async function assertTable(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('fw_beranda_shortcut'))) {
        throw errValidate('Pengaturan shortcut beranda belum tersedia.');
    }
}

/** Normalisasi jenis shortcut. */
function normalizeJenis(raw: unknown): 'module' | 'link' {
    return trim(raw).toLowerCase() === 'link' ? 'link' : 'module';
}

/** Validasi payload insert/update. */
function parseShortcutPayload(params: Record<string, unknown>, requireId: boolean): {
    shortcut_id: number | null;
    shortcut_jenis: 'module' | 'link';
    shortcut_name: string;
    shortcut_icon: string | null;
    shortcut_color: string | null;
    shortcut_data: string | null;
    module_id: string | null;
    sort_order: number;
    active: number;
} {
    const shortcut_id =
        params.shortcut_id != null && params.shortcut_id !== '' ? Number(params.shortcut_id) : null;
    if (requireId && (!Number.isFinite(shortcut_id) || (shortcut_id as number) <= 0)) {
        throw errValidate('Shortcut yang dipilih tidak valid.');
    }
    const shortcut_jenis = normalizeJenis(params.shortcut_jenis);
    const shortcut_name = trim(params.shortcut_name);
    if (!shortcut_name) {
        throw errValidate('Nama shortcut wajib diisi.');
    }
    const module_id = trim(params.module_id) || null;
    const shortcut_data = trim(params.shortcut_data) || null;
    if (shortcut_jenis === 'module' && !module_id) {
        throw errValidate('Modul wajib dipilih untuk shortcut jenis modul.');
    }
    if (shortcut_jenis === 'link' && !shortcut_data) {
        throw errValidate('URL tautan wajib diisi.');
    }
    const sort_order = Number(params.sort_order ?? 0);
    const activeRaw = params.active;
    const active =
        activeRaw === true || activeRaw === 1 || activeRaw === '1' || String(activeRaw).toLowerCase() === 'true'
            ? 1
            : 0;
    return {
        shortcut_id: Number.isFinite(shortcut_id) ? (shortcut_id as number) : null,
        shortcut_jenis,
        shortcut_name,
        shortcut_icon: trim(params.shortcut_icon) || null,
        shortcut_color: trim(params.shortcut_color) || null,
        shortcut_data: shortcut_jenis === 'link' ? shortcut_data : null,
        module_id: shortcut_jenis === 'module' ? module_id : null,
        sort_order: Number.isFinite(sort_order) ? sort_order : 0,
        active,
    };
}

/** Map baris DB → payload API. */
function mapRow(r: Record<string, unknown>): BerandaShortcutRow {
    return {
        shortcut_id: Number(r.shortcut_id),
        shortcut_jenis: normalizeJenis(r.shortcut_jenis),
        shortcut_name: String(r.shortcut_name ?? ''),
        shortcut_icon: r.shortcut_icon != null ? String(r.shortcut_icon) : null,
        shortcut_color: r.shortcut_color != null ? String(r.shortcut_color) : null,
        shortcut_data: r.shortcut_data != null ? String(r.shortcut_data) : null,
        module_id: r.module_id != null ? String(r.module_id) : null,
        sort_order: Number(r.sort_order ?? 0),
        active: Number(r.active) !== 0 ? 1 : 0,
    };
}

/** Daftar semua shortcut (admin konfigurasi). */
export async function listAllBerandaShortcuts(knex: Knex): Promise<BerandaShortcutRow[]> {
    await assertTable(knex);
    const rows = (await knex('fw_beranda_shortcut')
        .orderBy('sort_order')
        .orderBy('shortcut_id')
        .select('*')) as Record<string, unknown>[];
    return rows.map(mapRow);
}

/**
 * Shortcut aktif untuk pengguna — filter modul menurut akses actor.
 * `allowedModuleIds` = null → semua shortcut modul; Set → filter; kosong → hanya tautan.
 */
export async function listActiveBerandaShortcutsForUser(
    knex: Knex,
    allowedModuleIds: Set<string> | null,
): Promise<BerandaShortcutRow[]> {
    await assertTable(knex);
    const rows = (await knex('fw_beranda_shortcut')
        .where({ active: 1 })
        .orderBy('sort_order')
        .orderBy('shortcut_id')
        .select('*')) as Record<string, unknown>[];
    return rows
        .map(mapRow)
        .filter((r) => {
            if (r.shortcut_jenis === 'link') return true;
            if (!r.module_id) return false;
            if (allowedModuleIds == null) return true;
            return allowedModuleIds.has(r.module_id);
        });
}

/** Tambah shortcut. */
export async function insertBerandaShortcut(
    knex: Knex,
    userId: string,
    params: Record<string, unknown>,
): Promise<BerandaShortcutRow> {
    await assertTable(knex);
    const p = parseShortcutPayload(params, false);
    const [row] = (await knex('fw_beranda_shortcut')
        .insert({
            shortcut_jenis: p.shortcut_jenis,
            shortcut_name: p.shortcut_name,
            shortcut_icon: p.shortcut_icon,
            shortcut_color: p.shortcut_color,
            shortcut_data: p.shortcut_data,
            module_id: p.module_id,
            sort_order: p.sort_order,
            active: p.active,
            created_by: userId,
            updated_by: userId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        })
        .returning('*')) as Record<string, unknown>[];
    return mapRow(row);
}

/** Ubah shortcut. */
export async function updateBerandaShortcut(
    knex: Knex,
    userId: string,
    params: Record<string, unknown>,
): Promise<BerandaShortcutRow> {
    await assertTable(knex);
    const p = parseShortcutPayload(params, true);
    const updated = await knex('fw_beranda_shortcut')
        .where({ shortcut_id: p.shortcut_id })
        .update({
            shortcut_jenis: p.shortcut_jenis,
            shortcut_name: p.shortcut_name,
            shortcut_icon: p.shortcut_icon,
            shortcut_color: p.shortcut_color,
            shortcut_data: p.shortcut_data,
            module_id: p.module_id,
            sort_order: p.sort_order,
            active: p.active,
            updated_by: userId,
            updated_at: knex.fn.now(),
        });
    if (!updated) {
        throw errValidate('Shortcut tidak ditemukan.');
    }
    const row = (await knex('fw_beranda_shortcut').where({ shortcut_id: p.shortcut_id }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!row) {
        throw errValidate('Shortcut tidak ditemukan.');
    }
    return mapRow(row);
}

/** Hapus shortcut. */
export async function deleteBerandaShortcut(knex: Knex, params: Record<string, unknown>): Promise<void> {
    await assertTable(knex);
    const id = Number(params.shortcut_id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
        throw errValidate('Shortcut yang dipilih tidak valid.');
    }
    const n = await knex('fw_beranda_shortcut').where({ shortcut_id: id }).del();
    if (!n) {
        throw errValidate('Shortcut tidak ditemukan.');
    }
}
