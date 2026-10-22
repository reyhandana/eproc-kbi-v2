<script setup>
/**
 * Daftar pengadaan yang punya tahap Pengumuman — filter, KPI, tabel lazy.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { PENG_ORDER, PENG_STATUS, TAHAP_ORDER, TAHAP_STATUS } from './pengumumanStatus.js';

const props = defineProps({
  /** ID modul = folder / RBAC. */
  moduleId: { type: String, required: true },
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul (description). */
  moduleSubtitle: { type: String, default: '' },
  /** Grup breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
});

const emit = defineEmits(['edit', 'process', 'error']);

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

/** Baris daftar. */
const rows = ref([]);
/** Total baris sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword diterapkan. */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter tahun (0 = semua). */
const filterTahun = ref(0);
/** Filter status tahap. */
const filterTahap = ref('');
/** Filter status pengumuman. */
const filterPeng = ref('');
/** Ringkasan server. */
const tahapCounts = ref({});
const pengCounts = ref({});
const tahunList = ref([]);
/** Menu kebab + baris aktif. */
const rowMenuRef = ref(null);
const menuRow = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

/** Izin ubah (modal form). */
const canEdit = computed(() => can('pengumuman_list'));

/** Opsi Select tahun. */
const tahunOptions = computed(() => [
  { label: 'Semua Tahun', value: 0 },
  ...tahunList.value.map((t) => ({ label: String(t), value: t })),
]);
/** Opsi status tahap. */
const tahapSelect = computed(() => [
  { label: 'Semua Status Tahap', value: '' },
  ...TAHAP_ORDER.map((s) => ({ label: TAHAP_STATUS[s].label, value: s })),
]);
/** Opsi status pengumuman. */
const pengSelect = computed(() => [
  { label: 'Semua Status Pengumuman', value: '' },
  ...PENG_ORDER.map((s) => ({ label: PENG_STATUS[s].label, value: s })),
]);

/** KPI. */
const jumlahTotal = computed(() => Object.values(tahapCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahOngoing = computed(() => Number(tahapCounts.value.ongoing ?? 0));
const jumlahPending = computed(() => Number(tahapCounts.value.pending ?? 0));
const jumlahDiterbitkan = computed(() => Number(pengCounts.value.diterbitkan ?? 0));

/** Halaman aktif / jendela nomor. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
const rangeText = computed(() =>
  total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`,
);

/** Nomor urut baris (lintas halaman). */
function rowNo(index) {
  return first.value + index + 1;
}

/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Item menu kebab. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [
    { label: 'Buka proses pengadaan', icon: 'pi pi-play-circle', command: () => emit('process', r) },
  ];
  if (canEdit.value) {
    items.push({ label: 'Ubah pengumuman', icon: 'pi pi-pencil', command: () => emit('edit', r) });
  }
  return items;
});

