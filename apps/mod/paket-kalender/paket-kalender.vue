<script setup>
/**
 * Kalender pengadaan — daftar paket published/berjalan dalam Gantt tahunan.
 */
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useProcReqView } from '@/composables/useProcReqView';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import PaketKalenderGantt from './components/PaketKalenderGantt.vue';
import './paket-kalender.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-kalender';

// Dispatcher, izin, formatter, sesi menu.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openProcReqView } = useProcReqView(MODULE_ID);
/** Konteks jabatan aktif untuk scope tenant. */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextReady,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);

/** Cari modul di pohon menu boot. */
function findAuthModuleById(nodes, moduleId) {
  for (const n of nodes ?? []) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === moduleId) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules untuk judul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kalender Pengadaan');
/** Subjudul dari description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Segmen nama menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Tahun yang dipilih. */
const tahun = ref(new Date().getFullYear());
/** Opsi pemilih tahun, dua tahun ke belakang sampai dua tahun ke depan. */
const tahunOptions = computed(() => {
  const y = new Date().getFullYear();
  return [y - 2, y - 1, y, y + 1, y + 2].map((n) => ({ label: String(n), value: n }));
});
/** Opsi jabatan aktif. */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** Ganti jabatan → muat ulang kalender. */
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    void loadRows();
  },
});
/** Kata kunci yang sedang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah diterapkan. */
const appliedKeyword = ref('');
/** Baris chart. */
const rows = ref([]);
/** Jumlah paket yang lolos filter, sebelum potong 200. */
const total = ref(0);
/** Sedang memuat. */
const loading = ref(false);
/** Galat muat halaman. */
const pageError = ref('');

/** Muat daftar kalender. */
async function loadRows() {
  pageError.value = '';
  if (!workContextReady.value) {
    rows.value = [];
    total.value = 0;
    if (workContextError.value) pageError.value = workContextError.value;
    return;
  }
  if (!can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat kalender pengadaan.';
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'data',
      'list',
      withWorkContext({
        tahun: tahun.value,
        keyword: appliedKeyword.value,
      }),
    );
    const data = res.result;
    rows.value = Array.isArray(data) ? data : (data?.result ?? []);
    total.value = Number(res.total ?? rows.value.length);
  } catch (e) {
    rows.value = [];
    total.value = 0;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan kata kunci lalu muat. */
function applySearch() {
  appliedKeyword.value = keyword.value.trim();
  void loadRows();
}

/** Kosongkan kata kunci dan muat ulang. */
function clearSearch() {
  keyword.value = '';
  appliedKeyword.value = '';
  void loadRows();
}

/** Buka detail. paket_id sama dengan proc_req_id. */
function openDetail(row) {
  openProcReqView({
    proc_req_id: row?.paket_id,
    proc_req_judul: row?.paket_judul,
    proc_req_nomor: row?.paket_kode,
  });
}

onMounted(async () => {
  await loadJabatanOptions();
  await loadRows();
});
</script>

<template>
  <div class="module-paket-kalender">
    <div class="pk-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <nav class="pk-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="pk-crumbs-sep">/</span>
        <strong>{{ moduleTitle }}</strong>
      </nav>

      <header class="pk-head">
        <div>
          <h1 class="pk-title">{{ moduleTitle }}</h1>
        </div>
      </header>

      <div class="pk-card pk-filters">
        <label v-if="needsJabatanPicker" class="pk-field">
          <span>Jabatan aktif</span>
          <Select
            v-model="jabatanFilter"
            :options="jabatanSelect"
            option-label="label"
            option-value="value"
            filter
            size="small"
            placeholder="Pilih jabatan aktif"
          />
        </label>
        <label class="pk-field">
          <span>Tahun</span>
          <Select v-model="tahun" :options="tahunOptions" option-label="label" option-value="value" size="small" @change="loadRows" />
        </label>
        <label class="pk-field pk-field-grow">
          <span>Cari</span>
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              v-model="keyword"
              size="small"
              placeholder="Judul atau kode paket"
              @keyup.enter="applySearch"
            />
          </IconField>
        </label>
        <Button v-if="appliedKeyword" label="Hapus" severity="secondary" text size="small" @click="clearSearch" />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" :loading="loading" @click="loadRows" />
      </div>

      <p v-if="total > rows.length" class="pk-cap">Menampilkan {{ rows.length }} dari {{ total }} paket.</p>

      <div class="pk-card">
        <p v-if="loading" class="pk-unset">Memuat kalender…</p>
        <p v-else-if="!rows.length && !pageError" class="pk-unset">Belum ada paket yang diumumkan atau sedang berjalan.</p>
        <PaketKalenderGantt v-else-if="rows.length && !pageError" :items="rows" @open="openDetail" />
      </div>
    </div>
  </div>
</template>
