<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import {
    primeIcons,
    tablerIcons,
} from '@/data/icon-list';
import {
    detectIconFamily,
    getTablerIconClass,
    mapLegacyFontAwesomeToTabler,
} from '@/utils/fwIcons';
import {
    ICON_SEVERITY_OPTIONS,
    formatModuleIconField,
    iconSeverityToPrimeflexClass,
    parseIconField,
    stripIconFieldShape,
} from '@/utils/iconField';

const props = defineProps({
    modelValue: {
        type: String,
        default: '',
    },
    label: {
        type: String,
        default: 'Pilih Ikon',
    },
    placeholder: {
        type: String,
        default: 'pi pi-home · ti ti-home',
    },
});

const emit = defineEmits(['update:modelValue']);

const visible = ref(false);
const activeTab = ref(0);
const searchQuery = ref('');

// PrimeIcons modifiers: pi-fw (fixed width), pi-spin (animasi)
const piModifierFw = ref(false);
const piModifierSpin = ref(false);

/** `none` | `hex` | `severity` — disimpan sebagai `|#rrggbb` atau `|sv:primary` */
const iconColorMode = ref('none');
const iconColorHex = ref('#3b82f6');
const iconSeverity = ref('primary');

const iconColorModeOptions = [
    { label: 'Default tema', value: 'none' },
    { label: 'Kode warna (hex)', value: 'hex' },
    { label: 'Severity PrimeVue', value: 'severity' },
];

const severityOptions = ICON_SEVERITY_OPTIONS;

/** Kelas ikon saja (tanpa warna/shape) dari modelValue. */
const modelClassNames = computed(() => {
    const stripped = stripIconFieldShape(props.modelValue || '');
    return parseIconField(stripped).classNames.trim();
});

/**
 * Nama ikon terpilih di grid (tanpa prefiks keluarga).
 * @returns {{ family: 'prime'|'tabler'|null, name: string }}
 */
const selectedGridIcon = computed(() => {
    let classNames = modelClassNames.value;
    if (!classNames) {
        return { family: null, name: '' };
    }
    let family = detectIconFamily(classNames);
    if (family === 'fontawesome') {
        classNames = mapLegacyFontAwesomeToTabler(classNames);
        family = 'tabler';
    }
    if (family === 'prime') {
        const nameTok = classNames
            .split(/\s+/)
            .find((t) => /^pi-(?!fw$|spin$)[\w-]+$/i.test(t));
        const name = nameTok ? nameTok.replace(/^pi-/i, '') : '';
        return { family: 'prime', name };
    }
    if (family === 'tabler') {
        const m = classNames.match(/\bti-([\w-]+)/i);
        return { family: 'tabler', name: m?.[1] ?? '' };
    }
    return { family: null, name: '' };
});

const previewIconBind = computed(() => {
    const stripped = stripIconFieldShape(props.modelValue || '');
    const p = parseIconField(stripped);
    const extraClass = p.severity ? iconSeverityToPrimeflexClass(p.severity) : null;
    return {
        classNames: p.classNames,
        extraClass,
        colorStyle: p.color ? { color: p.color } : null,
    };
});

const dialogGridIconClass = computed(() =>
    iconColorMode.value === 'severity' ? iconSeverityToPrimeflexClass(iconSeverity.value) : null,
);

const dialogGridIconStyle = computed(() =>
    iconColorMode.value === 'hex' ? { color: iconColorHex.value } : undefined,
);

const filteredPrimeIcons = computed(() => {
    const q = searchQuery.value.toLowerCase().trim();
    if (!q) return primeIcons;
    return primeIcons.filter((name) => name.toLowerCase().includes(q));
});

const filteredTablerIcons = computed(() => {
    const q = searchQuery.value.toLowerCase().trim();
    if (!q) return tablerIcons;
    return tablerIcons.filter((name) => name.toLowerCase().includes(q));
});

/** Apakah sel grid ini ikon yang sedang terpasang di field. */
function isSelectedGridIcon(family, name) {
    const sel = selectedGridIcon.value;
    return sel.family === family && sel.name === name;
}

/** Label opsi severity dari nilai model Select. */
function severityOptionLabel(value) {
    const hit = severityOptions.find((o) => o.value === value);
    return hit?.label ?? String(value || '');
}

/** Severity yang didukung prop `Tag` PrimeVue (selain primary/help). */
const TAG_NATIVE_SEVERITIES = new Set([
    'secondary',
    'success',
    'info',
    'warn',
    'danger',
    'contrast',
]);

/**
 * Prop severity untuk Tag, atau null bila pakai kelas chip khusus (primary/help).
 * @param {string} value
 * @returns {string|undefined}
 */
