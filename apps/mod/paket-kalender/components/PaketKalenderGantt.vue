<script setup>
/**
 * Gantt satu paket per baris: dua jalur Target (rencana) dan Realisasi (aktual).
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useUtils } from '@/composables/useUtils';
import { STATUS_LABEL } from '../../_shared/eproc-paket/paketStatus.js';
import {
  barPercents,
  buildWeeks,
  clipRange,
  legendItems,
  tampilanStatus,
  toYmd,
  warnaTahap,
} from '../helpers.ts';

const props = defineProps({
  /** Baris API, masing-masing membawa `tahun` dan `tahapan`. */
  items: { type: Array, default: () => [] },
});

const emit = defineEmits(['open']);

// Formatter tanggal bersama.
const { formatDate } = useUtils();

/** Kontainer scroll horizontal chart. */
const scrollRef = ref(null);

/** Label status tahap untuk tooltip. */
const TAHAP_LABEL = {
  pending: 'Menunggu',
  ongoing: 'Berjalan',
  closed: 'Selesai',
  skipped: 'Dilewati',
};

/** Tahun sumbu dari data; kosong bila belum ada baris. */
const tahun = computed(() => Number(props.items?.[0]?.tahun) || null);

/** Hari ini (Jakarta) untuk realisasi tahap yang masih berjalan. */
const todayYmd = computed(() => toYmd(new Date()));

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

/** Tanggal singkat untuk tooltip. */
function tglLabel(v) {
  if (!v) return '—';
  return formatDate(parseYmdLocal(v), 'DM3Y');
}

/** Akhir realisasi: ditutup, atau hari ini bila masih dibuka/berjalan. */
function realisasiSelesai(t) {
  if (t.ditutup) return t.ditutup;
  if (!t.dibuka) return null;
  const st = String(t.paket_tahap_status || '');
  if (st === 'ongoing' || st === 'closed') return todayYmd.value;
  return t.dibuka;
}

/** Segmen batang dari pasangan tanggal. */
function buildSegs(item, tahapan, kind) {
  const segs = [];
  if (!tahun.value || !axis.value) return segs;
  for (const t of tahapan ?? []) {
    let mulai;
    let selesai;
    let labelJenis;
    if (kind === 'target') {
      mulai = t.mulai;
      selesai = t.selesai;
      labelJenis = 'Target';
    } else {
      mulai = t.dibuka;
      selesai = realisasiSelesai(t);
      labelJenis = 'Realisasi';
    }
    const clip = clipRange(mulai, selesai, tahun.value);
    if (!clip) continue;
    const pos = barPercents(axis.value.start, axis.value.days, clip);
    const status = String(t.paket_tahap_status || 'pending');
    const tampilan = tampilanStatus(status);
    segs.push({
      key: `${item.paket_id}-${kind}-${t.urutan}-${t.tahap_kode}`,
      title: `${labelJenis} · ${t.tahap_nama}: ${tglLabel(mulai)} – ${tglLabel(selesai)} • ${TAHAP_LABEL[status] ?? 'Menunggu'}`,
      warna: warnaTahap(t.tahap_kode),
      tampilan,
      style: { left: `${pos.left}%`, width: `${pos.width}%` },
    });
  }
  return segs;
}

/** Posisi garis hari ini dalam persen; null di luar sumbu. */
const todayPct = computed(() => {
  if (!axis.value || !todayYmd.value) return null;
  const ymd = todayYmd.value;
  if (ymd < axis.value.start || ymd > axis.value.end) return null;
  const [ay, am, ad] = axis.value.start.split('-').map(Number);
  const [by, bm, bd] = ymd.split('-').map(Number);
  const idx = Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
  return ((idx + 0.5) / axis.value.days) * 100;
});

/** Lebar minimum agar kolom minggu terbaca. */
const minWidthPx = computed(() => 560 + weeks.value.length * 36);

/** Persen kiri paling awal dari segmen (untuk label T/R di awal batang). */
function laneLabelLeft(segs) {
  let min = null;
  for (const s of segs ?? []) {
    const left = Number.parseFloat(s.style?.left);
    if (!Number.isFinite(left)) continue;
    if (min === null || left < min) min = left;
  }
  return min;
}

