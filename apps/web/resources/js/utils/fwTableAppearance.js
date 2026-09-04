/** Default & normalisasi style tabel (selaras apps/mod/_shared/fwTableAppearance.ts). */

export const FW_TABLE_VERTICAL_BORDER_META = 'ui-table-vertical-border';
export const FW_TABLE_SORT_ENABLED_META = 'ui-table-sort-enabled';
export const FW_TABLE_HEADER_BG_META = 'ui-table-header-bg';
export const FW_TABLE_HEADER_BG_DARK_META = 'ui-table-header-bg-dark';
export const FW_TABLE_STRIPED_META = 'ui-table-striped';
export const FW_TABLE_ROW_HOVER_META = 'ui-table-row-hover';
export const FW_TABLE_FONT_SIZE_META = 'ui-table-font-size';
export const FW_TABLE_PAGINATOR_VARIANT_META = 'ui-table-paginator-variant';
export const FW_TABLE_PAGE_SIZE_DEFAULT_META = 'ui-table-page-size-default';
export const FW_TABLE_CELL_HEIGHT_META = 'ui-table-cell-height';

export const FW_TABLE_STYLE_DEFAULTS = {
    verticalBorder: false,
    sortEnabled: false,
    headerBg: '#f1f5f9',
    headerBgDark: null,
    striped: true,
    rowHover: true,
    fontSize: null,
    paginatorVariant: 'full',
    pageSizeDefault: 25,
    rowHeight: '2.5rem',
};

export const FW_TABLE_CELL_HEIGHT_CSS = {
    compact: '2rem',
    normal: '2.5rem',
    comfortable: '3rem',
};

/** Definisi field tab Tabel (fallback UI bila API belum mengembalikan baris field). */
export const FW_TABLE_FIELD_DEFS = [
    {
        meta_key: FW_TABLE_VERTICAL_BORDER_META,
        label: 'Garis Tabel',
        hint: 'Horizontal saja (modern) atau grid penuh dengan garis vertikal antarkolom',
        input: 'select',
        select_options: [
            { label: 'Hanya garis horizontal', value: '0' },
            { label: 'Grid (garis vertikal + horizontal)', value: '1' },
        ],
        default_value: '0',
    },
    {
        meta_key: FW_TABLE_SORT_ENABLED_META,
        label: 'Sorting Kolom',
        hint: 'Global: aktifkan fitur sort. Per kolom: atribut sortable pada Column / AppColumn',
        input: 'select',
        select_options: [
            { label: 'Nonaktif (kolom tidak bisa diurutkan)', value: '0' },
            { label: 'Aktif (kolom dengan sortable bisa diurutkan)', value: '1' },
        ],
        default_value: '0',
    },
    {
        meta_key: FW_TABLE_HEADER_BG_META,
        label: 'Warna Latar Header Tabel',
        hint: 'Baris judul kolom di AppTable (mode terang)',
        input: 'color',
        default_value: '#f1f5f9',
    },
    {
        meta_key: FW_TABLE_HEADER_BG_DARK_META,
        label: 'Warna Header Tabel (Gelap)',
        hint: 'Kosong = mengikuti latar permukaan gelap aplikasi',
        input: 'color',
        default_value: '',
    },
    {
        meta_key: FW_TABLE_STRIPED_META,
        label: 'Zebra Baris Tabel',
        hint: 'Selang-seling warna latar baris di AppTable',
        input: 'select',
        select_options: [
            { label: 'Aktif (zebra)', value: '1' },
            { label: 'Nonaktif', value: '0' },
        ],
        default_value: '1',
    },
    {
        meta_key: FW_TABLE_ROW_HOVER_META,
        label: 'Hover Baris Tabel',
        hint: 'Sorot baris saat kursor di atasnya',
        input: 'select',
        select_options: [
            { label: 'Aktif', value: '1' },
            { label: 'Nonaktif', value: '0' },
        ],
        default_value: '1',
    },
    {
        meta_key: FW_TABLE_FONT_SIZE_META,
        label: 'Ukuran Font Tabel',
        hint: 'Kosong = mengikuti ukuran font body aplikasi',
        input: 'select',
        select_options: [
            { label: 'Ikuti ukuran body', value: '' },
            { label: '11px', value: '11px' },
            { label: '12px', value: '12px' },
            { label: '13px', value: '13px' },
            { label: '14px', value: '14px' },
        ],
        default_value: '',
    },
    {
        meta_key: FW_TABLE_PAGINATOR_VARIANT_META,
        label: 'Variasi Paginasi',
        hint: 'Gaya default AppPaginatorBar di modul',
        input: 'select',
        select_options: [
            { label: 'Lengkap (dropdown, ringkasan, nomor halaman)', value: 'full' },
            { label: 'Ringkas (satu baris, tipografi lebih kecil)', value: 'compact' },
            { label: 'Minimal (navigasi halaman + baris per halaman)', value: 'minimal' },
        ],
        default_value: 'full',
    },
    {
        meta_key: FW_TABLE_PAGE_SIZE_DEFAULT_META,
        label: 'Default Baris per Halaman',
        hint: 'Nilai awal untuk modul yang memakai useFwTablePagination',
        input: 'select',
        select_options: [
            { label: '10', value: '10' },
            { label: '20', value: '20' },
            { label: '25', value: '25' },
            { label: '50', value: '50' },
            { label: '100', value: '100' },
        ],
        default_value: '25',
    },
    {
        meta_key: FW_TABLE_CELL_HEIGHT_META,
        label: 'Tinggi Sel',
        hint: 'Tinggi baris isi tabel (AppTable)',
        input: 'select',
        select_options: [
            { label: 'Ringkas', value: 'compact' },
            { label: 'Normal', value: 'normal' },
            { label: 'Luas', value: 'comfortable' },
        ],
        default_value: 'normal',
    },
];

