<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import RadioButton from 'primevue/radiobutton';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useProcReqView } from '@/composables/useProcReqView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ProcReqListView from './components/ProcReqListView.vue';
import { isPublishScheduled } from './components/procReqStatus.js';
import './procurement-request.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-request';

// Dispatcher API + toast + konfirmasi + formatter + pembuka tab form/detail
const { module } = useApi();
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openProcReqCreate, openProcReqEdit } = useProcReqEdit(MODULE_ID);
const { openProcReqView } = useProcReqView(MODULE_ID);

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
// ============================================================
/** Cari node modul di pohon boot berdasarkan module_id. */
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
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// STATE
// ============================================================
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Sedang menjalankan aksi. */
const saving = ref(false);
/** Dialog pembatalan + alasan + baris yang dibatalkan. */
const showCancel = ref(false);
const cancelAlasan = ref('');
const cancelRow = ref(null);
/** Dialog pengumuman: langsung atau terjadwal. */
const showPublish = ref(false);
/** Baris sasaran pengumuman. */
const publishRow = ref(null);
/** Mode: langsung | terjadwal. */
const publishMode = ref('langsung');
/** Waktu pengumuman (Date) bila mode terjadwal. */
const publishAt = ref(null);

// ============================================================
// AKSI
// ============================================================
/** Ajukan review setelah konfirmasi. */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan Review?',
    `Paket "${row.proc_req_judul}" akan dikirim ke Kepala Divisi Pengadaan untuk ditinjau dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'submit', { proc_req_id: row.proc_req_id });
    toast.success(res.message || 'Paket diajukan.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus ProcReq setelah konfirmasi. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus paket?', `"${row.proc_req_judul}" akan dihapus.`);
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'delete', { proc_req_id: row.proc_req_id });
    toast.success(res.message || 'Paket dihapus.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog pembatalan. */
function openCancel(row) {
  cancelRow.value = row;
  cancelAlasan.value = '';
  showCancel.value = true;
}

/** Buka dialog umumkan (langsung / terjadwal). */
function openPublish(row) {
  publishRow.value = row;
  publishMode.value = 'langsung';
  publishAt.value = isPublishScheduled(row) && row.tgl_publish ? new Date(row.tgl_publish) : null;
  showPublish.value = true;
}

/** Kirim pengumuman menurut mode yang dipilih. */
async function submitPublish() {
  const row = publishRow.value;
  if (!row) return;
  if (publishMode.value === 'terjadwal' && !publishAt.value) {
    toast.warning('Pilih tanggal dan waktu pengumuman.');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      proc_req_id: row.proc_req_id,
      mode: publishMode.value,
    };
    if (publishMode.value === 'terjadwal') {
      payload.tgl_publish = publishAt.value instanceof Date
        ? publishAt.value.toISOString()
        : publishAt.value;
    }
    const res = await module(MODULE_ID, 'proc_req', 'publish', payload);
    toast.success(res.message || (publishMode.value === 'langsung' ? 'Paket diumumkan.' : 'Pengumuman dijadwalkan.'));
    showPublish.value = false;
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Kirim pembatalan beserta alasan. */
async function submitCancel() {
  const row = cancelRow.value;
  if (!row) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'cancel', {
      proc_req_id: row.proc_req_id,
      alasan: cancelAlasan.value,
    });
    toast.success(res.message || 'Paket dibatalkan.');
    showCancel.value = false;
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat ulang daftar; buka detail di tab view bila diminta ("Simpan & Lanjutkan"). */
async function onProcReqSaved(ev) {
  const id = ev?.detail?.proc_req_id;
  await listRef.value?.reload?.();
  if (ev?.detail?.open_detail && id) {
    openProcReqView({
      proc_req_id: id,
      proc_req_judul: ev.detail.proc_req_judul,
      proc_req_nomor: ev.detail.proc_req_nomor,
    });
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => window.addEventListener('fw:proc-req-saved', onProcReqSaved));
onUnmounted(() => window.removeEventListener('fw:proc-req-saved', onProcReqSaved));
</script>

<template>
  <div class="module-procurement-request">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <ProcReqListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="() => openProcReqCreate()"
      @view="(row) => openProcReqView(row)"
      @edit="openProcReqEdit"
      @submit="handleSubmit"
      @publish="openPublish"
      @delete="handleDelete"
      @cancel="openCancel"
      @error="(msg) => (pageError = msg)"
    />

    <AppModalDialog
      v-model:visible="showPublish"
      variant="primary"
      icon="pi pi-megaphone"
      title="Umumkan paket"
      subtitle="Pilih pengumuman langsung atau jadwalkan waktu tayang"
      size="md"
    >
      <div class="pr-form pr-publish">
        <p class="pr-publish-judul">{{ publishRow?.proc_req_judul || '—' }}</p>
        <div class="pr-publish-modes">
          <label class="pr-publish-mode">
            <RadioButton v-model="publishMode" input-id="pr-pub-langsung" value="langsung" />
            <span>
              <strong>Langsung</strong>
              <small>Status menjadi Diumumkan sekarang; masuk katalog tender.</small>
            </span>
          </label>
          <label class="pr-publish-mode">
            <RadioButton v-model="publishMode" input-id="pr-pub-jadwal" value="terjadwal" />
            <span>
              <strong>Terjadwal</strong>
              <small>Tetap Disetujui sampai waktu yang dipilih; naik otomatis setelahnya.</small>
            </span>
          </label>
        </div>
        <div v-if="publishMode === 'terjadwal'" class="pr-publish-at">
          <label for="pr-tgl-publish">Tanggal &amp; waktu pengumuman <span class="pld-req">*</span></label>
          <DatePicker
            id="pr-tgl-publish"
            v-model="publishAt"
            show-time
            hour-format="24"
            date-format="dd MM yy"
            show-icon
            size="small"
            class="w-full"
            :min-date="new Date()"
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showPublish = false" />
        <Button
          :label="publishMode === 'langsung' ? 'Umumkan sekarang' : 'Simpan jadwal'"
          icon="pi pi-megaphone"
          :loading="saving"
          @click="submitPublish"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showCancel"
      variant="danger"
      icon="pi pi-ban"
      title="Batalkan paket"
      subtitle="Jumlah yang dialokasikan akan dikembalikan ke sumbernya"
      size="md"
    >
      <div class="pr-form">
        <label for="pr-alasan">Alasan pembatalan <span class="pld-req">*</span></label>
        <Textarea id="pr-alasan" v-model="cancelAlasan" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Kembali" severity="secondary" outlined @click="showCancel = false" />
        <Button label="Batalkan" severity="danger" :loading="saving" @click="submitCancel" />
      </template>
    </AppModalDialog>
  </div>
</template>