/** Baris siap gambar: dua jalur batang. */
const rows = computed(() =>
  (props.items ?? []).map((item, i) => {
    const target = buildSegs(item, item.tahapan, 'target');
    const realisasi = buildSegs(item, item.tahapan, 'realisasi');
    return {
      key: item.paket_id ?? i,
      no: i + 1,
      item,
      judul: item.paket_judul || '—',
      kode: item.paket_kode || '',
      metode: item.metode_nama || '—',
      status: STATUS_LABEL[item.paket_status] || item.paket_status || '—',
      target,
      realisasi,
      targetLabelLeft: laneLabelLeft(target),
      realisasiLabelLeft: laneLabelLeft(realisasi),
      kosong: !target.length && !realisasi.length,
    };
  }),
);

/** Titik legenda tahap yang muncul. */
const legend = computed(() => legendItems(props.items ?? []));

/** Gulir horizontal agar garis hari ini berada di tengah viewport. */
function scrollToToday() {
  const el = scrollRef.value;
  if (!el || todayPct.value === null) return;
  const track = el.querySelector('.pk-track');
  if (!track) return;
  const trackLeft = track.offsetLeft;
  const target = trackLeft + (track.offsetWidth * todayPct.value) / 100;
  const max = Math.max(0, el.scrollWidth - el.clientWidth);
  el.scrollLeft = Math.min(max, Math.max(0, target - el.clientWidth / 2));
}

/** Buka detail paket. */
function onOpen(item) {
  emit('open', item);
}

onMounted(() => {
  void nextTick(scrollToToday);
});

watch(
  () => [props.items, todayPct.value, minWidthPx.value],
  () => {
    void nextTick(scrollToToday);
  },
);
</script>

<template>
  <div class="pk-gantt-wrap">
    <div ref="scrollRef" class="pk-gantt-scroll">
      <div
        class="pk-gantt"
        :style="{ minWidth: `${minWidthPx}px`, '--pk-weeks': Math.max(weeks.length, 1) }"
        role="table"
        aria-label="Kalender jadwal pengadaan"
      >
        <div class="pk-row pk-row--head" role="row">
          <div class="pk-cell pk-sticky pk-sticky-no" role="columnheader">No</div>
          <div class="pk-cell pk-sticky pk-sticky-paket" role="columnheader">Paket</div>
          <div class="pk-cell" role="columnheader">Metode</div>
          <div class="pk-cell" role="columnheader">Status</div>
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
          <div class="pk-cell" role="cell">{{ r.metode }}</div>
          <div class="pk-cell" role="cell">{{ r.status }}</div>
          <div class="pk-cell pk-track" role="cell">
            <span v-if="todayPct !== null" class="pk-today" :style="{ left: `${todayPct}%` }" aria-hidden="true"></span>
            <div v-if="!r.kosong" class="pk-lanes">
              <div class="pk-lane pk-lane--target" aria-label="Target">
                <span
                  v-if="r.targetLabelLeft !== null"
                  class="pk-lane-tag"
                  :class="{ 'is-flush': r.targetLabelLeft < 1.5 }"
                  :style="{ left: `${r.targetLabelLeft}%` }"
                >T</span>
                <div
                  v-for="s in r.target"
                  :key="s.key"
                  class="pk-bar"
                  :class="[`pk-bar--${s.warna}`, `is-${s.tampilan}`]"
                  :style="s.style"
                  :title="s.title"
                ></div>
              </div>
              <div class="pk-lane pk-lane--realisasi" aria-label="Realisasi">
                <span
                  v-if="r.realisasiLabelLeft !== null"
                  class="pk-lane-tag"
                  :class="{ 'is-flush': r.realisasiLabelLeft < 1.5 }"
                  :style="{ left: `${r.realisasiLabelLeft}%` }"
                >R</span>
                <div
                  v-for="s in r.realisasi"
                  :key="s.key"
                  class="pk-bar"
                  :class="[`pk-bar--${s.warna}`, `is-${s.tampilan}`]"
                  :style="s.style"
                  :title="s.title"
                ></div>
              </div>
            </div>
            <span v-else class="pk-unset">Jadwal belum diisi</span>
          </div>
        </div>
      </div>
    </div>

    <div class="pk-legend" aria-label="Keterangan warna">
      <span v-for="l in legend" :key="l.tahap_kode"><i class="pk-dot" :class="`pk-bar--${l.warna}`"></i>{{ l.tahap_nama }}</span>
      <span v-if="todayPct !== null"><i class="pk-dot pk-dot--today"></i>Hari ini</span>
    </div>
  </div>
</template>