/** Parameter filter ke server. */
function filterParams() {
  return {
    tahun: filterTahun.value || undefined,
    tahap_status: filterTahap.value || undefined,
    pengumuman_status: filterPeng.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

/** Format tanggal singkat (DM3Y); kosong/invalid → em dash. */
function tgl(v, fmt = 'DM3Y') {
  if (v == null || v === '') return '—';
  const s = formatDate(v, fmt);
  if (!s || s === 'invalid date') return '—';
  return s;
}

/** Rentang dua tanggal. */
function tglRange(a, b, fmt = 'DM3Y') {
  const x = tgl(a, fmt);
  const y = tgl(b, fmt);
  if (x === '—' && y === '—') return '—';
  if (x === '—') return y;
  if (y === '—') return x;
  return `${x} – ${y}`;
}


/** Muat daftar. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('pengumuman_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'pengumuman', 'list', {
      page: currentPage.value,
      limit: limit.value,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    tahapCounts.value = res.summary?.tahap_counts ?? {};
    pengCounts.value = res.summary?.pengumuman_counts ?? {};
    tahunList.value = res.summary?.tahun_options ?? [];
    emit('error', '');
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dari halaman pertama. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter di kolom cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Pindah halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti baris per halaman. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Buka menu kebab. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Ekspor CSV (filter aktif, maks. 200). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'pengumuman', 'list', { page: 1, limit: 200, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode', 'Paket', 'Metode', 'Tahun', 'Status tahap', 'Status pengumuman', 'Nomor', 'Mulai', 'Batas'];
    const lines = data.map((r) =>
      [
        r.paket_kode,
        r.paket_judul,
        r.metode_nama,
        r.tahun_anggaran,
        TAHAP_STATUS[r.paket_tahap_status]?.label || r.paket_tahap_status,
        PENG_STATUS[r.pengumuman_status || 'belum']?.label || r.pengumuman_status || 'Belum dibuat',
        r.pengumuman_nomor,
        ((r.pengumuman_mulai && tgl(r.pengumuman_mulai, 'DM3Y_JAM') !== '—') ? tgl(r.pengumuman_mulai, 'DM3Y_JAM') : ''),
        ((r.pengumuman_batas_akhir && tgl(r.pengumuman_batas_akhir, 'DM3Y_JAM') !== '—') ? tgl(r.pengumuman_batas_akhir, 'DM3Y_JAM') : ''),
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`\uFEFF${[head.map(esc).join(','), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pengumuman.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} baris diekspor.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

/** Muat ulang setelah form modal disimpan/ditutup. */
function onPengumumanSaved() {
  void loadRows();
}

onMounted(() => {
  void loadRows();
  window.addEventListener('fw:pengumuman-saved', onPengumumanSaved);
});
onUnmounted(() => {
  window.removeEventListener('fw:pengumuman-saved', onPengumumanSaved);
});

defineExpose({ reload: loadRows });
</script>

<template>
  <div class="pl-page">
    <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="pl-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="pl-head">
      <div class="min-w-0">
        <h1 class="pl-title">{{ moduleTitle }}</h1>
        <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
      </div>
      <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
        <Button
          :icon="summaryToggleIcon"
          severity="secondary"
          outlined
          size="small"
          :aria-label="summaryToggleLabel"
          :aria-pressed="showSummary"
          @click="toggleSummary"
        />
        <Button severity="secondary" outlined size="small" class="pl-export" :loading="exporting" @click="exportCsv">
          <template #default>
            <i class="pi pi-download" aria-hidden="true"></i>
            <span>Export CSV</span>
          </template>
        </Button>
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          aria-label="Muat ulang daftar"
          :loading="loading"
          @click="loadRows"
        />
      </div>
    </header>

    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Total Tahap</span><strong class="pl-kpi-value">{{ jumlahTotal }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-play" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Berlangsung</span><strong class="pl-kpi-value">{{ jumlahOngoing }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Menunggu</span><strong class="pl-kpi-value">{{ jumlahPending }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-megaphone" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Diterbitkan</span><strong class="pl-kpi-value">{{ jumlahDiterbitkan }}</strong></div>
      </article>
    </section>

    <section class="pl-filters">
      <div class="pl-filter">
        <label for="sp-f-tahun">Tahun</label>
        <Select
          id="sp-f-tahun"
          v-model="filterTahun"
          :options="tahunOptions"
          option-label="label"
          option-value="value"
          size="small"
          class="w-full"
          @change="applyFilters"
        />
      </div>
      <div class="pl-filter">
        <label for="sp-f-tahap">Status tahap</label>
        <Select
          id="sp-f-tahap"
          v-model="filterTahap"
          :options="tahapSelect"
          option-label="label"
          option-value="value"
          size="small"
          placeholder="Semua Status Tahap"
          class="w-full"
          @change="applyFilters"
        />
      </div>
      <div class="pl-filter">
        <label for="sp-f-peng">Status pengumuman</label>
        <Select
          id="sp-f-peng"
          v-model="filterPeng"
          :options="pengSelect"
          option-label="label"
          option-value="value"
          size="small"
          placeholder="Semua Status Pengumuman"
          class="w-full"
          @change="applyFilters"
        />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari paket, nomor, atau judul pengumuman..."
          aria-label="Cari paket, nomor, atau judul pengumuman"
          @keydown="onSearchKeydown"
        />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable
          :value="rows"
          :loading="loading"
          data-key="paket_tahap_id"
          lazy
          class="pl-table"
          scrollable
          scroll-height="flex"
        >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Belum ada pengadaan dengan tahap pengumuman untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column header="Paket" style="min-width: 15rem">
            <template #body="{ data }">
              <div class="pl-paket-cell">
                <button type="button" class="pl-link" @click="emit('process', data)">
                  <RefHighlightText :text="data.paket_judul || '—'" :keyword="appliedKeyword" />
                </button>
                <span class="pl-sub">
                  <RefHighlightText :text="data.paket_kode || '—'" :keyword="appliedKeyword" />
                  <template v-if="data.tahun_anggaran"> · {{ data.tahun_anggaran }}</template>
                </span>
              </div>
            </template>
          </Column>
          <Column header="Metode" style="min-width: 10rem">
            <template #body="{ data }">
              {{ data.metode_nama || '—' }}
            </template>
          </Column>
          <Column header="Pengumuman" style="min-width: 12rem">
            <template #body="{ data }">
              <div v-if="data.paket_pengumuman_id" class="pl-paket-cell">
                <strong class="pl-paket-title">
                  <RefHighlightText :text="data.pengumuman_nomor || data.pengumuman_judul || '—'" :keyword="appliedKeyword" />
                </strong>
                <span class="pl-sub">{{ tglRange(data.pengumuman_mulai, data.pengumuman_batas_akhir) }}</span>
              </div>
              <span v-else class="pl-sub">Belum ada draf pengumuman</span>
            </template>
          </Column>
          <Column header="Status tahap" style="min-width: 9rem">
            <template #body="{ data }">
              <RefStatusTag kind="tahap" :status="data.paket_tahap_status" />
            </template>
          </Column>
          <Column header="Status pengumuman" style="min-width: 10rem">
            <template #body="{ data }">
              <RefStatusTag kind="pengumuman" :status="data.pengumuman_status" />
            </template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Buka proses pengadaan" @click="emit('process', data)">
                  <i class="pi pi-play-circle" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canEdit"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah pengumuman"
                  @click="emit('edit', data)"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button type="button" class="pl-icon-btn" aria-label="Aksi lainnya" aria-haspopup="true" @click="openRowMenu($event, data)">
                  <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                </button>
              </div>
            </template>
          </Column>
        </DataTable>
      </div>
      <Menu ref="rowMenuRef" :model="rowMenuItems" popup />

      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select
            v-model="limit"
            :options="rowsOptions"
            size="small"
            class="pl-pager-select"
            aria-label="Baris per halaman"
            @change="onRowsChange"
          />
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> paket</span>
        </div>
        <nav class="pl-pager-right" aria-label="Navigasi halaman">
          <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="goPage(currentPage - 1)">
            <i class="pi pi-angle-left" aria-hidden="true"></i>
          </button>
          <button
            v-for="p in pageNumbers"
            :key="p"
            type="button"
            class="pl-page-btn"
            :class="{ 'pl-page-btn--on': p === currentPage }"
            :aria-current="p === currentPage ? 'page' : undefined"
            @click="goPage(p)"
          >
            {{ p }}
          </button>
          <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="goPage(currentPage + 1)">
            <i class="pi pi-angle-right" aria-hidden="true"></i>
          </button>
        </nav>
      </footer>
    </section>
  </div>
</template>
