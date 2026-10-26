import type { Knex } from 'knex';
import {
    FW_APPEARANCE_FIELDS,
    FW_STARTUP_MODULE_META,
    FW_UI_APPEARANCE_GROUP_KODE,
    normalizeAppearanceFontFamily,
    type FwAppearanceFieldRow,
} from './fwAppearanceConfig.js';
import {
    FW_FONT_CUSTOM_LIST_META,
    serializeCustomGoogleFontList,
} from './fwGoogleFontFamily.js';
import {
    FW_HEADER_TABS_KEEP_ALIVE_META,
    FW_HEADER_TABS_VISIBLE_META,
} from './fwHeaderTabsAppearance.js';

export type { FwAppearanceFieldRow };
export {
    FW_APPEARANCE_FIELDS,
    FW_FONT_FAMILY_DEFAULT,
    FW_FONT_FAMILY_OPTIONS,
    FW_SIDEBAR_ICON_SHAPE_META_KEY,
    FW_SIDEBAR_ICON_SHAPE_OPTIONS,
    appearanceValuesToCssVars,
    buildAppearanceBootPayload,
    listAppearanceConfigRows,
    loadAppearanceBootPayload,
    loadAppearanceCssVars,
    loadAppearanceValuesByKey,
    normalizeAppearanceFontFamily,
    normalizeSidebarIconShape,
} from './fwAppearanceConfig.js';
export {
    FW_FONT_CUSTOM_LIST_META,
    parseCustomGoogleFontList,
    serializeCustomGoogleFontList,
} from './fwGoogleFontFamily.js';

/**
 * Pastikan baris fw_meta untuk field tampilan ada (idempoten).
 */
export async function ensureUiAppearanceMetaRows(knex: Knex, userId: string): Promise<void> {
    const hasTable = await knex.schema.hasTable('fw_meta');
    if (!hasTable) {
        return;
    }

    const groupExists = await knex('fw_meta').where({ meta_key: 'ui-appearance-group' }).first();
    if (!groupExists) {
        await knex('fw_meta').insert({
            meta_key: 'ui-appearance-group',
            meta_desc: 'Konfigurasi Tampilan',
            meta_type: 'group',
            meta_value: null,
            aktif: 1,
            flag: 5,
            is_item: 0,
            kode: FW_UI_APPEARANCE_GROUP_KODE,
            kode_parent: null,
            tipe: 2,
            user_input: userId,
            tgl_input: knex.fn.now(),
            user_update: userId,
            tgl_update: knex.fn.now(),
        });
    }

    let seq = 901;
    for (const field of FW_APPEARANCE_FIELDS) {
        const existing = await knex('fw_meta').where({ meta_key: field.meta_key }).first();
        if (existing) {
            seq += 1;
            continue;
        }

        await knex('fw_meta').insert({
            meta_key: field.meta_key,
            meta_desc: field.label,
            meta_type: field.input === 'font' ? 'font' : field.input === 'color' ? 'color' : field.input,
            meta_value: field.default_value,
            aktif: 1,
            flag: 5,
            is_item: 1,
            kode: String(seq),
            kode_parent: FW_UI_APPEARANCE_GROUP_KODE,
            tipe: 2,
            user_input: userId,
            tgl_input: knex.fn.now(),
            user_update: userId,
            tgl_update: knex.fn.now(),
        });
        seq += 1;
    }
}

/**
 * Simpan batch nilai konfigurasi tampilan.
 */
export async function saveAppearanceConfig(
    knex: Knex,
    userId: string,
    items: { meta_key: string; value: string }[],
): Promise<import('./fwAppearanceConfig.js').FwAppearanceBootPayload> {
    const hasTable = await knex.schema.hasTable('fw_meta');
    if (!hasTable) {
        throw new Error(
            'Tabel fw_meta belum ada. Jalankan skrip pembuatan fw_meta di docs/database/script/.',
        );
    }

    await ensureUiAppearanceMetaRows(knex, userId);

    const allowed = new Set(FW_APPEARANCE_FIELDS.map((f) => f.meta_key));

    /** Strip tab disembunyikan → paksa state-tab nonaktif sebelum tulis DB. */
    const stripItem = items.find((i) => String(i.meta_key ?? '').trim() === FW_HEADER_TABS_VISIBLE_META);
    const stripHidden = stripItem != null && String(stripItem.value ?? '').trim() === '0';

    for (const item of items) {
        const key = String(item.meta_key ?? '').trim();
        if (!allowed.has(key)) {
            continue;
        }
        const value = String(item.value ?? '').trim();
        const field = FW_APPEARANCE_FIELDS.find((f) => f.meta_key === key);
        /** Font family: hanya stack whitelist / kustom aman (cegah CSS arbitrary). */
        let metaValue =
            key === FW_STARTUP_MODULE_META
                ? value
                : value !== ''
                  ? value
                  : (field?.default_value ?? '');
        if (key === 'ui-font-family') {
            metaValue = normalizeAppearanceFontFamily(metaValue);
        }
        if (key === FW_FONT_CUSTOM_LIST_META) {
            metaValue = serializeCustomGoogleFontList(metaValue || '[]');
        }
        if (key === FW_HEADER_TABS_KEEP_ALIVE_META && stripHidden) {
            metaValue = '0';
        }

        const updated = await knex('fw_meta')
            .where({ meta_key: key })
            .update({
                meta_value: metaValue,
                user_update: userId,
                tgl_update: knex.fn.now(),
            });

        if (!updated) {
            await knex('fw_meta').insert({
                meta_key: key,
                meta_desc: field?.label ?? key,
                meta_type: field?.input === 'font' ? 'font' : field?.input ?? 'text',
                meta_value: metaValue,
                aktif: 1,
                flag: 5,
                is_item: 1,
                kode_parent: FW_UI_APPEARANCE_GROUP_KODE,
                tipe: 2,
                user_input: userId,
                tgl_input: knex.fn.now(),
                user_update: userId,
                tgl_update: knex.fn.now(),
            });
        }
    }

    const { loadAppearanceBootPayload } = await import('./fwAppearanceConfig.js');
    return await loadAppearanceBootPayload(knex);
}
