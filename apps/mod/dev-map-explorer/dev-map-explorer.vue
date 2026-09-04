<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import './dev-map-explorer.css';

defineProps({
    payload: { type: Object, default: null },
});

const MOD = 'dev-map-explorer';

/** Perbaiki path ikon marker Leaflet di bundler Vite */
function fixLeafletDefaultIcons() {
    delete L.Icon.Default.prototype._getIconUrl;
    L.Icon.Default.mergeOptions({
        iconRetinaUrl: new URL('leaflet/dist/images/marker-icon-2x.png', import.meta.url).href,
        iconUrl: new URL('leaflet/dist/images/marker-icon.png', import.meta.url).href,
        shadowUrl: new URL('leaflet/dist/images/marker-shadow.png', import.meta.url).href,
    });
}

const { module } = useApi();
const { can } = useRbac(MOD);
const { confirm } = useSwal();
const toast = useToast();

const savingPolygons = ref(false);
/** Progres simpan polygon: batch saat ini, total batch, polygon sudah masuk DB, total polygon */
const saveBatchCurrent = ref(0);
const saveBatchTotal = ref(0);
const saveRowsProcessed = ref(0);
const saveRowsTotal = ref(0);

/** Ukuran batch per request (dari server `data.list`, fallback 5) */
const polygonBatchSize = ref(5);

const savePolygonsButtonLabel = computed(() => {
    if (!savingPolygons.value) {
        return 'Simpan polygon ke DB';
    }
    const cur = saveBatchCurrent.value;
    const bt = saveBatchTotal.value;
    const done = saveRowsProcessed.value;
    const tot = saveRowsTotal.value;
    if (bt <= 0 || tot <= 0) {
        return 'Menyimpan…';
    }
    return `Menyimpan… ${done}/${tot} polygon · batch ${cur}/${bt}`;
});

const metaHint = ref('');
const loadingMeta = ref(false);
const mapEl = ref(null);
/** @type {import('leaflet').Map | null} */
let mapInstance = null;

const fileInputRef = ref(null);
/** Input URL GeoJSON (HTTP/HTTPS); dimuat lewat fetch di browser */
const geoJsonUrlInput = ref('');
const loadingGeoJsonUrl = ref(false);
/** @type {import('vue').Ref<Array<{ id: string, name: string, geojson: object, layer: import('leaflet').GeoJSON }>>} */
const layers = ref([]);

const NAME_KEYS = ['NAME_1', 'NAME_2', 'NAME_3', 'NAME_4'];

/** null = Semua (tidak filter pada level tersebut) */
const filterName1 = ref(null);
const filterName2 = ref(null);
const filterName3 = ref(null);
const filterName4 = ref(null);

/**
 * @param {object} geojson
 * @param {object[]} out
 */
function walkGeoJSONForProperties(geojson, out) {
    if (!geojson || typeof geojson !== 'object') {
        return;
    }
    const t = geojson.type;
    if (t === 'FeatureCollection') {
        for (const f of geojson.features ?? []) {
            walkGeoJSONForProperties(f, out);
        }
    } else if (t === 'Feature') {
        if (geojson.properties && typeof geojson.properties === 'object') {
            out.push(geojson.properties);
        }
    }
}

const allPropertyRows = computed(() => {
    const out = [];
    for (const e of layers.value) {
        walkGeoJSONForProperties(e.geojson, out);
    }
    return out;
});

function rowsMatchingParentFilters(level) {
    let rows = allPropertyRows.value;
    if (level >= 2 && filterName1.value != null && filterName1.value !== '') {
        const f1 = String(filterName1.value).trim();
        rows = rows.filter((r) => String(r.NAME_1 ?? '').trim() === f1);
    }
    if (level >= 3 && filterName2.value != null && filterName2.value !== '') {
        const f2 = String(filterName2.value).trim();
        rows = rows.filter((r) => String(r.NAME_2 ?? '').trim() === f2);
    }
    if (level >= 4 && filterName3.value != null && filterName3.value !== '') {
        const f3 = String(filterName3.value).trim();
        rows = rows.filter((r) => String(r.NAME_3 ?? '').trim() === f3);
    }
    return rows;
}

