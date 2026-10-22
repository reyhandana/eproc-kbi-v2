<script setup>
/**
 * Penyusunan Berita Acara Beauty Contest per sesi/penyedia (dialog dari ruang kerja / kertas kerja).
 * Panitia mengisi nomor, tempat, pembahasan, dan kesimpulan; kehadiran dan skor diambil dari sesi.
 * Setelah disimpan, dokumen .docx dibuat otomatis dan tersedia untuk diunduh.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './stage-beauty-contest-ba.css';

/** Payload openModule: beauty_contest_sesi_id (wajib), paket_id/paket_tahap_id/paket_kode/paket_judul (informasi). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-beauty-contest-ba';

// Dispatcher API, RBAC, toast, util tampilan, store modul
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Bahan dari ba_get. */
const info = ref(null);
/** Sedang memuat bahan. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Galat halaman/simpan. */
const error = ref('');
/** Isian: nomor, tempat, pembahasan, kesimpulan. */
const form = ref({ nomor: '', tempat: '', pembahasan: '', kesimpulan: '' });

/** Gabungkan prop + payload modal/tab store. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const fromModal =
    modulesStore.modal?.module_id === MODULE_ID && modulesStore.modal.payload && typeof modulesStore.modal.payload === 'object'
      ? { ...modulesStore.modal.payload }
      : {};
  return Object.assign({}, fromModal, fromProps);
}

/** Id sesi target. */
const sesiId = computed(() => String(resolvePayload().beauty_contest_sesi_id ?? '').trim());
/** True bila modul dibuka lewat shell modal framework. */
const isModal = computed(() => modulesStore.modal?.visible === true && modulesStore.modal?.module_id === MODULE_ID);
/** Syarat status sesi terpenuhi. */
const bisaDibuat = computed(() => !!info.value?.bisa_dibuat);
/** Berita acara tersimpan (berkas). */
const ba = computed(() => info.value?.ba ?? { ada: false });
/** Ringkasan kehadiran/skor dari sesi. */
const ringkasan = computed(() => info.value?.ringkasan ?? {});
/** Hak simpan. */
const canSimpan = computed(() => can('ba_simpan'));
/** Form dapat disimpan: hak ada, syarat sesi terpenuhi, tempat terisi. */
const bisaSimpan = computed(() => canSimpan.value && bisaDibuat.value && !saving.value && form.value.tempat.trim() !== '');

/** Muat bahan berita acara. */
async function muat() {
  if (!sesiId.value) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await module(MODULE_ID, 'ba', 'get', { beauty_contest_sesi_id: sesiId.value });
    const r = res?.result?.result ?? res?.result ?? res;
    info.value = r;
    form.value = { ...r.form };
  } catch (e) {
    error.value = formatUserFacingError(e);
    info.value = null;
  } finally {
    loading.value = false;
  }
}

