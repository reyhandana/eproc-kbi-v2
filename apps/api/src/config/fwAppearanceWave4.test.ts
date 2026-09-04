import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildAppearanceBootPayload,
    FW_APPEARANCE_FIELDS,
    FW_DEFAULT_MENU_LAYOUT_META,
    FW_DEFAULT_THEME_MODE_META,
    FW_FAVICON_META_KEY,
    FW_LOGIN_BG_META_KEY,
    FW_RADIUS_META,
} from '../../../mod/_shared/fwAppearanceConfig.js';
import {
    FW_APPEARANCE_EXPORT_SCHEMA,
    FW_APPEARANCE_EXPORT_VERSION,
    parseAppearanceImportPayload,
} from '../../../mod/_shared/fwAppearanceExportImport.js';
import {
    FW_TABLE_HEADER_BG_DARK_META,
    FW_TABLE_ROW_HOVER_META,
    FW_TABLE_STRIPED_META,
    tableStyleFromMetaValues,
    tableStyleToCssVars,
} from '../../../mod/_shared/fwTableAppearance.js';

describe('fwAppearance gelombang 4 (export/import + boot)', () => {
    it('FW_APPEARANCE_FIELDS memuat meta gelombang 1–3', () => {
        const keys = new Set(FW_APPEARANCE_FIELDS.map((f) => f.meta_key));
        for (const key of [
            FW_RADIUS_META,
            FW_DEFAULT_THEME_MODE_META,
            FW_DEFAULT_MENU_LAYOUT_META,
            FW_TABLE_HEADER_BG_DARK_META,
            FW_TABLE_STRIPED_META,
            FW_TABLE_ROW_HOVER_META,
        ]) {
            assert.ok(keys.has(key), `missing field ${key}`);
        }
    });

    it('boot payload menyertakan ui_defaults, table striped/hover, dan css header dark', () => {
        const boot = buildAppearanceBootPayload({
            [FW_DEFAULT_THEME_MODE_META]: 'dark',
            [FW_DEFAULT_MENU_LAYOUT_META]: 'horizontal',
            [FW_TABLE_STRIPED_META]: '0',
            [FW_TABLE_ROW_HOVER_META]: '0',
            [FW_TABLE_HEADER_BG_DARK_META]: '#1e293b',
            [FW_RADIUS_META]: '14px',
            [FW_FAVICON_META_KEY]: 'photo/favicon.png',
            [FW_LOGIN_BG_META_KEY]: 'photo/login-bg.jpg',
        });

        assert.deepEqual(boot.ui_defaults, { theme_mode: 'dark', menu_layout: 'horizontal' });
        assert.equal(boot.ui_table_style.striped, false);
        assert.equal(boot.ui_table_style.rowHover, false);
        assert.equal(boot.ui_table_style.headerBgDark, '#1e293b');
        assert.equal(boot.css_vars['--fw-table-header-bg-dark'], '#1e293b');
        assert.equal(boot.css_vars['--fw-radius'], '14px');
        assert.equal(boot.ui_branding.favicon, 'photo/favicon.png');
        assert.equal(boot.ui_branding.login_bg, 'photo/login-bg.jpg');
    });

    it('tableStyleToCssVars tidak menulis header dark kosong', () => {
        const style = tableStyleFromMetaValues({});
        const vars = tableStyleToCssVars(style);
        assert.equal(style.pageSizeDefault, 25);
        assert.equal(style.striped, true);
        assert.equal(style.rowHover, true);
        assert.equal(vars['--fw-table-header-bg-dark'], undefined);
    });

    it('parseAppearanceImportPayload menerima branding favicon/login_bg + meta baru', () => {
        const doc = parseAppearanceImportPayload({
            schema: FW_APPEARANCE_EXPORT_SCHEMA,
            version: FW_APPEARANCE_EXPORT_VERSION,
            exported_at: '2026-07-26T00:00:00.000Z',
            values: {
                [FW_DEFAULT_THEME_MODE_META]: 'system',
                [FW_TABLE_STRIPED_META]: '0',
                [FW_RADIUS_META]: '6px',
                'unknown-key-ignored': 'x',
            },
            branding: {
                logo_app: 'photo/logo-app.png',
                logo_app_short: 'photo/logo-app-short.png',
                logo_login: 'photo/logo-login.png',
                favicon: 'photo/favicon.webp',
                login_bg: 'photo/login-bg.jpg',
            },
        });

        assert.equal(doc.values[FW_DEFAULT_THEME_MODE_META], 'system');
        assert.equal(doc.values[FW_TABLE_STRIPED_META], '0');
        assert.equal(doc.values[FW_RADIUS_META], '6px');
        assert.equal(doc.values['unknown-key-ignored'], undefined);
        assert.equal(doc.branding.logo_app_short, 'photo/logo-app-short.png');
        assert.equal(doc.branding.favicon, 'photo/favicon.webp');
        assert.equal(doc.branding.login_bg, 'photo/login-bg.jpg');
    });

    it('parseAppearanceImportPayload menolak path branding traversal', () => {
        assert.throws(
            () =>
                parseAppearanceImportPayload({
                    schema: FW_APPEARANCE_EXPORT_SCHEMA,
                    version: FW_APPEARANCE_EXPORT_VERSION,
                    values: {},
                    branding: { favicon: '../etc/passwd' },
                }),
            /Path logo tidak valid/,
        );
    });
});