/**
 * @param {number} level 1..4 — distinct untuk NAME_level setelah filter parent
 */
function distinctOptionsForLevel(level) {
    const key = NAME_KEYS[level - 1];
    const rows = rowsMatchingParentFilters(level);
    const set = new Set();
    for (const r of rows) {
        const raw = r[key];
        const s = raw == null ? '' : String(raw).trim();
        if (s !== '') {
            set.add(s);
        }
    }
    const vals = [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    return [{ label: 'Semua', value: null }, ...vals.map((v) => ({ label: v, value: v }))];
}

const name1Options = computed(() => distinctOptionsForLevel(1));
const name2Options = computed(() => distinctOptionsForLevel(2));
const name3Options = computed(() => distinctOptionsForLevel(3));
const name4Options = computed(() => distinctOptionsForLevel(4));


const strokeColor = computed(() => {
    if (typeof document === 'undefined') {
        return '#0ea5e9';
    }
    const v = getComputedStyle(document.documentElement).getPropertyValue('--fw-accent').trim();
    return v || '#0ea5e9';
});

function geoJsonStyle() {
    return {
        color: strokeColor.value,
        weight: 2,
        opacity: 0.95,
        fillOpacity: 0.2,
    };
}

async function loadMeta() {
    if (!can('data_list')) {
        return;
    }
    loadingMeta.value = true;
    try {
        const res = await module(MOD, 'data', 'list', {});
        if (res?.success && res?.result) {
            if (res.result.hint) {
                metaHint.value = String(res.result.hint);
            }
            const bs = Number(res.result.polygon_batch_size);
            if (Number.isFinite(bs) && bs >= 1) {
                polygonBatchSize.value = Math.min(500, Math.floor(bs));
            }
        }
    } catch (e) {
        toast.error(e?.message ?? 'Gagal memuat info modul');
    } finally {
        loadingMeta.value = false;
    }
}

function initMap() {
    if (!mapEl.value) {
        return;
    }
    fixLeafletDefaultIcons();
    const center = [-2.5, 118];
    mapInstance = L.map(mapEl.value, { zoomControl: true }).setView(center, 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapInstance);
    void nextTick(() => {
        mapInstance?.invalidateSize();
    });
}

function destroyMap() {
    if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
    }
}

/**
 * @param {unknown} raw
 * @returns {object}
 */
/**
 * @param {string} rawUrl
 * @returns {string}
 */
function displayNameFromGeoJsonUrl(rawUrl) {
    const t = String(rawUrl).trim();
    try {
        const u = new URL(t);
        const seg = u.pathname.split('/').filter(Boolean);
        const last = seg.length ? seg[seg.length - 1] : '';
        if (last) {
            try {
                return decodeURIComponent(last);
            } catch {
                return last;
            }
        }
        return u.hostname || 'GeoJSON dari URL';
    } catch {
        return 'GeoJSON dari URL';
    }
}

/**
 * @param {string} rawUrl
 * @returns {string} URL yang aman untuk fetch (hanya http/https)
 */
function normalizeFetchableUrl(rawUrl) {
    const t = String(rawUrl).trim();
    if (t === '') {
        throw new Error('URL kosong');
    }
    let u;
    try {
        u = new URL(t);
    } catch {
        throw new Error('Format URL tidak valid');
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw new Error('Hanya URL http:// atau https:// yang didukung');
    }
    return u.href;
}

function parseGeoJson(raw) {
    let data = raw;
    if (typeof data === 'string') {
        data = JSON.parse(data);
    }
    if (data === null || typeof data !== 'object') {
        throw new Error('GeoJSON tidak valid');
    }
    const t = data.type;
    if (!t || typeof t !== 'string') {
        throw new Error('Properti type GeoJSON tidak ditemukan');
    }
    const allowed = new Set([
        'Feature',
        'FeatureCollection',
        'Point',
        'MultiPoint',
        'LineString',
        'MultiLineString',
        'Polygon',
        'MultiPolygon',
        'GeometryCollection',
    ]);
    if (!allowed.has(t)) {
        throw new Error(`Tipe GeoJSON tidak didukung: ${t}`);
    }
    return data;
}

