<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Menu from 'primevue/menu';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useWorkflowEdit } from '@/composables/useWorkflowEdit';
import { useWorkflowView } from '@/composables/useWorkflowView';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import DefinitionFormDialog from './DefinitionFormDialog.vue';
import RefStatusTag from './RefStatusTag.vue';

const props = defineProps({
  /** ID modul. */
  moduleId: { type: String, required: true },
});
const emit = defineEmits(['error']);

// Dispatcher API + RBAC + toast + buka tab view/edit
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { can: canEditMod } = useRbac('workflow-edit');
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();
const { openWorkflowView } = useWorkflowView(props.moduleId);
const { openWorkflowEdit } = useWorkflowEdit(props.moduleId);
const auth = useAuthStore();
/** Paginasi server. */
const { first, limit } = useFwTablePagination();
/** Default grid kartu (bukan 25 baris tabel). */
limit.value = 12;

/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules. */
const fwModule = computed(() => findAuthModuleById(auth.modules, props.moduleId));
/** Judul. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Workflow');
/** Subjudul. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb. */
const breadcrumbCurrent = computed(() => pageTitle.value);

/** Error halaman. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Baris katalog. */
const rows = ref([]);
/** Total server. */
const total = ref(0);
/** Opsi modul (form ubah katalog). */
const moduleOptions = ref([]);
/** Dialog ubah katalog. */
const showForm = ref(false);
/** Record form ubah. */
const formRecord = ref(null);
/** Galat form. */
const formError = ref('');
/** Menyimpan. */
const saving = ref(false);
/** Menu baris. */
const rowMenu = ref();
/** Model menu. */
const rowMenuItems = ref([]);

/** Boleh ubah katalog. */
const canUpdate = computed(() => can('definition_update'));
/** Boleh hapus. */
const canDelete = computed(() => can('definition_delete'));
/** Boleh buka tab ubah rancangan. */
const canOpenDesign = computed(
  () => canEditMod('definition_get') || canEditMod('node_insert') || canEditMod('version_publish'),
);

/** Opsi jumlah kartu per halaman. */
const cardPageOptions = [6, 12, 24, 48];
/** Ada halaman sebelumnya. */
const canPrev = computed(() => first.value > 0);
/** Ada halaman berikutnya. */
const canNext = computed(() => first.value + limit.value < total.value);
/** Teks rentang pager. */
const pageRangeLabel = computed(() => {
  if (!total.value) return '0 dari 0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)} dari ${total.value}`;
});

/** Muat katalog (tanpa filter UI). */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(props.moduleId, 'definition', 'list', {
      page,
      limit: limit.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    emit('error', pageError.value);
  } finally {
    loading.value = false;
  }
}

