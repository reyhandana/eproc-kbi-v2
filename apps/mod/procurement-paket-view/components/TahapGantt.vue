<script setup>
/**
 * Jadwal tahapan pengadaan model Gantt chart: kolom info (tahap, tanggal, durasi, status)
 * di kiri dan batang waktu pada sumbu tanggal di kanan.
 */
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** Baris tahap: { tahap_nama, mulai, selesai, paket_tahap_status, wajib, keterangan }. */
  items: { type: Array, default: () => [] },
});

// Formatter tampilan bersama.
const { formatDate } = useUtils();

/** Satu hari dalam milidetik. */
const DAY_MS = 86_400_000;
/** Dialog ringkasan tahap terbuka. */
const showRingkasan = ref(false);
/** Tahap yang sedang diringkas. */
const tahapDipilih = ref(null);

/** Label status tahap untuk pengguna. */
const STATUS_LABEL = {
  pending: 'Menunggu',
  ongoing: 'Berjalan',
  closed: 'Selesai',
  skipped: 'Dilewati',
};

/** Ubah nilai tanggal (Date / ISO / YYYY-MM-DD) menjadi awal hari lokal; null bila tidak valid. */
function toDay(v) {
  if (!v) return null;
  const s = String(v).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Selisih hari (b - a) dibulatkan, aman terhadap pergantian DST. */
function diffDays(a, b) {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

/** Baris yang sudah dinormalisasi: tanggal mulai/selesai (satu hari bila hanya salah satu terisi). */
const rows = computed(() =>
  (props.items ?? []).map((t, i) => {
    const a = toDay(t.mulai);
    const b = toDay(t.selesai);
    const start = a ?? b;
    let end = b ?? a;
    if (start && end && end < start) end = start;
    const status = String(t.paket_tahap_status || 'pending');
    return {
      key: t.proc_req_tahap_id ?? t.paket_tahap_id ?? i,
      no: i + 1,
      nama: t.tahap_nama || t.nama || '—',
      wajib: !!t.wajib,
      keterangan: t.keterangan || '',
      hasil: t.hasil || '',
      catatan: t.catatan_riwayat || '',
      baris: Array.isArray(t.ringkasan_baris) ? t.ringkasan_baris : [],
      start,
      end,
      durasi: start && end ? diffDays(start, end) + 1 : null,
      status,
      statusLabel: STATUS_LABEL[status] ?? status,
    };
  }),
);

/** Rentang sumbu waktu (hari pertama & terakhir yang ditampilkan). */
const range = computed(() => {
  const dated = rows.value.filter((r) => r.start && r.end);
  if (!dated.length) return null;
  let min = dated[0].start;
  let max = dated[0].end;
  for (const r of dated) {
    if (r.start < min) min = r.start;
    if (r.end > max) max = r.end;
  }
  // Satu hari cadangan di kiri/kanan agar batang tidak menempel tepi.
  return { min: new Date(min.getTime() - DAY_MS), max: new Date(max.getTime() + DAY_MS) };
});

/** Jumlah hari pada sumbu. */
const totalDays = computed(() => (range.value ? diffDays(range.value.min, range.value.max) + 1 : 0));

/** Daftar hari pada sumbu dengan penanda kelipatan label & akhir pekan. */
const days = computed(() => {
  if (!range.value) return [];
  const n = totalDays.value;
  const step = n <= 31 ? 1 : n <= 62 ? 7 : 14;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(range.value.min.getFullYear(), range.value.min.getMonth(), range.value.min.getDate() + i);
    return { i, date: d, label: i % step === 0 ? String(d.getDate()) : '', weekend: d.getDay() === 0 || d.getDay() === 6 };
  });
});

/** Segmen bulan untuk baris atas sumbu (jumlah hari per bulan). */
const months = computed(() => {
  const out = [];
  for (const d of days.value) {
    const key = `${d.date.getFullYear()}-${d.date.getMonth()}`;
    const last = out[out.length - 1];
    if (last && last.key === key) last.span += 1;
    else {
      out.push({
        key,
        span: 1,
        label: d.date.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }),
      });
    }
  }
  return out;
});