/**
 * @param {File} file
 */
function readFileAsText(file) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result ?? ''));
        r.onerror = () => reject(new Error('Gagal membaca berkas'));
        r.readAsText(file, 'UTF-8');
    });
}

function escapeHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * @param {import('leaflet').Layer} layer
 * @param {object} feature
 */
function bindPopupIfProps(layer, feature) {
    if (feature.properties && Object.keys(feature.properties).length > 0) {
        try {
            const txt = JSON.stringify(feature.properties, null, 2);
            layer.bindPopup(
                `<pre style="margin:0;max-width:280px;white-space:pre-wrap;font-size:11px;">${escapeHtml(txt)}</pre>`
            );
        } catch {
            layer.bindPopup('Properti fitur');
        }
    }
}

/** @param {object} feature GeoJSON Feature */
function featurePassesFilter(feature) {
    const p = feature.properties || {};
    const checks = [
        [filterName1.value, 'NAME_1'],
        [filterName2.value, 'NAME_2'],
        [filterName3.value, 'NAME_3'],
        [filterName4.value, 'NAME_4'],
    ];
    for (const [fv, key] of checks) {
        if (fv == null || fv === '') {
            continue;
        }
        if (String(p[key] ?? '').trim() !== String(fv).trim()) {
            return false;
        }
    }
    return true;
}

/**
 * @param {object} geojson
 */
function rebuildMapLayers() {
    if (!mapInstance) {
        return;
    }
    layers.value = layers.value.map((entry) => {
        mapInstance.removeLayer(entry.layer);
        const gj = L.geoJSON(entry.geojson, {
            filter: featurePassesFilter,
            style: geoJsonStyle(),
            onEachFeature(feature, layer) {
                bindPopupIfProps(layer, feature);
            },
        });
        gj.addTo(mapInstance);
        return { ...entry, layer: gj };
    });
}

/**
 * @param {object} geojson
 * @param {string} label
 */
function addGeoJsonLayer(geojson, label) {
    if (!mapInstance) {
        return;
    }
    const gj = L.geoJSON(geojson, {
        filter: featurePassesFilter,
        style: geoJsonStyle(),
        onEachFeature(feature, layer) {
            bindPopupIfProps(layer, feature);
        },
    });
    gj.addTo(mapInstance);
    const id = crypto.randomUUID();
    layers.value = [...layers.value, { id, name: label, geojson, layer: gj }];
    try {
        const b = gj.getBounds();
        if (b.isValid()) {
            mapInstance.fitBounds(b, { padding: [28, 28], maxZoom: 16 });
        }
    } catch {
        // abaikan jika bounds kosong
    }
}

function resetWilayahFilters() {
    filterName1.value = null;
    filterName2.value = null;
    filterName3.value = null;
    filterName4.value = null;
}

function triggerFileDialog() {
    fileInputRef.value?.click();
}

/**
 * @param {Event} e
 */
async function onFilesSelected(e) {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || !input.files?.length) {
        return;
    }
    const files = Array.from(input.files);
    for (const file of files) {
        try {
            const text = await readFileAsText(file);
            const geo = parseGeoJson(text);
            addGeoJsonLayer(geo, file.name);
            toast.success(`GeoJSON dimuat: ${file.name}`);
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            toast.error(`${file.name}: ${msg}`);
        }
    }
    input.value = '';
}