/** Muat picklist modul untuk dialog ubah katalog. */
async function loadPicklists() {
  try {
    const res = await module(props.moduleId, 'picklist', 'module_key', {});
    moduleOptions.value = unwrapList(res.result);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Halaman sebelumnya. */
function prevPage() {
  if (first.value <= 0) return;
  first.value = Math.max(0, first.value - limit.value);
  void loadList();
}

/** Halaman berikutnya. */
function nextPage() {
  if (first.value + limit.value >= total.value) return;
  first.value += limit.value;
  void loadList();
}

/** Ganti ukuran halaman. */
function changeLimit(v) {
  limit.value = Number(v) || 12;
  first.value = 0;
  void loadList();
}

/** Buka tab lihat rancangan. */
function openDetail(row) {
  openWorkflowView(row);
}

/** Buka tab ubah rancangan (langkah/jalur). */
function openDesign(row) {
  openWorkflowEdit(row);
}

/** Buka ubah katalog (nama/modul/aktif; kunci proses tetap). */
function openEdit(row) {
  formRecord.value = { ...row };
  formError.value = '';
  showForm.value = true;
}

/** Simpan ubah katalog. */
async function handleSave(payload) {
  saving.value = true;
  formError.value = '';
  try {
    const res = await module(props.moduleId, 'definition', 'update', payload);
    toast.success(res.message || 'Workflow disimpan.');
    showForm.value = false;
    await loadList();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus definisi. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus workflow ini?', 'Hanya draf yang belum terbit dan belum dipakai transaksi yang dapat dihapus.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'definition', 'delete', { id: row.id });
    toast.success('Workflow dihapus.');
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Menu aksi baris. */
function openRowMenu(event, row) {
  rowMenuItems.value = [
    { label: 'Lihat rancangan', icon: 'pi pi-eye', command: () => openDetail(row) },
    ...(canOpenDesign.value ? [{ label: 'Ubah rancangan', icon: 'pi pi-sitemap', command: () => openDesign(row) }] : []),
    ...(canUpdate.value ? [{ label: 'Ubah katalog', icon: 'pi pi-pencil', command: () => openEdit(row) }] : []),
    ...(canDelete.value
      ? [{ label: 'Hapus', icon: 'pi pi-trash', class: 'p-menuitem-danger', command: () => handleDelete(row) }]
      : []),
  ];
  rowMenu.value?.toggle(event);
}

onMounted(() => {
  void loadPicklists();
  void loadList();
});

defineExpose({ loadList });
</script>

<template>
  <div class="eproc-master-page">
    <div class="pl-page">
      <nav class="pl-crumbs" aria-label="Breadcrumb">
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
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          aria-label="Muat ulang"
          :loading="loading"
          @click="loadList"
        />
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <div v-if="loading && !rows.length" class="wf-loading">
        <ProgressSpinner stroke-width="4" />
      </div>

      <div v-else-if="!rows.length" class="wf-empty-card">
        <i class="pi pi-sitemap" aria-hidden="true"></i>
        <p>Belum ada workflow. Katalog dipasang lewat seed; buka rancangan untuk mengubah langkah.</p>
      </div>

      <section v-else class="wf-card-grid" :aria-busy="loading">
        <article
          v-for="row in rows"
          :key="row.id"
          class="wf-card"
          @click="openDetail(row)"
        >
          <div class="wf-card__icon" aria-hidden="true">
            <i class="pi pi-sitemap"></i>
          </div>
          <div class="wf-card__body">
            <div class="wf-card__tags">
              <RefStatusTag :enabled="row.is_enabled" />
              <RefStatusTag :status="row.working_status" />
            </div>
            <h2 class="wf-card__title">{{ row.name }}</h2>
            <p class="wf-card__key">{{ row.workflow_key }}</p>
            <dl class="wf-card__meta">
              <div>
                <dt>Modul</dt>
                <dd>{{ row.module_key || '—' }}</dd>
              </div>
              <div>
                <dt>Versi terbit</dt>
                <dd>{{ row.published_version ? `v${row.published_version}` : '—' }}</dd>
              </div>
              <div>
                <dt>Diperbarui</dt>
                <dd>{{ formatDate(row.updated_at, 'DM3Y') }}</dd>
              </div>
            </dl>
          </div>
          <div class="wf-card__actions" @click.stop>
            <Button
              icon="pi pi-eye"
              text
              rounded
              size="small"
              aria-label="Lihat rancangan"
              @click="openDetail(row)"
            />
            <Button
              v-if="canOpenDesign"
              icon="pi pi-pencil"
              text
              rounded
              size="small"
              aria-label="Ubah rancangan"
              @click="openDesign(row)"
            />
            <Button
              icon="pi pi-ellipsis-v"
              text
              rounded
              size="small"
              aria-label="Aksi lain"
              @click="openRowMenu($event, row)"
            />
          </div>
        </article>
      </section>

      <footer v-if="total" class="wf-pager">
        <div class="wf-pager__left">
          <span>Kartu per halaman</span>
          <Select
            :model-value="limit"
            :options="cardPageOptions"
            size="small"
            class="wf-pager__select"
            @update:model-value="changeLimit"
          />
          <span>{{ pageRangeLabel }}</span>
        </div>
        <div class="wf-pager__right">
          <Button
            icon="pi pi-chevron-left"
            severity="secondary"
            outlined
            size="small"
            aria-label="Halaman sebelumnya"
            :disabled="!canPrev"
            @click="prevPage"
          />
          <Button
            icon="pi pi-chevron-right"
            severity="secondary"
            outlined
            size="small"
            aria-label="Halaman berikutnya"
            :disabled="!canNext"
            @click="nextPage"
          />
        </div>
      </footer>
    </div>

    <Menu ref="rowMenu" :model="rowMenuItems" popup />
    <DefinitionFormDialog
      v-model:visible="showForm"
      mode="edit"
      :record="formRecord"
      :module-options="moduleOptions"
      :saving="saving"
      :error="formError"
      @save="handleSave"
    />
  </div>
</template>
