<script setup>
/**
 * Isi dashboard portofolio: kartu KPI, batang status, dan tautan ke kontrak.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import { useModulesStore } from '@/stores/modules';

const props = defineProps({
  /** Payload ringkasan API. */
  summary: { type: Object, default: null },
  /** Sedang memuat ulang. */
  loading: { type: Boolean, default: false },
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul dari fw_modules.description. */
  moduleSubtitle: { type: String, default: '' },
  /** Formatter angka. */
  formatNumber: { type: Function, required: true },
  /** Formatter rupiah. */
  formatRupiah: { type: Function, required: true },
  /** Opsi live/demo. */
  sourceOptions: { type: Array, default: () => [] },
  /** Tampilkan switcher demo. */
  dummySelectable: { type: Boolean, default: false },
  /** Demo sedang aktif di klien. */
  isDummyActive: { type: Boolean, default: false },
  /** Sumber data terpilih. */
  dataSource: { type: String, default: 'live' },
});

const emit = defineEmits(['update:dataSource', 'refresh']);

/** Store tab untuk deep-link, bukan pemanggilan API modul lain. */
const modulesStore = useModulesStore();

/** ID modul layar ini, untuk jejak asal tab. */
const MODULE_ID = 'contract-dashboard';

/** Label status header. */
const STATUS_LABEL = {
  draft: 'Draf',
  pending_approval: 'Menunggu',
  active: 'Aktif',
  completed: 'Selesai',
  closed: 'Ditutup',
  suspended: 'Ditangguhkan',
  terminated: 'Dihentikan',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
};

/** KPI angka yang diklik membuka modul terkait. */
const cards = computed(() => {
  const k = props.summary?.kpis;
  if (!k) return [];
  const n = props.formatNumber;
  const rp = props.formatRupiah;
  return [
    { key: 'active', label: 'Kontrak aktif', value: n(k.active), tone: 'info', icon: 'pi pi-briefcase', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'late', label: 'Terlambat', value: n(k.late), tone: 'danger', icon: 'pi pi-clock', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'due', label: 'Hampir jatuh tempo', value: n(k.due_soon), tone: 'warn', icon: 'pi pi-calendar', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'done', label: 'Selesai', value: n(k.completed), tone: 'success', icon: 'pi pi-check-circle', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'value', label: 'Nilai kontrak aktif', value: rp(k.active_value), tone: 'info', icon: 'pi pi-wallet', moduleId: 'contract', moduleName: 'Pelaksanaan Kontrak', moduleIcon: 'ti ti-file-check' },
    { key: 'out', label: 'Outstanding', value: rp(k.outstanding), tone: 'warn', icon: 'pi pi-money-bill', moduleId: 'contract-payment', moduleName: 'Termin & Pembayaran', moduleIcon: 'ti ti-wallet' },
    { key: 'bast', label: 'BAST menunggu', value: n((k.bast_pending_inspection || 0) + (k.bast_pending_approval || 0)), tone: 'warn', icon: 'pi pi-clipboard', moduleId: 'contract-bast', moduleName: 'Pemeriksaan & BAST', moduleIcon: 'ti ti-clipboard' },
    { key: 'claim', label: 'Klaim garansi terbuka', value: n(k.warranty_open), tone: 'danger', icon: 'pi pi-shield', moduleId: 'contract-warranty', moduleName: 'Garansi & Pemeliharaan', moduleIcon: 'ti ti-shield' },
  ];
});

/** Irisan status untuk batang ringan. */
const statusBars = computed(() => {
  const rows = props.summary?.by_status ?? [];
  const max = rows.reduce((acc, row) => Math.max(acc, Number(row.count) || 0), 0) || 1;
  return rows.map((row) => ({
    status: row.status,
    label: STATUS_LABEL[row.status] || row.status,
    count: Number(row.count) || 0,
    width: `${Math.round(((Number(row.count) || 0) / max) * 100)}%`,
  }));
});

