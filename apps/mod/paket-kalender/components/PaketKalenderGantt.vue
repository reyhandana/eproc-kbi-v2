<script setup>
/**
 * Gantt satu paket per baris. Sumbu minggu dihitung dari tahun pada baris pertama.
 */
import { computed } from 'vue';
import { useUtils } from '@/composables/useUtils';
import { STATUS_LABEL } from '../../_shared/eproc-paket/paketStatus.js';
import {
  barPercents,
  buildWeeks,
  clipRange,
  legendItems,
  tampilanStatus,
  warnaTahap,
} from '../helpers.ts';

const props = defineProps({
  /** Baris API, masing-masing membawa `tahun` dan `tahapan`. */
  items: { type: Array, default: () => [] },
});

const emit = defineEmits(['open']);

// Formatter tanggal bersama.
const { formatDate } = useUtils();

/** Label status tahap untuk tooltip. */
const TAHAP_LABEL = {
  pending: 'Menunggu',
  ongoing: 'Berjalan',
  closed: 'Selesai',
  skipped: 'Dilewati',
};

/** Tahun sumbu dari data; kosong bila belum ada baris. */
const tahun = computed(() => Number(props.items?.[0]?.tahun) || null);

/** Kolom minggu Senin–Minggu. */
const weeks = computed(() => (tahun.value ? buildWeeks(tahun.value) : []));

/** Awal sumbu, akhir sumbu, dan jumlah hari inklusif. */
const axis = computed(() => {
  const w = weeks.value;
  if (!w.length) return null;
  const start = w[0].start;
  const end = w[w.length - 1].end;
  const [ay, am, ad] = start.split('-').map(Number);
  const [by, bm, bd] = end.split('-').map(Number);
  const days = Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000) + 1;
  return { start, end, days };
});

/** Date lokal dari YYYY-MM-DD, tanpa geser zona. */
function parseYmdLocal(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Kelompok bulan menurut tanggal Senin. */
const months = computed(() => {
  const out = [];
  for (const w of weeks.value) {
    const key = w.start.slice(0, 7);
    const last = out[out.length - 1];
    const label = formatDate(parseYmdLocal(w.start), 'DM3Y').replace(/^\d+\s/, '');
    if (last && last.key === key) last.span += 1;
    else out.push({ key, span: 1, label });
  }
  return out;
});

/** Label minggu tanpa tahun, mis. `6 Jan`. */
function weekLabel(start) {
  return formatDate(parseYmdLocal(start), 'DM3Y').replace(/\s+\d{4}$/, '');
}

/** Tanggal rencana untuk tooltip. */
function tglRencana(v) {
  if (!v) return '—';
  return formatDate(parseYmdLocal(v), 'DM3Y');
}

/** Posisi garis hari ini dalam persen; null di luar sumbu. */
const todayPct = computed(() => {
  if (!axis.value) return null;
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  if (ymd < axis.value.start || ymd > axis.value.end) return null;
  const [ay, am, ad] = axis.value.start.split('-').map(Number);
  const [by, bm, bd] = ymd.split('-').map(Number);
  const idx = Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
  return ((idx + 0.5) / axis.value.days) * 100;
});

/** Lebar minimum agar kolom minggu terbaca. */
const minWidthPx = computed(() => 560 + weeks.value.length * 36);

/** Baris siap gambar. */
const rows = computed(() =>
  (props.items ?? []).map((item, i) => {
    const segs = [];
    for (const t of item.tahapan ?? []) {
      const clip = tahun.value ? clipRange(t.mulai, t.selesai, tahun.value) : null;
      if (!clip || !axis.value) continue;
      const pos = barPercents(axis.value.start, axis.value.days, clip);
      const status = String(t.paket_tahap_status || 'pending');
      segs.push({
        key: `${item.paket_id}-${t.urutan}-${t.tahap_kode}`,
        title: `${t.tahap_nama}: ${tglRencana(t.mulai)} – ${tglRencana(t.selesai)} • ${TAHAP_LABEL[status] ?? 'Menunggu'}`,
        warna: warnaTahap(t.tahap_kode),
        tampilan: tampilanStatus(status),
        style: { left: `${pos.left}%`, width: `${pos.width}%` },
      });
    }
    return {
      key: item.paket_id ?? i,
      no: i + 1,
      item,
      judul: item.paket_judul || '—',
      kode: item.paket_kode || '',
      metode: item.metode_nama || '—',
      status: STATUS_LABEL[item.paket_status] || item.paket_status || '—',
      segs,
    };
  }),
);

/** Titik legenda tahap yang muncul. */
const legend = computed(() => legendItems(props.items ?? []));

/** Buka detail paket. */
function onOpen(item) {
  emit('open', item);
}
</script>

<template>
  <div class="pk-gantt-scroll">
    <div
      class="pk-gantt"
      :style="{ minWidth: `${minWidthPx}px`, '--pk-weeks': Math.max(weeks.length, 1) }"
      role="table"
      aria-label="Kalender jadwal pengadaan"
    >
      <div class="pk-row pk-row--head" role="row">
        <div class="pk-cell pk-sticky pk-sticky-no" role="columnheader">No</div>
        <div class="pk-cell pk-sticky pk-sticky-paket" role="columnheader">Paket</div>
        <div class="pk-cell pk-sticky pk-sticky-metode" role="columnheader">Metode</div>
        <div class="pk-cell pk-sticky pk-sticky-status" role="columnheader">Status</div>
        <div class="pk-cell pk-axis" role="columnheader">
          <div class="pk-months" :style="{ gridTemplateColumns: `repeat(${weeks.length}, 1fr)` }">
            <span v-for="m in months" :key="m.key" :style="{ gridColumn: `span ${m.span}` }">{{ m.label }}</span>
          </div>
          <div class="pk-weeks" :style="{ gridTemplateColumns: `repeat(${weeks.length}, 1fr)` }">
            <span v-for="w in weeks" :key="w.start">{{ weekLabel(w.start) }}</span>
          </div>
        </div>
      </div>

      <div v-for="r in rows" :key="r.key" class="pk-row" role="row">
        <div class="pk-cell pk-sticky pk-sticky-no" role="cell">{{ r.no }}</div>
        <div class="pk-cell pk-sticky pk-sticky-paket pk-name" role="cell">
          <button type="button" class="pk-link" @click="onOpen(r.item)">{{ r.judul }}</button>
          <small v-if="r.kode">{{ r.kode }}</small>
        </div>
        <div class="pk-cell pk-sticky pk-sticky-metode" role="cell">{{ r.metode }}</div>
        <div class="pk-cell pk-sticky pk-sticky-status" role="cell">{{ r.status }}</div>
        <div class="pk-cell pk-track" role="cell">
          <span v-if="todayPct !== null" class="pk-today" :style="{ left: `${todayPct}%` }" aria-hidden="true"></span>
          <div
            v-for="s in r.segs"
            :key="s.key"
            class="pk-bar"
            :class="[`pk-bar--${s.warna}`, `is-${s.tampilan}`]"
            :style="s.style"
            :title="s.title"
          ></div>
          <span v-if="!r.segs.length" class="pk-unset">Jadwal belum diisi</span>
        </div>
      </div>

      <div class="pk-legend" aria-label="Keterangan warna">
        <span v-for="l in legend" :key="l.tahap_kode"><i class="pk-dot" :class="`pk-bar--${l.warna}`"></i>{{ l.tahap_nama }}</span>
        <span v-if="todayPct !== null"><i class="pk-dot pk-dot--today"></i>Hari ini</span>
        <span>Pudar = belum mulai</span>
      </div>
    </div>
  </div>
</template>