function tagSeverityProp(value) {
    return TAG_NATIVE_SEVERITIES.has(value) ? value : undefined;
}

/** Kelas ekstra chip bila Tag tidak punya token severity bawaan. */
function severityChipExtraClass(value) {
    if (value === 'primary' || value === 'help') {
        return `app-icon-severity-tag--${value}`;
    }
    return null;
}

function getPrimeIconClass(name, withModifiers = true) {
    let cls = `pi pi-${name}`;
    if (withModifiers) {
        if (piModifierFw.value) cls += ' pi-fw';
        if (piModifierSpin.value) cls += ' pi-spin';
    }
    return cls;
}

function buildTintForFormat() {
    if (iconColorMode.value === 'none') {
        return null;
    }
    if (iconColorMode.value === 'hex') {
        return iconColorHex.value;
    }
    return { severity: iconSeverity.value };
}

function commitAndClose(classPart) {
    emit('update:modelValue', formatModuleIconField(classPart, buildTintForFormat()));
    visible.value = false;
}

function selectPrimeIcon(name) {
    commitAndClose(getPrimeIconClass(name));
}

function selectTablerIcon(name) {
    commitAndClose(getTablerIconClass(name));
}

function syncColorStateFromModel() {
    const stripped = stripIconFieldShape(props.modelValue || '');
    const { color, severity } = parseIconField(stripped);
    if (color) {
        iconColorMode.value = 'hex';
        iconColorHex.value = color;
    } else if (severity) {
        iconColorMode.value = 'severity';
        iconSeverity.value = severity;
    } else {
        iconColorMode.value = 'none';
    }
}

/** Tab + modifier Prime mengikuti ikon modul yang sudah terpasang. */
function syncSelectionFromModel() {
    const sel = selectedGridIcon.value;
    const classNames = modelClassNames.value;
    if (sel.family === 'tabler') {
        activeTab.value = 1;
        return;
    }
    if (sel.family === 'prime') {
        activeTab.value = 0;
        piModifierFw.value = /\bpi-fw\b/.test(classNames);
        piModifierSpin.value = /\bpi-spin\b/.test(classNames);
        return;
    }
    activeTab.value = 0;
}

