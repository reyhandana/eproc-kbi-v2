<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import Message from 'primevue/message';
import Select from 'primevue/select';
import TreeTable from 'primevue/treetable';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import '../_shared/eprocMasterPage.css';
import { buildItemTree, compareJenisNama, expandedKeysOf, filterItemRows } from './helpers.ts';
import ItemFormDialog from './components/ItemFormDialog.vue';
import './master-item.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-item';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah } = useUtils();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat daftar. */
const loading = ref(false);
/** Katalog utuh dari server (nomor sudah stabil). */
const allRows = ref([]);
/** Pohon subkategori sudah tersedia di data. */
const hierarchyReady = ref(false);
/** Katalog terpotong karena terlalu banyak. */
const truncated = ref(false);
/** Kata kunci yang sedang diketik. */
const keyword = ref('');
/** Kata kunci yang dipakai menyaring. */
const appliedKeyword = ref('');
/** Filter jenis pengadaan (kosong = semua). */
const jenisFilter = ref(null);
/** Opsi jenis pengadaan. */
const jenisOptions = ref([]);
/** Kunci cabang yang terbuka. */
const expandedKeys = ref({});
/** Dialog form. */
const showForm = ref(false);
/** create atau edit. */
const formMode = ref('create');
/** Draft yang dibuka di dialog. */
const formRecord = ref({});
/** Naik tiap buka dialog agar form baru. */
const formKey = ref(0);
/** Galat simpan di dalam dialog. */
const formError = ref('');
/** Sedang menyimpan. */
const saving = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Boleh tambah. */
const canInsert = computed(() => can('data_insert'));
/** Boleh ubah. */
const canUpdate = computed(() => can('data_update'));
/** Boleh hapus. */
const canDelete = computed(() => can('data_delete'));
/** Ada kolom aksi. */
const showActions = computed(() => canInsert.value || canUpdate.value || canDelete.value);
/** Baris yang lolos filter, nomor tidak dihitung ulang. */
const visibleRows = computed(() =>
  filterItemRows(allRows.value, {
    jenisId: jenisFilter.value,
    keyword: appliedKeyword.value,
  }),
);
/** Jenis pengadaan terurut: empat jenis baku dulu. */
const jenisTerurut = computed(() =>
  [...jenisOptions.value].sort((a, b) => compareJenisNama(a?.jenis_pengadaan_nama, b?.jenis_pengadaan_nama)),
);
/** Pohon untuk TreeTable. Jenis pengadaan menjadi level pertama, tanpa disimpan sebagai item. */
const treeNodes = computed(() => {
  const nodes = buildItemTree(visibleRows.value);
  if (!hierarchyReady.value || !jenisTerurut.value.length) return nodes;
  return grupPohonJenis(nodes, jenisTerurut.value, appliedKeyword.value, jenisFilter.value);
});
/** Jumlah kelompok pada tampilan. */
const countKelompok = computed(() => visibleRows.value.filter((row) => row.item_tipe === 'kelompok').length);
/** Jumlah item pada tampilan. */
const countItem = computed(() => visibleRows.value.length - countKelompok.value);
/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}
/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Master Item');
/** Subjudul dari description. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb (segmen ke-2 menu). */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const match = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return match ? match[1] : pageTitle.value;
});
/** Teks keadaan kosong. */
const emptyText = computed(() => {
  if (appliedKeyword.value || jenisFilter.value) return 'Tidak ada data untuk filter ini.';
  if (hierarchyReady.value) return 'Belum ada data. Pilih jenis pengadaan, lalu tambah kelompok di bawahnya.';
  return 'Belum ada item.';
});

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Harga tampilan; kelompok dan jenis pengadaan tidak punya harga. */
function hargaText(row) {
  if (row?.is_jenis || row?.item_tipe === 'kelompok') return '—';
  return formatRupiah(row?.item_harga_satuan ?? 0);
}

