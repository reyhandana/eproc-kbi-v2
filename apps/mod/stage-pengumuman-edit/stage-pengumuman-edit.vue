<script setup>
/**
 * Form ubah Pengumuman — dibuka sebagai modal/tab dari kertas kerja atau daftar stage-pengumuman.
 * Aksi: Simpan Draft, Terbitkan, Tarik (dengan alasan), kelola lampiran.
 */
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import PengumumanEditForm from './components/PengumumanEditForm.vue';
import './stage-pengumuman-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload openModule (modal atau tab): paket_id, paket_tahap_id opsional. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-pengumuman-edit';
// Dispatcher API (JSON + multipart), konfirmasi, toast, formatter, store modul.
const { module, moduleWithFiles } = useApi();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();
const toast = useToast();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Hasil pengumuman_get: { paket, tahap, detail }. */
const data = ref(null);
/** Sedang memuat. */
const loading = ref(false);
/** Aksi tulis sedang berjalan (simpan/terbit/tarik). */
const busy = ref(false);
/** Sedang unggah/hapus lampiran. */
const uploading = ref(false);
/** Pesan error halaman. */
const pageError = ref('');
/** Ref ke form anak (toPayload). */
const formRef = ref(null);
/** Dialog alasan tarik terbuka. */
const tarikOpen = ref(false);
/** Alasan penarikan pengumuman. */
const tarikAlasan = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** True bila modul dibuka lewat shell modal framework. */
const isModal = computed(
  () => modulesStore.modal?.visible === true && modulesStore.modal?.module_id === MODULE_ID,
);

/** Gabungkan prop + payload modal/tab store. */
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

/** PK paket. */
const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim() || null);
/** Header paket. */
const paket = computed(() => data.value?.paket ?? null);
/** Tender selalu publikasi. Metode lain mengikuti saklar paket. */
const pakaiPublikasi = computed(() => String(paket.value?.metode_kode || '') === 'tender' || paket.value?.pakai_publikasi === true);
/** Baris tahap. */
const tahap = computed(() => data.value?.tahap ?? null);
/** Detail pengumuman dari layanan bersama (pengumuman, kelengkapan, lampiran, bisa). */
const detail = computed(() => data.value?.detail ?? null);
/** Pengumuman tersimpan (null bila belum dibuat). */
const pengumuman = computed(() => detail.value?.pengumuman ?? null);
/** Hak aksi dari server. */
const bisa = computed(() => detail.value?.bisa ?? { ubah: false, terbitkan: false, tarik: false });
/** Daftar lampiran pengumuman. */
const lampiran = computed(() => (Array.isArray(detail.value?.lampiran) ? detail.value.lampiran : []));
/** Kelengkapan: wajib / peringatan / persen. */
const kelengkapan = computed(() => detail.value?.kelengkapan ?? { wajib: [], peringatan: [], persen: 0 });
/** Status pengumuman (draf bila belum dibuat). */
const status = computed(() => String(pengumuman.value?.status || 'draf'));
/** Tahap sedang berjalan → baru boleh menulis. */
const tahapBerjalan = computed(() => tahap.value?.status === 'ongoing');
/** Form dikunci bila tidak boleh diubah. */
const readonly = computed(() => !bisa.value.ubah);
/** Dialog dari tombol Atur periode: hanya dua tanggal. */
const hanyaPeriode = computed(() => String(resolvePayload().mode ?? '') === 'periode');
/** Tahap sudah ditutup atau dilewati. */
const tahapSelesai = computed(() => tahap.value?.status === 'closed' || tahap.value?.status === 'skipped');
/** Lampiran aktif hanya setelah pengumuman pernah disimpan. */
const canLampiran = computed(() => !!pengumuman.value?.paket_pengumuman_id && bisa.value.ubah);

/** Label + warna pil status. */
const STATUS_LABEL = { draf: 'Draf', diterbitkan: 'Sedang tayang', ditarik: 'Ditarik' };