async function loadGeoJsonFromUrl() {
    if (loadingGeoJsonUrl.value) {
        return;
    }
    if (!mapInstance) {
        toast.warn('Peta belum siap, tunggu sebentar lalu coba lagi.');
        return;
    }
    loadingGeoJsonUrl.value = true;
    let href;
    try {
        href = normalizeFetchableUrl(geoJsonUrlInput.value);
    } catch (e) {
        loadingGeoJsonUrl.value = false;
        const msg = e instanceof Error ? e.message : String(e);
        toast.error(msg);
        return;
    }
    try {
        const res = await fetch(href, {
            method: 'GET',
            credentials: 'omit',
            mode: 'cors',
            headers: {
                Accept: 'application/geo+json, application/json, text/plain, */*',
            },
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`);
        }
        const text = await res.text();
        const geo = parseGeoJson(text);
        const label = displayNameFromGeoJsonUrl(href);
        addGeoJsonLayer(geo, label);
        toast.success(`GeoJSON dimuat dari URL: ${label}`);
    } catch (err) {
        let msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('failed to fetch') || msg === 'Load failed' || msg === 'NetworkError when attempting to fetch resource.') {
            msg =
                'Gagal mengambil URL (jaringan/CORS). Pastikan server mengizinkan permintaan dari origin aplikasi ini (header CORS), atau gunakan berkas lokal.';
        }
        toast.error(msg);
    } finally {
        loadingGeoJsonUrl.value = false;
    }
}

/**
 * @param {string} id
 */
function removeLayer(id) {
    const entry = layers.value.find((x) => x.id === id);
    if (!entry || !mapInstance) {
        return;
    }
    mapInstance.removeLayer(entry.layer);
    layers.value = layers.value.filter((x) => x.id !== id);
    if (layers.value.length === 0) {
        resetWilayahFilters();
    }
}

function clearLayers() {
    if (!mapInstance) {
        return;
    }
    for (const { layer } of layers.value) {
        mapInstance.removeLayer(layer);
    }
    layers.value = [];
    resetWilayahFilters();
    toast.info('Semua lapisan GeoJSON dihapus dari peta');
}

function fitAllLayers() {
    if (!mapInstance || layers.value.length === 0) {
        toast.warn('Belum ada lapisan GeoJSON');
        return;
    }
    const group = L.featureGroup(layers.value.map((x) => x.layer));
    try {
        const b = group.getBounds();
        if (b.isValid()) {
            mapInstance.fitBounds(b, { padding: [36, 36], maxZoom: 16 });
        }
    } catch {
        toast.warn('Tidak dapat menyesuaikan zoom');
    }
}

/**
 * @param {object} node
 * @param {(feature: object) => void} fn
 */
function walkGeoJsonFeatures(node, fn) {
    if (!node || typeof node !== 'object') {
        return;
    }
    const t = node.type;
    if (t === 'FeatureCollection') {
        for (const f of node.features ?? []) {
            walkGeoJsonFeatures(f, fn);
        }
    } else if (t === 'Feature') {
        fn(node);
    }
}

function collectPolygonRowsForSave() {
    const out = [];
    for (const layer of layers.value) {
        walkGeoJsonFeatures(layer.geojson, (feature) => {
            const g = feature.geometry;
            if (!g || typeof g !== 'object') {
                return;
            }
            const gt = g.type;
            if (gt !== 'Polygon' && gt !== 'MultiPolygon') {
                return;
            }
            if (!featurePassesFilter(feature)) {
                return;
            }
            out.push({
                feature: {
                    type: 'Feature',
                    geometry: g,
                    properties:
                        feature.properties && typeof feature.properties === 'object' ? { ...feature.properties } : {},
                },
                source_layer: layer.name,
            });
        });
    }
    return out;
}

const polygonRowsCount = computed(() => collectPolygonRowsForSave().length);

/**
 * @template T
 * @param {T[]} items
 * @param {number} size
 * @returns {T[][]}
 */
function chunkArray(items, size) {
    const s = Math.max(1, Math.min(500, Math.floor(Number(size)) || 5));
    const chunks = [];
    for (let i = 0; i < items.length; i += s) {
        chunks.push(items.slice(i, i + s));
    }
    return chunks;
}

async function savePolygonsToDatabase() {
    if (!can('polygon_save')) {
        return;
    }
    const rows = collectPolygonRowsForSave();
    if (rows.length === 0) {
        toast.warn('Tidak ada Polygon/MultiPolygon yang cocok dengan filter saat ini.');
        return;
    }
    const batch = polygonBatchSize.value;
    const batches = chunkArray(rows, batch);
    const ok = await confirm(
        'Simpan ke database?',
        `Akan disimpan ${rows.length} polygon ke tabel dev_map_explorer_polygons (kolom GEOMETRY SRID 4326). Pengiriman: ${batches.length}× request, maksimal ${batch} polygon per request (sesuai konfigurasi server). Pastikan koneksi MySQL/MariaDB.`,
        'Ya, simpan',
        'Batal'
    );
    if (!ok) {
        return;
    }
    savingPolygons.value = true;
    saveBatchTotal.value = batches.length;
    saveRowsTotal.value = rows.length;
    saveBatchCurrent.value = 0;
    saveRowsProcessed.value = 0;
    let totalInserted = 0;
    try {
        for (let i = 0; i < batches.length; i++) {
            saveBatchCurrent.value = i + 1;
            await nextTick();
            const part = batches[i];
            const res = await module(MOD, 'polygon', 'save', { rows: part });
            if (!res?.success) {
                toast.error(res?.message ?? `Gagal pada pengiriman ${i + 1}/${batches.length}`);
                if (totalInserted > 0) {
                    toast.warn(`Tersimpan sebelumnya: ${totalInserted} polygon.`);
                }
                return;
            }
            const n = Number(res.result?.inserted ?? part.length);
            totalInserted += n;
            saveRowsProcessed.value = totalInserted;
        }
        toast.success(`${totalInserted} polygon tersimpan (${batches.length} pengiriman).`);
    } catch (e) {
        const msg = e?.message ?? 'Gagal menyimpan';
        if (totalInserted > 0) {
            toast.warn(`Tersimpan ${totalInserted} polygon sebelum kesalahan: ${msg}`);
        } else {
            toast.error(msg);
        }
    } finally {
        savingPolygons.value = false;
        saveBatchCurrent.value = 0;
        saveBatchTotal.value = 0;
        saveRowsProcessed.value = 0;
        saveRowsTotal.value = 0;
    }
}

let rebuildTimer = null;
function scheduleRebuildMapLayers() {
    clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
        rebuildTimer = null;
        if (layers.value.length > 0) {
            rebuildMapLayers();
        }
    }, 0);
}

watch(filterName1, () => {
    filterName2.value = null;
    filterName3.value = null;
    filterName4.value = null;
});

watch(filterName2, () => {
    filterName3.value = null;
    filterName4.value = null;
});

watch(filterName3, () => {
    filterName4.value = null;
});

watch([filterName1, filterName2, filterName3, filterName4], () => {
    scheduleRebuildMapLayers();
});

onMounted(() => {
    void loadMeta();
    void nextTick(() => {
        initMap();
        setTimeout(() => mapInstance?.invalidateSize(), 200);
    });
});

onUnmounted(() => {
    if (rebuildTimer != null) {
        clearTimeout(rebuildTimer);
        rebuildTimer = null;
    }
    destroyMap();
});
</script>

<template>
    <div class="module-dev-map-explorer" style="font-size: var(--fw-font-size-md)">
        <Card>
            <template #title>
                <span class="flex align-items-center gap-2">
                    <i class="pi pi-map" aria-hidden="true"></i>
                    Map Explorer
                </span>
            </template>
            <template #subtitle v-if="0">
                <span class="text-color-secondary text-sm"
                    >Leaflet + GeoJSON dari berkas lokal atau URL (fetch di browser; tidak diunggah ke server aplikasi)</span
                >
            </template>
            <template #content>
                <Message v-if="!can('data_list')" severity="warn" :closable="false" class="mb-3">
                    Anda tidak punya izin membuka modul ini.
                </Message>

                <template v-else>
                    <Message v-if="falsemetaHint" severity="info" :closable="false" class="mb-3">
                        {{ metaHint }}
                    </Message>
                    <Message v-if="loadingMeta" severity="info" :closable="false" class="mb-3"> Memuat… </Message>

                    <div class="flex flex-column gap-2 mb-3">
                        <label for="dev-map-exp-geojson-url" class="block mb-0 font-medium">URL GeoJSON</label>
                        <div class="flex flex-column sm:flex-row gap-2 align-items-stretch">
                            <InputText
                                id="dev-map-exp-geojson-url"
                                v-model="geoJsonUrlInput"
                                type="url"
                                placeholder="https://contoh.com/data.geojson"
                                size="small"
                                fluid
                                class="flex-1"
                                :disabled="loadingMeta || loadingGeoJsonUrl"
                                autocomplete="off"
                                @keyup.enter="loadGeoJsonFromUrl"
                            />
                            <Button
                                label="Muat dari URL"
                                icon="pi pi-download"
                                size="small"
                                severity="secondary"
                                :disabled="loadingMeta || loadingGeoJsonUrl"
                                :loading="loadingGeoJsonUrl"
                                :aria-busy="loadingGeoJsonUrl"
                                @click="loadGeoJsonFromUrl"
                            />
                        </div>
                        <span class="text-xs text-color-secondary"
                            >Permintaan dari browser: host harus mengizinkan CORS jika domain berbeda dengan aplikasi.</span
                        >
                    </div>

                    <Toolbar class="mb-3 border-none p-0">
                        <template #start>
                            <input
                                ref="fileInputRef"
                                type="file"
                                class="dev-map-explorer__file-input"
                                accept=".geojson,.json,application/geo+json"
                                multiple
                                aria-hidden="true"
                                tabindex="-1"
                                @change="onFilesSelected"
                            />
                            <Button
                                label="Buka GeoJSON"
                                icon="pi pi-folder-open"
                                size="small"
                                :disabled="loadingMeta"
                                @click="triggerFileDialog"
                            />
                            <Button
                                label="Sesuaikan zoom"
                                icon="pi pi-search-plus"
                                size="small"
                                variant="outlined"
                                severity="secondary"
                                :disabled="layers.length === 0"
                                class="ml-2"
                                @click="fitAllLayers"
                            />
                            <Button
                                label="Hapus lapisan"
                                icon="pi pi-trash"
                                size="small"
                                variant="outlined"
                                severity="danger"
                                :disabled="layers.length === 0"
                                class="ml-2"
                                @click="clearLayers"
                            />
                            <Button
                                v-if="can('polygon_save')"
                                :label="savePolygonsButtonLabel"
                                :title="savingPolygons ? savePolygonsButtonLabel : 'Simpan polygon ke tabel dev_map_explorer_polygons'"
                                icon="pi pi-save"
                                size="small"
                                severity="success"
                                :disabled="loadingMeta || savingPolygons || layers.length === 0 || polygonRowsCount === 0"
                                class="ml-2 dev-map-explorer__save-btn"
                                :loading="savingPolygons"
                                :aria-busy="savingPolygons"
                                @click="savePolygonsToDatabase"
                            />
                        </template>
                        <template #end>
                            <div class="flex align-items-center gap-2 flex-wrap justify-content-end">
                                <Tag
                                    v-if="can('polygon_save') && layers.length > 0"
                                    :value="`Batch: ${polygonBatchSize}/req`"
                                    severity="secondary"
                                />
                                <Tag v-if="layers.length > 0" :value="`${layers.length} lapisan`" severity="info" />
                            </div>
                        </template>
                    </Toolbar>

                    <Panel v-if="layers.length > 0" class="mb-3">
                        <template #header>
                            <div class="flex align-items-center justify-content-between w-full gap-2 flex-wrap">
                                <span class="font-medium">Filter wilayah (properti GeoJSON)</span>
                                <Button
                                    label="Reset filter"
                                    icon="pi pi-filter-slash"
                                    size="small"
                                    variant="text"
                                    severity="secondary"
                                    aria-label="Reset filter wilayah"
                                    @click="resetWilayahFilters"
                                />
                            </div>
                        </template>
                        <p class="text-sm text-color-secondary mt-0 mb-3">
                            Opsi diisi otomatis (distinct) dari <code>NAME_1</code> … <code>NAME_4</code> pada fitur yang dimuat. Level bawah menyempit mengikuti pilihan di atas.
                        </p>
                        <div class="grid">
                            <div class="col-12 md:col-6 xl:col-3">
                                <label for="map-exp-name1" class="block mb-1 font-medium">NAME_1</label>
                                <Select
                                    id="map-exp-name1"
                                    v-model="filterName1"
                                    :options="name1Options"
                                    option-label="label"
                                    option-value="value"
                                    placeholder="Semua"
                                    filter
                                    show-clear
                                    size="small"
                                    class="w-full"
                                    :filter-placeholder="'Cari…'"
                                />
                            </div>
                            <div class="col-12 md:col-6 xl:col-3">
                                <label for="map-exp-name2" class="block mb-1 font-medium">NAME_2</label>
                                <Select
                                    id="map-exp-name2"
                                    v-model="filterName2"
                                    :options="name2Options"
                                    option-label="label"
                                    option-value="value"
                                    placeholder="Semua"
                                    filter
                                    show-clear
                                    size="small"
                                    class="w-full"
                                    :disabled="name2Options.length <= 1"
                                    :filter-placeholder="'Cari…'"
                                />
                            </div>
                            <div class="col-12 md:col-6 xl:col-3">
                                <label for="map-exp-name3" class="block mb-1 font-medium">NAME_3</label>
                                <Select
                                    id="map-exp-name3"
                                    v-model="filterName3"
                                    :options="name3Options"
                                    option-label="label"
                                    option-value="value"
                                    placeholder="Semua"
                                    filter
                                    show-clear
                                    size="small"
                                    class="w-full"
                                    :disabled="name3Options.length <= 1"
                                    :filter-placeholder="'Cari…'"
                                />
                            </div>
                            <div class="col-12 md:col-6 xl:col-3">
                                <label for="map-exp-name4" class="block mb-1 font-medium">NAME_4</label>
                                <Select
                                    id="map-exp-name4"
                                    v-model="filterName4"
                                    :options="name4Options"
                                    option-label="label"
                                    option-value="value"
                                    placeholder="Semua"
                                    filter
                                    show-clear
                                    size="small"
                                    class="w-full"
                                    :disabled="name4Options.length <= 1"
                                    :filter-placeholder="'Cari…'"
                                />
                            </div>
                        </div>
                    </Panel>

                    <div v-if="layers.length > 0" class="flex flex-column gap-2 mb-3">
                        <span class="block font-medium text-sm">Lapisan aktif</span>
                        <div class="flex flex-column gap-2">
                            <div
                                v-for="row in layers"
                                :key="row.id"
                                class="flex align-items-center justify-content-between gap-2 p-2 border-round"
                                style="border: 1px solid var(--fw-border); background: var(--fw-bg)"
                            >
                                <span class="text-sm overflow-hidden text-overflow-ellipsis white-space-nowrap" :title="row.name">{{
                                    row.name
                                }}</span>
                                <Button
                                    icon="pi pi-times"
                                    size="small"
                                    variant="text"
                                    rounded
                                    severity="danger"
                                    :aria-label="`Hapus lapisan ${row.name}`"
                                    @click="removeLayer(row.id)"
                                />
                            </div>
                        </div>
                    </div>

                    <div ref="mapEl" class="dev-map-explorer__map-wrap" role="application" aria-label="Peta interaktif" />
                </template>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.dev-map-explorer__file-input {
    position: absolute;
    width: 0;
    height: 0;
    opacity: 0;
    pointer-events: none;
    overflow: hidden;
}
</style>