/** Satuan tampilan. */
function satuanText(row) {
  if (row?.is_jenis || row?.item_tipe === 'kelompok') return '—';
  return row?.item_satuan || '—';
}

/** Selipkan jenis pengadaan sebagai akar tampilan. Anak tetap baris katalog. */
function grupPohonJenis(roots, jenisList, keyword, jenisId) {
  const byJenis = new Map();
  const lain = [];
  for (const node of roots) {
    const id = String(node?.data?.jenis_pengadaan_id ?? '');
    if (!id) {
      lain.push(node);
      continue;
    }
    const list = byJenis.get(id) ?? [];
    list.push(node);
    byJenis.set(id, list);
  }
  const kata = String(keyword ?? '').trim().toLowerCase();
  const saring = String(jenisId ?? '');
  const headers = [];
  jenisList.forEach((jenis, index) => {
    const id = String(jenis?.jenis_pengadaan_id ?? '');
    if (!id || (saring && saring !== id)) return;
    const children = byJenis.get(id) ?? [];
    byJenis.delete(id);
    const nama = String(jenis?.jenis_pengadaan_nama ?? '').trim();
    const cocokNama = kata !== '' && nama.toLowerCase().includes(kata);
    if (!children.length && (kata || saring) && !cocokNama) return;
    headers.push({
      key: `jenis:${id}`,
      data: {
        is_jenis: true,
        item_id: null,
        item_nama: nama,
        item_kode: 'Master jenis pengadaan',
        item_tipe: 'jenis',
        item_nomor: String(index + 1),
        item_aktif: 1,
        jenis_pengadaan_id: jenis.jenis_pengadaan_id,
        jenis_pengadaan_nama: nama,
        item_satuan: '',
        item_harga_satuan: 0,
      },
      children,
    });
  });
  for (const rest of byJenis.values()) lain.push(...rest);
  return [...headers, ...lain];
}

/** Buka cabang yang punya anak supaya filter tidak menyembunyikan hasil. */
watch(treeNodes, (nodes) => {
  expandedKeys.value = expandedKeysOf(nodes);
});

/** Muat katalog. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    allRows.value = unwrapList(res.result);
    hierarchyReady.value = Boolean(res.summary?.hierarchy_ready);
    truncated.value = Boolean(res.summary?.truncated);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat pilihan jenis pengadaan. */
