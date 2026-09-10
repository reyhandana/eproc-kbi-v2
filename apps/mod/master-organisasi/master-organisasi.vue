<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tree from 'primevue/tree';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useInstansiToolbar } from '@/composables/useInstansiToolbar';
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

// ============================================================
// COMPUTED / HELPERS
// ============================================================
/** Payload list. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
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
  <div class="module-master-organisasi" style="font-size: var(--fw-font-size-md)">
    <Card>
      <template #title>
        <span class="inline-flex align-items-center gap-2">
          <i class="ti ti-building-community" aria-hidden="true" />
          Organisasi
        </span>
      </template>
      <template #content>
        <div class="mo-toolbar flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <Select
            v-if="instansiOptions.length > 1"
            v-model="curInstansi"
            :options="instansiOptions"
            option-label="instansi_nama"
            placeholder="Instansi"
            size="small"
            style="min-width: 12rem"
          />
          <span v-else />
          <div class="flex gap-2 align-items-center">
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              rounded
              size="small"
              aria-label="Muat ulang"
              :loading="loading"
              @click="loadOrg"
            />
            <Button
              v-if="can('data_insert')"
              label="Unit baru"
              icon="pi pi-plus"
              size="small"
              @click="openOrgCreate"
            />
          </div>
        </div>

        <div class="mo-split">
          <div class="mo-pane mo-pane-tree">
            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
            <Tree
              v-model:selection-keys="selectedKey"
              :value="treeNodes"
              selection-mode="single"
              :loading="loading"
              class="w-full"
              @node-select="onTreeSelect"
            />
          </div>
          <div class="mo-pane">
            <div class="flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
              <div>
                <strong>{{ selectedOrgLabel }}</strong>
                <p v-if="selectedOrg" class="mo-muted">{{ selectedOrg.organisasi_kode }}</p>
              </div>
              <div class="flex gap-1 align-items-center">
                <Button
                  v-if="selectedOrg && can('data_update')"
                  icon="pi pi-pencil"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah unit"
                  @click="openOrgEdit"
                />
                <Button
                  v-if="selectedOrg && can('data_delete')"
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus unit"
                  @click="deleteOrg"
                />
                <Button
                  v-if="selectedOrg && can('jabatan_insert')"
                  label="Jabatan"
                  icon="pi pi-plus"
                  size="small"
                  @click="openJabCreate"
                />
              </div>
            </div>
            <DataTable :value="jabatanRows" data-key="jabatan_id" size="small" striped-rows>
              <Column field="jabatan_kode" header="Kode" />
              <Column field="jabatan_nama" header="Jabatan" />
              <Column header="Kepala">
                <template #body="{ data }">
                  {{ Number(data.status_kepala) === 1 ? 'Ya' : '' }}
                </template>
              </Column>
              <Column header="Pejabat">
                <template #body="{ data }">
                  <div class="mo-pejabat">{{ pejabatLabel(data) }}</div>
                  <Button
                    v-for="p in data.pejabat || []"
                    :key="p.user_jabatan_id"
                    icon="pi pi-times"
                    text
                    rounded
                    size="small"
                    severity="danger"
                    :aria-label="'Akhiri ' + (p.nama || '')"
                    @click="endAssign(p)"
                  />
                </template>
              </Column>
              <Column style="width: 8rem" body-class="text-right">
                <template #body="{ data }">
                  <Button
                    v-if="can('jabatan_update')"
                    icon="pi pi-pencil"
                    text
                    rounded
                    size="small"
                    aria-label="Ubah jabatan"
                    @click="openJabEdit(data)"
                  />
                  <Button
                    v-if="can('user_jabatan_insert')"
                    icon="pi pi-user-plus"
                    text
                    rounded
                    size="small"
                    aria-label="Assign pejabat"
                    @click="openAssign(data)"
                  />
                  <Button
                    v-if="can('jabatan_delete')"
                    icon="pi pi-trash"
                    text
                    rounded
                    size="small"
                    severity="danger"
                    aria-label="Hapus jabatan"
                    @click="deleteJab(data)"
                  />
                </template>
              </Column>
            </DataTable>
          </div>
        </div>
      </template>
    </Card>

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
