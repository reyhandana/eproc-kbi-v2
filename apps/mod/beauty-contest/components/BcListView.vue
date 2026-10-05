<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import BcStatusTag from './BcStatusTag.vue';
import RefHighlightText from './RefHighlightText.vue';
import { SESI_PIL_LABEL } from './bcStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul + subjudul dari fw_modules. */
  moduleTitle: { type: String, default: '' },
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu + label breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Batasi daftar ke satu paket (dibuka dari Detail Paket). */
  paketId: { type: String, default: '' },
});
const emit = defineEmits(['view', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter + paginasi server-side (default dari Konfigurasi Tampilan)
const { module } = useApi();
const { formatUserFacingError, formatDate } = useUtils();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris sesi halaman ini + total. */
const rows = ref([]);
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter tahun/status ('' = semua). */
const filterTahun = ref('');
const filterStatus = ref('');
/** Ringkasan server: jumlah per status, total hadir, opsi tahun. */
const statusCounts = ref({});
const totalHadir = ref(0);
const tahunList = ref([]);
/** Urutan kolom (lazy). */
const sortField = ref(null);
const sortOrder = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Opsi Select dengan pilihan "Semua". */
const tahunSelect = computed(() => [{ label: 'Semua Tahun', value: '' }, ...tahunList.value.map((t) => ({ label: String(t), value: t }))]);
const statusSelect = computed(() => [{ label: 'Semua Status', value: '' }, ...Object.entries(SESI_PIL_LABEL).map(([value, label]) => ({ label, value }))]);
/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahSelesai = computed(() => Number(statusCounts.value.selesai ?? 0));
const jumlahBelum = computed(() => Number(statusCounts.value.belum ?? 0));
/** Halaman aktif, jumlah halaman, dan jendela nomor halaman (maks. 5). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris yang tampil: "1–5". */
const rangeText = computed(() => (total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`));
/** Opsi rows-per-page. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar sesi dari server (filter + urutan + paginasi). */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'sesi', 'list', {
      page: currentPage.value,
      limit: limit.value,
      keyword: appliedKeyword.value || undefined,
      paket_id: props.paketId || undefined,
      tahun: filterTahun.value || undefined,
      status: filterStatus.value || undefined,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    totalHadir.value = Number(res.summary?.total_hadir ?? 0);
    tahunList.value = res.summary?.tahun_options ?? [];
    emit('error', '');
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter/pencarian dari halaman pertama. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter di kolom cari = terapkan. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Urut kolom (server-side); `field` adalah kunci whitelist server. */
function onSort(event) {
  sortField.value = event.sortField || null;
  sortOrder.value = event.sortOrder || null;
  first.value = 0;
  void loadRows();
}

/** Pindah halaman. */
function goPage(p) {
  first.value = (Math.min(Math.max(1, p), pageCount.value) - 1) * limit.value;
  void loadRows();
}

/** Tanggal+jam singkat atau strip. */
function waktu(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadRows);
defineExpose({ reload: loadRows });
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="pl-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <!-- ── Judul ── -->
    <header class="pl-head">
      <div class="min-w-0">
        <h1 class="pl-title">{{ moduleTitle }}</h1>
        <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-trophy" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Total Tahap</span><strong class="pl-kpi-value">{{ jumlahTotal }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Selesai</span><strong class="pl-kpi-value">{{ jumlahSelesai }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-user-check" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Penyedia Hadir</span><strong class="pl-kpi-value">{{ totalHadir }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Belum Dijadwalkan</span><strong class="pl-kpi-value">{{ jumlahBelum }}</strong></div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="bc-f-tahun">Tahun</label>
        <Select id="bc-f-tahun" v-model="filterTahun" :options="tahunSelect" option-label="label" option-value="value" size="small" placeholder="Semua Tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="bc-f-status">Status</label>
        <Select id="bc-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari paket atau nomor..." aria-label="Cari paket atau nomor sesi" @keydown="onSearchKeydown" />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword"><i class="pi pi-times" aria-hidden="true"></i></button>
      </div>
      <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
    </section>

    <!-- ── Tabel ── -->
    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable :value="rows" :loading="loading" data-key="paket_tahap_id" lazy removable-sort :sort-field="sortField" :sort-order="sortOrder" class="pl-table" @sort="onSort">
          <template #empty><div class="pl-empty">Belum ada tahap beauty contest untuk filter ini.</div></template>
          <Column field="paket" header="Paket" sortable style="min-width: 15rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)"><RefHighlightText :text="data.paket_judul" :keyword="appliedKeyword" /></button>
              <span class="pl-sub"><RefHighlightText :text="data.paket_kode || ''" :keyword="appliedKeyword" /></span>
            </template>
          </Column>
          <Column field="mulai" header="Jadwal" sortable style="min-width: 12rem">
            <template #body="{ data }">
              {{ waktu(data.sesi_mulai) }}
              <span v-if="data.sesi_nomor" class="pl-sub"><RefHighlightText :text="data.sesi_nomor" :keyword="appliedKeyword" /></span>
            </template>
          </Column>
          <Column header="Tempat" style="min-width: 9rem"><template #body="{ data }">{{ data.sesi_lokasi || '—' }}</template></Column>
          <Column header="Kehadiran" style="min-width: 8rem">
            <template #body="{ data }">{{ data.jumlah_hadir }} / {{ data.jumlah_peserta }}</template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem"><template #body="{ data }"><BcStatusTag :status="data.sesi_status" /></template></Column>
          <Column header="Aksi" style="width: 6rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail beauty contest" @click="emit('view', data)"><i class="pi pi-eye" aria-hidden="true"></i></button>
              </div>
            </template>
          </Column>
        </DataTable>
      </div>

      <!-- ── Footer: baris per halaman + paginasi ── -->
      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="applyFilters" />
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> tahap</span>
        </div>
        <nav class="pl-pager-right" aria-label="Navigasi halaman">
          <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="goPage(currentPage - 1)"><i class="pi pi-angle-left" aria-hidden="true"></i></button>
          <button v-for="p in pageNumbers" :key="p" type="button" class="pl-page-btn" :class="{ 'pl-page-btn--on': p === currentPage }" :aria-current="p === currentPage ? 'page' : undefined" @click="goPage(p)">{{ p }}</button>
          <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="goPage(currentPage + 1)"><i class="pi pi-angle-right" aria-hidden="true"></i></button>
        </nav>
      </footer>
    </section>
  </div>
</template>