/** Tutup modal (atau tab bila dibuka non-modal). */
function tutup() {
  if (isModal.value) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Simpan berita acara → dokumen dibuat otomatis; ruang kerja/kertas kerja diberi tahu lewat event window. */
async function simpan() {
  if (!bisaSimpan.value) return;
  saving.value = true;
  error.value = '';
  try {
    const res = await module(MODULE_ID, 'ba', 'simpan', {
      beauty_contest_sesi_id: sesiId.value,
      nomor: form.value.nomor,
      tempat: form.value.tempat,
      pembahasan: form.value.pembahasan,
      kesimpulan: form.value.kesimpulan,
    });
    toast.success(res?.message || 'Berita acara dibuat.');
    window.dispatchEvent(new CustomEvent('fw:beauty-contest-ba-saved', { detail: { beauty_contest_sesi_id: sesiId.value } }));
    await muat();
  } catch (e) {
    error.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(muat);
watch(sesiId, () => muat());
</script>

<template>
  <div class="module-stage-beauty-contest-ba">
    <div class="sbb-page">
      <div v-if="loading && !info" class="sbb-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!sesiId" class="sbb-empty-page">
        <i class="pi pi-file-edit" aria-hidden="true"></i>
        <p>Buka berita acara dari ruang kerja atau kertas kerja tahap Beauty Contest.</p>
      </div>

      <AppPageAlert v-else-if="error && !info">{{ error }}</AppPageAlert>

      <template v-else-if="info">
        <p class="sbb-sub">
          {{ info.paket?.kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ info.paket?.judul || '—' }}
          <span aria-hidden="true"> · </span>
          <Tag :value="info.metode_label" severity="info" />
        </p>

        <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
        <Message v-if="!bisaDibuat" severity="warn" :closable="false">{{ info.alasan }}</Message>

        <div v-if="ba.ada" class="sbb-existing">
          <i class="pi pi-file-word" aria-hidden="true"></i>
          <div>
            <strong>Berita acara sudah dibuat</strong>
            <small v-if="ba.diperbarui_pada"> · diperbarui {{ formatDate(ba.diperbarui_pada, 'DM3Y_JAM') }}</small>
          </div>
          <a v-if="ba.url" class="p-button p-component p-button-sm p-button-outlined" :href="ba.url" target="_blank" rel="noopener" download>
            <i class="pi pi-download" aria-hidden="true"></i> Unduh (.docx)
          </a>
        </div>

        <!-- Informasi umum -->
        <section class="sbb-card">
          <h4><i class="pi pi-info-circle" aria-hidden="true"></i> Informasi</h4>
          <div class="sbb-grid">
            <label class="sbb-field">
              <span>Nomor berita acara</span>
              <InputText v-model="form.nomor" size="small" maxlength="100" :disabled="!bisaDibuat" />
            </label>
            <label class="sbb-field">
              <span>Tempat pelaksanaan <b class="sbb-req">*</b></span>
              <InputText v-model="form.tempat" size="small" maxlength="500" :disabled="!bisaDibuat" />
            </label>
          </div>
        </section>

        <!-- Ringkasan penyedia (otomatis dari sesi) -->
        <section class="sbb-card">
          <h4><i class="pi pi-users" aria-hidden="true"></i> Penyedia dan Penilaian</h4>
          <p class="sbb-hint">Diambil otomatis dari sesi. Ubah kehadiran atau skor di ruang kerja bila perlu, lalu perbarui berita acara.</p>
          <dl class="sbb-ringkas">
            <div><dt>Penyedia</dt><dd>{{ info.penyedia }}</dd></div>
            <div><dt>Kehadiran</dt><dd>{{ ringkasan.kehadiran || '—' }}</dd></div>
            <div><dt>Waktu mulai aktual</dt><dd>{{ ringkasan.waktu || '—' }}</dd></div>
            <div><dt>Skor</dt><dd>{{ ringkasan.skor ?? '—' }}</dd></div>
            <div style="grid-column: 1 / -1"><dt>Catatan penilaian</dt><dd>{{ ringkasan.catatan || '—' }}</dd></div>
          </dl>
        </section>

        <!-- Pembahasan -->
        <section class="sbb-card">
          <h4><i class="pi pi-align-left" aria-hidden="true"></i> Pembahasan</h4>
          <Textarea v-model="form.pembahasan" rows="4" auto-resize maxlength="5000" fluid :disabled="!bisaDibuat" placeholder="Ringkasan jalannya presentasi dan tanya-jawab" />
        </section>

        <!-- Kesimpulan -->
        <section class="sbb-card">
          <h4><i class="pi pi-check-square" aria-hidden="true"></i> Kesimpulan</h4>
          <Textarea v-model="form.kesimpulan" rows="3" auto-resize maxlength="5000" fluid :disabled="!bisaDibuat" placeholder="Kesimpulan atau keputusan (opsional)" />
        </section>

        <footer class="sbb-foot">
          <Button label="Tutup" severity="secondary" outlined size="small" @click="tutup" />
          <Button
            v-if="canSimpan"
            :label="ba.ada ? 'Perbarui Berita Acara' : 'Buat Berita Acara'"
            icon="pi pi-file-export"
            size="small"
            :loading="saving"
            :disabled="!bisaSimpan"
            @click="simpan"
          />
        </footer>
      </template>
    </div>
  </div>
</template>