/** Persen tampilan; kosong bila belum ada angka. */
function formatPct(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `${props.formatNumber(value, 1)}%`;
}

/** Lebar batang progres, dijepit 0–100. */
function barWidth(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0%';
  return `${Math.min(100, Math.max(0, n))}%`;
}

/** Buka modul lain sebagai tab. */
function openModule(moduleId, name, icon, extra) {
  modulesStore.openModule(
    { module_id: moduleId, name, icon },
    false,
    { from_module_id: MODULE_ID, ...(extra || {}) },
  );
}

/** Buka detail kontrak dari baris perhatian. */
function openContract(row) {
  openModule('contract', row.contract_title || row.contract_nomor || 'Pelaksanaan Kontrak', 'ti ti-file-check', {
    contract_id: row.contract_id,
    title: row.contract_title,
    focus_at: Date.now(),
  });
}
</script>

<template>
  <div class="cdd-scroll">
    <header class="cdd-page-header">
      <div>
        <h1 class="cdd-page-title">{{ moduleTitle }}</h1>
        <p v-if="moduleSubtitle" class="cdd-page-subtitle">{{ moduleSubtitle }}</p>
      </div>
      <div class="cdd-header-actions">
        <Tag v-if="isDummyActive || summary?.is_dummy" severity="warn" value="Data demo" />
        <div v-if="dummySelectable" class="cdd-source-switch">
          <span class="cdd-source-switch-label">Sumber</span>
          <SelectButton
            :model-value="dataSource"
            :options="sourceOptions"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            @update:model-value="emit('update:dataSource', $event)"
          />
        </div>
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          aria-label="Muat ulang"
          :loading="loading"
          @click="emit('refresh')"
        />
      </div>
    </header>

    <section class="cdd-kpi-grid" aria-label="Ringkasan KPI">
      <button
        v-for="card in cards"
        :key="card.key"
        type="button"
        class="cdd-kpi"
        :class="`cdd-tone-${card.tone}`"
        @click="openModule(card.moduleId, card.moduleName, card.moduleIcon)"
      >
        <span class="cdd-kpi-icon" aria-hidden="true"><i :class="card.icon" /></span>
        <span class="cdd-kpi-label">{{ card.label }}</span>
        <strong class="cdd-kpi-value">{{ card.value }}</strong>
      </button>
    </section>

    <div class="cdd-split">
      <section class="cdd-card">
        <h2>Progres rencana vs realisasi</h2>
        <p class="cdd-note">Persen progres tidak dipakai sebagai pengganti persen pembayaran.</p>
        <div class="cdd-meter">
          <div class="cdd-meter-row">
            <span>Rencana</span>
            <span>{{ formatPct(summary?.kpis?.progress_plan) }}</span>
          </div>
          <div class="cdd-track"><div class="cdd-fill cdd-fill-plan" :style="{ width: barWidth(summary?.kpis?.progress_plan) }" /></div>
          <div class="cdd-meter-row">
            <span>Realisasi</span>
            <span>{{ formatPct(summary?.kpis?.progress_actual) }}</span>
          </div>
          <div class="cdd-track"><div class="cdd-fill cdd-fill-actual" :style="{ width: barWidth(summary?.kpis?.progress_actual) }" /></div>
          <p class="cdd-gap">Selisih {{ formatPct(summary?.kpis?.progress_gap) }} · keterlambatan rata-rata {{ summary?.kpis?.late_days_avg == null ? '—' : formatNumber(summary.kpis.late_days_avg, 0) + ' hari' }}</p>
          <p class="cdd-meta">
            Milestone selesai {{ formatNumber(summary?.kpis?.milestones_done || 0) }},
            terlambat {{ formatNumber(summary?.kpis?.milestones_late || 0) }},
            menunggu verifikasi {{ formatNumber(summary?.kpis?.milestones_awaiting || 0) }}.
            Nilai addendum {{ formatRupiah(summary?.kpis?.amendment_value || 0) }}.
          </p>
          <Button
            label="Buka progres"
            icon="pi pi-chart-line"
            size="small"
            outlined
            @click="openModule('contract-progress', 'Monitoring Progres', 'ti ti-chart-line')"
          />
        </div>
      </section>

      <section class="cdd-card">
        <h2>Pembayaran</h2>
        <dl class="cdd-dl">
          <div><dt>Tertagih</dt><dd>{{ formatRupiah(summary?.kpis?.billed || 0) }}</dd></div>
          <div><dt>Disetujui</dt><dd>{{ formatRupiah(summary?.kpis?.approved || 0) }}</dd></div>
          <div><dt>Dibayar</dt><dd>{{ formatRupiah(summary?.kpis?.paid || 0) }}</dd></div>
          <div><dt>Outstanding</dt><dd>{{ formatRupiah(summary?.kpis?.outstanding || 0) }}</dd></div>
          <div><dt>Termin jatuh tempo</dt><dd>{{ formatNumber(summary?.kpis?.terms_due || 0) }}</dd></div>
          <div><dt>Invoice tertahan</dt><dd>{{ formatNumber(summary?.kpis?.invoices_held || 0) }}</dd></div>
        </dl>
        <Button
          label="Buka pembayaran"
          icon="pi pi-wallet"
          size="small"
          outlined
          @click="openModule('contract-payment', 'Termin & Pembayaran', 'ti ti-wallet')"
        />
      </section>
    </div>

    <div class="cdd-split">
      <section class="cdd-card">
        <h2>Status kontrak</h2>
        <ul v-if="statusBars.length" class="cdd-bars">
          <li v-for="bar in statusBars" :key="bar.status">
            <span>{{ bar.label }}</span>
            <span class="cdd-track"><span class="cdd-fill cdd-fill-status" :style="{ width: bar.width }" /></span>
            <strong>{{ formatNumber(bar.count) }}</strong>
          </li>
        </ul>
        <p v-else class="cdd-empty">Belum ada kontrak pada lingkup Anda.</p>
      </section>

      <section class="cdd-card">
        <h2>Nilai kinerja penyedia</h2>
        <p class="cdd-note">
          Rata-rata final {{ formatPct(summary?.kpis?.vendor_average) }}
          dari {{ formatNumber(summary?.kpis?.vendor_finalized || 0) }} penilaian.
          Di bawah ambang: {{ formatNumber(summary?.kpis?.vendor_below_passing || 0) }}.
          Nilai ini tidak menonaktifkan penyedia.
        </p>
        <ul v-if="summary?.vendor_scores?.length" class="cdd-scores">
          <li v-for="row in summary.vendor_scores" :key="row.vendor_nama">
            <span>{{ row.vendor_nama }}</span>
            <strong>{{ formatPct(row.average) }}</strong>
          </li>
        </ul>
        <p v-else class="cdd-empty">Belum ada penilaian final.</p>
        <Button
          label="Buka evaluasi"
          icon="pi pi-star"
          size="small"
          outlined
          @click="openModule('contract-vendor-eval', 'Evaluasi Kinerja Vendor', 'ti ti-star')"
        />
      </section>
    </div>

    <section class="cdd-card">
      <h2>Perlu perhatian</h2>
      <ul v-if="summary?.attention?.length" class="cdd-attention">
        <li v-for="row in summary.attention" :key="row.contract_id">
          <button type="button" class="cdd-attention-main" @click="openContract(row)">
            <strong>{{ row.contract_nomor }}</strong>
            <span>{{ row.contract_title }}</span>
            <span class="cdd-muted">{{ row.vendor_nama }}</span>
          </button>
          <Tag :severity="row.alasan === 'Terlambat' ? 'danger' : 'warn'" :value="row.alasan" />
        </li>
      </ul>
      <p v-else class="cdd-empty">Tidak ada kontrak aktif yang terlambat atau hampir jatuh tempo.</p>
    </section>
  </div>
</template>
