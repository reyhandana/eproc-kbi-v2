<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';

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
});
const emit = defineEmits(['view', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter
const { module } = useApi();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Tab aktif: menunggu (perlu keputusan saya) | selesai (riwayat keputusan saya). */
const filter = ref('menunggu');
/** Baris tugas approval halaman ini. */
const rows = ref([]);
/** Total tugas sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');

/** Label keputusan pada tab riwayat. */
const KEPUTUSAN_LABEL = { disetujui: 'Disetujui', ditolak: 'Ditolak', dikembalikan: 'Dikembalikan' };
/** Nada badge keputusan. */
const KEPUTUSAN_TONE = { disetujui: 'active', ditolak: 'danger', dikembalikan: 'info' };

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar tugas approval milik saya. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'approval', 'list', {
      page: Math.floor(first.value / limit.value) + 1,
      limit: limit.value,
      filter: filter.value,
      keyword: appliedKeyword.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    emit('error', '');
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Ganti tab dari halaman pertama. */
function pickFilter(value) {
  filter.value = value;
  first.value = 0;
  void loadRows();
}

/** Terapkan pencarian dari halaman pertama. */
function applySearch() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applySearch();
}

/** Enter di kolom cari = terapkan. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applySearch();
}

/** Event paginator. */
function onPage(event) {
  onPaginatorPage(event);
  void loadRows();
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
      </header>

      <!-- ── Body ── -->
      <div class="drc-shell-body">
        <div class="pl-chips" role="group" aria-label="Pilih daftar">
          <button type="button" class="pl-chip" :class="{ 'pl-chip--on': filter === 'menunggu' }" @click="pickFilter('menunggu')">
            Menunggu saya
          </button>
          <button type="button" class="pl-chip" :class="{ 'pl-chip--on': filter === 'selesai' }" @click="pickFilter('selesai')">
            Riwayat keputusan
          </button>
        </div>

        <div class="drc-card pl-table-panel">
          <div class="pl-toolbar">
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
            data-key="approval_tugas_id"
            lazy
            scrollable
            scroll-height="flex"
            class="p-datatable-sm"
            @row-dblclick="(e) => emit('view', e.data)"
          >
            <template #empty>
              <div class="pl-empty">
                {{ filter === 'menunggu' ? 'Tidak ada paket yang menunggu persetujuan Anda.' : 'Belum ada riwayat keputusan.' }}
              </div>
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
            <Column header="Diajukan oleh" style="min-width: 9rem">
              <template #body="{ data }">
                {{ data.pemohon_nama || '—' }}
                <span class="pl-sub">{{ formatDate(data.diajukan_pada, 'DMY') }}</span>
              </template>
            </Column>
            <Column header="Pagu" style="width: 9rem" body-class="text-right" header-class="pl-right">
              <template #body="{ data }">{{ data.plan_item_pagu == null ? '—' : formatRupiah(Number(data.plan_item_pagu)) }}</template>
            </Column>
            <Column header="Langkah" style="width: 9rem">
              <template #body="{ data }">
                <span
                  v-if="filter === 'selesai'"
                  class="drc-status-tag"
                  :class="`drc-status-tag--${KEPUTUSAN_TONE[data.approval_tugas_status] || 'inactive'}`"
                >
                  {{ KEPUTUSAN_LABEL[data.approval_tugas_status] || data.approval_tugas_status }}
                </span>
                <span v-else class="drc-status-tag drc-status-tag--warn">Langkah {{ data.approval_tugas_urutan }}</span>
              </template>
            </Column>
            <Column header="" style="width: 7rem">
              <template #body="{ data }">
                <Button
                  :label="filter === 'menunggu' ? 'Tinjau' : 'Lihat'"
                  :icon="filter === 'menunggu' ? 'pi pi-check-square' : 'pi pi-eye'"
                  size="small"
                  :severity="filter === 'menunggu' ? undefined : 'secondary'"
                  :outlined="filter !== 'menunggu'"
                  @click="emit('view', data)"
                />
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
          record-label="tugas"
          @page="onPage"
        />
      </footer>
    </div>
  </div>
</template>
