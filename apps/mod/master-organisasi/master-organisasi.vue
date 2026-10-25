<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import Tree from 'primevue/tree';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useInstansiToolbar } from '@/composables/useInstansiToolbar';
import { useAuthStore } from '@/stores/auth';
import '../_shared/eprocMasterPage.css';
import './master-organisasi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-organisasi';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();
/** Picklist instansi: boot `user_context` dulu, lalu action modul ini. */
const {
  instansiOptions: toolbarInstansiOptions,
  loadInstansi: loadToolbarInstansi,
} = useInstansiToolbar(MODULE_ID, { picklistAction: 'user_instansi' });

// ============================================================
// LOCAL STATE
// ============================================================
/** Error halaman. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Opsi instansi. */
const instansiOptions = ref([]);
/** Instansi terpilih. */
const curInstansi = ref(null);
/** Daftar flat unit. */
const orgRows = ref([]);
/** Node pohon. */
const treeNodes = ref([]);
/** Seleksi tree. */
const selectedKey = ref(null);
/** Unit terpilih. */
const selectedOrg = ref(null);
/** Baris jabatan. */
const jabatanRows = ref([]);
/** Dialog unit. */
const showOrgForm = ref(false);
/** Dialog jabatan. */
const showJabForm = ref(false);
/** Dialog assign. */
const showAssign = ref(false);
/** Saving. */
const saving = ref(false);
/** Form unit. */
const orgForm = ref({
  organisasi_id: null,
  instansi_id: null,
  parent_id: null,
  organisasi_kode: '',
  organisasi_nama: '',
  organisasi_nama_singkat: '',
  level_sort: 1,
});
/** Form jabatan. */
const jabForm = ref({
  jabatan_id: null,
  organisasi_id: null,
  jabatan_kode: '',
  jabatan_nama: '',
  jabatan_singkat: '',
  status_kepala: 0,
});
/** Form assign. */
const assignForm = ref({ jabatan_id: null, organisasi_id: null, user_id: null });
/** Opsi parent unit. */
const parentOptions = ref([]);
/** Opsi user. */
const userOptions = ref([]);
/** Keyword user. */
const userKeyword = ref('');
/** Menu kebab + baris jabatan aktif. */
const rowMenuRef = ref(null);
/** Baris jabatan yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);

// ============================================================
// COMPUTED / HELPERS
// ============================================================
/** Payload list. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Organisasi');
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
  const m = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : pageTitle.value;
});
/** Boleh tambah unit. */
const canInsert = computed(() => can('data_insert'));
/** Boleh ubah unit. */
const canUpdate = computed(() => can('data_update'));
/** Boleh hapus unit. */
const canDelete = computed(() => can('data_delete'));
/** Boleh tambah jabatan. */
const canJabInsert = computed(() => can('jabatan_insert'));
/** Boleh ubah jabatan. */
const canJabUpdate = computed(() => can('jabatan_update'));
/** Boleh hapus jabatan. */
const canJabDelete = computed(() => can('jabatan_delete'));
/** Boleh tugaskan pejabat. */
const canAssign = computed(() => can('user_jabatan_insert'));
/** Tampilkan kolom aksi jabatan. */
const showJabActions = computed(() => canJabUpdate.value || canJabDelete.value || canAssign.value);
/** Item menu kebab per baris jabatan. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (canJabUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openJabEdit(r) });
  }
  if (canAssign.value) {
    items.push({ label: 'Tugaskan pejabat', icon: 'pi pi-user-plus', command: () => openAssign(r) });
  }
  if (canJabDelete.value) {
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => deleteJab(r) });
  }
  return items;
});

/** Buka menu kebab baris jabatan. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Muat ulang pohon unit dan jabatan unit terpilih. */
async function reloadAll() {
  await loadOrg();
  if (selectedOrg.value) await loadJabatan();
}

