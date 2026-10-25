<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { useVendorKualifikasiEdit } from '@/composables/useVendorKualifikasiEdit';
import { useVendorKualifikasiView } from '@/composables/useVendorKualifikasiView';
import { useAuthStore } from '@/stores/auth';
import './vendor-kualifikasi.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-kualifikasi';
const { module } = useApi();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openVendorKualifikasiEdit } = useVendorKualifikasiEdit(MODULE_ID);
const { openVendorKualifikasiView } = useVendorKualifikasiView(MODULE_ID);

/** Bagian dokumen, selaras tab kualifikasi. */
const BAGIAN = [
  { id: 'nib', label: 'NIB & KBLI', icon: 'pi pi-file', badanOnly: true },
  { id: 'izin', label: 'Izin & Dokumen', icon: 'pi pi-verified' },
  { id: 'akta', label: 'Akta', icon: 'pi pi-book', badanOnly: true },
  { id: 'manajerial', label: 'Manajerial', icon: 'pi pi-sitemap', badanOnly: true },
];

const loading = ref(true);
const pageError = ref('');
const profil = ref(null);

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

const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kualifikasi');
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
const vendor = computed(() => profil.value?.vendor ?? null);
const perorangan = computed(() => vendor.value?.vendor_tipe === 'perorangan');
const bagian = computed(() => BAGIAN.filter((b) => !(b.badanOnly && perorangan.value)));
const dokumen = computed(() => (Array.isArray(profil.value?.dokumen) ? profil.value.dokumen : []));
const kbli = computed(() => (Array.isArray(profil.value?.detail?.vendor_kbli) ? profil.value.detail.vendor_kbli : []));

/** Jumlah berkas pada satu kategori. */
function countOf(id) {
  if (id === 'nib') return dokumen.value.filter((d) => d.vendor_dokumen_kategori === 'nib').length + (kbli.value.length ? 1 : 0);
  if (id === 'izin') return dokumen.value.filter((d) => (d.vendor_dokumen_kategori ?? 'izin') === 'izin').length;
  if (id === 'akta') return dokumen.value.filter((d) => d.vendor_dokumen_kategori === 'akta').length;
  if (id === 'manajerial') return (profil.value?.pengurus ?? []).length;
  return 0;
}

/** Muat bundel kualifikasi own-data. */
async function load() {
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'kualifikasi', 'get', {});
    profil.value = res?.result?.result ?? res?.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

function lengkapi(tab) {
  if (!vendor.value?.vendor_id) return;
  openVendorKualifikasiEdit(vendor.value, { tab });
}

function onSaved() {
  void load();
}

onMounted(() => {
  void load();
  window.addEventListener('fw:vendor-kualifikasi-saved', onSaved);
});
onUnmounted(() => window.removeEventListener('fw:vendor-kualifikasi-saved', onSaved));
</script>

<template>
  <div class="module-vendor-kualifikasi module-vendor-profile">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <header class="pl-head">
        <div class="min-w-0">
          <h1 class="pl-title">{{ moduleTitle }}</h1>
          <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
        </div>
      </header>
      <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <template v-else-if="vendor">
        <section class="pl-kpis">
          <button v-for="b in bagian" :key="b.id" type="button" class="pl-kpi" @click="lengkapi(b.id)">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i :class="b.icon" aria-hidden="true"></i></span>
            <span><span class="pl-kpi-label">{{ b.label }}</span><strong class="pl-kpi-value">{{ countOf(b.id) }}</strong></span>
          </button>
        </section>
        <section class="pl-table-card">
          <header class="pl-head" style="padding: 0.75rem 1rem">
            <h2 class="pl-subtitle" style="margin: 0">Berkas kualifikasi</h2>
            <Button label="Lengkapi" icon="pi pi-pencil" size="small" @click="lengkapi('izin')" />
          </header>
          <p v-if="!dokumen.length" class="pl-empty">Belum ada berkas. Lengkapi dari bagian di atas.</p>
          <div v-else class="pl-table-scroll">
            <table class="vk-table">
              <thead><tr><th>Nama</th><th>Bagian</th><th></th></tr></thead>
              <tbody>
                <tr v-for="d in dokumen" :key="d.vendor_dokumen_id">
                  <td>{{ d.vendor_dokumen_nama || d.vendor_dokumen_nomor || 'Berkas' }}</td>
                  <td>{{ d.vendor_dokumen_kategori || 'izin' }}</td>
                  <td>
                    <Button v-if="d.vendor_dokumen_url" label="Lihat" icon="pi pi-eye" size="small" text @click="openVendorKualifikasiView(d)" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>