/** Scroll grid ke ikon terpilih setelah panel TabView siap. */
async function scrollSelectedIntoView() {
    await nextTick();
    /** Retry singkat: panel tab non-aktif kadang belum di-DOM. */
    const tryScroll = (attempt = 0) => {
        const el = document.querySelector('.app-icon-picker-dialog .app-icon-item--selected');
        if (el) {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
        if (attempt < 8) {
            window.setTimeout(() => tryScroll(attempt + 1), 40);
        }
    };
    requestAnimationFrame(() => tryScroll());
}

function open() {
    searchQuery.value = '';
    syncColorStateFromModel();
    syncSelectionFromModel();
    visible.value = true;
}

function close() {
    visible.value = false;
}

/** Setelah dialog tampil: pastikan fokus visual ke ikon modul. */
function onDialogShow() {
    syncSelectionFromModel();
    scrollSelectedIntoView();
}

watch(visible, (v) => {
    if (!v) {
        searchQuery.value = '';
    } else {
        syncColorStateFromModel();
        syncSelectionFromModel();
    }
});

watch(activeTab, () => {
    searchQuery.value = '';
    if (visible.value) {
        scrollSelectedIntoView();
    }
});

/** Ikon sudah ada: ubah tint langsung terlihat di field */
watch([iconColorMode, iconColorHex, iconSeverity], () => {
    if (!visible.value) {
        return;
    }
    const { classNames } = parseIconField(stripIconFieldShape(props.modelValue || ''));
    if (!classNames.trim()) {
        return;
    }
    emit('update:modelValue', formatModuleIconField(classNames, buildTintForFormat()));
});
</script>

<template>
    <div class="app-icon-picker min-w-0 max-w-full">
        <label v-if="label" class="app-icon-picker-label block mb-1 font-medium">{{ label }}</label>
            <div class="flex align-items-center gap-2 min-w-0 w-full">
            <div class="app-icon-picker-input flex align-items-center gap-2 flex-1 min-w-0" @click="open">
                <i
                    v-if="previewIconBind.classNames"
                    :class="[previewIconBind.classNames, previewIconBind.extraClass].filter(Boolean)"
                    class="app-icon-preview"
                    :style="previewIconBind.colorStyle || undefined"
                    aria-hidden="true"
                />
                <InputText
                    :model-value="modelValue"
                    :placeholder="placeholder"
                    class="flex-1 min-w-0"
                    readonly
                />
            </div>
            <Button
                icon="pi pi-search"
                severity="secondary"
                variant="outlined"
                size="small"
                aria-label="Browse icon"
                @click="open"
            />
        </div>

        <Dialog
            v-model:visible="visible"
            header="Pilih Ikon"
            modal
            :style="{ width: 'min(600px, 95vw)' }"
            :closable="true"
            class="app-icon-picker-dialog"
            @show="onDialogShow"
            @hide="close"
        >
            <div class="flex flex-column gap-3">
                <IconField size="small" class="w-full">
                    <InputIcon class="pi pi-search" />
                    <InputText
                        v-model="searchQuery"
                        placeholder="Cari ikon..."
                        class="w-full"
                        @keyup.enter.prevent
                    />
                </IconField>

                <div class="flex flex-column gap-2 pb-2 app-icon-picker-color-row">
                    <span class="text-sm font-medium text-color-secondary">Warna ikon (opsional)</span>
                    <SelectButton
                        v-model="iconColorMode"
                        :options="iconColorModeOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        class="app-icon-picker-mode-toggle"
                        aria-label="Mode warna ikon"
                    />
                    <div v-if="iconColorMode === 'hex'" class="flex align-items-center gap-2 flex-wrap">
                        <label for="app-icon-color-native" class="text-sm text-color-secondary">Pilih warna</label>
                        <input
                            id="app-icon-color-native"
                            v-model="iconColorHex"
                            type="color"
                            class="app-icon-color-native"
                            aria-label="Pilih warna ikon (hex)"
                        />
                    </div>
                    <div v-if="iconColorMode === 'severity'" class="flex flex-column gap-1">
                        <label for="app-icon-severity" class="text-sm text-color-secondary">Severity (kelas PrimeFlex)</label>
                        <Select
                            id="app-icon-severity"
                            v-model="iconSeverity"
                            :options="severityOptions"
                            option-label="label"
                            option-value="value"
                            size="small"
                            class="w-full app-icon-severity-select"
                            placeholder="Pilih severity"
                            aria-label="Severity warna ikon"
                        >
                            <template #value="{ value, placeholder }">
                                <Tag
                                    v-if="value"
                                    :value="severityOptionLabel(value)"
                                    :severity="tagSeverityProp(value)"
                                    :class="['app-icon-severity-tag', severityChipExtraClass(value)].filter(Boolean)"
                                />
                                <span v-else class="text-color-secondary">{{ placeholder }}</span>
                            </template>
                            <template #option="{ option }">
                                <span class="flex align-items-center gap-2">
                                    <Tag
                                        :value="option.label"
                                        :severity="tagSeverityProp(option.value)"
                                        :class="['app-icon-severity-tag', severityChipExtraClass(option.value)].filter(Boolean)"
                                    />
                                </span>
                            </template>
                        </Select>
                    </div>
                </div>

                <TabView v-model:activeIndex="activeTab" class="app-icon-tabs">
                    <TabPanel header="PrimeIcons">
                        <div class="flex flex-column gap-2 mb-2">
                            <span class="text-sm font-medium text-color-secondary">Modifier (opsional)</span>
                            <div class="flex flex-wrap gap-3">
                                <div class="flex align-items-center gap-2">
                                    <Checkbox
                                        id="pi-fw"
                                        v-model="piModifierFw"
                                        :binary="true"
                                        input-id="pi-fw"
                                    />
                                    <label for="pi-fw" class="cursor-pointer text-sm">Fixed width (pi-fw)</label>
                                </div>
                                <div class="flex align-items-center gap-2">
                                    <Checkbox
                                        id="pi-spin"
                                        v-model="piModifierSpin"
                                        :binary="true"
                                        input-id="pi-spin"
                                    />
                                    <label for="pi-spin" class="cursor-pointer text-sm">Spin (pi-spin)</label>
                                </div>
                            </div>
                        </div>
                        <div class="app-icon-grid">
                            <button
                                v-for="name in filteredPrimeIcons"
                                :key="`pi-${name}`"
                                type="button"
                                class="app-icon-item"
                                :class="{ 'app-icon-item--selected': isSelectedGridIcon('prime', name) }"
                                :title="getPrimeIconClass(name)"
                                :aria-current="isSelectedGridIcon('prime', name) ? 'true' : undefined"
                                @click="selectPrimeIcon(name)"
                            >
                                <i
                                    :class="[getPrimeIconClass(name), dialogGridIconClass].filter(Boolean)"
                                    :style="dialogGridIconStyle"
                                    aria-hidden="true"
                                />
                            </button>
                        </div>
                        <div v-if="filteredPrimeIcons.length === 0" class="p-4 text-center text-color-secondary">
                            Tidak ada ikon yang cocok.
                        </div>
                    </TabPanel>
                    <TabPanel header="Tabler Icons">
                        <p class="text-sm text-color-secondary m-0 mb-2">
                            Format disimpan: <code class="text-xs">ti ti-nama</code> — daftar lengkap di
                            <a href="https://tabler.io/icons" target="_blank" rel="noopener noreferrer" class="text-primary">tabler.io/icons</a>.
                        </p>
                        <div class="app-icon-grid">
                            <button
                                v-for="name in filteredTablerIcons"
                                :key="`ti-${name}`"
                                type="button"
                                class="app-icon-item"
                                :class="{ 'app-icon-item--selected': isSelectedGridIcon('tabler', name) }"
                                :title="getTablerIconClass(name)"
                                :aria-current="isSelectedGridIcon('tabler', name) ? 'true' : undefined"
                                @click="selectTablerIcon(name)"
                            >
                                <i
                                    :class="[getTablerIconClass(name), dialogGridIconClass].filter(Boolean)"
                                    :style="dialogGridIconStyle"
                                    aria-hidden="true"
                                />
                            </button>
                        </div>
                        <div v-if="filteredTablerIcons.length === 0" class="p-4 text-center text-color-secondary">
                            Tidak ada ikon yang cocok.
                        </div>
                    </TabPanel>
                </TabView>
            </div>
        </Dialog>
    </div>
</template>

<style scoped>
.app-icon-picker {
    font-size: var(--fw-font-size-md);
    min-width: 0;
    max-width: 100%;
}

.app-icon-picker-color-row {
    border-bottom: 1px solid var(--fw-border);
}

.app-icon-picker-mode-toggle :deep(.p-togglebutton) {
    flex: 1 1 auto;
    min-width: 0;
}

.app-icon-picker-label {
    color: var(--fw-text);
}

.app-icon-picker-input {
    min-width: 0;
    min-height: 2.25rem;
    padding: 0 0.75rem;
    border: 1px solid var(--p-input-border-color, var(--fw-border));
    border-radius: var(--p-border-radius);
    background: var(--p-input-bg, var(--fw-bg2));
    cursor: pointer;
}

.app-icon-picker-input:focus-within {
    outline: none;
    border-color: var(--p-focus-ring-color);
    box-shadow: 0 0 0 2px var(--p-focus-ring-color);
}

.app-icon-preview {
    font-size: 1.125rem;
    color: var(--fw-text-muted);
    flex-shrink: 0;
}

.app-icon-picker-input :deep(.p-inputtext) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;
}

