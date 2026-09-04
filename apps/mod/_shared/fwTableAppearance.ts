/** meta_key: border vertikal kolom (grid penuh). */
export const FW_TABLE_VERTICAL_BORDER_META = 'ui-table-vertical-border';

/** meta_key: izinkan sorting kolom (per kolom lewat atribut sortable). */
export const FW_TABLE_SORT_ENABLED_META = 'ui-table-sort-enabled';

/** meta_key: warna latar header tabel (mode terang). */
export const FW_TABLE_HEADER_BG_META = 'ui-table-header-bg';

/** meta_key: warna latar header tabel mode gelap (kosong = --fw-bg2). */
export const FW_TABLE_HEADER_BG_DARK_META = 'ui-table-header-bg-dark';

/** meta_key: zebra / striped rows. */
export const FW_TABLE_STRIPED_META = 'ui-table-striped';

/** meta_key: highlight hover baris. */
export const FW_TABLE_ROW_HOVER_META = 'ui-table-row-hover';

/** Ukuran font isi tabel — kosong = ikuti body. */
export const FW_TABLE_FONT_SIZE_META = 'ui-table-font-size';

/** Variasi tampilan bilah paginator (AppPaginatorBar). */
export const FW_TABLE_PAGINATOR_VARIANT_META = 'ui-table-paginator-variant';

/** Default jumlah baris per halaman untuk modul yang memakai composable global. */
export const FW_TABLE_PAGE_SIZE_DEFAULT_META = 'ui-table-page-size-default';

/** Tinggi sel — preset atau nilai CSS (mis. 2.75rem). */
export const FW_TABLE_CELL_HEIGHT_META = 'ui-table-cell-height';

export const FW_TABLE_VERTICAL_BORDER_OPTIONS = [
    { label: 'Hanya garis horizontal', value: '0' },
    { label: 'Grid (garis vertikal + horizontal)', value: '1' },
];

export const FW_TABLE_SORT_ENABLED_OPTIONS = [
    { label: 'Nonaktif (kolom tidak bisa diurutkan)', value: '0' },
    { label: 'Aktif (kolom dengan sortable bisa diurutkan)', value: '1' },
];

export const FW_TABLE_STRIPED_OPTIONS = [
    { label: 'Aktif (zebra)', value: '1' },
    { label: 'Nonaktif', value: '0' },
];

export const FW_TABLE_ROW_HOVER_OPTIONS = [
    { label: 'Aktif', value: '1' },
    { label: 'Nonaktif', value: '0' },
];

export const FW_TABLE_FONT_SIZE_OPTIONS = [
    { label: 'Ikuti ukuran body', value: '' },
    { label: '11px', value: '11px' },
    { label: '12px', value: '12px' },
    { label: '13px', value: '13px' },
    { label: '14px', value: '14px' },
];

export const FW_TABLE_PAGINATOR_VARIANT_OPTIONS = [
    { label: 'Lengkap (dropdown, ringkasan, nomor halaman)', value: 'full' },
    { label: 'Ringkas (satu baris, tipografi lebih kecil)', value: 'compact' },
    { label: 'Minimal (navigasi halaman + baris per halaman)', value: 'minimal' },
];

export const FW_TABLE_PAGE_SIZE_DEFAULT_OPTIONS = [
    { label: '10', value: '10' },
    { label: '20', value: '20' },
    { label: '25', value: '25' },
    { label: '50', value: '50' },
    { label: '100', value: '100' },
];

export const FW_TABLE_CELL_HEIGHT_OPTIONS = [
    { label: 'Ringkas', value: 'compact' },
    { label: 'Normal', value: 'normal' },
    { label: 'Luas', value: 'comfortable' },
];

/** Nilai CSS untuk preset tinggi sel. */
export const FW_TABLE_CELL_HEIGHT_CSS: Record<string, string> = {
    compact: '2rem',
    normal: '2.5rem',
    comfortable: '3rem',
};

export const FW_TABLE_STYLE_DEFAULTS: Record<string, string> = {
    [FW_TABLE_VERTICAL_BORDER_META]: '0',
    [FW_TABLE_SORT_ENABLED_META]: '0',
    [FW_TABLE_HEADER_BG_META]: '#f1f5f9',
    [FW_TABLE_HEADER_BG_DARK_META]: '',
    [FW_TABLE_STRIPED_META]: '1',
    [FW_TABLE_ROW_HOVER_META]: '1',
    [FW_TABLE_FONT_SIZE_META]: '',
    [FW_TABLE_PAGINATOR_VARIANT_META]: 'full',
    [FW_TABLE_PAGE_SIZE_DEFAULT_META]: '25',
    [FW_TABLE_CELL_HEIGHT_META]: 'normal',
};