/** Posisi garis "hari ini" dalam persen sumbu; null bila di luar rentang. */
const todayPct = computed(() => {
  if (!range.value) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const idx = diffDays(range.value.min, today);
  if (idx < 0 || idx >= totalDays.value) return null;
  return ((idx + 0.5) / totalDays.value) * 100;
});

/** Lebar minimum chart agar tiap hari terbaca (scroll horizontal bila perlu). */
const minWidthPx = computed(() => 520 + Math.max(0, totalDays.value) * 16);

/** Gaya posisi & lebar batang (persen terhadap total hari). */
function barStyle(r) {
  const left = (diffDays(range.value.min, r.start) / totalDays.value) * 100;
  const width = (r.durasi / totalDays.value) * 100;
  return { left: `${left}%`, width: `${width}%` };
}

/** Teks tooltip batang. */
function barTitle(r) {
  return `${r.nama}: ${formatDate(r.start, 'DM3Y')} – ${formatDate(r.end, 'DM3Y')} (${r.durasi} hari) • ${r.statusLabel}`;
}

/** Tanggal singkat atau em dash. */
function tgl(d) {
  return d ? formatDate(d, 'DM3Y') : '—';
}

/** Buka dialog ringkasan satu tahap. */
function bukaRingkasan(row) {
  tahapDipilih.value = row;
  showRingkasan.value = true;
}
</script>

