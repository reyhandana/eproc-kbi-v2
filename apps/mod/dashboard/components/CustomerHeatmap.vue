<script setup>
/**
 * Heatmap ringkas persebaran customer di wilayah Indonesia.
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import L from '../dashboardLeaflet.js';

const props = defineProps({
    /** Titik customer yang sudah dinormalisasi backend. */
    points: { type: Array, default: () => [] },
});

/** Elemen DOM tempat Leaflet dirender. */
const mapElement = ref(null);
/** Instance peta selama komponen aktif. */
let map = null;
/** Tile layer OpenStreetMap. */
let tileLayer = null;
/** Layer visual kepadatan customer. */
let heatLayer = null;
/** Layer titik transparan untuk tooltip aksesibel. */
let tooltipLayer = null;
/** Observer ukuran agar peta stabil saat panel berubah. */
let resizeObserver = null;
/** Heatmap ditunda karena tab keep-alive masih `display:none` (canvas lebar 0). */
let heatmapPending = false;

/** True jika kontainer DOM sudah punya ukuran (pane tab tidak `display:none`). */
function mapDomHasSize() {
    const el = mapElement.value;
    return Boolean(el && el.clientWidth > 0 && el.clientHeight > 0);
}

/** Ambil titik yang memiliki koordinat dan intensitas valid. */
function validPoints() {
    return props.points.filter(
        (point) =>
            Number.isFinite(Number(point.lat)) &&
            Number.isFinite(Number(point.lon)) &&
            Number.isFinite(Number(point.intensity)),
    );
}

/** Bersihkan overlay data sebelum render ulang. */
function clearLayers() {
    if (heatLayer && map) {
        map.removeLayer(heatLayer);
        heatLayer = null;
    }
    if (tooltipLayer && map) {
        map.removeLayer(tooltipLayer);
        tooltipLayer = null;
    }
}

/** Buat node tooltip tanpa menyisipkan HTML dari data. */
function tooltipContent(point) {
    const content = document.createElement('span');
    const count = Number(point.customer_count) || 1;
    content.textContent = `${point.city || 'Indonesia'} · ${count} customer`;

    return content;
}

/** Samakan ukuran Leaflet dengan kontainer; gambar heatmap jika sempat ditunda. */
function syncMapToContainer() {
    if (!map || !mapDomHasSize()) {
        return;
    }
    map.invalidateSize({ animate: false });
    if (heatmapPending || !heatLayer) {
        renderHeatmap();
    }
}

/** Render heatmap dan hotspot tooltip dari payload terbaru. */
function renderHeatmap() {
    if (!map) {
        return;
    }
    /** leaflet.heat memanggil getImageData — gagal jika canvas lebar 0. */
    if (!mapDomHasSize()) {
        heatmapPending = true;
        return;
    }
    /** Ukuran peta Leaflet setelah layout; 0 saat tab keep-alive tersembunyi. */
    const size = map.getSize();
    if (size.x < 1 || size.y < 1) {
        heatmapPending = true;
        return;
    }
    heatmapPending = false;
    clearLayers();
    const points = validPoints();
    if (!points.length) {
        return;
    }

    /** Layer heatmap — `addTo` tidak boleh dipanggil pada canvas lebar 0. */
    const layer = L.heatLayer(
        points.map((point) => [
            Number(point.lat),
            Number(point.lon),
            Math.max(0.18, Number(point.intensity)),
        ]),
        {
            radius: 32,
            blur: 25,
            maxZoom: 9,
            max: 1,
            minOpacity: 0.38,
            gradient: {
                0.15: '#bae6fd',
                0.35: '#38bdf8',
                0.58: '#2dd4bf',
                0.78: '#fbbf24',
                1: '#f97316',
            },
        },
    );
    try {
        layer.addTo(map);
        heatLayer = layer;
    } catch {
        /** Pane baru tampil / layout belum selesai — coba lagi saat ukuran valid. */
        try {
            map.removeLayer(layer);
        } catch {
            /* layer mungkin belum terpasang */
        }
        heatLayer = null;
        heatmapPending = true;
        return;
    }

    tooltipLayer = L.layerGroup(
        points.map((point) =>
            L.circleMarker([Number(point.lat), Number(point.lon)], {
                radius: 9,
                stroke: false,
                fillOpacity: 0.01,
            }).bindTooltip(tooltipContent(point), {
                direction: 'top',
                offset: [0, -5],
            }),
        ),
    ).addTo(map);
}

/** Kembalikan viewport peta ke seluruh wilayah Indonesia. */
function fitIndonesia() {
    map?.fitBounds(
        [
            [-11.5, 94.5],
            [6.5, 141.5],
        ],
        { padding: [12, 12], animate: true },
    );
}

/** Inisialisasi Leaflet setelah elemen map tersedia. */
function initializeMap() {
    if (!mapElement.value || map) {
        return;
    }

    map = L.map(mapElement.value, {
        zoomControl: false,
        attributionControl: true,
        minZoom: 4,
        maxZoom: 12,
        maxBounds: [
            [-13, 93],
            [8, 143],
        ],
        maxBoundsViscosity: 0.86,
        scrollWheelZoom: false,
    });
    tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    fitIndonesia();
    heatmapPending = true;
    void nextTick(() => syncMapToContainer());
}

watch(
    () => props.points,
    () => {
        renderHeatmap();
        void nextTick(() => syncMapToContainer());
    },
    { deep: true },
);

onMounted(() => {
    initializeMap();
    if (typeof ResizeObserver !== 'undefined' && mapElement.value) {
        resizeObserver = new ResizeObserver(() => {
            /** Jangan invalidateSize saat pane `display:none` — itu memicu crash heatmap. */
            syncMapToContainer();
        });
        resizeObserver.observe(mapElement.value);
    }
});

onBeforeUnmount(() => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    heatmapPending = false;
    clearLayers();
    if (tileLayer && map) {
        map.removeLayer(tileLayer);
        tileLayer = null;
    }
    map?.remove();
    map = null;
});
</script>

<template>
    <div class="dash-map-shell">
        <div
            ref="mapElement"
            class="dash-map-canvas"
            role="img"
            aria-label="Heatmap persebaran customer di Indonesia"
        />
        <button type="button" class="dash-map-reset" aria-label="Tampilkan seluruh Indonesia" @click="fitIndonesia">
            <i class="pi pi-expand" aria-hidden="true" />
            <span>Seluruh Indonesia</span>
        </button>
    </div>
</template>