export type FwTablePaginatorVariant = 'full' | 'compact' | 'minimal';

export type FwTableStyleConfig = {
    verticalBorder: boolean;
    sortEnabled: boolean;
    headerBg: string;
    /** Kosong/null = pakai --fw-bg2 di mode gelap */
    headerBgDark: string | null;
    striped: boolean;
    rowHover: boolean;
    /** null = ikuti font body */
    fontSize: string | null;
    paginatorVariant: FwTablePaginatorVariant;
    pageSizeDefault: number;
    /** Tinggi baris (CSS length) */
    rowHeight: string;
};

function resolveRowHeight(raw: string | null | undefined): string {
    const s = String(raw ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_CELL_HEIGHT_META]).trim();
    if (FW_TABLE_CELL_HEIGHT_CSS[s]) {
        return FW_TABLE_CELL_HEIGHT_CSS[s];
    }
    if (/^\d+(\.\d+)?(px|rem|em)$/.test(s)) {
        return s;
    }
    return FW_TABLE_CELL_HEIGHT_CSS.normal;
}

function resolvePageSizeDefault(raw: string | null | undefined): number {
    const n = Number.parseInt(String(raw ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_PAGE_SIZE_DEFAULT_META]), 10);
    if (!Number.isFinite(n) || n < 1) {
        return 25;
    }
    return Math.min(n, 1000);
}

function resolvePaginatorVariant(raw: string | null | undefined): FwTablePaginatorVariant {
    const s = String(raw ?? 'full').trim().toLowerCase();
    if (s === 'compact' || s === 'minimal') {
        return s;
    }
    return 'full';
}

/** Normalisasi nilai meta → konfigurasi tabel. */
export function tableStyleFromMetaValues(
    valuesByKey: Record<string, string | null | undefined>,
): FwTableStyleConfig {
    const verticalRaw =
        valuesByKey[FW_TABLE_VERTICAL_BORDER_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_VERTICAL_BORDER_META];
    const sortRaw =
        valuesByKey[FW_TABLE_SORT_ENABLED_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_SORT_ENABLED_META];
    const headerRaw =
        valuesByKey[FW_TABLE_HEADER_BG_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_HEADER_BG_META];
    const headerDarkRaw = String(
        valuesByKey[FW_TABLE_HEADER_BG_DARK_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_HEADER_BG_DARK_META],
    ).trim();
    const stripedRaw =
        valuesByKey[FW_TABLE_STRIPED_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_STRIPED_META];
    const hoverRaw =
        valuesByKey[FW_TABLE_ROW_HOVER_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_ROW_HOVER_META];
    const fontRaw = valuesByKey[FW_TABLE_FONT_SIZE_META] ?? FW_TABLE_STYLE_DEFAULTS[FW_TABLE_FONT_SIZE_META];

    const fontTrim = String(fontRaw ?? '').trim();

    return {
        verticalBorder: String(verticalRaw).trim() === '1',
        sortEnabled: String(sortRaw).trim() === '1',
        headerBg: String(headerRaw ?? '').trim() || FW_TABLE_STYLE_DEFAULTS[FW_TABLE_HEADER_BG_META],
        headerBgDark: headerDarkRaw === '' ? null : headerDarkRaw,
        striped: String(stripedRaw).trim() !== '0',
        rowHover: String(hoverRaw).trim() !== '0',
        fontSize: fontTrim === '' ? null : fontTrim,
        paginatorVariant: resolvePaginatorVariant(valuesByKey[FW_TABLE_PAGINATOR_VARIANT_META]),
        pageSizeDefault: resolvePageSizeDefault(valuesByKey[FW_TABLE_PAGE_SIZE_DEFAULT_META]),
        rowHeight: resolveRowHeight(valuesByKey[FW_TABLE_CELL_HEIGHT_META]),
    };
}

/** CSS variables untuk AppTable / paginator. */
export function tableStyleToCssVars(config: FwTableStyleConfig): Record<string, string> {
    const out: Record<string, string> = {
        '--fw-table-header-bg': config.headerBg,
        '--fw-table-row-height': config.rowHeight,
    };
    if (config.headerBgDark) {
        out['--fw-table-header-bg-dark'] = config.headerBgDark;
    }
    if (config.fontSize) {
        out['--fw-table-font-size'] = config.fontSize;
    }
    return out;
}

/** Opsi dropdown baris per halaman (standar produk). */
export const FW_TABLE_ROWS_PER_PAGE_OPTIONS = [10, 20, 25, 50, 100, 250, 500];
