<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus, STATUS_ORDER, statusLabel } from './planStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul header dari metadata fw_modules. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul header (kosong = disembunyikan). */
  moduleSubtitle: { type: String, default: '' },
  /** Props AppMenuIcon untuk ikon header. */
  moduleIconProps: { type: Object, default: () => ({}) },
  /** Fitur plan aktif menurut konfigurasi organisasi. */
  planEnabled: { type: Boolean, default: true },
});
const emit = defineEmits(['add', 'view', 'edit', 'submit', 'delete', 'error', 'meta']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { formatUserFacingError, formatRupiah } = useUtils();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris paket halaman ini. */
const rows = ref([]);
/** Total paket sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian. */
const keyword = ref('');
/** Keyword yang sudah diterapkan (untuk highlight). */
const appliedKeyword = ref('');
/** Filter tahun anggaran. */
const filterTahun = ref(new Date().getFullYear());
/** Filter status ('' = semua). */
const filterStatus = ref('');
/** Jumlah paket per status untuk chip ringkasan. */
const statusCounts = ref({});

// ============================================================
// COMPUTED
// ============================================================
/** Izin tombol. */
const canInsert = computed(() => props.planEnabled && can('plan_insert'));
const canUpdate = computed(() => props.planEnabled && can('plan_update'));
const canSubmit = computed(() => props.planEnabled && can('plan_submit'));
const canDelete = computed(() => props.planEnabled && can('plan_delete'));

/** Chip ringkasan status: hanya status yang punya data + total. */
const chips = computed(() => {
  const all = Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0);
  return [
    { value: '', label: 'Semua', count: all },
    ...STATUS_ORDER.filter((s) => Number(statusCounts.value[s] ?? 0) > 0).map((s) => ({
      value: s,
      label: statusLabel(s),
      count: Number(statusCounts.value[s]),
    })),
  ];
});

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar paket sesuai filter + paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('plan_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'plan', 'list', {
      page: Math.floor(first.value / limit.value) + 1,
      limit: limit.value,
      plan_tahun: filterTahun.value || undefined,
      status: filterStatus.value || undefined,
      keyword: appliedKeyword.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    emit('meta', res.summary ?? null);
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

/** Pilih chip status. */
function pickStatus(value) {
  filterStatus.value = value;
  applyFilters();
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

/** Event paginator. */
function onPage(event) {
  onPaginatorPage(event);
  void loadRows();
}

/** Tanggal ringkas pagu → rupiah. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadRows);

defineExpose({ reload: loadRows });
</script>

<template>
  <div class="drc-list-root">
    <div class="drc-shell">
      <!-- ── Header modul (dari fw_modules) ── -->
      <header class="drc-shell-header">
        <div class="drc-shell-header-text min-w-0">
          <h1 class="drc-page-title">
            <AppMenuIcon v-bind="moduleIconProps" aria-hidden="true" />
            <span>{{ moduleTitle }}</span>
          </h1>
          <p v-if="moduleSubtitle" class="drc-page-subtitle">{{ moduleSubtitle }}</p>
        </div>
        <div class="drc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button v-if="canInsert" label="Tambah paket" icon="pi pi-plus" size="small" @click="emit('add')" />
        </div>
      </header>

      <!-- ── Body ── -->
      <div class="drc-shell-body">
        <div class="pl-chips" role="group" aria-label="Filter status">
          <button
            v-for="c in chips"
            :key="c.value || 'semua'"
            type="button"
            class="pl-chip"
            :class="{ 'pl-chip--on': filterStatus === c.value }"
            @click="pickStatus(c.value)"
          >
            {{ c.label }} <strong>{{ c.count }}</strong>
          </button>
        </div>

        <div class="drc-card pl-table-panel">
          <div class="pl-toolbar">
            <InputNumber
              v-model="filterTahun"
              :use-grouping="false"
              :min="1900"
              :max="2100"
              size="small"
              placeholder="Tahun"
              aria-label="Filter tahun anggaran"
              class="pl-toolbar-year"
              @update:model-value="applyFilters"
            />
            <IconField class="pl-toolbar-search">
              <InputIcon class="pi pi-search" />
              <InputText
                v-model="keyword"
                class="w-full"
                size="small"
                placeholder="Cari nama paket atau unit…"
                @keydown="onSearchKeydown"
              />
              <InputIcon
                v-if="keyword"
                class="pi pi-times"
                role="button"
                tabindex="0"
                aria-label="Hapus kata kunci"
                style="cursor: pointer"
                @click="clearKeyword"
                @keydown.enter.prevent="clearKeyword"
              />
            </IconField>
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              rounded
              size="small"
              aria-label="Muat ulang daftar"
              :loading="loading"
              @click="loadRows"
            />
          </div>

          <DataTable
            :value="rows"
            :loading="loading"
            data-key="plan_item_id"
            lazy
            scrollable
            scroll-height="flex"
            class="p-datatable-sm"
            @row-dblclick="(e) => emit('view', e.data)"
          >
            <template #empty>
              <div class="pl-empty">Belum ada paket RUP untuk filter ini.</div>
            </template>
            <Column header="Paket">
              <template #body="{ data }">
                <strong><RefHighlightText :text="data.plan_item_nama" :keyword="appliedKeyword" /></strong>
                <span class="pl-sub">
                  <RefHighlightText :text="data.plan_item_unit || 'Unit belum diisi'" :keyword="appliedKeyword" />
                  · {{ data.plan_tahun }}
                </span>
              </template>
            </Column>
            <Column header="Jenis / metode" style="min-width: 9rem">
              <template #body="{ data }">
                {{ data.jenis_pengadaan_nama || '—' }}
                <span class="pl-sub">{{ data.metode_nama || '—' }}</span>
              </template>
            </Column>
            <Column header="Pagu" style="width: 9rem" body-class="text-right" header-class="pl-right">
              <template #body="{ data }">{{ money(data.plan_item_pagu) }}</template>
            </Column>
            <Column header="Status" style="width: 10rem">
              <template #body="{ data }"><RefStatusTag :status="data.plan_item_status" /></template>
            </Column>
            <Column header="" style="width: 11.5rem">
              <template #body="{ data }">
                <div class="flex gap-1 justify-content-end">
                  <Button
                    icon="pi pi-eye"
                    severity="secondary"
                    text
                    rounded
                    size="small"
                    aria-label="Lihat detail paket"
                    @click="emit('view', data)"
                  />
                  <Button
                    v-if="canUpdate && canEditStatus(data.plan_item_status)"
                    icon="pi pi-pencil"
                    severity="secondary"
                    text
                    rounded
                    size="small"
                    aria-label="Ubah paket"
                    @click="emit('edit', data)"
                  />
                  <Button
                    v-if="canSubmit && canSubmitStatus(data.plan_item_status)"
                    icon="pi pi-send"
                    severity="info"
                    text
                    rounded
                    size="small"
                    aria-label="Ajukan persetujuan"
                    @click="emit('submit', data)"
                  />
                  <Button
                    v-if="canDelete && canDeleteStatus(data.plan_item_status)"
                    icon="pi pi-trash"
                    severity="danger"
                    text
                    rounded
                    size="small"
                    aria-label="Hapus paket"
                    @click="emit('delete', data)"
                  />
                </div>
              </template>
            </Column>
          </DataTable>
        </div>
      </div>

      <!-- ── Footer: paginasi ── -->
      <footer class="drc-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          record-label="paket"
          @page="onPage"
        />
      </footer>
    </div>
  </div>
</template>