/** Bangun pohon PrimeVue Tree dari daftar flat. */
function buildOrgTreeNodes(flat) {
  if (!Array.isArray(flat) || !flat.length) return [];
  const byId = new Map();
  for (const row of flat) {
    const id = row.organisasi_id;
    if (!id) continue;
    byId.set(String(id), {
      key: String(id),
      label: row.organisasi_nama || row.organisasi_kode,
      data: row,
      children: [],
    });
  }
  const roots = [];
  for (const row of flat) {
    const id = row.organisasi_id != null ? String(row.organisasi_id) : '';
    const node = byId.get(id);
    if (!node) continue;
    const pid = row.parent_id != null ? String(row.parent_id) : '';
    if (pid && pid !== id && byId.has(pid)) {
      byId.get(pid).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

/** Instansi efektif. */
const instansiId = computed(() => curInstansi.value?.instansi_id ?? null);

/** Label unit terpilih. */
const selectedOrgLabel = computed(() => selectedOrg.value?.organisasi_nama || 'Pilih unit');

/** Muat instansi (boot/toolbar dulu, fallback semua instansi tenant). */
async function loadInstansi() {
  try {
    await loadToolbarInstansi();
    let rows = toolbarInstansiOptions.value ?? [];
    if (!rows.length) {
      const all = await module(MODULE_ID, 'picklist', 'instansi', {});
      rows = unwrapList(all.result);
    }
    instansiOptions.value = rows;
    if (!curInstansi.value && rows.length) {
      curInstansi.value = rows[0];
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Muat unit. */
async function loadOrg() {
  if (!instansiId.value) {
    orgRows.value = [];
    treeNodes.value = [];
    return;
  }
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'data', 'list', { instansi_id: instansiId.value });
    orgRows.value = unwrapList(res.result);
    treeNodes.value = buildOrgTreeNodes(orgRows.value);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat jabatan unit. */
async function loadJabatan() {
  const oid = selectedOrg.value?.organisasi_id;
  if (!oid) {
    jabatanRows.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'jabatan', 'list', { organisasi_id: oid, flag: 'unit' });
  jabatanRows.value = unwrapList(res.result);
}

/** Pilih node pohon. */
function onTreeSelect(node) {
  const data = node?.data ?? (typeof node === 'object' ? node : null);
  selectedOrg.value = data ?? null;
  void loadJabatan();
}

watch(selectedKey, (key) => {
  if (!key) return;
  const id = typeof key === 'object' ? Object.keys(key)[0] : key;
  const row = orgRows.value.find((r) => String(r.organisasi_id) === String(id));
  if (row) {
    selectedOrg.value = row;
    void loadJabatan();
  }
});

watch(curInstansi, () => {
  selectedOrg.value = null;
  selectedKey.value = null;
  void loadOrg();
});

/** Dialog unit baru. */
async function openOrgCreate() {
  orgForm.value = {
    organisasi_id: null,
    instansi_id: instansiId.value,
    parent_id: selectedOrg.value?.organisasi_id ?? null,
    organisasi_kode: '',
    organisasi_nama: '',
    organisasi_nama_singkat: '',
    level_sort: 1,
  };
  const res = await module(MODULE_ID, 'picklist', 'parent', { instansi_id: instansiId.value });
  parentOptions.value = unwrapList(res.result);
  showOrgForm.value = true;
}

/** Dialog ubah unit. */
async function openOrgEdit() {
  if (!selectedOrg.value) return;
  orgForm.value = { ...selectedOrg.value };
  const res = await module(MODULE_ID, 'picklist', 'parent', {
    instansi_id: instansiId.value,
    exclude_id: selectedOrg.value.organisasi_id,
  });
  parentOptions.value = unwrapList(res.result);
  showOrgForm.value = true;
}

/** Simpan unit. */
async function saveOrg() {
  saving.value = true;
  try {
    const action = orgForm.value.organisasi_id ? 'update' : 'insert';
    await module(MODULE_ID, 'data', action, { ...orgForm.value, instansi_id: instansiId.value });
    toast.success('Unit kerja disimpan');
    showOrgForm.value = false;
    await loadOrg();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus unit. */
async function deleteOrg() {
  if (!selectedOrg.value) return;
  const ok = await confirm({ title: 'Hapus unit kerja?', text: selectedOrg.value.organisasi_nama, icon: 'warning' });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'data', 'delete', { organisasi_id: selectedOrg.value.organisasi_id });
    toast.success('Unit kerja dihapus');
    selectedOrg.value = null;
    await loadOrg();
    jabatanRows.value = [];
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Dialog jabatan. */
function openJabCreate() {
  if (!selectedOrg.value) return;
  jabForm.value = {
    jabatan_id: null,
    organisasi_id: selectedOrg.value.organisasi_id,
    jabatan_kode: '',
    jabatan_nama: '',
    jabatan_singkat: '',
    status_kepala: 0,
  };
  showJabForm.value = true;
}

/** Ubah jabatan. */
function openJabEdit(row) {
  jabForm.value = {
    jabatan_id: row.jabatan_id,
    organisasi_id: row.organisasi_id,
    jabatan_kode: row.jabatan_kode,
    jabatan_nama: row.jabatan_nama,
    jabatan_singkat: row.jabatan_singkat,
    status_kepala: Number(row.status_kepala) === 1 ? 1 : 0,
  };
  showJabForm.value = true;
}

/** Simpan jabatan. */
async function saveJab() {
  saving.value = true;
  try {
    const action = jabForm.value.jabatan_id ? 'update' : 'insert';
    await module(MODULE_ID, 'jabatan', action, {
      ...jabForm.value,
      organisasi_id: selectedOrg.value.organisasi_id,
    });
    toast.success('Jabatan disimpan');
    showJabForm.value = false;
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus jabatan. */
async function deleteJab(row) {
  const ok = await confirm({ title: 'Hapus jabatan?', text: row.jabatan_nama, icon: 'warning' });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'jabatan', 'delete', { jabatan_id: row.jabatan_id });
    toast.success('Jabatan dihapus');
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka assign. */
async function openAssign(row) {
  assignForm.value = {
    jabatan_id: row.jabatan_id,
    organisasi_id: selectedOrg.value.organisasi_id,
    user_id: null,
  };
  userKeyword.value = '';
  await searchUsers();
  showAssign.value = true;
}

/** Cari user. */
async function searchUsers() {
  const res = await module(MODULE_ID, 'picklist', 'users', { keyword: userKeyword.value, limit: 20 });
  userOptions.value = unwrapList(res.result);
}

/** Simpan assign. */
async function saveAssign() {
  saving.value = true;
  try {
    await module(MODULE_ID, 'user_jabatan', 'insert', { ...assignForm.value });
    toast.success('Pejabat ditugaskan');
    showAssign.value = false;
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Akhiri penugasan. */
async function endAssign(pejabat) {
  const ok = await confirm({ title: 'Akhiri penugasan?', text: pejabat.nama, icon: 'warning' });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'user_jabatan', 'delete', { user_jabatan_id: pejabat.user_jabatan_id });
    toast.success('Penugasan diakhiri');
    await loadJabatan();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Label pejabat. */
function pejabatLabel(row) {
  const list = Array.isArray(row.pejabat) ? row.pejabat : [];
  if (!list.length) return '—';
  return list.map((p) => p.nama || p.user_id).join(', ');
}

onMounted(async () => {
  await loadInstansi();
  await loadOrg();
});
</script>

<template>
  <div class="module-master-organisasi">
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
          <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              size="small"
              aria-label="Muat ulang daftar"
              :loading="loading"
              @click="reloadAll"
            />
            <Button
              v-if="canInsert"
              label="Unit baru"
              icon="pi pi-plus"
              size="small"
              class="pl-add"
              :disabled="!instansiId"
              @click="openOrgCreate"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <section v-if="instansiOptions.length > 1" class="pl-filters">
          <div class="pl-filter">
            <label for="mo-f-ins">Instansi</label>
            <Select
              id="mo-f-ins"
              v-model="curInstansi"
              :options="instansiOptions"
              option-label="instansi_nama"
              placeholder="Instansi"
              size="small"
              class="w-full"
            />
          </div>
        </section>

        <div class="pl-split">
          <section class="pl-table-card" aria-label="Pohon unit kerja">
            <h2 class="pl-pane-title">Unit kerja</h2>
            <div v-if="!treeNodes.length && !loading" class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-sitemap"></i></span>
              <p>Belum ada unit kerja pada instansi ini.</p>
            </div>
            <Tree
              v-else
              v-model:selection-keys="selectedKey"
              :value="treeNodes"
              selection-mode="single"
              :loading="loading"
              class="pl-tree"
              @node-select="onTreeSelect"
            />
          </section>

          <section class="pl-table-card" aria-label="Daftar jabatan unit">
            <div class="pl-pane-head">
              <div>
                <h2 class="pl-pane-title" style="padding: 0">Jabatan</h2>
                <p class="pl-pane-sub" style="padding: 0">
                  {{ selectedOrgLabel }}
                  <template v-if="selectedOrg"> · {{ selectedOrg.organisasi_kode }}</template>
                </p>
              </div>
              <div v-if="selectedOrg" class="pl-actions">
                <button
                  v-if="canUpdate"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah unit"
                  @click="openOrgEdit"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canDelete"
                  type="button"
                  class="pl-icon-btn pl-icon-btn--danger"
                  aria-label="Hapus unit"
                  @click="deleteOrg"
                >
                  <i class="pi pi-trash" aria-hidden="true"></i>
                </button>
                <Button
                  v-if="canJabInsert"
                  label="Jabatan"
                  icon="pi pi-plus"
                  size="small"
                  @click="openJabCreate"
                />
              </div>
            </div>
            <template v-if="!selectedOrg">
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Pilih unit di kiri untuk melihat dan mengatur jabatan.</p>
              </div>
            </template>
            <template v-else>
              <div class="pl-table-scroll">
                <DataTable :value="jabatanRows" data-key="jabatan_id" class="pl-table">
                  <template #empty>
                    <div class="pl-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada jabatan pada unit ini.</p>
                    </div>
                  </template>
                  <Column header="Kode" style="width: 7rem">
                    <template #body="{ data }">{{ data.jabatan_kode || '—' }}</template>
                  </Column>
                  <Column header="Jabatan" style="min-width: 10rem">
                    <template #body="{ data }">
                      <button v-if="canJabUpdate" type="button" class="pl-link" @click="openJabEdit(data)">
                        {{ data.jabatan_nama || '—' }}
                      </button>
                      <span v-else>{{ data.jabatan_nama || '—' }}</span>
                    </template>
                  </Column>
                  <Column header="Kepala" style="width: 5.5rem">
                    <template #body="{ data }">
                      <span
                        class="pl-bool"
                        :class="Number(data.status_kepala) === 1 ? 'pl-bool--yes' : 'pl-bool--no'"
                      >
                        {{ Number(data.status_kepala) === 1 ? 'Ya' : 'Tidak' }}
                      </span>
                    </template>
                  </Column>
                  <Column header="Pejabat" style="min-width: 10rem">
                    <template #body="{ data }">
                      <div class="pl-pejabat-row">
                        <span class="pl-pejabat">{{ pejabatLabel(data) }}</span>
                        <button
                          v-for="p in data.pejabat || []"
                          :key="p.user_jabatan_id"
                          type="button"
                          class="pl-icon-btn pl-icon-btn--danger"
                          :aria-label="'Akhiri ' + (p.nama || '')"
                          @click="endAssign(p)"
                        >
                          <i class="pi pi-times" aria-hidden="true"></i>
                        </button>
                      </div>
                    </template>
                  </Column>
                  <Column v-if="showJabActions" header="Aksi" style="width: 7rem">
                    <template #body="{ data }">
                      <div class="pl-actions">
                        <button
                          v-if="canJabUpdate"
                          type="button"
                          class="pl-icon-btn"
                          aria-label="Ubah jabatan"
                          @click="openJabEdit(data)"
                        >
                          <i class="pi pi-pencil" aria-hidden="true"></i>
                        </button>
                        <button
                          type="button"
                          class="pl-icon-btn"
                          aria-label="Aksi lainnya"
                          aria-haspopup="true"
                          @click="openRowMenu($event, data)"
                        >
                          <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                        </button>
                      </div>
                    </template>
                  </Column>
                </DataTable>
              </div>
              <Menu ref="rowMenuRef" :model="rowMenuItems" popup />
            </template>
          </section>
        </div>
      </div>
    </div>

    <AppModalDialog v-model:visible="showOrgForm" variant="primary" :title="orgForm.organisasi_id ? 'Ubah unit' : 'Unit kerja baru'" size="form">
      <div class="mo-field">
        <label>Kode</label>
        <InputText v-model="orgForm.organisasi_kode" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Nama</label>
        <InputText v-model="orgForm.organisasi_nama" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Nama singkat</label>
        <InputText v-model="orgForm.organisasi_nama_singkat" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Induk</label>
        <Select
          v-model="orgForm.parent_id"
          :options="parentOptions"
          option-label="organisasi_nama"
          option-value="organisasi_id"
          show-clear
          placeholder="Tanpa induk"
          size="small"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showOrgForm = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveOrg" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showJabForm" variant="primary" :title="jabForm.jabatan_id ? 'Ubah jabatan' : 'Jabatan baru'" size="form">
      <div class="mo-field">
        <label>Kode</label>
        <InputText v-model="jabForm.jabatan_kode" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Nama jabatan</label>
        <InputText v-model="jabForm.jabatan_nama" size="small" class="w-full" />
      </div>
      <div class="mo-field">
        <label>Singkat</label>
        <InputText v-model="jabForm.jabatan_singkat" size="small" class="w-full" />
      </div>
      <div class="mo-field flex-row align-items-center gap-2">
        <Checkbox v-model="jabForm.status_kepala" :binary="true" :true-value="1" :false-value="0" input-id="kepala" />
        <label for="kepala">Kepala unit</label>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showJabForm = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveJab" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showAssign" variant="primary" title="Tugaskan pejabat" size="md">
      <div class="mo-field">
        <label>Cari pengguna</label>
        <div class="flex gap-2">
          <InputText v-model="userKeyword" size="small" class="w-full" @keyup.enter="searchUsers" />
          <Button icon="pi pi-search" size="small" aria-label="Cari user" @click="searchUsers" />
        </div>
      </div>
      <div class="mo-field">
        <label>Pengguna</label>
        <Select
          v-model="assignForm.user_id"
          :options="userOptions"
          option-label="nama"
          option-value="user_id"
          size="small"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showAssign = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="saveAssign" />
      </template>
    </AppModalDialog>
  </div>
</template>
