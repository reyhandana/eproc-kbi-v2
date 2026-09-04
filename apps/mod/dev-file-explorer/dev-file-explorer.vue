<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import Card from 'primevue/card';
import Button from 'primevue/button';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import Message from 'primevue/message';
import Splitter from 'primevue/splitter';
import SplitterPanel from 'primevue/splitterpanel';
import Dropdown from 'primevue/dropdown';
import Tag from 'primevue/tag';
import ProgressSpinner from 'primevue/progressspinner';
import ScrollPanel from 'primevue/scrollpanel';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';

defineProps({
    payload: { type: Object, default: null },
});

const MOD = 'dev-file-explorer';

const { module } = useApi();
const { can } = useRbac(MOD);
const toast = useToast();

const meta = ref(null);
const loadingMeta = ref(false);
const loadingBrowse = ref(false);
const loadingFile = ref(false);
const error = ref('');

const rootIndex = ref(0);
const subpath = ref('');
const entries = ref([]);
const browseTruncated = ref(false);

const filterName = ref('');

const fileContent = ref('');
const fileTitle = ref('');
const fileSize = ref(null);
/** 'empty' | 'text' | 'url' — media (gambar/audio/video) memakai preview_url (streaming GET), bukan isi di JSON */
const previewKind = ref('empty');
const previewUrl = ref('');
/** 'image' | 'audio' | 'video' */
const mediaType = ref('');

/** Menghindari @update Dropdown memicu reload ganda saat mount. */
const rootPickerReady = ref(false);

const rootOptions = computed(() => meta.value?.roots ?? []);

const pathSegments = computed(() => {
    const s = String(subpath.value ?? '').trim();
    if (!s) {
        return [];
    }
    return s.split('/').filter(Boolean);
});

const filteredEntries = computed(() => {
    const f = filterName.value.trim().toLowerCase();
    const list = entries.value ?? [];
    if (!f) {
        return list;
    }
    return list.filter((row) => String(row.name ?? '').toLowerCase().includes(f));
});

