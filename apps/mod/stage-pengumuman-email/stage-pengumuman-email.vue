<script setup>
/**
 * Modal kirim undangan/email tahap Pengumuman — penerima dari paket_vendor.
 */
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import AutoComplete from 'primevue/autocomplete';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import './stage-pengumuman-email.css';

const props = defineProps({
  /** Payload openModule: paket_id. */
  payload: { type: Object, default: null },
});

const MODULE_ID = 'stage-pengumuman-email';
const { module } = useApi();
const { formatUserFacingError } = useUtils();
const toast = useToast();
const modulesStore = useModulesStore();

/** Hasil email_get. */
const data = ref(null);
const loading = ref(false);
const busy = ref(false);
const pageError = ref('');

/** Draft subjek/isi. */
const form = reactive({ subjek: '', isi: '' });
/** Vendor terpilih untuk dikirim. */
const selected = ref([]);
/** Panel tambah vendor. */
const showAdd = ref(false);
/** Pilihan Autocomplete. */
const vendorPick = ref(null);
const vendorSuggestions = ref([]);

/** True bila modal shell. */
const isModal = computed(
  () => modulesStore.modal?.visible === true && modulesStore.modal?.module_id === MODULE_ID,
);

/** Gabungkan payload. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const fromModal =
    modulesStore.modal?.module_id === MODULE_ID && modulesStore.modal.payload && typeof modulesStore.modal.payload === 'object'
      ? { ...modulesStore.modal.payload }
      : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromModal, fromProps);
}

const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim() || null);
const paket = computed(() => data.value?.paket ?? null);
const penerima = computed(() => (Array.isArray(data.value?.penerima) ? data.value.penerima : []));
const summary = computed(() => data.value?.summary ?? { total: 0, terkirim: 0, gagal: 0, belum: 0 });
const mailOk = computed(() => data.value?.mail_configured === true);

/** Muat data. */
async function loadData() {
  await nextTick();
  const id = String(resolvePayload().paket_id ?? '').trim();
  if (!id) {
    data.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'email', 'get', { paket_id: id });
    const row = res?.result?.result ?? res?.result ?? res;
    data.value = row;
    form.subjek = String(row?.draft?.subjek ?? form.subjek ?? '');
    form.isi = String(row?.draft?.isi ?? form.isi ?? '');
    selected.value = [];
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

/** Tutup modal/tab + event refresh. */
function closeForm() {
  window.dispatchEvent(
    new CustomEvent('fw:pengumuman-email-saved', {
      detail: { paket_id: paketId.value },
    }),
  );
  if (isModal.value) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Cari vendor master. */
async function searchVendor(event) {
  const id = paketId.value;
  if (!id) {
    vendorSuggestions.value = [];
    return;
  }
  try {
    const res = await module(MODULE_ID, 'picklist', 'vendor', {
      paket_id: id,
      keyword: event.query || '',
      limit: 20,
    });
    vendorSuggestions.value = unwrapList(res.result);
  } catch {
    vendorSuggestions.value = [];
  }
}

/** Tambah vendor ke paket. */
async function addVendor() {
  const v = vendorPick.value;
  const vid = String(v?.vendor_id ?? '').trim();
  if (!vid || !paketId.value) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'email', 'vendor_add', {
      paket_id: paketId.value,
      vendor_id: vid,
    });
    toast.success(res?.message || 'Penyedia ditambahkan.');
    vendorPick.value = null;
    showAdd.value = false;
    await loadData();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Pilih semua / kosongkan. */
function toggleAll(on) {
  selected.value = on ? penerima.value.map((p) => p.vendor_id) : [];
}

/** Kirim email ke terpilih. */
async function kirim() {
  if (!paketId.value || !selected.value.length) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'email', 'kirim', {
      paket_id: paketId.value,
      vendor_ids: selected.value,
      subjek: form.subjek,
      isi: form.isi,
    });
    toast.success(res?.message || 'Pengiriman selesai.');
    await loadData();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

onMounted(loadData);
watch(paketId, () => loadData());
</script>

<template>
  <div class="module-stage-pengumuman-email" :class="{ 'module-stage-pengumuman-email--modal': isModal }">
    <div class="spe-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="spe-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !paketId" class="spe-notfound">
        <i class="pi pi-envelope" aria-hidden="true"></i>
        <p>Belum ada paket. Buka dari tahap Pengumuman di Proses Pengadaan.</p>
      </div>

      <template v-else-if="data && paket">
        <p class="spe-modal-sub">
          {{ paket.paket_kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ paket.paket_judul || '—' }}
          <template v-if="paket.metode_nama"><span aria-hidden="true"> · </span>{{ paket.metode_nama }}</template>
        </p>

        <Message v-if="!mailOk" severity="warn" :closable="false">
          Pengiriman email belum diaktifkan di server (atur SMTP). Tombol kirim akan ditolak sampai mail aktif.
        </Message>

        <div class="spe-body">
          <section class="spe-card">
            <h3><i class="pi pi-pencil" aria-hidden="true"></i>Isi undangan</h3>
            <label class="spe-field">
              <span>Subjek <em>*</em></span>
              <InputText v-model="form.subjek" size="small" class="w-full" :disabled="busy" />
            </label>
            <label class="spe-field">
              <span>Isi email <em>*</em></span>
              <Textarea v-model="form.isi" rows="6" class="w-full" auto-resize :disabled="busy" />
            </label>
          </section>

          <section class="spe-card">
            <div class="spe-vendors-head">
              <h3 style="margin: 0"><i class="pi pi-users" aria-hidden="true"></i>Penerima</h3>
              <div class="flex gap-2">
                <Button label="Tambah vendor" icon="pi pi-plus" size="small" outlined :disabled="busy" @click="showAdd = !showAdd" />
                <Button label="Pilih semua" size="small" text :disabled="!penerima.length || busy" @click="toggleAll(true)" />
                <Button label="Kosongkan" size="small" text :disabled="!selected.length || busy" @click="toggleAll(false)" />
              </div>
            </div>

            <div v-if="showAdd" class="spe-add">
              <AutoComplete
                v-model="vendorPick"
                :suggestions="vendorSuggestions"
                option-label="label"
                size="small"
                class="w-full"
                placeholder="Cari nama / kode / email penyedia…"
                force-selection
                dropdown
                :disabled="busy"
                @complete="searchVendor"
              />
              <Button label="Tambah" size="small" :disabled="!vendorPick?.vendor_id || busy" :loading="busy" @click="addVendor" />
              <Button label="Batal" size="small" severity="secondary" text :disabled="busy" @click="showAdd = false" />
            </div>

            <div class="spe-table-wrap">
              <table class="spe-table">
                <thead>
                  <tr>
                    <th style="width: 2.2rem"></th>
                    <th>Vendor</th>
                    <th>Email</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="!penerima.length">
                    <td colspan="4" class="spe-empty">Belum ada vendor di paket. Tambahkan penyedia yang akan diundang.</td>
                  </tr>
                  <tr v-for="v in penerima" :key="v.vendor_id">
                    <td>
                      <Checkbox v-model="selected" :input-id="`em-${v.vendor_id}`" :value="v.vendor_id" :disabled="busy" />
                    </td>
                    <td>
                      <label :for="`em-${v.vendor_id}`">{{ v.vendor_nama }}</label>
                    </td>
                    <td>{{ v.vendor_email || '—' }}</td>
                    <td>
                      <span class="spe-badge" :class="`spe-badge--${v.email_status}`">{{ v.email_status_label }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="spe-stats">
              <div><strong>{{ summary.total }}</strong> total</div>
              <div><strong>{{ summary.terkirim }}</strong> terkirim</div>
              <div><strong>{{ summary.belum }}</strong> belum</div>
              <div><strong>{{ summary.gagal }}</strong> gagal</div>
              <div><strong>{{ selected.length }}</strong> dipilih</div>
            </div>
          </section>
        </div>

        <footer class="spe-foot">
          <Button label="Tutup" severity="secondary" outlined size="small" :disabled="busy" @click="closeForm" />
          <Button
            label="Kirim ke terpilih"
            icon="pi pi-send"
            size="small"
            :loading="busy"
            :disabled="!selected.length || !mailOk"
            @click="kirim"
          />
        </footer>
      </template>
    </div>
  </div>
</template>