.app-icon-picker-input :deep(.p-inputtext:focus) {
    box-shadow: none;
}

.app-icon-picker-dialog :deep(.p-dialog-content) {
    padding-top: 0;
}

.app-icon-tabs :deep(.p-tabview-panels) {
    padding: 0;
}

.app-icon-tabs :deep(.p-tabview-panel) {
    max-height: 300px;
    overflow-y: auto;
}

.app-icon-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(2.5rem, 1fr));
    gap: 0.25rem;
}

.app-icon-item {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--p-border-radius);
    background: transparent;
    color: var(--fw-text);
    cursor: pointer;
    font-size: 1.25rem;
    transition: background 0.15s, border-color 0.15s;
}

.app-icon-item:hover {
    background: var(--fw-accent-soft, rgba(59, 130, 246, 0.12));
    border-color: var(--fw-accent);
}

.app-icon-item--selected {
    background: var(--fw-accent-soft, rgba(59, 130, 246, 0.18));
    border-color: var(--fw-accent, var(--p-primary-color));
    box-shadow: 0 0 0 1px var(--fw-accent, var(--p-primary-color));
}

.app-icon-item i {
    pointer-events: none;
}

.app-icon-color-native {
    width: 2.25rem;
    height: 2rem;
    padding: 0;
    border: 1px solid var(--fw-border);
    border-radius: var(--p-border-radius);
    background: var(--fw-bg2);
    cursor: pointer;
}

.app-icon-severity-select :deep(.p-select-label) {
    display: flex;
    align-items: center;
}

.app-icon-severity-tag {
    font-size: var(--fw-font-size-sm, 0.875rem);
}

/* Tag PrimeVue tidak punya primary/help — samakan gaya severity Button. */
.app-icon-severity-tag--primary {
    background: var(--p-primary-color) !important;
    color: var(--p-primary-contrast-color, #fff) !important;
}

.app-icon-severity-tag--help {
    background: var(--p-button-help-background, var(--p-purple-500, #a855f7)) !important;
    color: var(--p-button-help-color, #fff) !important;
}
</style>
