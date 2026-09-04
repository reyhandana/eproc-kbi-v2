<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { ref, computed, nextTick, onMounted, watch } from 'vue';
import Tabs from 'primevue/tabs';
import TabList from 'primevue/tablist';
import Tab from 'primevue/tab';
import TabPanels from 'primevue/tabpanels';
import TabPanel from 'primevue/tabpanel';
import ToggleSwitch from 'primevue/toggleswitch';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useAuthStore } from '@/stores/auth';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { applyFwAppearanceConfig } from '@/composables/useFwAppearance';
import { ensureFwGoogleFontForFamily } from '@/utils/fwGoogleFontLoader';
import {
    buildCustomGoogleFontStack,
    customGoogleFontSelectOption,
    FW_FONT_CUSTOM_LIST_META,
    isSafeGoogleFontFamilyName,
    parseCustomGoogleFontList,
    parseGoogleFontNameFromStack,
    pushCustomGoogleFontList,
    serializeCustomGoogleFontList,
} from '~modules/_shared/fwGoogleFontFamily.ts';
import { themeFromFormValues } from '@/utils/fwTwAppearance';
import { twTokenToHex } from '@/utils/fwThemeResolve';
import { buildHeaderAppearanceCssVars, resolveHeaderBackground } from '@/utils/fwHeaderAppearance.js';
import {
    buildSidebarAppearanceCssVars,
    FW_SIDEBAR_COLOR_DEFAULTS,
    resolveSidebarBackground,
} from '@/utils/fwSidebarAppearance.js';
import {
    FW_HEADER_NEW_TAB_POSITION_META,
    FW_HEADER_TAB_FIELD_DEFS,
    FW_HEADER_TABS_KEEP_ALIVE_META,
    FW_HEADER_TABS_VISIBLE_META,
    headerTabsPrefsFromMetaValues,
} from '@/utils/fwHeaderTabsAppearance';
import {
    FW_TABLE_CELL_HEIGHT_META,
    FW_TABLE_FIELD_DEFS,
    FW_TABLE_FONT_SIZE_META,
    FW_TABLE_HEADER_BG_DARK_META,
    FW_TABLE_HEADER_BG_META,
    FW_TABLE_PAGE_SIZE_DEFAULT_META,
    FW_TABLE_PAGINATOR_VARIANT_META,
    FW_TABLE_ROW_HOVER_META,
    FW_TABLE_SORT_ENABLED_META,
    FW_TABLE_STRIPED_META,
    FW_TABLE_VERTICAL_BORDER_META,
    tableStyleFromFormValues,
    tableStyleToCssVars,
} from '@/utils/fwTableAppearance';
import {
    FORM_GLOBAL_META_KEYS,
    FORM_META_KEYS,
    FORM_STATE_META_KEYS,
    FW_FORM_BUTTON_SIZE_TOKENS,
    FW_FORM_FIELD_DEFS,
    FW_FORM_INPUT_SIZE_TOKENS,
    FW_FORM_RADIUS_CSS,
    FW_FORM_STATE_HINTS,
    FW_FORM_STATE_LABELS,
    FW_FORM_STATES,
    formStyleFromFormValues,
    formStyleToCssVars,
} from '@/utils/fwFormAppearance';
import {
    FW_ACCENT_CATALOG_DEFAULTS,
    FW_ACCENT_CATALOG_META,
    FW_SOFT_ACCENT_LABELS,
    FW_SOFT_ACCENT_ROLES,
    FW_SOFT_OPACITY_DEFAULTS,
    accentCatalogToCssVars,
    parseAccentCatalog,
    resolveSoftCssValue,
    serializeAccentCatalog,
    softAccentToCssVars,
    softMetaKey,
    softValuesFromMeta,
} from '@/utils/fwAccentAppearance';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import CfgTwTokenField from './CfgTwTokenField.vue';
import CfgColorField from './CfgColorField.vue';
import CfgOptionalColorField from './CfgOptionalColorField.vue';
import CfgAccentCatalogEditor from './CfgAccentCatalogEditor.vue';
import CfgBrandLogoField from './CfgBrandLogoField.vue';
import CfgEnvSecretGenerator from './CfgEnvSecretGenerator.vue';
import { FW_APPEARANCE_PRESETS_FALLBACK } from '@/utils/fwAppearancePresets';
import { applyDocumentBranding, normalizeBranding } from '@/utils/fwBranding';
import './konfigurasi-tampilan.css';

// ── 2. COMPOSABLES ─────────────────────────────────────
const { module } = useApi();
const { can } = useRbac('konfigurasi-tampilan');
const auth = useAuthStore();
const swal = useSwal();
const toast = useToast();

/** Boleh export JSON (RBAC seed: export_config). */
const canExportAppearance = computed(
    () => can('export_config') || can('data_export'),
);
/** Boleh import JSON (RBAC seed: import_config). */
const canImportAppearance = computed(
    () => can('import_config') || can('data_import'),
);

/** Tab aktif panel kiri. */
const activeTab = ref('tema');

/**
 * Grup utama: Tema, Branding, Layout, Komponen, plus utilitas Environment (generate kunci rahasia).
 */
const CONFIG_TABS = [
    { value: 'tema', label: 'Tema', icon: 'pi pi-palette' },
    { value: 'branding', label: 'Branding', icon: 'pi pi-image' },
    { value: 'layout', label: 'Layout', icon: 'pi pi-objects-column' },
    { value: 'komponen', label: 'Komponen', icon: 'pi pi-sliders-h' },
    { value: 'environment', label: 'Environment', icon: 'pi pi-key' },
];

/** Tab Environment: utilitas secret, tanpa pratinjau tampilan. */
const isEnvTab = computed(() => activeTab.value === 'environment');

const TABLE_META_KEYS = [
    FW_TABLE_VERTICAL_BORDER_META,
    FW_TABLE_SORT_ENABLED_META,
    FW_TABLE_STRIPED_META,
    FW_TABLE_ROW_HOVER_META,
    FW_TABLE_FONT_SIZE_META,
    FW_TABLE_PAGINATOR_VARIANT_META,
    FW_TABLE_PAGE_SIZE_DEFAULT_META,
    FW_TABLE_CELL_HEIGHT_META,
    FW_TABLE_HEADER_BG_META,
    FW_TABLE_HEADER_BG_DARK_META,
];

/** Meta key warna header tabel (bukan Select). */
const TABLE_COLOR_META_KEYS = [FW_TABLE_HEADER_BG_META, FW_TABLE_HEADER_BG_DARK_META];

/** State input aktif di editor Form & Kontrol (sidebar). */
const activeFormState = ref('normal');

/** Ikon Select untuk kartu pengaturan global form. */
const FORM_GLOBAL_FIELD_ICONS = {
    'ui-form-control-radius': 'pi pi-stop',
    'ui-form-control-density': 'pi pi-bars',
    'ui-form-input-size': 'pi pi-pencil',
    'ui-form-button-size': 'pi pi-box',
};

const HEADER_TAB_META_KEYS = [
    FW_HEADER_TABS_VISIBLE_META,
    FW_HEADER_NEW_TAB_POSITION_META,
    FW_HEADER_TABS_KEEP_ALIVE_META,
];

const HEADER_BG_META_KEYS = [
    'ui-header-bg-mode',
    'ui-header-bg',
    'ui-header-bg-end',
    'ui-header-bg-angle',
];

const HEADER_COLOR_META_KEYS = [
    'ui-header-bg-left',
    'ui-header-text',
    'ui-header-text-muted',
    'ui-header-border',
    'ui-header-bg-toggle',
    'ui-header-shadow',
    'ui-header-height',
];

const SEMANTIC_META_KEYS = [
    'ui-tw-primary',
    'ui-tw-secondary',
    'ui-tw-success',
    'ui-tw-danger',
    'ui-tw-warn',
    'ui-tw-info',
];

/** Meta soft per severity framework. */
const SOFT_META_KEYS = FW_SOFT_ACCENT_ROLES.map((role) => softMetaKey(role));

/** Kartu severity: solid + soft dipasangkan. */
const SEMANTIC_ACCENT_ROWS = FW_SOFT_ACCENT_ROLES.map((role) => ({
    role,
    solid_key: `ui-tw-${role}`,
    soft_key: softMetaKey(role),
    label: FW_SOFT_ACCENT_LABELS[role] ?? role,
}));

/** Reset solid + soft sekaligus. */
const SEMANTIC_AND_SOFT_META_KEYS = [...SEMANTIC_META_KEYS, ...SOFT_META_KEYS];

const SURFACE_META_KEYS = [
    'ui-tw-surface',
    'ui-tw-surface-muted',
    'ui-tw-border',
    'ui-tw-text',
    'ui-tw-text-muted',
];

const TYPOGRAPHY_META_KEYS = [
    'ui-font-family',
    'ui-font-size-app',
    'ui-font-size-md',
    'ui-content-padding',
];

/** Radius, tinggi footer, lebar panel filter (shell global). */
const SHELL_META_KEYS = ['ui-radius', 'ui-footer-height', 'ui-filter-panel-width'];

/** Default tema & layout menu organisasi. */
const ORG_DEFAULTS_META_KEYS = ['ui-default-theme-mode', 'ui-default-menu-layout'];

const BRANDING_SIZE_META_KEYS = [
    'ui-logo-app-width',
    'ui-logo-app-height',
    'ui-logo-app-short-width',
    'ui-logo-app-short-height',
    'ui-logo-login-width',
    'ui-logo-login-height',
];

const BRANDING_DISPLAY_META_KEYS = [
    'ui-logo-app-display',
    'ui-logo-login-display',
];

/** Nama tampilan + copy / warna halaman login. */
const BRANDING_IDENTITY_META_KEYS = ['ui-app-display-name'];

const BRANDING_LOGIN_META_KEYS = [
    'ui-login-accent',
    'ui-login-panel-bg',
    'ui-login-tagline',
    'ui-login-support-title',
    'ui-login-support-text',
    'ui-login-footer-url',
    'ui-login-footer-label',
];

const SIDEBAR_BG_META_KEYS = [
    'ui-sidebar-bg-mode',
    'ui-sidebar-bg',
    'ui-sidebar-bg-end',
    'ui-sidebar-bg-angle',
];

const SIDEBAR_DIM_META_KEYS = [
    'ui-sidebar-width',
    'ui-sidebar-collapsed-width',
    'ui-sidebar-icon-size',
    'ui-sidebar-font-size',
    'ui-sidebar-shadow',
];

const SIDEBAR_ADVANCED_META_KEYS = [
    'ui-sidebar-text',
    'ui-sidebar-text-muted',
    'ui-sidebar-icon',
    'ui-sidebar-icon-active',
    'ui-sidebar-hover',
    'ui-sidebar-active-bg',
    'ui-sidebar-active-text',
    'ui-sidebar-active-indicator',
    'ui-sidebar-icon-shape',
];

