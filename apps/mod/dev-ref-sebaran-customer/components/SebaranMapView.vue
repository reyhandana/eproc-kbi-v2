<script setup>
/**
 * Peta Indonesia: MarkerCluster + heatmap + fit bounds + ganti basemap.
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Select from 'primevue/select';
import L from '../leafletSetup.js';
import {
  CLUSTER_SIZE_LEGEND,
  clusterMarkerPx,
  escapeHtml,
  formatCompactRp,
} from '../helpers.ts';

const props = defineProps({
  /** Cluster agregat kota (fit awal bila points kosong). */
  clusters: { type: Array, default: () => [] },
  /** Titik customer individual. */
  points: { type: Array, default: () => [] },
  /** Mode: sebaran | heatmap. */
  mapMode: { type: String, default: 'sebaran' },
  /** Formatter angka. */
  formatNumber: { type: Function, required: true },
});

const emit = defineEmits(['select-cluster', 'select-point']);

/** Opsi basemap yang tersedia. */
const BASEMAP_OPTIONS = [
  {
    id: 'osm',
    label: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  {
    id: 'carto-light',
    label: 'Carto Light',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
  },
  {
    id: 'carto-dark',
    label: 'Carto Dark',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
  },
  {
    id: 'carto-voyager',
    label: 'Carto Voyager',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
  },
  {
    id: 'esri-satellite',
    label: 'Satelit (Esri)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
];

/** Kontainer peta. */
const mapEl = ref(null);
/** Basemap aktif (default OpenStreetMap). */
const basemapId = ref('osm');
/** Instance map. */
let map = null;
/** Tile layer basemap aktif. */
let baseLayer = null;
/** Layer MarkerClusterGroup. */
let markerCluster = null;
/** Layer heatmap. */
let heatLayer = null;
/** Sudah fit bounds awal. */
let didFitBounds = false;

/** Intensitas heatmap dari jumlah order. */
function heatIntensity(orderCount) {
  const n = Number(orderCount ?? 0);
  if (n <= 0) return 0.12;
  return Math.min(1, 0.2 + n * 0.15);
}

/** Ikon grup cluster (lingkaran biru bernomor). */
function buildGroupIcon(count) {
  const px = clusterMarkerPx(count);
  const fontSize = px >= 48 ? 13 : px >= 40 ? 12 : 11;
  return L.divIcon({
    className: 'dsc-cluster-icon',
    html: `<div class="dsc-cluster-bubble" style="width:${px}px;height:${px}px;font-size:${fontSize}px">${escapeHtml(count)}</div>`,
    iconSize: [px, px],
    iconAnchor: [px / 2, px / 2],
  });
}

/** Ikon titik customer tunggal (setelah zoom / spiderfy). */
function buildPointIcon() {
  return L.divIcon({
    className: 'dsc-cluster-icon',
    html: '<div class="dsc-point-bubble" aria-hidden="true"></div>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

/** Popup info customer individual. */
function buildPointPopup(p) {
  const status = escapeHtml(p.status === 'PROSPECT' ? 'LEAD' : p.status);
  const place = [p.city, p.province].filter(Boolean).map(escapeHtml).join(', ') || 'Indonesia';
  return `
    <div class="dsc-popup">
      <p class="dsc-popup-name">${escapeHtml(p.name)}</p>
      <p class="dsc-popup-meta">${escapeHtml(p.code)} · ${escapeHtml(p.company || '—')}</p>
      <dl class="dsc-popup-grid">
        <dt>Lokasi</dt><dd>${place}</dd>
        <dt>Status</dt><dd>${status}</dd>
        <dt>Order</dt><dd>${escapeHtml(props.formatNumber(p.order_count ?? 0))}</dd>
        <dt>Revenue</dt><dd>${escapeHtml(formatCompactRp(p.revenue ?? 0))}</dd>
      </dl>
    </div>
  `;
}

/** Hapus layer data (bukan basemap). */
function clearDataLayers() {
  if (markerCluster && map) {
    map.removeLayer(markerCluster);
    markerCluster = null;
  }
  if (heatLayer && map) {
    map.removeLayer(heatLayer);
    heatLayer = null;
  }
}

/** Terapkan / ganti basemap. */
function applyBasemap(id) {
  const opt = BASEMAP_OPTIONS.find((b) => b.id === id) || BASEMAP_OPTIONS[0];
  basemapId.value = opt.id;
  if (!map) return;

  if (baseLayer) {
    map.removeLayer(baseLayer);
    baseLayer = null;
  }
  baseLayer = L.tileLayer(opt.url, {
    maxZoom: 18,
    attribution: opt.attribution,
  });
  // Basemap di bawah overlay (zIndex default tile = 1)
  baseLayer.addTo(map);
  baseLayer.bringToBack();
}

/** Ganti basemap dari UI. */
function onBasemapChange(id) {
  applyBasemap(id);
}

/** Hitung bounds dari points / clusters. */
function resolveDataBounds() {
  const points = (props.points || []).filter(
    (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)),
  );
  const clusters = (props.clusters || []).filter(
    (c) => Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lon)),
  );
  const source =
    points.length > 0
      ? points.map((p) => [Number(p.lat), Number(p.lon)])
      : clusters.map((c) => [Number(c.lat), Number(c.lon)]);
  if (!source.length) return null;
  const bounds = L.latLngBounds(source);
  return bounds.isValid() ? bounds : null;
}

/** Fit peta ke boundary data (tombol). */
function fitToBoundary() {
  if (!map) return;
  const bounds = resolveDataBounds();
  if (!bounds) {
    // Fallback: wilayah Indonesia
    map.fitBounds(
      [
        [-11, 95],
        [6, 141],
      ],
      { padding: [28, 28], maxZoom: 5, animate: true },
    );
    return;
  }
  map.fitBounds(bounds.pad(0.12), { maxZoom: 8, animate: true, padding: [24, 24] });
  didFitBounds = true;
}

/** Buat MarkerClusterGroup — klik grup zoom ke lokasi & pecah ulang. */
function createMarkerClusterGroup() {
  return L.markerClusterGroup({
    showCoverageOnHover: true,
    zoomToBoundsOnClick: true,
    spiderfyOnMaxZoom: true,
    spiderfyDistanceMultiplier: 1.4,
    disableClusteringAtZoom: 15,
    maxClusterRadius: 58,
    animate: true,
    animateAddingMarkers: false,
    chunkedLoading: true,
    iconCreateFunction(cluster) {
      return buildGroupIcon(cluster.getChildCount());
    },
  });
}

/** Isi MarkerCluster dari daftar titik customer. */
function fillMarkerCluster(group, points, { faded = false } = {}) {
  for (const p of points) {
    const marker = L.marker([Number(p.lat), Number(p.lon)], {
      icon: buildPointIcon(),
      opacity: faded ? 0.6 : 1,
      title: String(p.name || p.city || ''),
      dscCity: p.city,
      dscPoint: p,
    });
    marker.bindPopup(buildPointPopup(p), { maxWidth: 280 });
    marker.on('click', () => emit('select-point', p));
    group.addLayer(marker);
  }

  group.on('clusterclick', (e) => {
    const childMarkers = e.layer.getAllChildMarkers?.() || [];
    const cityCount = new Map();
    for (const m of childMarkers) {
      const city = m.options?.dscCity;
      if (city) cityCount.set(city, (cityCount.get(city) || 0) + 1);
    }
    emit('select-cluster', {
      count: childMarkers.length,
      cities: [...cityCount.entries()].map(([city, n]) => ({ city, n })),
    });
  });
}

/** Render layer data sesuai mode. */
function renderLayers({ fit = true } = {}) {
  if (!map) return;
  clearDataLayers();

  const points = (props.points || []).filter(
    (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)),
  );

  if (points.length && (props.mapMode === 'heatmap' || props.mapMode === 'sebaran')) {
    const heatData = points.map((p) => [
      Number(p.lat),
      Number(p.lon),
      heatIntensity(p.order_count),
    ]);
    heatLayer = L.heatLayer(heatData, {
      radius: props.mapMode === 'heatmap' ? 32 : 20,
      blur: props.mapMode === 'heatmap' ? 24 : 16,
      maxZoom: 12,
      max: 1,
      minOpacity: props.mapMode === 'heatmap' ? 0.5 : 0.18,
      gradient: {
        0.2: '#fde68a',
        0.4: '#fbbf24',
        0.6: '#f97316',
        0.8: '#ef4444',
        1.0: '#b91c1c',
      },
    }).addTo(map);
  }

  if (points.length) {
    markerCluster = createMarkerClusterGroup();
    fillMarkerCluster(markerCluster, points, { faded: props.mapMode === 'heatmap' });
    map.addLayer(markerCluster);
  }

  if (fit) {
    const bounds = resolveDataBounds();
    if (bounds) {
      if (!didFitBounds) {
        map.fitBounds(bounds.pad(0.18), { maxZoom: 5 });
        didFitBounds = true;
      } else {
        map.fitBounds(bounds.pad(0.12), { maxZoom: 7, animate: true });
      }
    }
  }
}

/** Inisialisasi peta. */
function initMap() {
  if (!mapEl.value || map) return;

  map = L.map(mapEl.value, {
    zoomControl: false,
    attributionControl: true,
    maxBounds: [
      [-11.5, 94.5],
      [6.5, 141.5],
    ],
    maxBoundsViscosity: 0.9,
    minZoom: 4,
  }).setView([-2.5, 118], 5);

  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  applyBasemap(basemapId.value);

  renderLayers({ fit: true });
  nextTick(() => map?.invalidateSize());
}

watch(
  () => props.points,
  () => {
    renderLayers({ fit: true });
    nextTick(() => map?.invalidateSize());
  },
  { deep: true },
);

watch(
  () => props.clusters,
  () => {
    if (!(props.points || []).length) {
      renderLayers({ fit: true });
    }
  },
  { deep: true },
);

watch(
  () => props.mapMode,
  () => {
    renderLayers({ fit: false });
    nextTick(() => map?.invalidateSize());
  },
);

onMounted(() => {
  initMap();
  if (typeof ResizeObserver !== 'undefined' && mapEl.value) {
    const ro = new ResizeObserver(() => map?.invalidateSize());
    ro.observe(mapEl.value);
    mapEl.value._dscRo = ro;
  }
});

onBeforeUnmount(() => {
  if (mapEl.value?._dscRo) {
    mapEl.value._dscRo.disconnect();
    delete mapEl.value._dscRo;
  }
  clearDataLayers();
  if (baseLayer && map) {
    map.removeLayer(baseLayer);
    baseLayer = null;
  }
  if (map) {
    map.remove();
    map = null;
  }
});

/** Invalidate size dari parent. */
function invalidate() {
  nextTick(() => map?.invalidateSize());
}

defineExpose({ invalidate, fitToBoundary, legend: CLUSTER_SIZE_LEGEND });
</script>

<template>
  <div class="dsc-map-wrap">
    <div
      ref="mapEl"
      class="dsc-map"
      role="img"
      aria-label="Peta sebaran customer Indonesia"
    />

    <!-- Basemap di atas kiri -->
    <div class="dsc-map-controls dsc-map-controls--top">
      <Select
        :model-value="basemapId"
        :options="BASEMAP_OPTIONS"
        option-label="label"
        option-value="id"
        class="dsc-basemap-select"
        aria-label="Ganti basemap"
        @update:model-value="onBasemapChange"
      />
    </div>

    <!-- Fit bounds di bawah (dekat zoom) -->
    <div class="dsc-map-controls dsc-map-controls--bottom">
      <Button
        icon="pi pi-expand"
        severity="secondary"
        outlined
        rounded
        aria-label="Fit to boundary"
        title="Fit to boundary"
        @click="fitToBoundary"
      />
    </div>
  </div>
</template>