async function loadJenis() {
  try {
    const res = await module(MODULE_ID, 'picklist', 'jenis_pengadaan', {});
    jenisOptions.value = unwrapList(res.result).sort((a, b) =>
      compareJenisNama(a?.jenis_pengadaan_nama, b?.jenis_pengadaan_nama),
    );
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Terapkan kata kunci. */
function applyKeyword() {
  appliedKeyword.value = keyword.value.trim();
}

/** Hapus kata kunci. */
function clearKeyword() {
  keyword.value = '';
  appliedKeyword.value = '';
}

/** Enter pada kolom cari. */
function onSearchKeydown(event) {
  if (event.key === 'Enter') applyKeyword();
}

/** Draft kosong. */
function blankRecord(tipe, parentRow) {
  return {
    item_id: null,
    item_tipe: tipe,
    parent_item_id: parentRow?.item_id ?? null,
    jenis_pengadaan_id: parentRow?.jenis_pengadaan_id ?? null,
    item_kode: '',
    item_nama: '',
    item_spesifikasi: '',
    item_satuan: '',
    item_harga_satuan: 0,
    item_aktif: true,
    item_urut: null,
  };
}

/** Buka form tambah, opsional di bawah satu baris. */
function openCreate(tipe, parentRow) {
  formMode.value = 'create';
  formError.value = '';
  if (parentRow?.is_jenis) {
    formRecord.value = { ...blankRecord(tipe, null), jenis_pengadaan_id: parentRow.jenis_pengadaan_id };
  } else {
    formRecord.value = blankRecord(tipe, parentRow);
  }
  formKey.value += 1;
  showForm.value = true;
}

/** Buka form ubah. */
function openEdit(row) {
  if (!canUpdate.value || !row) return;
  formMode.value = 'edit';
  formError.value = '';
  formRecord.value = { ...row };
  formKey.value += 1;
  showForm.value = true;
}

/** Simpan form. */
async function handleSave(payload) {
  saving.value = true;
  formError.value = '';
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    const res = await module(MODULE_ID, 'data', action, payload);
    toast.success(res.message || 'Data disimpan.');
    showForm.value = false;
    await loadList();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus baris yang tidak punya subkategori. */
async function handleDelete(row) {
  if (!row?.item_id) return;
  const ok = await confirmDelete('Hapus data ini?', 'Subkategori di dalamnya harus sudah kosong. Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'data', 'delete', { item_id: row.item_id });
    toast.success(res.message || 'Data dihapus.');
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

onMounted(() => {
  void loadJenis();
  void loadList();
});
</script>

<template>
  <div class="module-master-item">
    <div class="eproc-master-page">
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
            <h1 class="pl-title">{{ pageTitle }}</h1>
            <p v-if="pageSubtitle" class="pl-subtitle">{{ pageSubtitle }}</p>
          </div>
          <div class="flex flex-wrap align-items-center gap-2">
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              size="small"
              aria-label="Muat ulang daftar"
              :loading="loading"
              @click="loadList"
            />
            <Button
              v-if="canInsert && hierarchyReady"
              label="Tambah kelompok"
              icon="pi pi-folder"
              severity="secondary"
              outlined
              size="small"
              @click="openCreate('kelompok', null)"
            />
            <Button
              v-if="canInsert"
              :label="hierarchyReady ? 'Tambah item' : 'Tambah'"
              icon="pi pi-plus"
              size="small"
              class="pl-add"
              @click="openCreate('item', null)"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <Message v-if="!loading && !hierarchyReady" severity="info" :closable="false">
          Subkategori belum tersedia. Minta administrator memperbarui data master item.
        </Message>
        <Message v-else-if="truncated" severity="warn" :closable="false">
          Data terlalu banyak untuk ditampilkan sekaligus. Sebagian cabang tidak dimuat.
        </Message>

        <section class="pl-filters">
          <div class="pl-filter mi-filter-jenis">
            <label for="mi-filter-jenis">Jenis pengadaan</label>
            <Select
              v-model="jenisFilter"
              input-id="mi-filter-jenis"
              :options="jenisOptions"
              option-label="jenis_pengadaan_nama"
              option-value="jenis_pengadaan_id"
              placeholder="Semua jenis"
              show-clear
              filter
              size="small"
              class="w-full"
            />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input
              v-model="keyword"
              type="text"
              placeholder="Cari nomor, nama, kode, atau jenis…"
              aria-label="Cari nomor, nama, kode, atau jenis"
              @keydown="onSearchKeydown"
            />
            <button
              v-if="keyword"
              type="button"
              class="pl-search-clear"
              aria-label="Hapus kata kunci"
              @click="clearKeyword"
            >
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </div>
        </section>

        <p v-if="hierarchyReady" class="mi-legend">
          Level pertama adalah jenis pengadaan dari master jenis. Nomor 1.1 dan 1.1.1 adalah kelompok dan item di bawahnya.
        </p>

        <section class="pl-table-card">
          <div v-if="loading" class="pl-empty">
            <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-spin pi-spinner"></i></span>
            <p>Memuat data…</p>
          </div>
          <div v-else-if="!treeNodes.length" class="pl-empty">
            <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
            <p>{{ emptyText }}</p>
          </div>
          <div v-else class="pl-table-scroll">
            <TreeTable
              v-model:expanded-keys="expandedKeys"
              :value="treeNodes"
              data-key="key"
              class="pl-table mi-tree"
            >
              <Column field="item_nama" header="Nama" expander style="min-width: 16rem">
                <template #body="{ node }">
                  <span class="mi-name">
                    <span class="mi-name-line">
                      <span v-if="hierarchyReady" class="mi-nomor">{{ node.data.item_nomor }}</span>
                      <button
                        v-if="!node.data.is_jenis"
                        type="button"
                        class="pl-link"
                        :disabled="!canUpdate"
                        @click="openEdit(node.data)"
                      >
                        <AppHighlightText :text="node.data.item_nama" :keyword="appliedKeyword" />
                      </button>
                      <span v-else>
                        <AppHighlightText :text="node.data.item_nama" :keyword="appliedKeyword" />
                      </span>
                    </span>
                    <span class="mi-kode">
                      <AppHighlightText :text="node.data.item_kode" :keyword="appliedKeyword" />
                    </span>
                  </span>
                </template>
              </Column>
              <Column v-if="hierarchyReady" header="Tipe" style="width: 8rem">
                <template #body="{ node }">
                  <span
                    class="mi-pill"
                    :class="node.data.is_jenis ? 'mi-pill--jenis' : node.data.item_tipe === 'kelompok' ? 'mi-pill--kelompok' : 'mi-pill--item'"
                  >
                    {{ node.data.is_jenis ? 'Jenis' : node.data.item_tipe === 'kelompok' ? 'Kelompok' : 'Item' }}
                  </span>
                </template>
              </Column>
              <Column header="Jenis pengadaan" style="width: 12rem">
                <template #body="{ node }">
                  <AppHighlightText :text="node.data.jenis_pengadaan_nama || '—'" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column header="Satuan" style="width: 7rem">
                <template #body="{ node }">{{ satuanText(node.data) }}</template>
              </Column>
              <Column header="Harga satuan" style="width: 9rem">
                <template #body="{ node }">{{ hargaText(node.data) }}</template>
              </Column>
              <Column header="Aktif" style="width: 5rem">
                <template #body="{ node }">
                  <i
                    :class="Number(node.data.item_aktif) === 1 ? 'pi pi-check mi-on' : 'pi pi-minus mi-off'"
                    :aria-label="Number(node.data.item_aktif) === 1 ? 'Aktif' : 'Nonaktif'"
                  />
                </template>
              </Column>
              <Column v-if="showActions" header="Aksi" style="width: 8rem">
                <template #body="{ node }">
                  <div class="pl-actions">
                    <button
                      v-if="canInsert && hierarchyReady"
                      type="button"
                      class="pl-icon-btn"
                      :aria-label="node.data.is_jenis ? 'Tambah kelompok pada jenis ini' : 'Tambah subkategori'"
                      @click="openCreate('kelompok', node.data)"
                    >
                      <i class="pi pi-plus" aria-hidden="true"></i>
                    </button>
                    <button
                      v-if="canUpdate && !node.data.is_jenis"
                      type="button"
                      class="pl-icon-btn"
                      aria-label="Ubah"
                      @click="openEdit(node.data)"
                    >
                      <i class="pi pi-pencil" aria-hidden="true"></i>
                    </button>
                    <button
                      v-if="canDelete && !node.data.is_jenis"
                      type="button"
                      class="pl-icon-btn pl-icon-btn--danger"
                      aria-label="Hapus"
                      @click="handleDelete(node.data)"
                    >
                      <i class="pi pi-trash" aria-hidden="true"></i>
                    </button>
                  </div>
                </template>
              </Column>
            </TreeTable>
          </div>
          <footer class="pl-pager">
            <span>
              <strong>{{ visibleRows.length }}</strong> data
              <template v-if="hierarchyReady"> · {{ countKelompok }} kelompok · {{ countItem }} item</template>
            </span>
          </footer>
        </section>
      </div>
    </div>

    <ItemFormDialog
      v-if="showForm"
      :key="formKey"
      :visible="showForm"
      :mode="formMode"
      :record="formRecord"
      :rows="allRows"
      :jenis-options="jenisOptions"
      :hierarchy="hierarchyReady"
      :saving="saving"
      :error="formError"
      @update:visible="(v) => (showForm = v)"
      @save="handleSave"
    />
  </div>
</template>