<template>
  <div class="ppv-gantt-scroll">
    <div v-if="!rows.length" class="ppv-empty-inline">Belum ada jadwal tahapan.</div>

    <div
      v-else
      class="ppv-gantt"
      :style="{ minWidth: `${minWidthPx}px`, '--ppv-gantt-days': Math.max(totalDays, 1) }"
      role="table"
      aria-label="Jadwal tahapan pengadaan"
    >
      <!-- Header kolom + sumbu tanggal -->
      <div class="ppv-gantt-row ppv-gantt-row--head" role="row">
        <div class="ppv-gantt-cell ppv-gantt-no" role="columnheader">No</div>
        <div class="ppv-gantt-cell" role="columnheader">Tahap</div>
        <div class="ppv-gantt-cell" role="columnheader">Mulai</div>
        <div class="ppv-gantt-cell" role="columnheader">Selesai</div>
        <div class="ppv-gantt-cell ppv-gantt-center" role="columnheader">Durasi</div>
        <div class="ppv-gantt-cell ppv-gantt-act" role="columnheader">Aksi</div>
        <div class="ppv-gantt-cell ppv-gantt-axis" role="columnheader">
          <template v-if="range">
            <div class="ppv-gantt-months" :style="{ gridTemplateColumns: `repeat(${totalDays}, 1fr)` }">
              <span v-for="m in months" :key="m.key" :style="{ gridColumn: `span ${m.span}` }">{{ m.label }}</span>
            </div>
            <div class="ppv-gantt-days" :style="{ gridTemplateColumns: `repeat(${totalDays}, 1fr)` }">
              <span v-for="d in days" :key="d.i" :class="{ 'is-weekend': d.weekend }">{{ d.label }}</span>
            </div>
          </template>
          <span v-else class="ppv-gantt-axis-empty">Jadwal</span>
        </div>
      </div>

      <!-- Baris tahap -->
      <div v-for="r in rows" :key="r.key" class="ppv-gantt-row" role="row">
        <div class="ppv-gantt-cell ppv-gantt-no" role="cell">{{ r.no }}</div>
        <div class="ppv-gantt-cell ppv-gantt-name" role="cell">
          <div class="ppv-gantt-name-line">
            <strong>{{ r.nama }}</strong>
            <span v-if="r.wajib" class="ppv-gantt-wajib">Wajib</span>
          </div>
          <small v-if="r.hasil" class="ppv-gantt-hasil">{{ r.hasil }}</small>
          <small v-if="r.catatan" class="ppv-gantt-catatan">{{ r.catatan }}</small>
        </div>
        <div class="ppv-gantt-cell" role="cell">{{ tgl(r.start) }}</div>
        <div class="ppv-gantt-cell" role="cell">{{ tgl(r.end) }}</div>
        <div class="ppv-gantt-cell ppv-gantt-center" role="cell">{{ r.durasi ? `${r.durasi} hr` : '—' }}</div>
        <div class="ppv-gantt-cell ppv-gantt-act" role="cell">
          <Button
            label="Summary"
            icon="pi pi-list"
            size="small"
            severity="secondary"
            outlined
            :aria-label="`Ringkasan ${r.nama}`"
            @click="bukaRingkasan(r)"
          />
        </div>
        <div class="ppv-gantt-cell ppv-gantt-track" role="cell">
          <span
            v-if="todayPct !== null"
            class="ppv-gantt-today"
            :style="{ left: `${todayPct}%` }"
            aria-hidden="true"
          ></span>
          <div
            v-if="range && r.start"
            class="ppv-gantt-bar"
            :class="`ppv-gantt-bar--${r.status}`"
            :style="barStyle(r)"
            :title="barTitle(r)"
          >
            <span class="ppv-gantt-bar-label">{{ r.statusLabel }}</span>
          </div>
          <span v-else class="ppv-gantt-unset">Jadwal belum diisi</span>
        </div>
      </div>

      <!-- Legenda -->
      <div class="ppv-gantt-legend" aria-label="Keterangan warna">
        <span><i class="ppv-gantt-dot ppv-gantt-bar--pending"></i>Menunggu</span>
        <span><i class="ppv-gantt-dot ppv-gantt-bar--ongoing"></i>Berjalan</span>
        <span><i class="ppv-gantt-dot ppv-gantt-bar--closed"></i>Selesai</span>
        <span><i class="ppv-gantt-dot ppv-gantt-bar--skipped"></i>Dilewati</span>
        <span v-if="todayPct !== null"><i class="ppv-gantt-dot ppv-gantt-dot--today"></i>Hari ini</span>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showRingkasan"
      variant="light"
      icon="pi pi-list"
      :title="tahapDipilih?.nama || 'Tahap'"
      :subtitle="tahapDipilih?.statusLabel || ''"
      width="min(40rem, 96vw)"
    >
      <dl v-if="tahapDipilih" class="ppv-tahap-sum">
        <div><dt>Mulai</dt><dd>{{ tgl(tahapDipilih.start) }}</dd></div>
        <div><dt>Selesai</dt><dd>{{ tgl(tahapDipilih.end) }}</dd></div>
        <div><dt>Durasi</dt><dd>{{ tahapDipilih.durasi ? `${tahapDipilih.durasi} hari` : '—' }}</dd></div>
        <div><dt>Hasil</dt><dd>{{ tahapDipilih.hasil || '—' }}</dd></div>
        <div v-if="tahapDipilih.catatan" class="ppv-tahap-sum-wide"><dt>Catatan</dt><dd>{{ tahapDipilih.catatan }}</dd></div>
      </dl>
      <DataTable
        v-if="tahapDipilih?.baris?.length"
        :value="tahapDipilih.baris"
        size="small"
        class="ppv-tahap-sum-table"
      >
        <Column field="nama" header="Penyedia" />
        <Column field="nilai" header="Nilai" />
        <Column field="keterangan" header="Keterangan" />
      </DataTable>
      <p v-else-if="tahapDipilih && !tahapDipilih.hasil && !tahapDipilih.catatan" class="ppv-tahap-sum-empty">
        Belum ada hasil pada tahap ini.
      </p>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined @click="showRingkasan = false" />
      </template>
    </AppModalDialog>
  </div>
</template>