// ============================================================
// HANDLERS
// ============================================================
/** Muat konteks form. */
async function loadData() {
  await nextTick();
  const p = resolvePayload();
  const id = String(p.paket_id ?? '').trim();
  if (!id) {
    data.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'pengumuman', 'get', {
      paket_id: id,
      paket_tahap_id: p.paket_tahap_id || undefined,
    });
    data.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

/** Beri tahu daftar / kertas kerja agar memuat ulang. */
function notifySaved() {
  window.dispatchEvent(
    new CustomEvent('fw:pengumuman-saved', {
      detail: { paket_id: paketId.value, paket_tahap_id: tahap.value?.paket_tahap_id },
    }),
  );
}

/** Tutup modal atau tab. */
function closeForm() {
  notifySaved();
  if (isModal.value) {
    modulesStore.closeModal();
    return;
  }
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Simpan isian ke server; kembalikan true bila sukses. */
async function persist(silent = false) {
  const payload = formRef.value?.toPayload?.();
  if (!payload?.paket_tahap_id) {
    toast.warning('Tahap pengumuman tidak ditemukan.');
    return false;
  }
  const res = await module(MODULE_ID, 'pengumuman', 'save', payload);
  if (!silent) toast.success(res?.message || 'Pengumuman disimpan.');
  return true;
}

/** Simpan periode lalu tutup dialog. */
async function onSavePeriode() {
  busy.value = true;
  pageError.value = '';
  try {
    if (await persist(true)) {
      toast.success('Periode pendaftaran disimpan.');
      closeForm();
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Simpan Draft: tetap di form, data dimuat ulang. */
async function onSaveDraft() {
  busy.value = true;
  pageError.value = '';
  try {
    if (await persist()) {
      notifySaved();
      await loadData();
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Terbitkan: simpan isian terakhir lalu terbitkan setelah konfirmasi. */
async function onTerbit() {
  const ok = await confirm(
    'Terbitkan pengumuman?',
    'Pengumuman akan tayang dan dapat dilihat penyedia. Untuk mengubahnya Anda harus menariknya dulu.',
    'Terbitkan',
  );
  if (!ok) return;
  busy.value = true;
  pageError.value = '';
  try {
    if (!(await persist(true))) return;
    const res = await module(MODULE_ID, 'pengumuman', 'terbit', { paket_tahap_id: tahap.value.paket_tahap_id });
    toast.success(res?.message || 'Pengumuman diterbitkan.');
    notifySaved();
    await loadData();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Buka dialog alasan tarik. */
function openTarik() {
  tarikAlasan.value = '';
  tarikOpen.value = true;
}

/** Tarik pengumuman dengan alasan wajib. */
async function onTarikConfirm() {
  if (!tarikAlasan.value.trim()) {
    toast.warning('Alasan penarikan wajib diisi.');
    return;
  }
  busy.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'pengumuman', 'tarik', {
      paket_tahap_id: tahap.value.paket_tahap_id,
      alasan: tarikAlasan.value.trim(),
    });
    toast.success(res?.message || 'Pengumuman ditarik.');
    tarikOpen.value = false;
    notifySaved();
    await loadData();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Unggah lampiran (butuh pengumuman sudah tersimpan). */
async function onLampiranSelect(file) {
  if (!file || !canLampiran.value) return;
  uploading.value = true;
  pageError.value = '';
  try {
    await moduleWithFiles(
      MODULE_ID,
      'pengumuman',
      'lampiran_upload',
      { paket_tahap_id: tahap.value.paket_tahap_id, nama: file.name },
      { file },
    );
    toast.success('Lampiran ditambahkan.');
    await loadData();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Hapus lampiran. */
async function onLampiranDelete(row) {
  if (!row?.paket_dokumen_id) return;
  uploading.value = true;
  try {
    await module(MODULE_ID, 'pengumuman', 'lampiran_delete', {
      paket_tahap_id: tahap.value.paket_tahap_id,
      paket_dokumen_id: row.paket_dokumen_id,
    });
    toast.success('Lampiran dihapus.');
    await loadData();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    uploading.value = false;
  }
}

onMounted(loadData);
watch(paketId, () => loadData());
</script>

<template>
  <div class="module-stage-pengumuman-edit" :class="{ 'module-stage-pengumuman-edit--modal': isModal, 'module-stage-pengumuman-edit--periode': hanyaPeriode }">
    <div class="spe-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="spe-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !paketId" class="spe-notfound">
        <i class="pi pi-megaphone" aria-hidden="true"></i>
        <p>Belum ada paket yang dipilih. Buka dari kertas kerja atau daftar Pengumuman.</p>
      </div>

      <template v-else-if="data && paket && tahap">
        <p v-if="!hanyaPeriode" class="spe-modal-sub">
          {{ paket.paket_kode || '—' }}
          <span aria-hidden="true"> · </span>
          {{ paket.paket_judul || '—' }}
          <template v-if="paket.metode_nama"><span aria-hidden="true"> · </span>{{ paket.metode_nama }}</template>
        </p>

        <!-- Status + kelengkapan -->
        <div v-if="!hanyaPeriode" class="spe-status">
          <span class="spe-status-pill" :class="`spe-status-pill--${status}`">{{ STATUS_LABEL[status] || status }}</span>
          <span v-if="pengumuman?.revisi" class="pp-pg-muted">Revisi ke-{{ pengumuman.revisi }}</span>
          <span v-if="pengumuman?.diterbitkan_pada && status === 'diterbitkan'" class="pp-pg-muted">
            Tayang sejak {{ formatDate(pengumuman.diterbitkan_pada, 'DM3Y') }}
          </span>
          <div class="spe-progress" role="progressbar" :aria-valuenow="kelengkapan.persen" aria-valuemin="0" aria-valuemax="100">
            <div class="spe-progress-bar" :style="{ width: `${kelengkapan.persen}%` }"></div>
          </div>
          <span class="pp-pg-muted">Kelengkapan {{ kelengkapan.persen }}%</span>
        </div>

        <Message v-if="tahapSelesai" severity="warn" :closable="false">
          Tahap Pengumuman sudah selesai. Periode pendaftaran tidak dapat diubah.
        </Message>
        <Message v-else-if="!tahapBerjalan" severity="warn" :closable="false">
          Buka tahap Pengumuman lebih dulu agar isian dapat disimpan.
        </Message>
        <Message v-else-if="!hanyaPeriode && status === 'diterbitkan'" severity="info" :closable="false">
          Pengumuman sedang tayang dan terkunci. Tarik pengumuman bila perlu mengubah isinya.
        </Message>
        <Message v-else-if="hanyaPeriode && status === 'diterbitkan'" severity="info" :closable="false">
          Pengumuman sedang tayang. Tarik pengumuman bila periode pendaftaran perlu diubah.
        </Message>
        <Message v-else-if="!hanyaPeriode && status === 'ditarik' && pengumuman?.ditarik_alasan" severity="warn" :closable="false">
          Ditarik: {{ pengumuman.ditarik_alasan }}
        </Message>

        <div class="spe-body">
          <PengumumanEditForm
            ref="formRef"
            :tahap="tahap"
            :paket="paket"
            :pengumuman="pengumuman"
            :isian-awal="detail?.isian_awal ?? null"
            :readonly="readonly"
            :hanya-periode="hanyaPeriode"
          />

          <!-- Lampiran -->
          <section v-if="!hanyaPeriode" class="pp-pg-card spe-lampiran" aria-label="Lampiran pengumuman">
            <header class="pp-pg-card-head">
              <h3><i class="pi pi-paperclip" aria-hidden="true"></i>Lampiran Pengumuman</h3>
              <span class="pp-pg-muted">Dapat dilihat penyedia</span>
            </header>
            <Message v-if="!pengumuman" severity="info" :closable="false">
              Simpan draft dulu agar dapat mengunggah lampiran.
            </Message>
            <template v-else>
              <AppFileDropzone
                v-if="canLampiran"
                :url="''"
                :file-name="''"
                :size="0"
                :uploading="uploading"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                hint="PDF, Office, atau gambar · Maks. 10 MB"
                @select="onLampiranSelect"
                @invalid="(m) => toast.warning(m)"
              />
              <ul v-if="lampiran.length" class="spe-lampiran-list">
                <li v-for="l in lampiran" :key="l.paket_dokumen_id">
                  <a v-if="l.paket_dokumen_url" :href="l.paket_dokumen_url" target="_blank" rel="noopener">{{ l.paket_dokumen_nama }}</a>
                  <span v-else>{{ l.paket_dokumen_nama }}</span>
                  <Button
                    v-if="canLampiran"
                    icon="pi pi-trash"
                    severity="danger"
                    text
                    rounded
                    size="small"
                    aria-label="Hapus lampiran"
                    :disabled="uploading"
                    @click="onLampiranDelete(l)"
                  />
                </li>
              </ul>
              <p v-else class="spe-lampiran-empty">Belum ada lampiran.</p>
            </template>
          </section>

          <!-- Hal yang masih kurang -->
          <section v-if="!hanyaPeriode && (kelengkapan.wajib.length || kelengkapan.peringatan.length)" class="pp-pg-card pp-pg-card--soft" aria-label="Kelengkapan">
            <header class="pp-pg-card-head">
              <h3><i class="pi pi-list-check" aria-hidden="true"></i>Perlu dilengkapi</h3>
            </header>
            <ul class="spe-kurang">
              <li v-for="w in kelengkapan.wajib" :key="w" class="spe-kurang--wajib"><i class="pi pi-times-circle" aria-hidden="true"></i>{{ w }}</li>
              <li v-for="w in kelengkapan.peringatan" :key="w"><i class="pi pi-info-circle" aria-hidden="true"></i>{{ w }}</li>
            </ul>
          </section>
        </div>

        <footer class="spe-foot">
          <Button :label="hanyaPeriode ? 'Batal' : 'Tutup'" severity="secondary" outlined size="small" @click="closeForm" />
          <Button
            v-if="hanyaPeriode && tahapBerjalan && bisa.ubah"
            label="Simpan"
            icon="pi pi-check"
            size="small"
            :loading="busy"
            @click="onSavePeriode"
          />
          <Button
            v-if="!hanyaPeriode && pakaiPublikasi && tahapBerjalan && bisa.tarik"
            label="Tarik Pengumuman"
            icon="pi pi-undo"
            severity="danger"
            outlined
            size="small"
            :disabled="busy"
            @click="openTarik"
          />
          <Button
            v-if="!hanyaPeriode && tahapBerjalan && bisa.ubah"
            label="Simpan Draft"
            icon="pi pi-save"
            severity="secondary"
            size="small"
            :loading="busy"
            @click="onSaveDraft"
          />
          <Button
            v-if="!hanyaPeriode && pakaiPublikasi && tahapBerjalan && bisa.ubah"
            :label="status === 'ditarik' ? 'Terbitkan Ulang' : 'Terbitkan'"
            icon="pi pi-send"
            size="small"
            :loading="busy"
            @click="onTerbit"
          />
        </footer>
      </template>
    </div>

    <!-- Alasan penarikan -->
    <AppModalDialog
      v-model:visible="tarikOpen"
      variant="danger"
      icon="pi pi-undo"
      title="Tarik pengumuman"
      subtitle="Pengumuman tidak lagi tayang dan dapat diubah lalu diterbitkan ulang"
      size="md"
    >
      <label class="pp-pg-field pp-pg-field--full">
        <span>Alasan penarikan <em>*</em></span>
        <Textarea v-model="tarikAlasan" rows="4" class="w-full" auto-resize maxlength="4000" />
      </label>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" :disabled="busy" @click="tarikOpen = false" />
        <Button label="Tarik" icon="pi pi-undo" severity="danger" size="small" :loading="busy" @click="onTarikConfirm" />
      </template>
    </AppModalDialog>
  </div>
</template>
