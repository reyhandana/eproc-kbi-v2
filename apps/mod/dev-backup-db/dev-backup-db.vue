<script setup>
import { ref, onMounted, computed, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';

defineProps({
    payload: { type: Object, default: null },
});

const { module } = useApi();
const { can } = useRbac('dev-backup-db');
const { formatDate } = useUtils();
const swal = useSwal();
const toast = useToast();

const loading = ref(false);
const running = ref(false);
const error = ref('');
const items = ref([]);
const meta = ref(null);
const showRunDialog = ref(false);
const suffix = ref('');
/** Format output backup (sql / custom / tar / sqlite). */
const backupFormat = ref('sql');
/** Semua tabel atau pilihan custom. */
const tablesMode = ref('all');
/** Tabel terpilih saat mode custom. */
const selectedTables = ref([]);
/** Daftar tabel dari schema untuk checkbox pilihan. */
const schemaTables = ref([]);
const schemaLoading = ref(false);
/** Filter teks pada daftar checkbox tabel (mode custom). */
const tableFilter = ref('');
/** Kompres gzip setelah backup (default dari meta). */
const compressGzip = ref(true);
/** Schema PostgreSQL terpilih untuk backup (multi-select). */
const selectedSchemas = ref([]);
/** Opsi nama schema dari API schemas.list. */
const schemaOptions = ref([]);
/** Status muat daftar schema. */
const schemasLoading = ref(false);

const maxDownloadMb = computed(() => {
    const b = meta.value?.max_download_bytes;
    if (typeof b !== 'number') return 15;
    return Math.round((b / (1024 * 1024)) * 10) / 10;
});

const formatOptions = computed(() => {
    const list = meta.value?.backup_formats;
    if (Array.isArray(list) && list.length > 0) {
        return list;
    }
    return [{ value: 'sql', label: 'SQL (plain)' }];
});

const tablesSelectable = computed(() => meta.value?.tables_selectable !== false);

/** PostgreSQL: tampilkan pemilih schema. */
const pgSchemaSelectable = computed(() => meta.value?.pg_schema_selectable === true);

const tablesModeOptions = computed(() => [
    {
        label: pgSchemaSelectable.value ? 'Semua tabel di schema terpilih' : 'Semua tabel',
        value: 'all',
    },
    { label: 'Pilih tabel', value: 'custom' },
]);

/** Label ringkas schema terpilih untuk hint daftar tabel. */
const schemaHint = computed(() => {
    if (!pgSchemaSelectable.value || selectedSchemas.value.length === 0) {
        const s = meta.value?.pg_schema;
        if (s) return `Schema: ${s}`;
        return '';
    }
    if (selectedSchemas.value.length <= 3) {
        return `Schema: ${selectedSchemas.value.join(', ')}`;
    }
    return `${selectedSchemas.value.length} schema terpilih`;
});

/** Tabel yang lolos filter pencarian (mode custom). */
const filteredSchemaTables = computed(() => {
    const q = tableFilter.value.trim().toLowerCase();
    if (!q) return schemaTables.value;
    return schemaTables.value.filter((name) => name.toLowerCase().includes(q));
});

const runDisabled = computed(
    () =>
        running.value ||
        (meta.value && !meta.value.backup_supported) ||
        (pgSchemaSelectable.value && selectedSchemas.value.length === 0) ||
        (tablesMode.value === 'custom' && selectedTables.value.length === 0),
);

function formatBytes(n) {
    if (n == null || Number.isNaN(n)) return '-';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Format kolom waktu ubah file backup (contoh: Senin, 16 Januari 2026 Jam 20:12:45). */
function formatTs(t) {
    if (t == null) return '-';
    try {
        const d = new Date(t * 1000);
        if (Number.isNaN(d.getTime())) return '-';
        return `${formatDate(d, 'HARI_DMY')} Jam ${formatDate(d, 'JAM3')}`;
    } catch {
        return String(t);
    }
}

function resetRunForm() {
    backupFormat.value = meta.value?.default_backup_format ?? 'sql';
    tablesMode.value = 'all';
    selectedTables.value = [];
    tableFilter.value = '';
    suffix.value = '';
    compressGzip.value = meta.value?.gzip !== false;
    const defs = Array.isArray(meta.value?.default_pg_schemas)
        ? meta.value.default_pg_schemas
        : meta.value?.pg_schema
          ? [meta.value.pg_schema]
          : [];
    selectedSchemas.value = defs.length > 0 ? [...defs] : [...schemaOptions.value.slice(0, 1)];
}

/** Centang semua tabel yang terlihat setelah filter. */
function selectAllFilteredTables() {
    const merged = new Set([...selectedTables.value, ...filteredSchemaTables.value]);
    selectedTables.value = [...merged].sort((a, b) => a.localeCompare(b));
}

/** Hapus semua pilihan tabel. */
function clearSelectedTables() {
    selectedTables.value = [];
}

async function loadMeta() {
    try {
        const res = await module('dev-backup-db', 'data', 'list', {});
        meta.value = res.result ?? {};
        resetRunForm();
    } catch {
        meta.value = null;
    }
}

async function loadSchemas() {
    if (!can('schemas_list') || !pgSchemaSelectable.value) {
        schemaOptions.value = [];
        return;
    }
    schemasLoading.value = true;
    try {
        const res = await module('dev-backup-db', 'schemas', 'list', {});
        const row = res.result ?? {};
        schemaOptions.value = Array.isArray(row.schemas) ? row.schemas : [];
        const defs = Array.isArray(row.default_schemas) ? row.default_schemas : [];
        if (selectedSchemas.value.length === 0) {
            selectedSchemas.value =
                defs.length > 0 ? [...defs] : schemaOptions.value.length > 0 ? [schemaOptions.value[0]] : [];
        }
    } catch (e) {
        schemaOptions.value = [];
        toast.error(e?.message ?? 'Gagal memuat daftar schema');
    } finally {
        schemasLoading.value = false;
    }
}

async function loadSchemaTables() {
    if (!can('schema_list') || !tablesSelectable.value) {
        schemaTables.value = [];
        return;
    }
    if (pgSchemaSelectable.value && selectedSchemas.value.length === 0) {
        schemaTables.value = [];
        return;
    }
    schemaLoading.value = true;
    try {
        const payload =
            pgSchemaSelectable.value && selectedSchemas.value.length > 0
                ? { pg_schemas: [...selectedSchemas.value] }
                : {};
        const res = await module('dev-backup-db', 'schema', 'list', payload);
        const row = res.result ?? {};
        const tables = Array.isArray(row.tables) ? row.tables : [];
        const views = Array.isArray(row.views) ? row.views : [];
        schemaTables.value = [...tables, ...views].sort((a, b) => a.localeCompare(b));
    } catch (e) {
        schemaTables.value = [];
        toast.error(e?.message ?? 'Gagal memuat daftar tabel');
    } finally {
        schemaLoading.value = false;
    }
}

async function load() {
    if (!can('backup_list')) return;
    loading.value = true;
    error.value = '';
    try {
        const res = await module('dev-backup-db', 'backup', 'list', {});
        const data = res.result ?? {};
        items.value = Array.isArray(data) ? data : (data.result ?? []);
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat daftar backup';
    } finally {
        loading.value = false;
    }
}

async function openRunDialog() {
    resetRunForm();
    showRunDialog.value = true;
    if (pgSchemaSelectable.value) {
        await loadSchemas();
    }
    await loadSchemaTables();
}

async function runBackup() {
    if (!can('backup_run')) return;
    if (pgSchemaSelectable.value && selectedSchemas.value.length === 0) {
        toast.warning('Pilih minimal satu schema');
        return;
    }
    if (tablesMode.value === 'custom' && selectedTables.value.length === 0) {
        toast.warning('Pilih minimal satu tabel');
        return;
    }
    running.value = true;
    error.value = '';
    try {
        const payload = {
            format: backupFormat.value,
            tables_mode: tablesMode.value,
            compress: compressGzip.value,
        };
        const s = suffix.value.trim();
        if (s !== '') payload.suffix = s.slice(0, 40);
        if (pgSchemaSelectable.value && selectedSchemas.value.length > 0) {
            payload.pg_schemas = [...selectedSchemas.value];
        }
        if (tablesMode.value === 'custom') {
            payload.tables = [...selectedTables.value];
        }
        await module('dev-backup-db', 'backup', 'run', payload);
        toast.success('Backup selesai');
        showRunDialog.value = false;
        resetRunForm();
        await load();
    } catch (e) {
        error.value = e.message ?? 'Backup gagal';
        toast.error(error.value);
    } finally {
        running.value = false;
    }
}

async function removeFile(row) {
    if (!can('backup_delete')) return;
    const ok = await swal.confirm(
        'Hapus file backup?',
        `File "${row.filename}" akan dihapus permanen.`,
    );
    if (!ok) return;
    try {
        await module('dev-backup-db', 'backup', 'delete', { filename: row.filename });
        toast.success('File dihapus');
        await load();
    } catch (e) {
        error.value = e.message ?? 'Gagal menghapus';
        toast.error(error.value);
    }
}

async function downloadFile(row) {
    if (!can('download_file')) return;
    try {
        const res = await module('dev-backup-db', 'download', 'file', { filename: row.filename });
        const data = res.result ?? res;
        const b64 = data.content_base64;
        const name = data.filename ?? row.filename;
        if (typeof b64 !== 'string') {
            throw new Error('Respons unduhan tidak valid');
        }
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: data.mime ?? 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
        toast.success('Unduhan dimulai');
    } catch (e) {
        error.value = e.message ?? 'Gagal mengunduh';
        toast.error(error.value);
    }
}

watch(tablesMode, (mode) => {
    if (mode === 'all') {
        selectedTables.value = [];
        tableFilter.value = '';
    }
});

watch(selectedSchemas, () => {
    selectedTables.value = [];
    tableFilter.value = '';
    if (showRunDialog.value) {
        void loadSchemaTables();
    }
});

watch(showRunDialog, (visible) => {
    if (visible) {
        if (pgSchemaSelectable.value) {
            void loadSchemas();
        }
        void loadSchemaTables();
    }
});

onMounted(async () => {
    await loadMeta();
    await load();
});
</script>

<template>
    <div class="module-dev-backup-db">
        <Card>
            <template #title>
                <span class="flex align-items-center gap-2">
                    <i class="pi pi-database" aria-hidden="true"></i>
                    Backup database
                </span>
            </template>
            <template #subtitle>
                <span class="text-color-secondary text-sm">
                    PostgreSQL (<code>pg_dump</code>), MySQL/MariaDB (<code>mysqldump</code>), dan salinan SQLite. Backup
                    baru
                    <template v-if="meta?.gzip !== false">dapat dikompres <strong>gzip</strong>. </template>
                    Folder: <code>{{ meta?.backup_dir ?? 'data/app/backup' }}</code>. Unduh via API max ±{{ maxDownloadMb }} MB.
                </span>
            </template>
            <template #content>
                <Message v-if="!can('data_list')" severity="warn" :closable="false" class="mb-3">
                    Anda tidak punya izin membuka modul ini.
                </Message>

                <template v-else>
                    <Message v-if="meta && meta.backup_supported === false" severity="warn" :closable="false" class="mb-3">
                        Driver koneksi default (<strong>{{ meta.driver }}</strong>) belum didukung untuk backup otomatis.
                        Set <code>DB_CLIENT</code> ke <code>pg</code>, <code>mysql2</code>, atau
                        <code>better-sqlite3</code> (pasang manual bila dipakai), atau gunakan backup manual di server.
                    </Message>

                    <Message v-if="error" severity="error" :closable="false" class="mb-3">
                        {{ error }}
                    </Message>

                    <AppTable
                        :items="items"
                        data-key="filename"
                        :loading="loading"
                        scrollable
                        scroll-height="flex"
                        class="p-datatable-sm"
                        striped-rows
                        show-gridlines
                    >
                        <template #toolbar>
                            <div class="flex align-items-center justify-content-between gap-2 flex-wrap w-full">
                                <span v-if="meta" class="text-sm text-color-secondary">
                                    Koneksi: <code>{{ meta.connection }}</code> ·
                                    driver: <code>{{ meta.driver }}</code>
                                </span>
                                <div class="flex gap-2 shrink-0">
                                    <Button
                                        label="Refresh"
                                        icon="pi pi-refresh"
                                        severity="secondary"
                                        variant="outlined"
                                        size="small"
                                        :disabled="!can('backup_list')"
                                        @click="load"
                                    />
                                    <Button
                                        v-if="can('backup_run')"
                                        label="Backup sekarang"
                                        icon="pi pi-play"
                                        size="small"
                                        :loading="running"
                                        :disabled="meta && !meta.backup_supported"
                                        @click="openRunDialog"
                                    />
                                </div>
                            </div>
                        </template>

                        <Column field="filename" header="File" />

                        <Column field="size" header="Ukuran">
                            <template #body="{ data }">
                                {{ formatBytes(data.size) }}
                            </template>
                        </Column>

                        <Column field="modified" header="Diubah">
                            <template #body="{ data }">
                                {{ formatTs(data.modified) }}
                            </template>
                        </Column>

                        <Column header="Aksi" style="width: 8rem">
                            <template #body="{ data }">
                                <Button
                                    v-if="can('download_file')"
                                    icon="pi pi-download"
                                    text
                                    rounded
                                    size="small"
                                    severity="info"
                                    aria-label="Unduh"
                                    @click="downloadFile(data)"
                                />
                                <Button
                                    v-if="can('backup_delete')"
                                    icon="pi pi-trash"
                                    text
                                    rounded
                                    size="small"
                                    severity="danger"
                                    aria-label="Hapus"
                                    @click="removeFile(data)"
                                />
                            </template>
                        </Column>

                        <template #empty>
                            <div class="p-4 text-center text-color-secondary">
                                Belum ada file backup. Jalankan backup atau periksa izin folder.
                            </div>
                        </template>
                    </AppTable>
                </template>
            </template>
        </Card>

        <Dialog
            v-model:visible="showRunDialog"
            modal
            header="Backup database"
            class="w-full max-w-4xl"
            :draggable="false"
        >
            <div class="flex flex-column gap-3">
                <div class="flex flex-column gap-1">
                    <label for="backup-format" class="font-medium text-sm">Format</label>
                    <Select
                        id="backup-format"
                        v-model="backupFormat"
                        :options="formatOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        class="w-full"
                    />
                </div>

                <div v-if="pgSchemaSelectable" class="flex flex-column gap-1">
                    <label for="backup-schemas" class="font-medium text-sm">
                        Schema <span class="text-red-500">*</span>
                    </label>
                    <MultiSelect
                        id="backup-schemas"
                        v-model="selectedSchemas"
                        :options="schemaOptions"
                        size="small"
                        fluid
                        display="chip"
                        placeholder="Pilih satu atau lebih schema…"
                        :disabled="schemasLoading || schemaOptions.length === 0"
                        :max-selected-labels="3"
                        selected-items-label="{0} schema terpilih"
                    />
                    <span class="text-xs text-color-secondary">
                        Backup «Semua tabel» hanya mencakup schema yang dipilih (bukan seluruh database).
                    </span>
                </div>

                <div v-if="tablesSelectable" class="flex flex-column gap-2">
                    <label class="font-medium text-sm">Cakupan tabel</label>
                    <SelectButton
                        v-model="tablesMode"
                        :options="tablesModeOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        aria-labelledby="backup-tables-mode-label"
                    />
                    <span id="backup-tables-mode-label" class="sr-only">Cakupan tabel backup</span>
                    <div v-if="tablesMode === 'custom'" class="flex flex-column gap-2">
                        <div class="flex align-items-center justify-content-between gap-2 flex-wrap">
                            <span class="text-sm text-color-secondary">
                                Pilih tabel
                                <span v-if="schemaHint" class="ml-1">({{ schemaHint }})</span>
                            </span>
                            <span class="text-xs text-color-secondary shrink-0">
                                {{ selectedTables.length }} / {{ schemaTables.length }} terpilih
                            </span>
                        </div>
                        <IconField v-if="schemaTables.length > 0" icon-position="left" class="w-full">
                            <InputIcon>
                                <i class="pi pi-search" aria-hidden="true" />
                            </InputIcon>
                            <InputText
                                id="backup-tables-filter"
                                v-model="tableFilter"
                                placeholder="Cari tabel…"
                                size="small"
                                class="w-full"
                                :disabled="schemaLoading || schemaTables.length === 0"
                            />
                        </IconField>
                        <div
                            v-if="schemaLoading"
                            class="flex align-items-center justify-content-center py-4"
                            role="status"
                            aria-live="polite"
                        >
                            <ProgressSpinner style="width: 2rem; height: 2rem" stroke-width="4" />
                        </div>
                        <div
                            v-else-if="schemaTables.length === 0"
                            class="text-sm text-color-secondary py-2"
                        >
                            Daftar tabel kosong atau tidak dapat dimuat.
                        </div>
                        <div
                            v-else-if="filteredSchemaTables.length === 0"
                            class="text-sm text-color-secondary py-2"
                        >
                            Tidak ada tabel yang cocok dengan pencarian.
                        </div>
                        <div
                            v-else
                            class="backup-tables-grid max-h-64 overflow-y-auto border-1 surface-border border-round p-2"
                            role="group"
                            aria-labelledby="backup-tables-group-label"
                        >
                            <span id="backup-tables-group-label" class="sr-only">Daftar tabel untuk backup</span>
                            <div
                                v-for="table in filteredSchemaTables"
                                :key="table"
                                class="flex align-items-start gap-2 min-w-0 py-1"
                            >
                                <Checkbox
                                    v-model="selectedTables"
                                    :input-id="`backup-tbl-${table}`"
                                    name="backup-tables"
                                    :value="table"
                                />
                                <label
                                    :for="`backup-tbl-${table}`"
                                    class="text-sm cursor-pointer min-w-0 break-all leading-snug"
                                    :title="table"
                                >{{ table }}</label>
                            </div>
                        </div>
                        <div
                            v-if="!schemaLoading && schemaTables.length > 0"
                            class="flex align-items-center gap-2 flex-wrap"
                        >
                            <Button
                                type="button"
                                label="Pilih semua"
                                size="small"
                                text
                                :disabled="filteredSchemaTables.length === 0"
                                @click="selectAllFilteredTables"
                            />
                            <Button
                                type="button"
                                label="Kosongkan"
                                size="small"
                                text
                                severity="secondary"
                                :disabled="selectedTables.length === 0"
                                @click="clearSelectedTables"
                            />
                        </div>
                        <span class="text-xs text-color-secondary">
                            Wajib minimal satu tabel. Format nama: <code>schema.tabel</code>. Gunakan «Semua tabel di
                            schema terpilih» untuk backup penuh per schema.
                        </span>
                    </div>
                </div>

                <div class="flex align-items-center gap-2">
                    <Checkbox v-model="compressGzip" input-id="backup-compress" binary />
                    <label for="backup-compress" class="text-sm cursor-pointer">Kompres gzip setelah backup</label>
                </div>

                <div class="flex flex-column gap-1">
                    <label for="backup-suffix" class="font-medium text-sm">Sufiks nama file (opsional)</label>
                    <InputText
                        id="backup-suffix"
                        v-model="suffix"
                        placeholder="mis. sebelum-deploy"
                        maxlength="40"
                        size="small"
                        class="w-full"
                        @keyup.enter="runBackup"
                    />
                </div>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" size="small" @click="showRunDialog = false" />
                <Button
                    label="Jalankan"
                    icon="pi pi-check"
                    size="small"
                    :loading="running"
                    :disabled="runDisabled"
                    @click="runBackup"
                />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.module-dev-backup-db {
    padding: 0;
    font-size: var(--fw-font-size-md);
}
.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}
.backup-tables-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    column-gap: 0.75rem;
    row-gap: 0.25rem;
}
@media (max-width: 640px) {
    .backup-tables-grid {
        grid-template-columns: repeat(1, minmax(0, 1fr));
    }
}
</style>