function formatBytes(n) {
    if (n == null || Number.isNaN(n)) {
        return '—';
    }
    const v = Number(n);
    if (v < 1024) {
        return `${v} B`;
    }
    if (v < 1024 * 1024) {
        return `${(v / 1024).toFixed(1)} KB`;
    }
    return `${(v / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTs(ts) {
    if (ts == null) {
        return '—';
    }
    try {
        return new Date(ts * 1000).toLocaleString();
    } catch {
        return '—';
    }
}

async function loadMeta() {
    if (!can('data_list')) {
        return;
    }
    loadingMeta.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'data', 'list', {});
        meta.value = res.result ?? res ?? {};
        const roots = meta.value?.roots ?? [];
        if (roots.length && !roots.some((r) => r.index === rootIndex.value)) {
            rootIndex.value = roots[0].index ?? 0;
        }
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat konfigurasi';
    } finally {
        loadingMeta.value = false;
    }
}

async function loadBrowse() {
    if (!can('browse_list')) {
        return;
    }
    loadingBrowse.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'browse', 'list', {
            root_index: rootIndex.value,
            subpath: subpath.value,
        });
        const r = res.result ?? res ?? {};
        entries.value = r.entries ?? [];
        browseTruncated.value = !!r.truncated;
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat direktori';
        entries.value = [];
    } finally {
        loadingBrowse.value = false;
    }
}

async function loadFile(row) {
    if (!row?.readable || row.type !== 'file') {
        return;
    }
    if (!can('file_read')) {
        toast.add({ severity: 'warn', summary: 'Akses ditolak', detail: 'Tidak punya izin baca berkas', life: 3500 });
        return;
    }
    loadingFile.value = true;
    error.value = '';
    try {
        const res = await module(MOD, 'file', 'read', {
            root_index: rootIndex.value,
            subpath: row.subpath,
        });
        const r = res.result ?? res ?? {};
        fileTitle.value = r.name ?? row.name ?? '';
        fileSize.value = r.size ?? null;
        if (r.preview_kind === 'url' && r.preview_url) {
            previewKind.value = 'url';
            previewUrl.value = r.preview_url;
            mediaType.value = r.media_type ?? 'image';
            fileContent.value = '';
        } else {
            previewKind.value = 'text';
            previewUrl.value = '';
            mediaType.value = '';
            fileContent.value = r.content ?? '';
        }
    } catch (e) {
        fileContent.value = '';
        fileTitle.value = '';
        fileSize.value = null;
        previewKind.value = 'empty';
        previewUrl.value = '';
        mediaType.value = '';
        error.value = e.message ?? 'Gagal membaca berkas';
    } finally {
        loadingFile.value = false;
    }
}

function openSubpath(sp) {
    subpath.value = sp ?? '';
    fileContent.value = '';
    fileTitle.value = '';
    fileSize.value = null;
    previewKind.value = 'empty';
    previewUrl.value = '';
    mediaType.value = '';
    loadBrowse();
}

function goParent() {
    const parts = pathSegments.value;
    if (parts.length === 0) {
        return;
    }
    parts.pop();
    openSubpath(parts.join('/'));
}

function goToSegment(idx) {
    const parts = pathSegments.value.slice(0, idx + 1);
    openSubpath(parts.join('/'));
}

function onRowActivate(event) {
    const row = event.data;
    if (!row) {
        return;
    }
    if (row.type === 'dir') {
        openSubpath(row.subpath);
    } else if (row.readable) {
        loadFile(row);
    } else {
        toast.add({
            severity: 'info',
            summary: 'Tidak dapat dibuka',
            detail: 'Ekstensi berkas tidak diizinkan di pengaturan environment.',
            life: 4000,
        });
    }
}

async function copyContent() {
    if (previewKind.value !== 'text' || !fileContent.value) {
        return;
    }
    try {
        await navigator.clipboard.writeText(fileContent.value ?? '');
        toast.add({ severity: 'success', summary: 'Disalin', detail: 'Isi berkas disalin ke papan klip', life: 2500 });
    } catch {
        toast.add({ severity: 'error', summary: 'Gagal menyalin', detail: 'Clipboard tidak tersedia', life: 3500 });
    }
}

function onRootPicked() {
    if (!rootPickerReady.value) {
        return;
    }
    subpath.value = '';
    fileContent.value = '';
    fileTitle.value = '';
    fileSize.value = null;
    previewKind.value = 'empty';
    previewUrl.value = '';
    mediaType.value = '';
    loadBrowse();
}

onMounted(async () => {
    await loadMeta();
    await loadBrowse();
    await nextTick();
    rootPickerReady.value = true;
});
</script>

<template>
    <div class="module-dev-file-explorer">
        <Card class="dev-file-explorer-card">
            <template #title>
                <span class="flex align-items-center gap-2">
                    <i class="pi pi-folder-open" aria-hidden="true"></i>
                    File Explorer
                </span>
            </template>
            <template #content>
                <Message v-if="!can('data_list')" severity="warn" :closable="false" class="mb-3">
                    Anda tidak punya akses ke modul ini.
                </Message>

                <template v-else>
                    <Message v-if="error" severity="error" :closable="false" class="mb-3">
                        {{ error }}
                    </Message>

                    <Message
                        v-if="!loadingMeta && (meta?.roots ?? []).length === 0"
                        severity="warn"
                        :closable="false"
                        class="mb-3"
                    >
                        Belum ada root direktori yang valid. Atur
                        <code class="text-sm">DEV_FILE_EXPLORER_ROOTS</code>
                        di environment (path dipisah koma; relatif terhadap folder aplikasi).
                    </Message>

                    <Splitter v-else class="dev-file-explorer-split w-full">
                        <SplitterPanel :size="52" :min-size="28" class="flex flex-column min-h-0 pr-2 gap-2">
                            <div class="flex flex-column gap-2 flex-shrink-0">
                                <label for="dev-fe-root" class="font-medium">Root</label>
                                <Dropdown
                                    id="dev-fe-root"
                                    v-model="rootIndex"
                                    :options="rootOptions"
                                    option-label="label"
                                    option-value="index"
                                    placeholder="Pilih root"
                                    size="small"
                                    class="w-full"
                                    :disabled="loadingMeta || rootOptions.length === 0"
                                    :show-clear="false"
                                    @update:model-value="onRootPicked"
                                />
                                <div class="flex align-items-center gap-2 flex-wrap">
                                    <Button
                                        label="Naik"
                                        icon="pi pi-arrow-up"
                                        size="small"
                                        variant="outlined"
                                        severity="secondary"
                                        :disabled="pathSegments.length === 0 || loadingBrowse"
                                        aria-label="Folder induk"
                                        @click="goParent"
                                    />
                                    <Button
                                        icon="pi pi-refresh"
                                        size="small"
                                        variant="text"
                                        rounded
                                        :loading="loadingBrowse"
                                        aria-label="Muat ulang daftar"
                                        @click="loadBrowse"
                                    />
                                </div>
                                <div class="flex align-items-center gap-1 flex-wrap text-sm" aria-label="Breadcrumb path">
                                    <Button
                                        label="Root"
                                        size="small"
                                        variant="text"
                                        :disabled="loadingBrowse"
                                        class="p-1"
                                        @click="openSubpath('')"
                                    />
                                    <template v-for="(seg, i) in pathSegments" :key="`${i}-${seg}`">
                                        <span class="text-color-secondary">/</span>
                                        <Button
                                            :label="seg"
                                            size="small"
                                            variant="text"
                                            :disabled="loadingBrowse"
                                            class="p-1 max-w-12rem text-left white-space-nowrap overflow-hidden text-overflow-ellipsis"
                                            :title="seg"
                                            @click="goToSegment(i)"
                                        />
                                    </template>
                                </div>
                                <IconField class="w-full">
                                    <InputIcon class="pi pi-search" />
                                    <InputText
                                        v-model="filterName"
                                        placeholder="Saring nama…"
                                        size="small"
                                        class="w-full"
                                        aria-label="Saring berkas"
                                        @keyup.enter="loadBrowse"
                                    />
                                </IconField>
                            </div>

                            <div class="flex-1 min-h-0 border-round surface-border border-1 overflow-hidden flex flex-column">
                                <div v-if="loadingBrowse" class="flex justify-content-center p-4">
                                    <ProgressSpinner style="width: 36px; height: 36px" stroke-width="4" aria-label="Memuat" />
                                </div>
                                 <AppTable
                                 :items="filteredEntries"
                                    data-key="subpath"
                                    striped-rows
                                    show-gridlines
                                    size="small"
                                    class="p-datatable-sm dev-file-explorer-table"
                                    scrollable
                                    scroll-height="flex"
                                    :empty-message="filterName.trim() ? 'Tidak cocok filter' : 'Folder kosong'"
                                    selection-mode="single"
                                    @row-dblclick="onRowActivate"
                                >
                                    <Column field="name" header="Nama" :sortable="true">
                                        <template #body="{ data }">
                                            <span class="flex align-items-center gap-2">
                                                <i
                                                    :class="data.type === 'dir' ? 'pi pi-folder' : 'pi pi-file'"
                                                    aria-hidden="true"
                                                ></i>
                                                <span class="font-medium">{{ data.name }}</span>
                                            </span>
                                        </template>
                                    </Column>
                                    <Column field="type" header="Tipe" style="width: 6rem">
                                        <template #body="{ data }">
                                            <Tag
                                                :value="data.type === 'dir' ? 'Folder' : 'Berkas'"
                                                :severity="data.type === 'dir' ? 'info' : 'secondary'"
                                            />
                                        </template>
                                    </Column>
                                    <Column field="size" header="Ukuran" style="width: 7rem">
                                        <template #body="{ data }">
                                            {{ data.type === 'dir' ? '—' : formatBytes(data.size) }}
                                        </template>
                                    </Column>
                                    <Column field="mtime" header="Diubah" style="width: 11rem">
                                        <template #body="{ data }">
                                            {{ formatTs(data.mtime) }}
                                        </template>
                                    </Column>
                                    <Column header="" style="width: 8rem">
                                        <template #body="{ data }">
                                            <Button
                                                v-if="data.type === 'dir'"
                                                label="Buka"
                                                size="small"
                                                variant="text"
                                                @click="openSubpath(data.subpath)"
                                            />
                                            <Button
                                                v-else-if="data.readable && can('file_read')"
                                                label="Baca"
                                                icon="pi pi-search"
                                                size="small"
                                                variant="text"
                                                aria-label="Baca berkas"
                                                @click="loadFile(data)"
                                            />
                                            <span v-else class="text-xs text-color-secondary">—</span>
                                        </template>
                                    </Column>
                                </AppTable>
                                <p v-if="browseTruncated" class="text-xs text-color-secondary px-2 py-1 mb-0 border-top-1 surface-border">
                                    Daftar dipotong sesuai batas maks. entri di server.
                                </p>
                            </div>
                        </SplitterPanel>

                        <SplitterPanel :size="48" :min-size="30" class="flex flex-column min-h-0 pl-2 gap-2">
                            <div class="flex align-items-center justify-content-between gap-2 flex-wrap flex-shrink-0">
                                <span class="font-medium">Pratinjau berkas</span>
                                <Button
                                    icon="pi pi-copy"
                                    label="Salin"
                                    size="small"
                                    variant="outlined"
                                    severity="secondary"
                                    :disabled="previewKind !== 'text' || !fileContent || loadingFile"
                                    title="Hanya untuk berkas teks"
                                    aria-label="Salin isi berkas teks"
                                    @click="copyContent"
                                />
                            </div>
                            <p v-if="fileTitle" class="text-sm text-color-secondary mt-0 mb-0">
                                {{ fileTitle }}
                                <span v-if="fileSize != null">· {{ formatBytes(fileSize) }}</span>
                            </p>
                            <div class="flex-1 min-h-0 border-round surface-border border-1 dev-file-explorer-preview">
                                <div v-if="loadingFile" class="flex justify-content-center p-4">
                                    <ProgressSpinner style="width: 32px; height: 32px" stroke-width="4" aria-label="Membaca" />
                                </div>
                                <div
                                    v-else-if="previewKind === 'url' && previewUrl"
                                    class="h-full min-h-0 flex flex-column gap-2 dev-file-explorer-media"
                                >
                                    <div
                                        v-if="mediaType === 'image'"
                                        class="dev-file-explorer-image-wrap flex align-items-center justify-content-center p-3 flex-1 min-h-0"
                                    >
                                        <img
                                            :src="previewUrl"
                                            :alt="fileTitle || 'Pratinjau gambar'"
                                            class="dev-file-explorer-img"
                                            loading="lazy"
                                            decoding="async"
                                        />
                                    </div>
                                    <audio
                                        v-else-if="mediaType === 'audio'"
                                        class="w-full"
                                        controls
                                        preload="metadata"
                                        :src="previewUrl"
                                    >
                                        Peramban tidak mendukung audio.
                                    </audio>
                                    <video
                                        v-else-if="mediaType === 'video'"
                                        class="w-full dev-file-explorer-video"
                                        controls
                                        preload="metadata"
                                        playsinline
                                        :src="previewUrl"
                                    >
                                        Peramban tidak mendukung video.
                                    </video>
                                </div>
                                <ScrollPanel
                                    v-else-if="previewKind === 'text' && fileContent !== ''"
                                    class="h-full w-full"
                                    style="height: 100%"
                                >
                                    <pre class="dev-file-explorer-pre m-0 p-3">{{ fileContent }}</pre>
                                </ScrollPanel>
                                <p v-else class="text-color-secondary text-sm p-3 mb-0">
                                    Pilih berkas dengan ekstensi yang diizinkan, lalu klik Baca atau ketuk dua kali barisnya.
                                </p>
                            </div>
                            <p v-if="meta?.allowed_extensions?.length" class="text-xs text-color-secondary mt-0 mb-0">
                                Ekstensi boleh dibaca:
                                <code class="text-xs">{{ meta.allowed_extensions.join(', ') }}</code>
                            </p>
                        </SplitterPanel>
                    </Splitter>
                </template>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.module-dev-file-explorer {
    padding: 0;
    font-size: var(--fw-font-size-md);
    height: 100%;
    min-height: 0;
}

.dev-file-explorer-card {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-file-explorer-card :deep(.p-card-body) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-file-explorer-card :deep(.p-card-content) {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dev-file-explorer-split {
    flex: 1;
    min-height: 360px;
}

.dev-file-explorer-table {
    flex: 1;
    min-height: 0;
}

.dev-file-explorer-preview {
    min-height: 200px;
    background: var(--fw-bg, var(--p-content-background));
}

.dev-file-explorer-pre {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
    font-size: var(--fw-font-size-sm);
    white-space: pre-wrap;
    word-break: break-word;
    color: var(--fw-text, var(--p-text-color));
}

.dev-file-explorer-image-wrap {
    min-height: 120px;
}

.dev-file-explorer-img {
    max-width: 100%;
    max-height: min(70vh, 560px);
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: var(--fw-radius, var(--p-border-radius-md));
    box-shadow: 0 1px 3px color-mix(in srgb, var(--fw-text, #000) 12%, transparent);
}

.dev-file-explorer-video {
    max-height: min(70vh, 560px);
    background: var(--fw-bg, #000);
    border-radius: var(--fw-radius, var(--p-border-radius-md));
}
</style>