function resolveRowHeight(raw) {
    const s = String(raw ?? 'normal').trim();
    if (FW_TABLE_CELL_HEIGHT_CSS[s]) {
        return FW_TABLE_CELL_HEIGHT_CSS[s];
    }
    if (/^\d+(\.\d+)?(px|rem|em)$/.test(s)) {
        return s;
    }
    return FW_TABLE_CELL_HEIGHT_CSS.normal;
}

function resolvePageSizeDefault(raw) {
    const n = Number.parseInt(String(raw ?? '25'), 10);
    if (!Number.isFinite(n) || n < 1) {
        return 25;
    }
    return Math.min(n, 1000);
}

function resolvePaginatorVariant(raw) {
    const s = String(raw ?? 'full').trim().toLowerCase();
    if (s === 'compact' || s === 'minimal') {
        return s;
    }
    return 'full';
}

/**
 * @param {Partial<typeof FW_TABLE_STYLE_DEFAULTS>|null|undefined} raw
 */
export function normalizeTableStyle(raw) {
    if (!raw || typeof raw !== 'object') {
        return { ...FW_TABLE_STYLE_DEFAULTS };
    }
    const fontSize =
        raw.fontSize != null && String(raw.fontSize).trim() !== '' ? String(raw.fontSize).trim() : null;
    const headerBgDark =
        raw.headerBgDark != null && String(raw.headerBgDark).trim() !== ''
            ? String(raw.headerBgDark).trim()
            : null;
    return {
        verticalBorder: raw.verticalBorder === true || raw.verticalBorder === '1',
        sortEnabled: raw.sortEnabled === true || raw.sortEnabled === '1',
        headerBg:
            raw.headerBg != null && String(raw.headerBg).trim() !== ''
                ? String(raw.headerBg).trim()
                : FW_TABLE_STYLE_DEFAULTS.headerBg,
        headerBgDark,
        striped: raw.striped !== false && raw.striped !== '0',
        rowHover: raw.rowHover !== false && raw.rowHover !== '0',
        fontSize,
        paginatorVariant: resolvePaginatorVariant(raw.paginatorVariant),
        pageSizeDefault: resolvePageSizeDefault(raw.pageSizeDefault),
        rowHeight: raw.rowHeight != null ? String(raw.rowHeight).trim() : FW_TABLE_STYLE_DEFAULTS.rowHeight,
    };
}

/**
 * @param {Record<string, unknown>|null|undefined} config
 */
export function tableStyleFromAuthConfig(config) {
    const style = normalizeTableStyle(config?.ui_table_style);
    const css = config?.ui_css_vars ?? config?.css_vars ?? {};
    const headerFromVar = css['--fw-table-header-bg'];
    if (headerFromVar != null && String(headerFromVar).trim() !== '') {
        style.headerBg = String(headerFromVar).trim();
    }
    const headerDarkFromVar = css['--fw-table-header-bg-dark'];
    if (headerDarkFromVar != null && String(headerDarkFromVar).trim() !== '') {
        style.headerBgDark = String(headerDarkFromVar).trim();
    }
    const rowFromVar = css['--fw-table-row-height'];
    if (rowFromVar != null && String(rowFromVar).trim() !== '') {
        style.rowHeight = String(rowFromVar).trim();
    }
    const fontFromVar = css['--fw-table-font-size'];
    if (fontFromVar != null && String(fontFromVar).trim() !== '') {
        style.fontSize = String(fontFromVar).trim();
    }
    return style;
}

/**
 * @param {Record<string, string>} formValues
 */
export function tableStyleFromFormValues(formValues) {
    const v = formValues ?? {};
    const fontTrim = String(v[FW_TABLE_FONT_SIZE_META] ?? '').trim();
    const headerDarkTrim = String(v[FW_TABLE_HEADER_BG_DARK_META] ?? '').trim();
    return {
        verticalBorder: String(v[FW_TABLE_VERTICAL_BORDER_META] ?? '0').trim() === '1',
        sortEnabled: String(v[FW_TABLE_SORT_ENABLED_META] ?? '0').trim() === '1',
        headerBg:
            String(v[FW_TABLE_HEADER_BG_META] ?? FW_TABLE_STYLE_DEFAULTS.headerBg).trim() ||
            FW_TABLE_STYLE_DEFAULTS.headerBg,
        headerBgDark: headerDarkTrim === '' ? null : headerDarkTrim,
        striped: String(v[FW_TABLE_STRIPED_META] ?? '1').trim() !== '0',
        rowHover: String(v[FW_TABLE_ROW_HOVER_META] ?? '1').trim() !== '0',
        fontSize: fontTrim === '' ? null : fontTrim,
        paginatorVariant: resolvePaginatorVariant(v[FW_TABLE_PAGINATOR_VARIANT_META]),
        pageSizeDefault: resolvePageSizeDefault(v[FW_TABLE_PAGE_SIZE_DEFAULT_META]),
        rowHeight: resolveRowHeight(v[FW_TABLE_CELL_HEIGHT_META]),
    };
}

/**
 * @param {ReturnType<typeof normalizeTableStyle>} style
 */
export function tableStyleToCssVars(style) {
    const s = normalizeTableStyle(style);
    const out = {
        '--fw-table-header-bg': s.headerBg,
        '--fw-table-row-height': s.rowHeight,
    };
    if (s.headerBgDark) {
        out['--fw-table-header-bg-dark'] = s.headerBgDark;
    }
    if (s.fontSize) {
        out['--fw-table-font-size'] = s.fontSize;
    }
    return out;
}

export const FW_TABLE_ROWS_PER_PAGE_OPTIONS = [10, 20, 25, 50, 100, 250, 500];