// ── 3. STATE ───────────────────────────────────────────
const loading = ref(false);
const saving = ref(false);
const exporting = ref(false);
const importing = ref(false);
const error = ref('');
/** Dialog export JSON terbuka. */
const showExportJson = ref(false);
/** Isi JSON hasil export untuk salin/unduh. */
const exportJsonContent = ref('');
/** Dialog import JSON terbuka. */
const showImportJson = ref(false);
/** Teks JSON yang akan diimpor. */
const importJsonPayload = ref('');
const fields = ref([]);
const fontOptions = ref([]);
/** Nama Google Font kustom yang diketik user (bukan URL). */
const customGoogleFontName = ref('');
/** Daftar preset tema dari API (atau fallback frontend). */
const themePresets = ref([]);
/** Preset yang sedang dipilih (untuk highlight kartu). */
const activePresetId = ref(null);
const formValues = ref({});
/** Cadangan warna border saat toggle dimatikan. */
const sidebarBorderColorSaved = ref(FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-border']);
/** Fieldset warna menu sidebar lanjutan (true = tertutup). */
const sidebarAdvancedCollapsed = ref(true);
/** Path aset branding dari fw_meta. */
const brandingPaths = ref({
    logo_app: '',
    logo_app_short: '',
    logo_login: '',
    favicon: '',
    login_bg: '',
});
/** Cache-bust pratinjau logo setelah unggah/hapus. */
const brandCacheKey = ref(Date.now());
/** Katalog aksen kustom (diserialisasi ke ui-accent-catalog saat simpan). */
const accentCatalog = ref([...FW_ACCENT_CATALOG_DEFAULTS]);

// ── 4. COMPUTED ─────────────────────────────────────────
const fieldByKey = computed(() => {
    const map = {};
    for (const f of fields.value) {
        map[f.meta_key] = f;
    }
    return map;
});

/**
 * Opsi Select font: preset API + daftar Google Font kustom tersimpan.
 */
const fontSelectOptions = computed(() => {
    const opts = Array.isArray(fontOptions.value) ? [...fontOptions.value] : [];
    const seen = new Set(opts.map((o) => o.value));
    /** Nama dari daftar tersimpan + font aktif (jika kustom). */
    const names = parseCustomGoogleFontList(formValues.value[FW_FONT_CUSTOM_LIST_META]);
    const current = String(formValues.value['ui-font-family'] ?? '').trim();
    const currentName = parseGoogleFontNameFromStack(current);
    const isPreset = opts.some((o) => o.value === current);
    if (currentName && !isPreset && !names.includes(currentName)) {
        names.unshift(currentName);
    }
    for (const name of names) {
        const opt = customGoogleFontSelectOption(name);
        if (opt && !seen.has(opt.value)) {
            opts.push(opt);
            seen.add(opt.value);
        }
    }
    return opts;
});

/** Warna swatch solid/soft per severity dari form (live, tanpa tunggu pratinjau). */
const severitySwatchColors = computed(() => {
    const theme = themeFromFormValues(formValues.value);
    const softMap = softValuesFromMeta(formValues.value);
    const out = {};
    for (const role of FW_SOFT_ACCENT_ROLES) {
        const solid = twTokenToHex(theme[role] ?? 'slate-600');
        out[role] = {
            solid,
            soft: resolveSoftCssValue(
                solid,
                softMap[role],
                FW_SOFT_OPACITY_DEFAULTS[role] ?? 0.12,
            ),
        };
    }
    return out;
});

/** Swatch katalog aksen dari editor (live). */
const catalogSwatchColors = computed(() => {
    const out = {};
    for (const e of accentCatalog.value) {
        const id = String(e?.id ?? '').trim();
        if (!id) {
            continue;
        }
        const solid = twTokenToHex(e.token ?? 'slate-600');
        out[id] = {
            solid,
            soft: resolveSoftCssValue(solid, e.soft, 0.14),
        };
    }
    return out;
});

/** Badge pratinjau soft (severity + katalog) untuk panel kanan. */
const softPreviewBadges = computed(() => {
    const severity = SEMANTIC_ACCENT_ROWS.map((row) => ({
        id: row.role,
        label: row.label,
        solid: severitySwatchColors.value[row.role]?.solid,
        soft: severitySwatchColors.value[row.role]?.soft,
    }));
    const catalog = (accentCatalog.value ?? []).map((e) => {
        const id = String(e?.id ?? '').trim();
        return {
            id,
            label: String(e?.label ?? id).trim() || id,
            solid: catalogSwatchColors.value[id]?.solid,
            soft: catalogSwatchColors.value[id]?.soft,
        };
    }).filter((b) => b.id);
    return [...severity, ...catalog];
});

const isSidebarGradientMode = computed(
    () => String(formValues.value['ui-sidebar-bg-mode'] ?? 'solid').toLowerCase() === 'gradient',
);

const sidebarBgPreviewStyle = computed(() => {
    const { background } = resolveSidebarBackground(formValues.value);
    return { background };
});

const isHeaderGradientMode = computed(
    () => String(formValues.value['ui-header-bg-mode'] ?? 'solid').toLowerCase() === 'gradient',
);

/** Pratinjau: strip tab modul terlihat di atas konten. */
const previewHeaderTabsVisible = computed(
    () => String(formValues.value[FW_HEADER_TABS_VISIBLE_META] ?? '1').trim() !== '0',
);

const headerBgPreviewStyle = computed(() => {
    const { background } = resolveHeaderBackground(formValues.value);
    return { background };
});

/** Toggle border kanan sidebar (nonaktif = transparent). */
const sidebarBorderEnabled = computed({
    get() {
        const v = String(formValues.value['ui-sidebar-border'] ?? '').trim().toLowerCase();
        return v !== '' && v !== 'transparent';
    },
    set(enabled) {
        if (enabled) {
            const restore =
                sidebarBorderColorSaved.value ||
                FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-border'];
            formValues.value = {
                ...formValues.value,
                'ui-sidebar-border': restore,
            };
        } else {
            const current = String(formValues.value['ui-sidebar-border'] ?? '').trim();
            if (current && current.toLowerCase() !== 'transparent') {
                sidebarBorderColorSaved.value = current;
            }
            formValues.value = {
                ...formValues.value,
                'ui-sidebar-border': 'transparent',
            };
        }
    },
});

/** CSS variables ter-scope pada frame pratinjau kanan. */
const previewFrameStyle = computed(() => {
    const theme = themeFromFormValues(formValues.value);
    const css = {
        ...buildSidebarAppearanceCssVars(formValues.value),
        ...buildHeaderAppearanceCssVars(formValues.value),
    };

    for (const f of fields.value) {
        if (!f.css_var) {
            continue;
        }
        const val = String(formValues.value[f.meta_key] ?? '').trim() || f.default_value;
        if (val) {
            css[f.css_var] = val;
        }
    }

    const surfaceMuted = twTokenToHex(theme.surfaceMuted);
    const surface = twTokenToHex(theme.surface);
    if (surfaceMuted) {
        css['--fw-bg'] = surfaceMuted;
    }
    if (surface) {
        css['--fw-bg2'] = surface;
    }
    const textHex = twTokenToHex(theme.text);
    const borderHex = twTokenToHex(theme.border);
    const primaryHex = twTokenToHex(theme.primary);
    if (textHex) {
        css['--fw-text'] = textHex;
    }
    if (borderHex) {
        css['--fw-border'] = borderHex;
    }
    if (primaryHex) {
        css['--fw-accent'] = primaryHex;
    }

    Object.assign(css, tableStyleToCssVars(tableStyleFromFormValues(formValues.value)));
    Object.assign(css, formStyleToCssVars(formStyleFromFormValues(formValues.value)));
    Object.assign(css, softAccentToCssVars(theme, softValuesFromMeta(formValues.value)));
    Object.assign(
        css,
        accentCatalogToCssVars(
            parseAccentCatalog(formValues.value[FW_ACCENT_CATALOG_META] || serializeAccentCatalog(accentCatalog.value)),
        ),
    );

    return css;
});

/** Gaya mock kontrol form di panel pratinjau (mengikuti nilai form saat ini). */
const formPreviewStyles = computed(() => {
    const s = formStyleFromFormValues(formValues.value);
    const radius = FW_FORM_RADIUS_CSS[s.radius] ?? FW_FORM_RADIUS_CSS.normal;
    const inputPad = FW_FORM_INPUT_SIZE_TOKENS[s.inputSize] ?? FW_FORM_INPUT_SIZE_TOKENS.normal;
    const btn = FW_FORM_BUTTON_SIZE_TOKENS[s.buttonSize] ?? FW_FORM_BUTTON_SIZE_TOKENS.normal;
    /** Bangun style inline untuk satu state pratinjau. */
    function styleFor(state, extra = {}) {
        const st = s[state];
        return {
            borderWidth: st.borderWidth,
            borderStyle: st.borderStyle,
            borderColor:
                st.borderColor ||
                (state === 'focus' ? 'var(--fw-accent)' : 'var(--fw-border)'),
            borderRadius: radius,
            padding: `${inputPad.sm.paddingY} ${inputPad.sm.paddingX}`,
            fontSize: inputPad.sm.fontSize,
            background:
                st.background ||
                (state === 'disabled' ? 'var(--fw-bg)' : 'var(--fw-bg2)'),
            ...extra,
        };
    }
    return {
        input: styleFor('normal'),
        focus: styleFor('focus', { boxShadow: '0 0 0 0.2rem var(--fw-accent-soft)' }),
        readonly: styleFor('readonly'),
        disabled: styleFor('disabled', { color: 'var(--fw-text-muted)' }),
        button: {
            borderRadius: radius,
            padding: `${btn.sm.paddingY} ${btn.sm.paddingX}`,
            fontSize: btn.sm.fontSize,
            gap: btn.gap,
            background: 'var(--fw-accent)',
            color: '#ffffff',
        },
    };
});

/** Style pratinjau untuk state input yang sedang dipilih di tab Komponen. */
const activeFormStatePreviewStyle = computed(() => {
    const map = {
        normal: 'input',
        focus: 'focus',
        readonly: 'readonly',
        disabled: 'disabled',
    };
    const key = map[activeFormState.value] ?? 'input';
    return formPreviewStyles.value[key] ?? formPreviewStyles.value.input;
});

/** Teks contoh di pratinjau state input. */
const activeFormStatePreviewLabel = computed(() => {
    const labels = {
        normal: 'Input contoh',
        focus: 'Input focused',
        readonly: 'Input readonly',
        disabled: 'Input disabled',
    };
    return labels[activeFormState.value] ?? 'Input contoh';
});

/** Style pratinjau tipografi di tab Layout. */
const typographyPreviewStyle = computed(() => {
    const family = String(formValues.value['ui-font-family'] ?? '').trim();
    const base = String(formValues.value['ui-font-size-app'] ?? '').trim() || '14px';
    const md = String(formValues.value['ui-font-size-md'] ?? '').trim() || '13px';
    return {
        fontFamily: family || 'inherit',
        fontSize: base,
        '--cfg-typo-md': md,
    };
});

/** Kelas & gaya pratinjau tabel di panel kanan. */
const tablePreviewClass = computed(() => ({
    'cfg-table-preview': true,
    'cfg-table-preview--no-vertical': String(formValues.value['ui-table-vertical-border'] ?? '0') !== '1',
    'cfg-table-preview--striped': String(formValues.value['ui-table-striped'] ?? '1').trim() !== '0',
    'cfg-table-preview--no-hover': String(formValues.value['ui-table-row-hover'] ?? '1').trim() === '0',
}));

const tablePreviewHeaderStyle = computed(() => ({
    background: String(formValues.value['ui-table-header-bg'] ?? '#f1f5f9').trim() || '#f1f5f9',
}));

// ── 5. METHODS ──────────────────────────────────────────
function syncFormFromFields() {
    const next = {};
    for (const f of fields.value) {
        next[f.meta_key] = f.value ?? f.default_value ?? '';
    }
    for (const f of [...FW_TABLE_FIELD_DEFS, ...FW_HEADER_TAB_FIELD_DEFS, ...FW_FORM_FIELD_DEFS]) {
        if (next[f.meta_key] == null || String(next[f.meta_key]).trim() === '') {
            next[f.meta_key] = f.default_value ?? '';
        }
    }
    for (const key of SOFT_META_KEYS) {
        if (next[key] == null) {
            next[key] = '';
        }
    }
    const catalogRaw = next[FW_ACCENT_CATALOG_META];
    accentCatalog.value = parseAccentCatalog(
        catalogRaw && String(catalogRaw).trim() !== ''
            ? catalogRaw
            : serializeAccentCatalog(FW_ACCENT_CATALOG_DEFAULTS),
    );
    next[FW_ACCENT_CATALOG_META] = serializeAccentCatalog(accentCatalog.value);
    formValues.value = next;
    const border = String(next['ui-sidebar-border'] ?? '').trim();
    if (border && border.toLowerCase() !== 'transparent') {
        sidebarBorderColorSaved.value = border;
    }
    syncCustomGoogleFontInputFromForm();
}

/** Isi input kustom + pastikan font aktif ikut daftar pilihan tersimpan. */
function syncCustomGoogleFontInputFromForm() {
    const rawList = formValues.value[FW_FONT_CUSTOM_LIST_META];
    if (rawList == null || String(rawList).trim() === '') {
        formValues.value = {
            ...formValues.value,
            [FW_FONT_CUSTOM_LIST_META]: '[]',
        };
    }
    const stack = String(formValues.value['ui-font-family'] ?? '').trim();
    const isPreset = fontOptions.value.some((o) => o.value === stack);
    if (isPreset) {
        customGoogleFontName.value = '';
        return;
    }
    const name = parseGoogleFontNameFromStack(stack);
    customGoogleFontName.value = name || '';
    if (!name) {
        return;
    }
    const list = parseCustomGoogleFontList(formValues.value[FW_FONT_CUSTOM_LIST_META]);
    if (!list.includes(name)) {
        formValues.value = {
            ...formValues.value,
            [FW_FONT_CUSTOM_LIST_META]: serializeCustomGoogleFontList(
                pushCustomGoogleFontList(list, name),
            ),
        };
    }
}

/**
 * Terapkan nama Google Font kustom ke form + muat stylesheet.
 * Urutan penting: masukkan ke daftar opsi dulu, baru set nilai Select
 * (agar PrimeVue Select tidak mengosongkan v-model karena opsi belum ada).
 */
async function applyCustomGoogleFont() {
    const name = String(customGoogleFontName.value ?? '')
        .trim()
        .replace(/\s+/g, ' ');
    if (!name) {
        toast.warning('Isi nama font Google terlebih dahulu');
        return;
    }
    if (!isSafeGoogleFontFamilyName(name)) {
        toast.error(
            'Nama font tidak valid. Gunakan huruf/angka/spasi saja (2–64 karakter), tanpa URL.',
        );
        return;
    }
    const stack = buildCustomGoogleFontStack(name);
    if (!stack) {
        toast.error('Gagal menyusun font dari nama tersebut');
        return;
    }
    const listJson = serializeCustomGoogleFontList(
        pushCustomGoogleFontList(formValues.value[FW_FONT_CUSTOM_LIST_META], name),
    );
    // 1) Daftar opsi Select dulu
    formValues.value = {
        ...formValues.value,
        [FW_FONT_CUSTOM_LIST_META]: listJson,
    };
    await nextTick();
    // 2) Baru set font family terpilih
    formValues.value = {
        ...formValues.value,
        [FW_FONT_CUSTOM_LIST_META]: listJson,
        'ui-font-family': stack,
    };
    customGoogleFontName.value = name;
    ensureFwGoogleFontForFamily(stack);
    toast.success(`Font “${name}” ditambahkan ke pilihan — simpan untuk menyimpan permanen`);
}

/** Sinkron katalog editor → meta JSON di form. */
function onAccentCatalogUpdate(rows) {
    accentCatalog.value = Array.isArray(rows) ? rows : [];
    formValues.value = {
        ...formValues.value,
        [FW_ACCENT_CATALOG_META]: serializeAccentCatalog(accentCatalog.value),
    };
}

/** Soft map + katalog dari nilai form saat ini. */
function softAndCatalogFromForm() {
    const ui_soft = softValuesFromMeta(formValues.value);
    const ui_accent_catalog = parseAccentCatalog(
        formValues.value[FW_ACCENT_CATALOG_META] || serializeAccentCatalog(accentCatalog.value),
    );
    return { ui_soft, ui_accent_catalog };
}

/** Reset katalog aksen ke default bawaan. */
function resetAccentCatalog() {
    accentCatalog.value = [...FW_ACCENT_CATALOG_DEFAULTS];
    onAccentCatalogUpdate(accentCatalog.value);
}

/** Reset warna aksen utama + soft + katalog. */
function resetWarnaAksen() {
    resetFieldsByKeys(SEMANTIC_AND_SOFT_META_KEYS);
    resetAccentCatalog();
}

/** Ref editor katalog (aksi Tambah aksen dari header subsection). */
const accentCatalogEditorRef = ref(null);

/** Tambah entri katalog lewat editor. */
function addAccentCatalogEntry() {
    accentCatalogEditorRef.value?.addEntry?.();
}

function fieldsByMetaKeys(keys) {
    return keys.map((k) => fieldByKey.value[k]).filter(Boolean);
}

/** Field tab Header — dari API atau definisi fallback di frontend. */
function headerFieldsByKeys(keys) {
    return keys
        .map((k) => fieldByKey.value[k] ?? FW_HEADER_TAB_FIELD_DEFS.find((f) => f.meta_key === k))
        .filter(Boolean);
}

/** Field tab Tabel — dari API atau definisi fallback di frontend. */
function tableFieldsByKeys(keys) {
    return keys
        .map((k) => fieldByKey.value[k] ?? FW_TABLE_FIELD_DEFS.find((f) => f.meta_key === k))
        .filter(Boolean);
}

/** Field tab Form & Kontrol — dari API atau definisi fallback di frontend. */
function formFieldsByKeys(keys) {
    return keys
        .map((k) => fieldByKey.value[k] ?? FW_FORM_FIELD_DEFS.find((f) => f.meta_key === k))
        .filter(Boolean);
}

function buildAppearancePayloadFromForm() {
    const cssVars = {};
    let iconShape = 'plain';
    // Pastikan katalog JSON terbaru ikut tersimpan
    formValues.value = {
        ...formValues.value,
        [FW_ACCENT_CATALOG_META]: serializeAccentCatalog(accentCatalog.value),
    };
    const itemKeys = new Set(fields.value.map((f) => f.meta_key));
    for (const def of [...FW_TABLE_FIELD_DEFS, ...FW_HEADER_TAB_FIELD_DEFS, ...FW_FORM_FIELD_DEFS]) {
        itemKeys.add(def.meta_key);
    }
    for (const key of SOFT_META_KEYS) {
        itemKeys.add(key);
    }
    itemKeys.add(FW_ACCENT_CATALOG_META);
    itemKeys.add(FW_FONT_CUSTOM_LIST_META);
    const items = [...itemKeys].map((meta_key) => {
        const f =
            fieldByKey.value[meta_key] ??
            FW_TABLE_FIELD_DEFS.find((x) => x.meta_key === meta_key) ??
            FW_HEADER_TAB_FIELD_DEFS.find((x) => x.meta_key === meta_key) ??
            FW_FORM_FIELD_DEFS.find((x) => x.meta_key === meta_key);
        // Soft kosong = otomatis; katalog / daftar font kustom = JSON (jangan timpa dengan default teks)
        let val = String(formValues.value[meta_key] ?? '').trim();
        if (
            !val &&
            meta_key !== FW_ACCENT_CATALOG_META &&
            meta_key !== FW_FONT_CUSTOM_LIST_META &&
            !SOFT_META_KEYS.includes(meta_key)
        ) {
            val = f?.default_value || '';
        }
        if (meta_key === FW_ACCENT_CATALOG_META && !val) {
            val = serializeAccentCatalog(FW_ACCENT_CATALOG_DEFAULTS);
        }
        if (meta_key === FW_FONT_CUSTOM_LIST_META) {
            val = serializeCustomGoogleFontList(val || '[]');
        }
        // Strip tab disembunyikan → simpan state-tab sebagai nonaktif.
        if (
            meta_key === FW_HEADER_TABS_KEEP_ALIVE_META &&
            String(formValues.value[FW_HEADER_TABS_VISIBLE_META] ?? '1').trim() === '0'
        ) {
            val = '0';
        }
        return { meta_key, value: val };
    });
    Object.assign(cssVars, buildSidebarAppearanceCssVars(formValues.value));
    Object.assign(cssVars, buildHeaderAppearanceCssVars(formValues.value));

    for (const f of fields.value) {
        const val = String(formValues.value[f.meta_key] ?? '').trim() || f.default_value;
        if (f.meta_key === 'ui-sidebar-icon-shape') {
            iconShape = val || 'plain';
        } else if (f.css_var && val) {
            cssVars[f.css_var] = val;
        }
    }
    const ui_tw_theme = themeFromFormValues(formValues.value);
    const ui_table_style = tableStyleFromFormValues(formValues.value);
    const ui_form_style = formStyleFromFormValues(formValues.value);
    const ui_header_prefs = headerTabsPrefsFromMetaValues(formValues.value);
    const { ui_soft, ui_accent_catalog } = softAndCatalogFromForm();
    Object.assign(cssVars, tableStyleToCssVars(ui_table_style));
    Object.assign(cssVars, formStyleToCssVars(ui_form_style));
    Object.assign(cssVars, softAccentToCssVars(ui_tw_theme, ui_soft));
    Object.assign(cssVars, accentCatalogToCssVars(ui_accent_catalog));
    return {
        items,
        cssVars,
        ui_tw_theme,
        iconShape,
        ui_table_style,
        ui_form_style,
        ui_header_prefs,
        ui_soft,
        ui_accent_catalog,
    };
}

function unwrapListPayload(res) {
    const r = res?.result;
    if (!r || typeof r !== 'object') {
        return {};
    }
    if (Array.isArray(r.fields)) {
        return r;
    }
    const inner = r.result;
    if (inner && typeof inner === 'object' && Array.isArray(inner.fields)) {
        return inner;
    }
    return r;
}

/** Terapkan nilai preset ke form (lengkapi dari default field bila perlu). */
function applyThemePreset(preset) {
    if (!preset || !fields.value.length) {
        return;
    }
    const next = { ...formValues.value };
    for (const f of fields.value) {
        const key = f.meta_key;
        const fromPreset = preset.values?.[key];
        next[key] =
            fromPreset !== undefined && fromPreset !== null && String(fromPreset).trim() !== ''
                ? String(fromPreset)
                : String(f.default_value ?? '');
    }
    for (const f of [...FW_TABLE_FIELD_DEFS, ...FW_HEADER_TAB_FIELD_DEFS, ...FW_FORM_FIELD_DEFS]) {
        const fromPreset = preset.values?.[f.meta_key];
        if (fromPreset !== undefined && fromPreset !== null) {
            next[f.meta_key] = String(fromPreset);
        }
    }
    formValues.value = next;
    activePresetId.value = preset.id;
    const border = String(next['ui-sidebar-border'] ?? '').trim();
    if (border && border.toLowerCase() !== 'transparent') {
        sidebarBorderColorSaved.value = border;
    }
    const catalogRaw = next[FW_ACCENT_CATALOG_META];
    accentCatalog.value = parseAccentCatalog(
        catalogRaw && String(catalogRaw).trim() !== ''
            ? catalogRaw
            : serializeAccentCatalog(FW_ACCENT_CATALOG_DEFAULTS),
    );
    formValues.value = {
        ...formValues.value,
        [FW_ACCENT_CATALOG_META]: serializeAccentCatalog(accentCatalog.value),
    };
    applyPreviewToApp();
    toast.success(`Preset "${preset.label}" diterapkan — pratinjau aktif`);
}

function resetFieldsByKeys(keys) {
    const next = { ...formValues.value };
    for (const key of keys) {
        const f = fieldByKey.value[key];
        if (f) {
            next[key] = f.default_value ?? '';
        }
    }
    formValues.value = next;
    const border = String(next['ui-sidebar-border'] ?? '').trim();
    if (border && border.toLowerCase() !== 'transparent') {
        sidebarBorderColorSaved.value = border;
    }
}

async function load() {
    loading.value = true;
    error.value = '';
    try {
        const res = await module('konfigurasi-tampilan', 'data', 'list', {});
        const payload = unwrapListPayload(res);
        const apiFields = Array.isArray(payload.fields) ? payload.fields : [];
        const apiKeys = new Set(apiFields.map((f) => f.meta_key));
        const merged = [...apiFields];
        for (const def of [...FW_TABLE_FIELD_DEFS, ...FW_HEADER_TAB_FIELD_DEFS, ...FW_FORM_FIELD_DEFS]) {
            if (!apiKeys.has(def.meta_key)) {
                merged.push({
                    ...def,
                    meta_id: null,
                    value: def.default_value ?? '',
                });
            }
        }
        fields.value = merged;
        fontOptions.value = Array.isArray(payload.font_options) ? payload.font_options : [];
        const apiPresets = Array.isArray(payload.presets) ? payload.presets : [];
        themePresets.value = apiPresets.length > 0 ? apiPresets : [...FW_APPEARANCE_PRESETS_FALLBACK];
        brandingPaths.value = {
            logo_app: String(payload.branding?.logo_app ?? '').trim(),
            logo_app_short: String(payload.branding?.logo_app_short ?? '').trim(),
            logo_login: String(payload.branding?.logo_login ?? '').trim(),
            favicon: String(payload.branding?.favicon ?? '').trim(),
            login_bg: String(payload.branding?.login_bg ?? '').trim(),
        };
        syncFormFromFields();
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat konfigurasi';
    } finally {
        loading.value = false;
    }
}

/** Terapkan payload appearance dari API ke store auth + DOM. */
function applyAppearanceResultToAuth(payload, fallback = {}) {
    auth.$patch({
        config: {
            ...auth.config,
            ui_css_vars: payload.css_vars ?? fallback.cssVars ?? auth.config?.ui_css_vars,
            ui_tw_theme: payload.ui_tw_theme ?? fallback.ui_tw_theme ?? auth.config?.ui_tw_theme,
            ui_sidebar_icon_shape:
                payload.ui_sidebar_icon_shape ?? fallback.iconShape ?? auth.config?.ui_sidebar_icon_shape,
            ui_header_prefs: payload.ui_header_prefs ?? fallback.ui_header_prefs ?? auth.config?.ui_header_prefs,
            ui_table_style: payload.ui_table_style ?? fallback.ui_table_style ?? auth.config?.ui_table_style,
            ui_form_style: payload.ui_form_style ?? fallback.ui_form_style ?? auth.config?.ui_form_style,
            ui_soft: payload.ui_soft ?? fallback.ui_soft ?? auth.config?.ui_soft,
            ui_accent_catalog:
                payload.ui_accent_catalog ?? fallback.ui_accent_catalog ?? auth.config?.ui_accent_catalog,
            ui_branding: normalizeBranding(payload.ui_branding ?? auth.config?.ui_branding),
            ui_defaults: payload.ui_defaults ?? fallback.ui_defaults ?? auth.config?.ui_defaults,
        },
    });
    applyFwAppearanceConfig(auth.config);
    applyDocumentBranding(auth.config?.ui_branding, auth.config?.app_name);
}

async function save() {
    if (!can('data_save')) {
        return;
    }
    saving.value = true;
    error.value = '';
    try {
        const {
            items,
            cssVars,
            ui_tw_theme,
            iconShape,
            ui_table_style,
            ui_form_style,
            ui_header_prefs,
            ui_soft,
            ui_accent_catalog,
        } = buildAppearancePayloadFromForm();
        const res = await module('konfigurasi-tampilan', 'data', 'save', { items });
        const payload = res.result?.result ?? res.result ?? {};
        applyAppearanceResultToAuth(payload, {
            cssVars,
            ui_tw_theme,
            iconShape,
            ui_table_style,
            ui_form_style,
            ui_header_prefs,
            ui_soft,
            ui_accent_catalog,
        });
        toast.success(res.message ?? 'Konfigurasi tampilan disimpan');
        await load();
    } catch (e) {
        error.value = e.message ?? 'Gagal menyimpan';
        toast.error(error.value);
    } finally {
        saving.value = false;
    }
}

/** Export konfigurasi tampilan ke JSON (backend). */
async function doExportJson() {
    if (!canExportAppearance.value) {
        return;
    }
    exporting.value = true;
    error.value = '';
    try {
        // RBAC seed: export_config (option export / action config)
        const res = await module('konfigurasi-tampilan', 'export', 'config', {});
        const doc = res.result?.result ?? res.result ?? res;
        exportJsonContent.value = JSON.stringify(doc, null, 2);
        showExportJson.value = true;
    } catch (e) {
        const msg = e.message ?? 'Gagal mengekspor JSON';
        error.value = msg;
        toast.error(msg);
    } finally {
        exporting.value = false;
    }
}

/** Salin isi export JSON ke clipboard. */
async function copyExportJson() {
    if (!exportJsonContent.value) {
        return;
    }
    try {
        await navigator.clipboard.writeText(exportJsonContent.value);
        toast.success('JSON disalin ke clipboard');
    } catch {
        toast.error('Gagal menyalin ke clipboard');
    }
}

/** Unduh file JSON hasil export. */
function downloadExportJson() {
    if (!exportJsonContent.value) {
        return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([exportJsonContent.value], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `konfigurasi-tampilan-${stamp}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
}

/** Baca file .json ke textarea import. */
function onImportJsonFileChange(event) {
    const file = event?.target?.files?.[0];
    if (!file) {
        return;
    }
    const reader = new FileReader();
    reader.onload = () => {
        importJsonPayload.value = String(reader.result ?? '');
        toast.success(`File ${file.name} dimuat`);
    };
    reader.onerror = () => {
        toast.error('Gagal membaca file JSON');
    };
    reader.readAsText(file, 'UTF-8');
    // Izinkan pilih file yang sama lagi
    event.target.value = '';
}

/** Import konfigurasi tampilan dari JSON (backend). */
async function doImportJson() {
    if (!canImportAppearance.value) {
        return;
    }
    const payload = importJsonPayload.value.trim();
    if (!payload) {
        toast.warning('Tempel atau pilih file JSON konfigurasi terlebih dahulu');
        return;
    }
    const ok = await swal.confirm(
        'Impor akan menimpa konfigurasi tampilan dan path logo yang ada. Lanjutkan?',
    );
    if (!ok) {
        return;
    }
    importing.value = true;
    error.value = '';
    try {
        // RBAC seed: import_config (option import / action config)
        const res = await module('konfigurasi-tampilan', 'import', 'config', { payload });
        const result = res.result?.result ?? res.result ?? {};
        applyAppearanceResultToAuth(result);
        showImportJson.value = false;
        importJsonPayload.value = '';
        activePresetId.value = null;
        toast.success(res.message ?? 'Konfigurasi tampilan berhasil diimpor');
        await load();
    } catch (e) {
        const msg = e.message ?? 'Gagal mengimpor JSON';
        error.value = msg;
        toast.error(msg);
    } finally {
        importing.value = false;
    }
}

/** Terapkan form saat ini ke auth + DOM tanpa toast. */
function applyPreviewToApp() {
    const {
        cssVars,
        ui_tw_theme,
        iconShape,
        ui_table_style,
        ui_form_style,
        ui_header_prefs,
        ui_soft,
        ui_accent_catalog,
    } = buildAppearancePayloadFromForm();
    auth.$patch({
        config: {
            ...auth.config,
            ui_css_vars: { ...(auth.config?.ui_css_vars ?? {}), ...cssVars },
            ui_tw_theme,
            ui_sidebar_icon_shape: iconShape,
            ui_header_prefs,
            ui_table_style,
            ui_form_style,
            ui_soft,
            ui_accent_catalog,
            ui_branding: normalizeBranding({
                ...(auth.config?.ui_branding ?? {}),
                logo_app: brandingPaths.value.logo_app,
                logo_app_short: brandingPaths.value.logo_app_short,
                logo_login: brandingPaths.value.logo_login,
                favicon: brandingPaths.value.favicon,
                login_bg: brandingPaths.value.login_bg,
                logo_app_width: formValues.value['ui-logo-app-width'],
                logo_app_height: formValues.value['ui-logo-app-height'],
                logo_app_short_width: formValues.value['ui-logo-app-short-width'],
                logo_app_short_height: formValues.value['ui-logo-app-short-height'],
                logo_login_width: formValues.value['ui-logo-login-width'],
                logo_login_height: formValues.value['ui-logo-login-height'],
                logo_app_display: formValues.value['ui-logo-app-display'],
                logo_login_display: formValues.value['ui-logo-login-display'],
                app_display_name: formValues.value['ui-app-display-name'],
                login_accent: formValues.value['ui-login-accent'],
                login_panel_bg: formValues.value['ui-login-panel-bg'],
                login_tagline: formValues.value['ui-login-tagline'],
                login_support_title: formValues.value['ui-login-support-title'],
                login_support_text: formValues.value['ui-login-support-text'],
                login_footer_url: formValues.value['ui-login-footer-url'],
                login_footer_label: formValues.value['ui-login-footer-label'],
                font_family: formValues.value['ui-font-family'],
            }),
            ui_defaults: {
                theme_mode: String(formValues.value['ui-default-theme-mode'] ?? 'light').trim() || 'light',
                menu_layout:
                    String(formValues.value['ui-default-menu-layout'] ?? 'vertical').trim() || 'vertical',
            },
        },
    });
    applyFwAppearanceConfig(auth.config);
    applyDocumentBranding(auth.config?.ui_branding, auth.config?.app_name);
}

function previewLive() {
    applyPreviewToApp();
    toast.info('Pratinjau diterapkan ke aplikasi');
}

/** Terapkan perubahan branding aset ke state lokal + auth. */
function applyBrandingPayload(payload) {
    const uiBranding = normalizeBranding(payload?.ui_branding ?? payload);
    brandingPaths.value = {
        logo_app: uiBranding.logo_app,
        logo_app_short: uiBranding.logo_app_short,
        logo_login: uiBranding.logo_login,
        favicon: uiBranding.favicon,
        login_bg: uiBranding.login_bg,
    };
    brandCacheKey.value = Date.now();
    auth.$patch({
        config: {
            ...auth.config,
            ui_branding: uiBranding,
        },
    });
    applyDocumentBranding(uiBranding, auth.config?.app_name);
}

/** Setelah logo diunggah dari tab Branding. */
function onBrandLogoUploaded(payload) {
    applyBrandingPayload(payload);
}

/** Setelah logo dihapus dari tab Branding. */
function onBrandLogoDeleted(payload) {
    applyBrandingPayload(payload);
}

// ── 6. LIFECYCLE ───────────────────────────────────────
onMounted(() => load());

watch(
    () => formValues.value['ui-sidebar-border'],
    (v) => {
        const s = String(v ?? '').trim();
        if (s && s.toLowerCase() !== 'transparent') {
            sidebarBorderColorSaved.value = s;
        }
    },
);

/** Load Google Font saat pilihan Font Family berubah (pratinjau tipografi). */
watch(
    () => formValues.value['ui-font-family'],
    (family) => {
        ensureFwGoogleFontForFamily(family);
        const stack = String(family ?? '').trim();
        const isPreset = fontOptions.value.some((o) => o.value === stack);
        if (isPreset) {
            customGoogleFontName.value = '';
        } else {
            const name = parseGoogleFontNameFromStack(stack);
            if (name) {
                customGoogleFontName.value = name;
            }
        }
    },
);

/** Strip tab disembunyikan → state-tab langsung diset nonaktif. */
watch(
    () => formValues.value[FW_HEADER_TABS_VISIBLE_META],
    (visible) => {
        if (String(visible ?? '1').trim() !== '0') {
            return;
        }
        if (String(formValues.value[FW_HEADER_TABS_KEEP_ALIVE_META] ?? '') === '0') {
            return;
        }
        formValues.value = {
            ...formValues.value,
            [FW_HEADER_TABS_KEEP_ALIVE_META]: '0',
        };
    },
);
</script>

<template>
    <div class="module-konfigurasi-tampilan text-[length:var(--fw-font-size-md)] min-w-0">
        <Card class="shadow-none border-1 surface-border">
            <template #title>
                <div class="flex flex-wrap align-items-center justify-content-between gap-3 w-full">
                    <div class="flex flex-column gap-1 min-w-0">
                        <span class="text-lg font-semibold inline-flex align-items-center gap-2">
                            <i class="pi pi-palette text-primary" aria-hidden="true" />
                            Konfigurasi Tampilan
                        </span>
                        <span class="text-sm text-color-secondary font-normal">
                            <template v-if="isEnvTab">
                                Generate kunci rahasia (otentikasi &amp; enkripsi) — salin manual ke konfigurasi.
                            </template>
                            <template v-else>
                                Warna, branding, layout, dan komponen — pratinjau di panel kanan (layar lebar).
                            </template>
                        </span>
                    </div>
                    <div v-if="!isEnvTab" class="flex flex-wrap gap-2 shrink-0">
                        <Button
                            v-if="canExportAppearance"
                            label="Export JSON"
                            icon="pi pi-download"
                            severity="secondary"
                            variant="outlined"
                            size="small"
                            :loading="exporting"
                            :disabled="loading"
                            @click="doExportJson"
                        />
                        <Button
                            v-if="canImportAppearance"
                            label="Import JSON"
                            icon="pi pi-upload"
                            severity="secondary"
                            variant="outlined"
                            size="small"
                            :disabled="loading"
                            @click="showImportJson = true"
                        />
                        <Button
                            label="Pratinjau"
                            icon="pi pi-search"
                            severity="secondary"
                            variant="outlined"
                            size="small"
                            :disabled="loading || !fields.length"
                            @click="previewLive"
                        />
                        <Button
                            v-if="can('data_save')"
                            label="Simpan"
                            icon="pi pi-check"
                            size="small"
                            :loading="saving"
                            :disabled="loading"
                            @click="save"
                        />
                    </div>
                </div>
            </template>

            <template #content>
                <Message v-if="error" severity="error" variant="simple" size="small" class="mb-3 w-full">
                    {{ error }}
                </Message>

                <div v-if="loading" class="flex justify-content-center py-6">
                    <ProgressSpinner style="width: 2.5rem; height: 2.5rem" aria-label="Memuat" />
                </div>

                <div v-else class="cfg-layout" :class="{ 'cfg-layout--env-only': isEnvTab }">
                    <div class="cfg-config-panel">
                        <div class="cfg-config-scroll">
                            <section
                                v-if="!isEnvTab"
                                class="cfg-presets mb-4"
                                aria-labelledby="cfg-presets-heading"
                            >
                                <div class="flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                    <div>
                                        <h2 id="cfg-presets-heading" class="cfg-presets-title m-0 text-base font-semibold">
                                            Preset tema
                                        </h2>
                                        <p class="m-0 mt-1 text-xs text-color-secondary">
                                            Pilih contoh tema, lalu sesuaikan atau simpan.
                                        </p>
                                    </div>
                                </div>
                                <div class="cfg-presets-grid" role="list">
                                    <button
                                        v-for="preset in themePresets"
                                        :key="preset.id"
                                        type="button"
                                        role="listitem"
                                        class="cfg-preset-card"
                                        :class="{ 'cfg-preset-card--active': activePresetId === preset.id }"
                                        :aria-pressed="activePresetId === preset.id"
                                        :title="preset.description"
                                        @click="applyThemePreset(preset)"
                                    >
                                        <span
                                            class="cfg-preset-swatch"
                                            :style="{ background: preset.swatch || '#2563eb' }"
                                            aria-hidden="true"
                                        />
                                        <span class="cfg-preset-label">{{ preset.label }}</span>
                                        <span class="cfg-preset-desc">{{ preset.description }}</span>
                                    </button>
                                </div>
                            </section>

                            <Tabs v-model:value="activeTab" class="border-none">
                                <TabList class="mb-3 flex-wrap gap-1 border-bottom-1 surface-border pb-0">
                                    <Tab v-for="tab in CONFIG_TABS" :key="tab.value" :value="tab.value">
                                        <span class="inline-flex align-items-center gap-2 text-sm py-2">
                                            <i :class="tab.icon" aria-hidden="true" />
                                            {{ tab.label }}
                                        </span>
                                    </Tab>
                                </TabList>

                                <TabPanels class="p-0 pt-3">
                                    <TabPanel value="tema">
                                        <div class="cfg-tema-stack">
                                            <section class="cfg-tema-block">
                                                <div class="cfg-section-head">
                                                    <div>
                                                        <h2>Warna Aksen</h2>
                                                        <p class="m-0 mt-1 text-xs text-color-secondary">
                                                            Solid untuk tombol/status; soft untuk latar highlight dan
                                                            badge.
                                                        </p>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetWarnaAksen"
                                                    />
                                                </div>

                                                <div class="cfg-tema-subsection">
                                                    <h3 class="cfg-tema-subsection__title">Aksen Utama</h3>
                                                    <div class="cfg-severity-grid">
                                                        <article
                                                            v-for="row in SEMANTIC_ACCENT_ROWS"
                                                            :key="row.role"
                                                            class="cfg-severity-card"
                                                        >
                                                            <div class="cfg-severity-card__head">
                                                                <span
                                                                    class="cfg-severity-card__dot"
                                                                    :style="{
                                                                        background:
                                                                            severitySwatchColors[row.role]?.solid,
                                                                    }"
                                                                    aria-hidden="true"
                                                                />
                                                                <h4 class="cfg-severity-card__title">
                                                                    {{ row.label }}
                                                                </h4>
                                                            </div>
                                                            <div
                                                                class="cfg-severity-card__solid-bar"
                                                                :style="{
                                                                    background:
                                                                        severitySwatchColors[row.role]?.solid,
                                                                }"
                                                                aria-hidden="true"
                                                            />
                                                            <CfgTwTokenField
                                                                v-if="fieldByKey[row.solid_key]"
                                                                hide-hint
                                                                hide-label
                                                                class="cfg-severity-card__token"
                                                                :field="fieldByKey[row.solid_key]"
                                                                :model-value="formValues[row.solid_key]"
                                                                @update:model-value="
                                                                    (v) => (formValues[row.solid_key] = v)
                                                                "
                                                            />
                                                            <div class="cfg-severity-card__soft">
                                                                <span class="font-medium text-sm m-0">Soft</span>
                                                                <div
                                                                    class="cfg-soft-preview"
                                                                    :style="{
                                                                        background:
                                                                            severitySwatchColors[row.role]?.soft,
                                                                        color: severitySwatchColors[row.role]
                                                                            ?.solid,
                                                                    }"
                                                                    :title="`Pratinjau soft ${row.label}`"
                                                                    aria-hidden="true"
                                                                >
                                                                    <span
                                                                        class="cfg-soft-preview__dot"
                                                                        :style="{
                                                                            background:
                                                                                severitySwatchColors[row.role]
                                                                                    ?.solid,
                                                                        }"
                                                                    />
                                                                    <span class="cfg-soft-preview__text">{{
                                                                        row.label
                                                                    }}</span>
                                                                </div>
                                                            </div>
                                                        </article>
                                                    </div>
                                                </div>

                                                <div class="cfg-tema-subsection">
                                                    <div class="cfg-tema-subsection__head">
                                                        <h3 class="cfg-tema-subsection__title m-0">
                                                            Aksen Tambahan (Severity)
                                                        </h3>
                                                        <Button
                                                            label="Tambah aksen"
                                                            icon="pi pi-plus"
                                                            size="small"
                                                            severity="secondary"
                                                            outlined
                                                            class="shrink-0"
                                                            @click="addAccentCatalogEntry"
                                                        />
                                                    </div>
                                                    <CfgAccentCatalogEditor
                                                        ref="accentCatalogEditorRef"
                                                        :model-value="accentCatalog"
                                                        :swatch-colors="catalogSwatchColors"
                                                        @update:model-value="onAccentCatalogUpdate"
                                                    />
                                                </div>
                                            </section>

                                            <section class="cfg-tema-block">
                                                <div class="cfg-section-head">
                                                    <div>
                                                        <h2>Permukaan &amp; Teks</h2>
                                                        <p class="m-0 mt-1 text-xs text-color-secondary">
                                                            Latar area utama, border, dan warna teks konten.
                                                        </p>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetFieldsByKeys(SURFACE_META_KEYS)"
                                                    />
                                                </div>
                                                <div class="cfg-fields-grid">
                                                    <CfgTwTokenField
                                                        v-for="field in fieldsByMetaKeys(SURFACE_META_KEYS)"
                                                        :key="field.meta_key"
                                                        :field="field"
                                                        :model-value="formValues[field.meta_key]"
                                                        @update:model-value="
                                                            (v) => (formValues[field.meta_key] = v)
                                                        "
                                                    />
                                                </div>
                                            </section>

                                            <Message
                                                severity="info"
                                                variant="simple"
                                                size="small"
                                                class="w-full cfg-tema-tips"
                                                icon="pi pi-lightbulb"
                                            >
                                                Tips: Gunakan warna dengan kontras yang cukup agar konten mudah dibaca
                                                dan aksesibel.
                                            </Message>
                                        </div>
                                    </TabPanel>

                                    <TabPanel value="branding">

                                        <div class="cfg-section-head">
                                            <div>
                                                <h2>Logo &amp; branding</h2>
                                                <p class="m-0 mt-1 text-xs text-color-secondary">
                                                    Identitas aplikasi, favicon, logo, dan tampilan halaman masuk.
                                                </p>
                                            </div>
                                            <Button
                                                label="Reset branding"
                                                link
                                                size="small"
                                                class="shrink-0 p-0"
                                                @click="
                                                    resetFieldsByKeys([
                                                        ...BRANDING_IDENTITY_META_KEYS,
                                                        ...BRANDING_DISPLAY_META_KEYS,
                                                        ...BRANDING_SIZE_META_KEYS,
                                                        ...BRANDING_LOGIN_META_KEYS,
                                                    ])
                                                "
                                            />
                                        </div>

                                        <h3 class="text-sm font-semibold m-0 mb-3">Identitas</h3>
                                        <div class="cfg-fields-grid mb-4">
                                            <div
                                                v-for="field in fieldsByMetaKeys(BRANDING_IDENTITY_META_KEYS)"
                                                :key="field.meta_key"
                                                class="flex flex-column gap-2 min-w-0 sm:col-span-2"
                                            >
                                                <label :for="`cfg-${field.meta_key}`" class="font-medium text-sm m-0">{{
                                                    field.label
                                                }}</label>
                                                <p v-if="field.hint" class="m-0 text-xs text-color-secondary">
                                                    {{ field.hint }}
                                                </p>
                                                <InputText
                                                    :id="`cfg-${field.meta_key}`"
                                                    v-model="formValues[field.meta_key]"
                                                    class="w-full"
                                                    size="small"
                                                    fluid
                                                    :aria-label="field.label"
                                                    placeholder="Contoh: Integra"
                                                />
                                            </div>
                                        </div>

                                        <div class="flex flex-col gap-4 mb-4">
                                            <CfgBrandLogoField
                                                slot-name="favicon"
                                                title="Favicon"
                                                hint="Ikon tab browser (login &amp; setelah masuk)."
                                                :logo-path="brandingPaths.favicon"
                                                preview-width="32px"
                                                preview-height="32px"
                                                :cache-key="brandCacheKey"
                                                :can-manage="can('brand_upload') || can('brand_delete')"
                                                @uploaded="onBrandLogoUploaded"
                                                @deleted="onBrandLogoDeleted"
                                            />
                                            <CfgBrandLogoField
                                                slot-name="app"
                                                title="Logo aplikasi"
                                                hint="Tampil di sidebar kiri atas dan header (menu horizontal)."
                                                :logo-path="brandingPaths.logo_app"
                                                :preview-width="formValues['ui-logo-app-width'] || '40px'"
                                                :preview-height="formValues['ui-logo-app-height'] || '40px'"
                                                :cache-key="brandCacheKey"
                                                :can-manage="can('brand_upload') || can('brand_delete')"
                                                @uploaded="onBrandLogoUploaded"
                                                @deleted="onBrandLogoDeleted"
                                            />
                                            <CfgBrandLogoField
                                                slot-name="app-short"
                                                title="Logo pendek"
                                                hint="Tampil di sidebar saat dilipat (collapsed). Kosong = pakai logo aplikasi."
                                                :logo-path="brandingPaths.logo_app_short"
                                                :preview-width="formValues['ui-logo-app-short-width'] || '36px'"
                                                :preview-height="formValues['ui-logo-app-short-height'] || '36px'"
                                                :cache-key="brandCacheKey"
                                                :can-manage="can('brand_upload') || can('brand_delete')"
                                                @uploaded="onBrandLogoUploaded"
                                                @deleted="onBrandLogoDeleted"
                                            />
                                            <CfgBrandLogoField
                                                slot-name="login"
                                                title="Logo halaman login"
                                                hint="Tampil di pojok kiri atas halaman masuk."
                                                :logo-path="brandingPaths.logo_login"
                                                :preview-width="formValues['ui-logo-login-width'] || '40px'"
                                                :preview-height="formValues['ui-logo-login-height'] || '40px'"
                                                :cache-key="brandCacheKey"
                                                :can-manage="can('brand_upload') || can('brand_delete')"
                                                @uploaded="onBrandLogoUploaded"
                                                @deleted="onBrandLogoDeleted"
                                            />
                                        </div>

                                        <h3 class="text-sm font-semibold m-0 mb-3">Mode tampilan</h3>
                                        <div class="cfg-fields-grid mb-4">
                                            <div
                                                v-for="field in fieldsByMetaKeys(BRANDING_DISPLAY_META_KEYS)"
                                                :key="field.meta_key"
                                                class="flex flex-column gap-2 min-w-0"
                                            >
                                                <label :for="`cfg-${field.meta_key}`" class="font-medium text-sm m-0">{{
                                                    field.label
                                                }}</label>
                                                <p v-if="field.hint" class="m-0 text-xs text-color-secondary">
                                                    {{ field.hint }}
                                                </p>
                                                <Select
                                                    :input-id="`cfg-${field.meta_key}`"
                                                    v-model="formValues[field.meta_key]"
                                                    :options="field.select_options ?? []"
                                                    option-label="label"
                                                    option-value="value"
                                                    class="w-full"
                                                    size="small"
                                                    fluid
                                                    :aria-label="field.label"
                                                />
                                            </div>
                                        </div>

                                        <h3 class="text-sm font-semibold m-0 mb-3">Ukuran tampilan</h3>
                                        <div class="cfg-fields-grid mb-4">
                                            <div
                                                v-for="field in fieldsByMetaKeys(BRANDING_SIZE_META_KEYS)"
                                                :key="field.meta_key"
                                                class="flex flex-column gap-2 min-w-0"
                                            >
                                                <label :for="`cfg-${field.meta_key}`" class="font-medium text-sm m-0">{{
                                                    field.label
                                                }}</label>
                                                <p v-if="field.hint" class="m-0 text-xs text-color-secondary">
                                                    {{ field.hint }}
                                                </p>
                                                <InputText
                                                    :id="`cfg-${field.meta_key}`"
                                                    v-model="formValues[field.meta_key]"
                                                    class="w-full font-mono text-sm"
                                                    size="small"
                                                    :aria-label="field.label"
                                                />
                                            </div>
                                        </div>

                                        <h3 class="text-sm font-semibold m-0 mb-3">Halaman login</h3>
                                        <div class="flex flex-col gap-4 mb-4">
                                            <CfgBrandLogoField
                                                slot-name="login-bg"
                                                title="Latar halaman login"
                                                hint="Kosong = rotasi gambar bawaan aplikasi (bg-login-*.jpg)."
                                                :logo-path="brandingPaths.login_bg"
                                                :cache-key="brandCacheKey"
                                                :can-manage="can('brand_upload') || can('brand_delete')"
                                                @uploaded="onBrandLogoUploaded"
                                                @deleted="onBrandLogoDeleted"
                                            />
                                        </div>
                                        <div class="cfg-fields-grid mb-2">
                                            <template
                                                v-for="field in fieldsByMetaKeys(BRANDING_LOGIN_META_KEYS)"
                                                :key="field.meta_key"
                                            >
                                                <CfgColorField
                                                    v-if="field.input === 'color'"
                                                    :field="field"
                                                    :model-value="formValues[field.meta_key]"
                                                    @update:model-value="(v) => (formValues[field.meta_key] = v)"
                                                />
                                                <div
                                                    v-else
                                                    class="flex flex-column gap-2 min-w-0 sm:col-span-2"
                                                >
                                                    <label
                                                        :for="`cfg-${field.meta_key}`"
                                                        class="font-medium text-sm m-0"
                                                        >{{ field.label }}</label
                                                    >
                                                    <p
                                                        v-if="field.hint"
                                                        class="m-0 text-xs text-color-secondary"
                                                    >
                                                        {{ field.hint }}
                                                    </p>
                                                    <InputText
                                                        :id="`cfg-${field.meta_key}`"
                                                        v-model="formValues[field.meta_key]"
                                                        class="w-full"
                                                        size="small"
                                                        fluid
                                                        :aria-label="field.label"
                                                    />
                                                </div>
                                            </template>
                                        </div>
                                    
                                    </TabPanel>

                                    <TabPanel value="layout">
                                        <div class="cfg-layout-stack">
                                            <p class="m-0 text-xs text-color-secondary leading-relaxed">
                                                Atur tampilan shell aplikasi: sidebar, header, tipografi, dan padding area
                                                modul.
                                            </p>

                                            <!-- ── Sidebar ── -->
                                            <section class="cfg-layout-card">
                                                <div class="cfg-layout-card__head">
                                                    <div class="cfg-layout-card__title-row">
                                                        <span
                                                            class="cfg-layout-card__icon cfg-layout-card__icon--sidebar"
                                                            aria-hidden="true"
                                                        >
                                                            <i class="pi pi-objects-column" />
                                                        </span>
                                                        <h2 class="cfg-layout-card__title">Sidebar</h2>
                                                    </div>
                                                    <Button
                                                        label="Reset sidebar"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="
                                                            resetFieldsByKeys([
                                                                ...SIDEBAR_BG_META_KEYS,
                                                                ...SIDEBAR_DIM_META_KEYS,
                                                                ...SIDEBAR_ADVANCED_META_KEYS,
                                                                'ui-sidebar-border',
                                                            ])
                                                        "
                                                    />
                                                </div>

                                                <div
                                                    class="cfg-layout-hero-preview mb-3"
                                                    :style="sidebarBgPreviewStyle"
                                                    aria-hidden="true"
                                                >
                                                    <div class="cfg-layout-hero-preview__overlay">
                                                        <span class="cfg-layout-hero-preview__title"
                                                            >Pratinjau Sidebar</span
                                                        >
                                                        <span class="cfg-layout-hero-preview__cta">
                                                            Pratinjau
                                                            <i class="pi pi-arrow-right text-xs" aria-hidden="true" />
                                                        </span>
                                                    </div>
                                                </div>

                                                <template
                                                    v-for="field in fieldsByMetaKeys(['ui-sidebar-bg-mode'])"
                                                    :key="field.meta_key"
                                                >
                                                    <div class="flex flex-column gap-2 mb-3 min-w-0">
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                    </div>
                                                </template>

                                                <div class="cfg-fields-grid mb-3">
                                                    <CfgColorField
                                                        v-for="field in fieldsByMetaKeys(
                                                            isSidebarGradientMode
                                                                ? ['ui-sidebar-bg', 'ui-sidebar-bg-end']
                                                                : ['ui-sidebar-bg'],
                                                        )"
                                                        :key="field.meta_key"
                                                        :field="field"
                                                        :model-value="formValues[field.meta_key]"
                                                        @update:model-value="
                                                            (v) => (formValues[field.meta_key] = v)
                                                        "
                                                    />
                                                </div>

                                                <template v-if="isSidebarGradientMode">
                                                    <div
                                                        v-for="field in fieldsByMetaKeys(['ui-sidebar-bg-angle'])"
                                                        :key="field.meta_key"
                                                        class="flex flex-column gap-2 mb-3"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                    </div>
                                                </template>

                                                <div class="cfg-fields-grid mb-3">
                                                    <div
                                                        v-for="field in fieldsByMetaKeys(SIDEBAR_DIM_META_KEYS)"
                                                        :key="field.meta_key"
                                                        class="flex flex-column gap-2 min-w-0"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <InputText
                                                            :id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            class="w-full font-mono text-sm"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                        <span
                                                            v-if="field.css_var"
                                                            class="text-xs text-color-secondary font-mono"
                                                            >{{ field.css_var }}</span
                                                        >
                                                    </div>
                                                </div>

                                                <div class="cfg-border-toggle mb-3">
                                                    <div>
                                                        <span class="font-medium text-sm block"
                                                            >Garis Tepi Sidebar</span
                                                        >
                                                        <span class="text-xs text-color-secondary"
                                                            >Aktifkan border kanan</span
                                                        >
                                                    </div>
                                                    <ToggleSwitch
                                                        v-model="sidebarBorderEnabled"
                                                        aria-label="Aktifkan border kanan"
                                                    />
                                                </div>

                                                <div
                                                    v-if="sidebarBorderEnabled && fieldByKey['ui-sidebar-border']"
                                                    class="mb-3 max-w-md"
                                                >
                                                    <CfgColorField
                                                        :field="fieldByKey['ui-sidebar-border']"
                                                        :model-value="formValues['ui-sidebar-border']"
                                                        @update:model-value="
                                                            (v) => (formValues['ui-sidebar-border'] = v)
                                                        "
                                                    />
                                                </div>

                                                <Fieldset
                                                    v-model:collapsed="sidebarAdvancedCollapsed"
                                                    legend="Warna Menu (Lanjutan)"
                                                    toggleable
                                                    class="cfg-layout-fieldset mt-1 border-none p-0"
                                                >
                                                    <div class="cfg-fields-grid pt-2">
                                                        <template
                                                            v-for="field in fieldsByMetaKeys(
                                                                SIDEBAR_ADVANCED_META_KEYS,
                                                            )"
                                                            :key="field.meta_key"
                                                        >
                                                            <CfgColorField
                                                                v-if="field.input === 'color'"
                                                                :field="field"
                                                                :model-value="formValues[field.meta_key]"
                                                                @update:model-value="
                                                                    (v) => (formValues[field.meta_key] = v)
                                                                "
                                                            />
                                                            <div
                                                                v-else-if="field.input === 'select'"
                                                                class="flex flex-column gap-2 min-w-0 sm:col-span-2"
                                                            >
                                                                <label
                                                                    :for="`cfg-${field.meta_key}`"
                                                                    class="font-medium text-sm m-0"
                                                                    >{{ field.label }}</label
                                                                >
                                                                <Select
                                                                    :input-id="`cfg-${field.meta_key}`"
                                                                    v-model="formValues[field.meta_key]"
                                                                    :options="field.select_options ?? []"
                                                                    option-label="label"
                                                                    option-value="value"
                                                                    class="w-full"
                                                                    size="small"
                                                                    fluid
                                                                />
                                                                <div
                                                                    v-if="
                                                                        field.meta_key === 'ui-sidebar-icon-shape'
                                                                    "
                                                                    class="flex align-items-center gap-2 text-color-secondary"
                                                                >
                                                                    <span class="text-xs">Pratinjau:</span>
                                                                    <AppMenuIcon
                                                                        icon="pi pi-inbox"
                                                                        :shape="
                                                                            formValues[field.meta_key] || 'plain'
                                                                        "
                                                                    />
                                                                    <AppMenuIcon
                                                                        icon="pi pi-cog"
                                                                        :shape="
                                                                            formValues[field.meta_key] || 'plain'
                                                                        "
                                                                    />
                                                                </div>
                                                            </div>
                                                        </template>
                                                    </div>
                                                </Fieldset>
                                            </section>

                                            <!-- ── Header ── -->
                                            <section class="cfg-layout-card">
                                                <div class="cfg-layout-card__head">
                                                    <div class="cfg-layout-card__title-row">
                                                        <span
                                                            class="cfg-layout-card__icon cfg-layout-card__icon--header"
                                                            aria-hidden="true"
                                                        >
                                                            <i class="pi pi-window-maximize" />
                                                        </span>
                                                        <h2 class="cfg-layout-card__title">Header</h2>
                                                    </div>
                                                    <Button
                                                        label="Reset header"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="
                                                            resetFieldsByKeys([
                                                                ...HEADER_BG_META_KEYS,
                                                                ...HEADER_COLOR_META_KEYS,
                                                                ...HEADER_TAB_META_KEYS,
                                                            ])
                                                        "
                                                    />
                                                </div>

                                                <div
                                                    class="cfg-layout-hero-preview mb-3"
                                                    :style="headerBgPreviewStyle"
                                                    aria-hidden="true"
                                                >
                                                    <div class="cfg-layout-hero-preview__overlay">
                                                        <span class="cfg-layout-hero-preview__title"
                                                            >Pratinjau Header</span
                                                        >
                                                    </div>
                                                </div>

                                                <template
                                                    v-for="field in fieldsByMetaKeys(['ui-header-bg-mode'])"
                                                    :key="field.meta_key"
                                                >
                                                    <div class="flex flex-column gap-2 mb-3 min-w-0">
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                    </div>
                                                </template>

                                                <div class="cfg-fields-grid mb-3">
                                                    <CfgColorField
                                                        v-for="field in fieldsByMetaKeys(
                                                            isHeaderGradientMode
                                                                ? ['ui-header-bg', 'ui-header-bg-end']
                                                                : ['ui-header-bg'],
                                                        )"
                                                        :key="field.meta_key"
                                                        :field="field"
                                                        :model-value="formValues[field.meta_key]"
                                                        @update:model-value="
                                                            (v) => (formValues[field.meta_key] = v)
                                                        "
                                                    />
                                                </div>

                                                <template v-if="isHeaderGradientMode">
                                                    <div
                                                        v-for="field in fieldsByMetaKeys(['ui-header-bg-angle'])"
                                                        :key="field.meta_key"
                                                        class="flex flex-column gap-2 mb-3"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                    </div>
                                                </template>

                                                <div class="cfg-layout-subcard mb-3">
                                                    <h3 class="cfg-layout-subcard__title">Tab Modul</h3>
                                                    <div class="cfg-fields-grid">
                                                        <div
                                                            v-for="field in headerFieldsByKeys(HEADER_TAB_META_KEYS)"
                                                            :key="field.meta_key"
                                                            class="flex flex-column gap-2 min-w-0 sm:col-span-2"
                                                        >
                                                            <label
                                                                :for="`cfg-${field.meta_key}`"
                                                                class="font-medium text-sm m-0"
                                                                >{{ field.label }}</label
                                                            >
                                                            <p
                                                                v-if="field.hint"
                                                                class="m-0 text-xs text-color-secondary"
                                                            >
                                                                {{ field.hint }}
                                                            </p>
                                                            <p
                                                                v-if="
                                                                    field.meta_key === FW_HEADER_TABS_KEEP_ALIVE_META &&
                                                                    !previewHeaderTabsVisible
                                                                "
                                                                class="m-0 text-xs text-orange-500"
                                                            >
                                                                State tab otomatis diset tidak aktif karena strip tab modul
                                                                disembunyikan.
                                                            </p>
                                                            <Select
                                                                :input-id="`cfg-${field.meta_key}`"
                                                                v-model="formValues[field.meta_key]"
                                                                :options="field.select_options ?? []"
                                                                option-label="label"
                                                                option-value="value"
                                                                class="w-full"
                                                                size="small"
                                                                fluid
                                                                :disabled="
                                                                    field.meta_key === FW_HEADER_TABS_KEEP_ALIVE_META &&
                                                                    !previewHeaderTabsVisible
                                                                "
                                                                :aria-label="field.label"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>

                                                <div class="cfg-layout-subcard">
                                                    <h3 class="cfg-layout-subcard__title">Warna &amp; Bayangan</h3>
                                                    <div class="cfg-fields-grid">
                                                        <CfgColorField
                                                            v-for="field in fieldsByMetaKeys([
                                                                'ui-header-bg-left',
                                                                'ui-header-bg-toggle',
                                                                'ui-header-text',
                                                                'ui-header-text-muted',
                                                                'ui-header-border',
                                                            ])"
                                                            :key="field.meta_key"
                                                            :field="field"
                                                            :model-value="formValues[field.meta_key]"
                                                            @update:model-value="
                                                                (v) => (formValues[field.meta_key] = v)
                                                            "
                                                        />
                                                        <div
                                                            v-for="field in fieldsByMetaKeys([
                                                                'ui-header-shadow',
                                                                'ui-header-height',
                                                            ])"
                                                            :key="field.meta_key"
                                                            class="flex flex-column gap-2 min-w-0 sm:col-span-2"
                                                        >
                                                            <label
                                                                :for="`cfg-${field.meta_key}`"
                                                                class="font-medium text-sm m-0"
                                                                >{{ field.label }}</label
                                                            >
                                                            <Select
                                                                v-if="field.input === 'select'"
                                                                :input-id="`cfg-${field.meta_key}`"
                                                                v-model="formValues[field.meta_key]"
                                                                :options="field.select_options ?? []"
                                                                option-label="label"
                                                                option-value="value"
                                                                class="w-full"
                                                                size="small"
                                                                fluid
                                                                :aria-label="field.label"
                                                            />
                                                            <InputText
                                                                v-else
                                                                :id="`cfg-${field.meta_key}`"
                                                                v-model="formValues[field.meta_key]"
                                                                class="w-full font-mono text-sm"
                                                                size="small"
                                                                fluid
                                                                :aria-label="field.label"
                                                            />
                                                            <span
                                                                v-if="field.css_var"
                                                                class="text-xs text-color-secondary font-mono"
                                                                >{{ field.css_var }}</span
                                                            >
                                                        </div>
                                                    </div>
                                                </div>
                                            </section>

                                            <!-- ── Tipografi ── -->
                                            <section class="cfg-layout-card">
                                                <div class="cfg-layout-card__head">
                                                    <div class="cfg-layout-card__title-row">
                                                        <span
                                                            class="cfg-layout-card__icon cfg-layout-card__icon--typo"
                                                            aria-hidden="true"
                                                        >
                                                            <i class="pi pi-language" />
                                                        </span>
                                                        <h2 class="cfg-layout-card__title">Tipografi</h2>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetFieldsByKeys(TYPOGRAPHY_META_KEYS)"
                                                    />
                                                </div>

                                                <div class="cfg-layout-typo-grid">
                                                    <div class="cfg-fields-grid min-w-0">
                                                        <div
                                                            v-for="field in fieldsByMetaKeys(TYPOGRAPHY_META_KEYS)"
                                                            :key="field.meta_key"
                                                            class="flex flex-column gap-2 min-w-0"
                                                            :class="{
                                                                'sm:col-span-2': field.input === 'font',
                                                            }"
                                                        >
                                                            <label
                                                                :for="`cfg-${field.meta_key}`"
                                                                class="font-medium text-sm m-0"
                                                                >{{ field.label }}</label
                                                            >
                                                            <template v-if="field.input === 'font'">
                                                                <Select
                                                                    :input-id="`cfg-${field.meta_key}`"
                                                                    v-model="formValues[field.meta_key]"
                                                                    :options="fontSelectOptions"
                                                                    option-label="label"
                                                                    option-value="value"
                                                                    class="w-full"
                                                                    size="small"
                                                                    fluid
                                                                    :aria-label="field.label"
                                                                />
                                                                <div
                                                                    class="flex flex-column gap-2 w-full min-w-0 mt-1"
                                                                >
                                                                    <label
                                                                        for="cfg-google-font-custom"
                                                                        class="font-medium text-sm m-0"
                                                                    >
                                                                        Google Font kustom
                                                                    </label>
                                                                    <div
                                                                        class="flex flex-wrap align-items-end gap-2 w-full min-w-0"
                                                                    >
                                                                        <InputText
                                                                            id="cfg-google-font-custom"
                                                                            v-model="customGoogleFontName"
                                                                            class="flex-1 min-w-0"
                                                                            size="small"
                                                                            fluid
                                                                            placeholder="Contoh: Poppins"
                                                                            autocomplete="off"
                                                                            aria-label="Nama Google Font kustom"
                                                                            @keyup.enter="applyCustomGoogleFont"
                                                                        />
                                                                        <Button
                                                                            label="Muat font"
                                                                            icon="pi pi-cloud-download"
                                                                            size="small"
                                                                            severity="secondary"
                                                                            @click="applyCustomGoogleFont"
                                                                        />
                                                                    </div>
                                                                    <span class="text-xs text-color-secondary">
                                                                        Ketik nama font di Google Fonts (bukan URL), lalu
                                                                        Muat font — font masuk ke daftar pilihan di atas.
                                                                        Klik Simpan agar permanen. Opsi sistem tidak
                                                                        memakai layanan eksternal.
                                                                    </span>
                                                                </div>
                                                            </template>
                                                            <Select
                                                                v-else-if="field.input === 'select'"
                                                                :input-id="`cfg-${field.meta_key}`"
                                                                v-model="formValues[field.meta_key]"
                                                                :options="field.select_options ?? []"
                                                                option-label="label"
                                                                option-value="value"
                                                                class="w-full"
                                                                size="small"
                                                                fluid
                                                                :aria-label="field.label"
                                                            />
                                                            <InputText
                                                                v-else
                                                                :id="`cfg-${field.meta_key}`"
                                                                v-model="formValues[field.meta_key]"
                                                                class="w-full font-mono text-sm"
                                                                size="small"
                                                                fluid
                                                                :aria-label="field.label"
                                                            />
                                                            <span
                                                                v-if="field.css_var"
                                                                class="text-xs text-color-secondary font-mono"
                                                                >{{ field.css_var }}</span
                                                            >
                                                        </div>
                                                    </div>

                                                    <aside
                                                        class="cfg-typo-preview"
                                                        :style="typographyPreviewStyle"
                                                        aria-hidden="true"
                                                    >
                                                        <span class="cfg-typo-preview__label"
                                                            >Pratinjau Tipografi</span
                                                        >
                                                        <p class="cfg-typo-preview__sample m-0">
                                                            Aa Contoh Teks Aplikasi
                                                        </p>
                                                        <p class="cfg-typo-preview__body m-0">
                                                            Teks modul memakai ukuran medium. Pastikan kontras tetap
                                                            nyaman dibaca.
                                                        </p>
                                                        <div class="cfg-typo-preview__actions">
                                                            <span
                                                                class="cfg-typo-preview__btn cfg-typo-preview__btn--primary"
                                                                >Primary</span
                                                            >
                                                            <span
                                                                class="cfg-typo-preview__btn cfg-typo-preview__btn--secondary"
                                                                >Secondary</span
                                                            >
                                                        </div>
                                                    </aside>
                                                </div>
                                            </section>

                                            <!-- ── Shell (radius, footer, filter) ── -->
                                            <section class="cfg-layout-card">
                                                <div class="cfg-layout-card__head">
                                                    <div class="cfg-layout-card__title-row">
                                                        <span
                                                            class="cfg-layout-card__icon cfg-layout-card__icon--typo"
                                                            aria-hidden="true"
                                                        >
                                                            <i class="pi pi-stop" />
                                                        </span>
                                                        <h2 class="cfg-layout-card__title">Shell &amp; Spacing</h2>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetFieldsByKeys(SHELL_META_KEYS)"
                                                    />
                                                </div>
                                                <p class="m-0 mb-3 text-xs text-color-secondary leading-relaxed">
                                                    Radius global untuk Card/Dialog, tinggi footer, dan lebar panel
                                                    filter kanan. Setelah disimpan, nilai ini mengalahkan data-style
                                                    untuk radius.
                                                </p>
                                                <div class="cfg-fields-grid">
                                                    <div
                                                        v-for="field in fieldsByMetaKeys(SHELL_META_KEYS)"
                                                        :key="field.meta_key"
                                                        class="flex flex-column gap-2 min-w-0"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                        <span
                                                            v-if="field.hint"
                                                            class="text-xs text-color-secondary"
                                                            >{{ field.hint }}</span
                                                        >
                                                        <span
                                                            v-if="field.css_var"
                                                            class="text-xs text-color-secondary font-mono"
                                                            >{{ field.css_var }}</span
                                                        >
                                                    </div>
                                                </div>
                                            </section>

                                            <!-- ── Default organisasi ── -->
                                            <section class="cfg-layout-card">
                                                <div class="cfg-layout-card__head">
                                                    <div class="cfg-layout-card__title-row">
                                                        <span
                                                            class="cfg-layout-card__icon cfg-layout-card__icon--typo"
                                                            aria-hidden="true"
                                                        >
                                                            <i class="pi pi-building" />
                                                        </span>
                                                        <h2 class="cfg-layout-card__title">Default Organisasi</h2>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetFieldsByKeys(ORG_DEFAULTS_META_KEYS)"
                                                    />
                                                </div>
                                                <p class="m-0 mb-3 text-xs text-color-secondary leading-relaxed">
                                                    Dipakai untuk pengguna yang belum memilih tema sendiri, atau belum
                                                    mengatur layout menu di profil.
                                                </p>
                                                <div class="cfg-fields-grid">
                                                    <div
                                                        v-for="field in fieldsByMetaKeys(ORG_DEFAULTS_META_KEYS)"
                                                        :key="field.meta_key"
                                                        class="flex flex-column gap-2 min-w-0"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                        <span
                                                            v-if="field.hint"
                                                            class="text-xs text-color-secondary"
                                                            >{{ field.hint }}</span
                                                        >
                                                    </div>
                                                </div>
                                            </section>

                                            <Message
                                                severity="info"
                                                variant="simple"
                                                size="small"
                                                class="w-full cfg-tema-tips"
                                                icon="pi pi-lightbulb"
                                            >
                                                Tips: Sesuaikan warna, ukuran, dan spacing sesuai kebutuhan agar
                                                tampilan aplikasi konsisten dan nyaman digunakan.
                                            </Message>
                                        </div>
                                    </TabPanel>

                                    <TabPanel value="komponen">
                                        <div class="cfg-komponen-stack">
                                            <section class="cfg-tema-block">
                                                <div class="cfg-section-head">
                                                    <div>
                                                        <h2>Form &amp; Kontrol</h2>
                                                        <p class="m-0 mt-1 text-xs text-color-secondary">
                                                            Bentuk global, lalu satu set lengkap per state input (normal /
                                                            focused / readonly / disabled).
                                                        </p>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetFieldsByKeys(FORM_META_KEYS)"
                                                    />
                                                </div>

                                                <h3 class="cfg-tema-subsection__title">Pengaturan Global</h3>
                                                <div class="cfg-form-global-grid mb-3">
                                                    <article
                                                        v-for="field in formFieldsByKeys(FORM_GLOBAL_META_KEYS)"
                                                        :key="field.meta_key"
                                                        class="cfg-form-global-card"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        >
                                                            <template #value="{ value, placeholder }">
                                                                <span
                                                                    class="inline-flex align-items-center gap-2 min-w-0"
                                                                >
                                                                    <i
                                                                        v-if="FORM_GLOBAL_FIELD_ICONS[field.meta_key]"
                                                                        :class="FORM_GLOBAL_FIELD_ICONS[field.meta_key]"
                                                                        class="text-color-secondary shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span class="truncate">{{
                                                                        field.select_options?.find(
                                                                            (o) => o.value === value,
                                                                        )?.label ??
                                                                        value ??
                                                                        placeholder
                                                                    }}</span>
                                                                </span>
                                                            </template>
                                                            <template #option="{ option }">
                                                                <span
                                                                    class="inline-flex align-items-center gap-2"
                                                                >
                                                                    <i
                                                                        v-if="
                                                                            FORM_GLOBAL_FIELD_ICONS[field.meta_key]
                                                                        "
                                                                        :class="
                                                                            FORM_GLOBAL_FIELD_ICONS[field.meta_key]
                                                                        "
                                                                        class="text-color-secondary"
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span>{{ option.label }}</span>
                                                                </span>
                                                            </template>
                                                        </Select>
                                                    </article>
                                                </div>

                                                <Message
                                                    severity="info"
                                                    variant="simple"
                                                    size="small"
                                                    class="w-full mb-4"
                                                    icon="pi pi-info-circle"
                                                >
                                                    Mode terang mengikuti tema agar kontras optimal; mode gelap menyesuaikan
                                                    otomatis.
                                                </Message>

                                                <h3 class="cfg-tema-subsection__title">State Input</h3>
                                                <div class="cfg-form-state-layout">
                                                    <nav
                                                        class="cfg-form-state-nav"
                                                        aria-label="Pilih state input"
                                                    >
                                                        <button
                                                            v-for="state in FW_FORM_STATES"
                                                            :key="state"
                                                            type="button"
                                                            class="cfg-form-state-nav__item"
                                                            :class="{
                                                                'cfg-form-state-nav__item--active':
                                                                    activeFormState === state,
                                                            }"
                                                            @click="activeFormState = state"
                                                        >
                                                            {{ FW_FORM_STATE_LABELS[state] }}
                                                        </button>
                                                    </nav>

                                                    <div class="cfg-form-state-panel">
                                                        <div class="cfg-form-state-panel__head">
                                                            <div class="min-w-0">
                                                                <h4 class="cfg-form-state-panel__title">
                                                                    {{ FW_FORM_STATE_LABELS[activeFormState] }}
                                                                </h4>
                                                                <p
                                                                    class="m-0 mt-1 text-xs text-color-secondary"
                                                                >
                                                                    {{ FW_FORM_STATE_HINTS[activeFormState] }}
                                                                </p>
                                                            </div>
                                                            <Button
                                                                label="Reset"
                                                                icon="pi pi-refresh"
                                                                link
                                                                size="small"
                                                                class="shrink-0 p-0"
                                                                @click="
                                                                    resetFieldsByKeys(
                                                                        FORM_STATE_META_KEYS[activeFormState],
                                                                    )
                                                                "
                                                            />
                                                        </div>

                                                        <div class="cfg-form-state-panel__fields">
                                                            <template
                                                                v-for="field in formFieldsByKeys(
                                                                    FORM_STATE_META_KEYS[activeFormState],
                                                                )"
                                                                :key="field.meta_key"
                                                            >
                                                                <div
                                                                    v-if="field.input === 'select'"
                                                                    class="flex flex-column gap-2 min-w-0"
                                                                >
                                                                    <label
                                                                        :for="`cfg-${field.meta_key}`"
                                                                        class="font-medium text-sm m-0"
                                                                        >{{ field.label }}</label
                                                                    >
                                                                    <Select
                                                                        :input-id="`cfg-${field.meta_key}`"
                                                                        v-model="formValues[field.meta_key]"
                                                                        :options="field.select_options ?? []"
                                                                        option-label="label"
                                                                        option-value="value"
                                                                        class="w-full"
                                                                        size="small"
                                                                        fluid
                                                                        :aria-label="field.label"
                                                                    />
                                                                </div>
                                                                <CfgOptionalColorField
                                                                    v-else
                                                                    hide-hint
                                                                    :field="field"
                                                                    :model-value="formValues[field.meta_key]"
                                                                    :fallback-color="
                                                                        field.meta_key.includes('border-color')
                                                                            ? '#512da7'
                                                                            : '#f8fafc'
                                                                    "
                                                                    @update:model-value="
                                                                        (v) => (formValues[field.meta_key] = v)
                                                                    "
                                                                />
                                                            </template>
                                                        </div>

                                                        <div class="cfg-form-state-preview">
                                                            <span class="cfg-form-state-preview__label"
                                                                >Preview</span
                                                            >
                                                            <div
                                                                class="cfg-form-state-preview__box"
                                                                :style="activeFormStatePreviewStyle"
                                                                aria-hidden="true"
                                                            >
                                                                {{ activeFormStatePreviewLabel }}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </section>

                                            <section class="cfg-tema-block">
                                                <div class="cfg-section-head">
                                                    <div>
                                                        <h2>Style Tabel Default</h2>
                                                        <p class="m-0 mt-1 text-xs text-color-secondary">
                                                            Berlaku untuk semua AppTable di modul.
                                                        </p>
                                                    </div>
                                                    <Button
                                                        label="Reset default"
                                                        icon="pi pi-refresh"
                                                        link
                                                        size="small"
                                                        class="shrink-0 p-0"
                                                        @click="resetFieldsByKeys(TABLE_META_KEYS)"
                                                    />
                                                </div>
                                                <div class="cfg-fields-grid">
                                                    <div
                                                        v-for="field in tableFieldsByKeys(
                                                            TABLE_META_KEYS.filter(
                                                                (k) => !TABLE_COLOR_META_KEYS.includes(k),
                                                            ),
                                                        )"
                                                        :key="field.meta_key"
                                                        class="flex flex-column gap-2 min-w-0"
                                                    >
                                                        <label
                                                            :for="`cfg-${field.meta_key}`"
                                                            class="font-medium text-sm m-0"
                                                            >{{ field.label }}</label
                                                        >
                                                        <p
                                                            v-if="field.hint"
                                                            class="m-0 text-xs text-color-secondary"
                                                        >
                                                            {{ field.hint }}
                                                        </p>
                                                        <Select
                                                            :input-id="`cfg-${field.meta_key}`"
                                                            v-model="formValues[field.meta_key]"
                                                            :options="field.select_options ?? []"
                                                            option-label="label"
                                                            option-value="value"
                                                            class="w-full"
                                                            size="small"
                                                            fluid
                                                            :aria-label="field.label"
                                                        />
                                                    </div>
                                                    <CfgColorField
                                                        v-for="field in tableFieldsByKeys([
                                                            FW_TABLE_HEADER_BG_META,
                                                        ])"
                                                        :key="field.meta_key"
                                                        :field="field"
                                                        :model-value="formValues[field.meta_key]"
                                                        @update:model-value="
                                                            (v) => (formValues[field.meta_key] = v)
                                                        "
                                                    />
                                                    <CfgOptionalColorField
                                                        v-for="field in tableFieldsByKeys([
                                                            FW_TABLE_HEADER_BG_DARK_META,
                                                        ])"
                                                        :key="field.meta_key"
                                                        :field="field"
                                                        :model-value="formValues[field.meta_key]"
                                                        @update:model-value="
                                                            (v) => (formValues[field.meta_key] = v)
                                                        "
                                                    />
                                                </div>
                                            </section>

                                            <Message
                                                severity="info"
                                                variant="simple"
                                                size="small"
                                                class="w-full cfg-tema-tips"
                                                icon="pi pi-lightbulb"
                                            >
                                                Tips: Gunakan token warna dan ukuran yang konsisten agar antarmuka
                                                terlihat profesional dan mudah dipelihara.
                                            </Message>
                                        </div>
                                    </TabPanel>

                                    <TabPanel value="environment">
                                        <CfgEnvSecretGenerator />
                                    </TabPanel>
                                </TabPanels>
                            </Tabs>
                        </div>
                    </div>

                    <aside
                        v-if="!isEnvTab"
                        class="cfg-preview-col cfg-preview-shell"
                        aria-label="Pratinjau tampilan"
                    >
                        <p class="cfg-preview-shell__title">Pratinjau langsung</p>
                        <div class="cfg-preview-frame" :style="previewFrameStyle">
                            <header class="cfg-preview-headerbar" aria-hidden="true">
                                <div class="cfg-preview-headerbar-brand">
                                    <i class="pi pi-th-large" aria-hidden="true" />
                                </div>
                                <span class="cfg-preview-headerbar-title">Halaman Modul</span>
                                <div class="cfg-preview-headerbar-actions">
                                    <i
                                        v-if="!previewHeaderTabsVisible"
                                        class="pi pi-clone text-sm"
                                        aria-hidden="true"
                                        title="Daftar tab (pratinjau)"
                                    />
                                    <i class="pi pi-bell" aria-hidden="true" />
                                    <span class="cfg-preview-headerbar-avatar" />
                                </div>
                            </header>
                            <div
                                v-if="previewHeaderTabsVisible"
                                class="cfg-preview-tabbar"
                                aria-hidden="true"
                            >
                                <span class="cfg-preview-tab cfg-preview-tab--active">Dashboard</span>
                                <span class="cfg-preview-tab">Modul contoh</span>
                            </div>
                            <div class="cfg-preview-body-row">
                            <nav class="cfg-preview-sidebar" aria-hidden="true">
                        <div class="cfg-preview-sidebar-item cfg-preview-sidebar-item--active">
                            <i class="pi pi-th-large" aria-hidden="true" />
                            <span>Dashboard</span>
                        </div>
                        <div class="cfg-preview-sidebar-item">
                            <i class="pi pi-chart-line" aria-hidden="true" />
                            <span>Analytics</span>
                        </div>
                        <div class="cfg-preview-sidebar-item">
                            <i class="pi pi-file" aria-hidden="true" />
                            <span>Docs</span>
                        </div>
                        <div class="cfg-preview-sidebar-item mt-auto">
                            <i class="pi pi-question-circle" aria-hidden="true" />
                            <span>Help</span>
                        </div>
                    </nav>
                    <div class="cfg-preview-main">
                        <div class="cfg-preview-body">
                            <div class="flex align-items-center justify-content-between gap-2 mb-3">
                                <span class="font-semibold text-sm">Pratinjau Langsung</span>
                                <Button label="New Action" icon="pi pi-plus" size="small" class="text-xs" />
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
                                <div class="cfg-preview-stat">
                                    <span class="text-xs text-color-secondary block">Total Users</span>
                                    <span class="font-bold text-lg block">2,543</span>
                                    <span class="text-xs text-green-600">↑ 12%</span>
                                </div>
                                <div class="cfg-preview-stat">
                                    <span class="text-xs text-color-secondary block">Sessions</span>
                                    <span class="font-bold text-lg block">841</span>
                                    <span class="text-xs text-red-500">↓ 3%</span>
                                </div>
                                <div class="cfg-preview-stat">
                                    <span class="text-xs text-color-secondary block">Load</span>
                                    <span class="font-bold text-lg block">24%</span>
                                    <span
                                        class="block mt-1 border-round surface-200 overflow-hidden"
                                        style="height: 4px"
                                        aria-hidden="true"
                                    >
                                        <span
                                            class="block h-full"
                                            style="width: 24%; background: var(--fw-accent)"
                                        />
                                    </span>
                                </div>
                            </div>
                            <div class="cfg-preview-soft mb-3" aria-hidden="true">
                                <span class="cfg-preview-soft__label">Badge soft</span>
                                <div class="cfg-preview-soft__row">
                                    <span
                                        v-for="badge in softPreviewBadges"
                                        :key="`soft-badge-${badge.id}`"
                                        class="cfg-preview-soft__pill"
                                        :style="{
                                            background: badge.soft,
                                            color: badge.solid,
                                        }"
                                    >
                                        {{ badge.label }}
                                    </span>
                                </div>
                            </div>
                            <div
                                class="cfg-table-preview mb-3"
                                :class="tablePreviewClass"
                                role="presentation"
                                aria-hidden="true"
                            >
                                <table
                                    class="cfg-table-preview__grid w-full"
                                    :style="{
                                        fontSize: formValues[FW_TABLE_FONT_SIZE_META] || undefined,
                                        '--cfg-preview-row-height': tableStyleFromFormValues(formValues).rowHeight,
                                    }"
                                >
                                    <thead>
                                        <tr>
                                            <th :style="tablePreviewHeaderStyle">No.</th>
                                            <th :style="tablePreviewHeaderStyle">
                                                Nama
                                                <i
                                                    v-if="formValues['ui-table-sort-enabled'] === '1'"
                                                    class="pi pi-sort-alt text-color-secondary ml-1"
                                                    aria-hidden="true"
                                                />
                                            </th>
                                            <th :style="tablePreviewHeaderStyle">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr>
                                            <td>1</td>
                                            <td>Contoh baris</td>
                                            <td><span class="cfg-table-preview__tag">Aktif</span></td>
                                        </tr>
                                        <tr>
                                            <td>2</td>
                                            <td>Data lain</td>
                                            <td><span class="cfg-table-preview__tag cfg-table-preview__tag--muted">Draft</span></td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div class="cfg-form-preview mb-3" role="presentation" aria-hidden="true">
                                <span class="cfg-form-preview__label">Form &amp; kontrol</span>
                                <div class="cfg-form-preview__row">
                                    <span class="cfg-form-preview__field" :style="formPreviewStyles.input">
                                        Input normal
                                    </span>
                                    <span class="cfg-form-preview__field" :style="formPreviewStyles.focus">
                                        Fokus
                                    </span>
                                </div>
                                <div class="cfg-form-preview__row">
                                    <span class="cfg-form-preview__field" :style="formPreviewStyles.readonly">
                                        Readonly
                                    </span>
                                    <span class="cfg-form-preview__field" :style="formPreviewStyles.disabled">
                                        Disabled
                                    </span>
                                </div>
                                <div class="cfg-form-preview__row">
                                    <span class="cfg-form-preview__button" :style="formPreviewStyles.button">
                                        <i class="pi pi-check text-xs" aria-hidden="true" />
                                        Simpan
                                    </span>
                                    <span
                                        class="cfg-form-preview__field cfg-form-preview__field--select"
                                        :style="formPreviewStyles.input"
                                    >
                                        Pilihan
                                        <i class="pi pi-chevron-down text-xs" aria-hidden="true" />
                                    </span>
                                </div>
                            </div>
                            <div class="cfg-preview-placeholder text-xs">
                                Warna tema, kartu, style tabel (AppTable), dan form &amp; kontrol.
                            </div>
                        </div>
                    </div>
                            </div>
                        </div>
                    </aside>
                </div>
            </template>
        </Card>

        <Dialog
            v-model:visible="showExportJson"
            header="Export Konfigurasi Tampilan"
            modal
            :style="{ width: 'min(640px, 95vw)' }"
            :closable="true"
        >
            <div class="flex flex-column gap-3">
                <p class="m-0 text-sm text-color-secondary">
                    Salin atau unduh JSON berikut. Path logo disertakan; berkas logo tidak ikut di dalam JSON.
                </p>
                <div class="flex flex-wrap gap-2">
                    <Button
                        label="Salin"
                        icon="pi pi-copy"
                        severity="secondary"
                        variant="outlined"
                        size="small"
                        @click="copyExportJson"
                    />
                    <Button
                        label="Unduh file"
                        icon="pi pi-download"
                        severity="secondary"
                        variant="outlined"
                        size="small"
                        @click="downloadExportJson"
                    />
                </div>
                <Textarea
                    :model-value="exportJsonContent"
                    rows="16"
                    readonly
                    fluid
                    class="font-mono text-sm"
                    aria-label="JSON konfigurasi tampilan"
                />
            </div>
        </Dialog>

        <Dialog
            v-model:visible="showImportJson"
            header="Import Konfigurasi Tampilan"
            modal
            :style="{ width: 'min(640px, 95vw)' }"
            :closable="true"
        >
            <div class="flex flex-column gap-3">
                <Message severity="info" variant="simple" size="small" class="w-full">
                    Tempel JSON hasil export atau pilih file .json. Nilai tampilan dan path logo akan
                    ditimpa; unggah berkas logo secara terpisah bila perlu.
                </Message>
                <div class="flex flex-wrap align-items-center gap-2">
                    <label
                        for="cfg-import-json-file"
                        class="p-button p-component p-button-outlined p-button-secondary p-button-sm inline-flex align-items-center gap-2 cursor-pointer m-0"
                    >
                        <i class="pi pi-folder-open" aria-hidden="true" />
                        <span>Pilih file JSON</span>
                    </label>
                    <input
                        id="cfg-import-json-file"
                        type="file"
                        accept="application/json,.json"
                        class="hidden"
                        aria-label="Pilih file JSON konfigurasi"
                        @change="onImportJsonFileChange"
                    />
                </div>
                <Textarea
                    id="cfg-import-json"
                    v-model="importJsonPayload"
                    rows="14"
                    fluid
                    class="font-mono text-sm"
                    placeholder='{"schema":"fw-appearance-config","version":1,...}'
                    aria-label="JSON konfigurasi untuk diimpor"
                />
            </div>
            <template #footer>
                <Button
                    label="Batal"
                    severity="secondary"
                    variant="outlined"
                    size="small"
                    @click="showImportJson = false"
                />
                <Button
                    label="Impor"
                    icon="pi pi-upload"
                    size="small"
                    :loading="importing"
                    :disabled="!importJsonPayload.trim()"
                    @click="doImportJson"
                />
            </template>
        </Dialog>
    </div>
</template>
