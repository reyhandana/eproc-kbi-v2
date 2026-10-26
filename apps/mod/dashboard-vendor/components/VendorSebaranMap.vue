<script setup>
/**
 * Peta sebaran penyedia — Leaflet + pin, pola yang sama dengan peta KUPVA di Sipuka.
 * Basemap memakai ubin OpenStreetMap karena aplikasi ini tidak memakai kunci Google Maps.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const props = defineProps({
  /** Titik penyedia yang sudah lolos validasi koordinat. */
  points: { type: Array, default: () => [] },
});

const emit = defineEmits(['open']);

/** Elemen DOM tempat Leaflet dipasang. */
const mapEl = ref(null);
/** Pembungkus untuk mengamati perubahan ukuran kartu. */
const wrapEl = ref(null);
/** Instance peta selama komponen tampil. */
let map = null;
/** Layer pin penyedia. */
let markerLayer = null;
/** Observer agar peta tidak tertinggal saat tab atau kartu berubah ukuran. */
let resizeObs = null;

/** Amankan teks yang masuk ke HTML popup. */
function esc(value) {
  return String(value ?? '—')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
}

/** Label tipe penyedia untuk popup. */
function tipeLabel(value) {
  if (value === 'badan') return 'Badan usaha';
  if (value === 'perorangan') return 'Perorangan';
  return value ? String(value) : 'Tipe belum diisi';
}

/** Pin biru, sama bentuknya dengan peta sebaran KUPVA. */
function pinIcon() {
  return L.divIcon({
    className: 'dv-pin',
    html: `<div class="dv-pin-marker" aria-hidden="true">
      <svg width="22" height="28" viewBox="0 0 24 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 0C5.925 0 1 4.925 1 11c0 8.25 11 21 11 21s11-12.75 11-21C23 4.925 18.075 0 12 0z" fill="#1d4ed8"/>
        <circle cx="12" cy="11" r="4.2" fill="#fff"/>
      </svg>
    </div>`,
    iconSize: [22, 28],
    iconAnchor: [11, 28],
    popupAnchor: [0, -26],
  });
}

/** HTML popup: nama, tipe, klasifikasi, kontrak, dan predikat. */
function popupHtml(point) {
  const rows = [
    ['Tipe', tipeLabel(point.tipe)],
    ['Klasifikasi', point.klasifikasi || 'Belum diisi'],
    ['Kontrak', String(point.jumlah_kontrak ?? 0)],
    ['Predikat', point.predikat || 'Belum dinilai'],
  ];
  const body = rows
    .map(([label, value]) => `<div class="dv-pop-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`)
    .join('');
  return `<div class="dv-pop"><div class="dv-pop-title">${esc(point.nama)}</div>${body}<button type="button" data-open-vendor>Buka penyedia</button></div>`;
}

/** Geser pin yang menumpuk di koordinat yang sama agar tetap bisa diklik. */
function spreadPoints(points) {
  const seen = new Map();
  return points.map((point) => {
    const lat = Number(point.lat);
    const lng = Number(point.lng);
    const key = `${lat.toFixed(4)}:${lng.toFixed(4)}`;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    if (!index || !Number.isFinite(lat) || !Number.isFinite(lng)) return point;
    const angle = index * 0.9;
    const radius = 0.02 * Math.ceil(index / 8);
    return { ...point, lat: lat + Math.sin(angle) * radius, lng: lng + Math.cos(angle) * radius };
  });
}

/** Samakan ukuran kanvas Leaflet dengan kartu. */
function refreshSize() {
  map?.invalidateSize({ animate: false });
}

/** Gambar ulang pin dan sesuaikan tampilan ke sebaran titik. */
function renderMarkers() {
  if (!map || !markerLayer) return;
  markerLayer.clearLayers();
  const bounds = [];
  for (const point of spreadPoints(props.points ?? [])) {
    const lat = Number(point.lat);
    const lng = Number(point.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const marker = L.marker([lat, lng], {
      icon: pinIcon(),
      title: String(point.nama ?? ''),
      alt: String(point.nama ?? 'Penyedia'),
      keyboard: true,
    });
    marker.bindPopup(popupHtml(point), { className: 'dv-leaflet-popup', minWidth: 200, maxWidth: 280 });
    marker.on('popupopen', (event) => {
      const button = event.popup.getElement()?.querySelector('[data-open-vendor]');
      button?.addEventListener('click', () => emit('open', point), { once: true });
    });
    marker.addTo(markerLayer);
    bounds.push([lat, lng]);
  }
  if (bounds.length) {
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: bounds.length <= 3 ? 8 : 6 });
  } else {
    map.setView([-2.5, 118], 5);
  }
}

/** Pasang peta sekali, lalu tile dan layer pin. */
function initMap() {
  if (!mapEl.value || map) return;
  map = L.map(mapEl.value, {
    zoomControl: true,
    attributionControl: true,
    minZoom: 4,
    maxZoom: 16,
    scrollWheelZoom: false,
  }).setView([-2.5, 118], 5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  renderMarkers();
  if (wrapEl.value && typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => refreshSize());
    resizeObs.observe(wrapEl.value);
  }
}

watch(() => props.points, () => renderMarkers());

onMounted(() => {
  initMap();
  requestAnimationFrame(() => refreshSize());
});

onBeforeUnmount(() => {
  resizeObs?.disconnect();
  map?.remove();
  map = null;
  markerLayer = null;
});
</script>

<template>
  <div ref="wrapEl" class="dv-leaflet-wrap">
    <div ref="mapEl" class="dv-leaflet" role="img" aria-label="Peta sebaran penyedia" />
  </div>
</template>

<style scoped>
.dv-leaflet-wrap,
.dv-leaflet {
  height: 400px;
  min-height: 400px;
}

.dv-leaflet {
  border-radius: 0.65rem;
  overflow: hidden;
  z-index: 0;
}

.dv-leaflet :deep(.leaflet-container) {
  height: 100%;
  width: 100%;
  font-family: inherit;
  background: var(--fw-bg, #f4f7fb);
}
</style>

<style>
.dv-pin {
  background: transparent;
  border: 0;
}

.dv-leaflet-popup .leaflet-popup-content {
  margin: 0.65rem 0.75rem;
  font-size: 0.78rem;
}

.dv-leaflet-popup .dv-pop-title {
  margin-bottom: 0.35rem;
  font-weight: 700;
}

.dv-leaflet-popup .dv-pop-row {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.15rem;
}

.dv-leaflet-popup .dv-pop-row span {
  color: #64748b;
}

.dv-leaflet-popup button {
  margin-top: 0.55rem;
  padding: 0.28rem 0.55rem;
  border: 1px solid #bfdbfe;
  border-radius: 0.4rem;
  color: #1d4ed8;
  background: #eff6ff;
  font: inherit;
  cursor: pointer;
}
</style>
