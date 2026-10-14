<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './masa-sanggah-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import SanggahDialog from './SanggahDialog.vue';
import SanggahDokumenDialog from './SanggahDokumenDialog.vue';
import SanggahFormDialog from './SanggahFormDialog.vue';
import { STATUS_LABEL, STATUS_TONE, bisaCatat } from './sanggahStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap masa sanggah yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Buka dialog catat/ajukan otomatis setelah data termuat (aksi cepat dari daftar). */
  autoOpenCatat: { type: Boolean, default: false },
});
const emit = defineEmits(['back', 'changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini + toast + konfirmasi + formatter
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil masa_sanggah.get (bentuk berbeda untuk panitia dan penyedia). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan + galat di dialog penyedia. */
const saving = ref(false);
const dlgError = ref('');
/** Dialog panitia: terbuka + sanggah yang ditinjau ('' = catat baru). */
const staf = reactive({ visible: false, sanggahId: '' });
/** Dialog penyedia: ajukan + dokumen (dengan sanggah sasaran). */
const vendor = reactive({ ajukan: false, dokumen: false, sanggahId: '' });
/** Dialog otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status). */
const paket = computed(() => data.value?.paket ?? null);
/** Pemanggil penyedia (own-data). */
const isPenyedia = computed(() => data.value?.peran === 'penyedia');
/** Daftar sanggah. */
const sanggah = computed(() => data.value?.sanggah ?? []);
/** Hitungan per status (panitia). */
const counts = computed(() => data.value?.status_counts ?? {});
/** Masa sanggah sedang berjalan (pencatatan/pengajuan baru diizinkan). */
const masaBerjalan = computed(() => bisaCatat(data.value?.tahap_status));
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => ['published', 'berjalan', 'evaluasi'].includes(String(paket.value?.paket_status ?? '')));
/** Panitia boleh mencatat sanggah baru. */
const bisaCatatBaru = computed(() => !isPenyedia.value && paketAktif.value && masaBerjalan.value && can('masa_sanggah_catat'));

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Alasan diringkas satu baris. */
function ringkas(t) {
  const s = String(t ?? '').trim();
  return s.length > 70 ? `${s.slice(0, 70)}…` : s || '—';
}

/** Panggil aksi modul ini (option `masa_sanggah`). */
function call(action, payload = {}) {
  return module(props.moduleId, 'masa_sanggah', action, { ...payload, paket_tahap_id: props.paketTahapId });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail masa sanggah. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await call('get'));
    if (props.autoOpenCatat && !opened.value) {
      opened.value = true;
      if (isPenyedia.value && data.value?.bisa_ajukan) bukaAjukan();
      else if (bisaCatatBaru.value) catat();
    }
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Setelah perubahan: muat ulang dan kabari induk. */
async function onChanged() {
  await load();
  emit('changed');
}

/** Panitia: buka dialog catat baru. */
function catat() {
  Object.assign(staf, { visible: true, sanggahId: '' });
}

/** Panitia: buka dialog tinjau satu sanggah. */
function tinjau(row) {
  Object.assign(staf, { visible: true, sanggahId: row.sanggah_id });
}

/** Panitia: setelah sanggah dicatat, lanjut ke tinjauan agar dokumen bisa ditambahkan. */
async function onCreated(id) {
  await onChanged();
  Object.assign(staf, { visible: true, sanggahId: id });
}

/** Penyedia: buka dialog ajukan. */
function bukaAjukan() {
  dlgError.value = '';
  vendor.ajukan = true;
}

/** Penyedia: jalankan aksi tulis; galat tampil di dialog bila `closeKey`, selain itu toast. */
async function run(fn, closeKey) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await fn();
    toast.success(res?.message || 'Tersimpan');
    if (closeKey) vendor[closeKey] = false;
    await onChanged();
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (closeKey) dlgError.value = msg;
    else toast.error(msg);
  } finally {
    saving.value = false;
  }
}

/** Penyedia: ajukan sanggah baru. */
async function ajukan(values) {
  await run(() => call('ajukan', values), 'ajukan');
}

/** Penyedia: buka dialog dokumen untuk satu sanggah. */
function bukaDokumen(s) {
  dlgError.value = '';
  Object.assign(vendor, { dokumen: true, sanggahId: s.id });
}

/** Penyedia: unggah dokumen sanggah. */
async function unggah({ file, ...rest }) {
  await run(() => moduleWithFiles(props.moduleId, 'masa_sanggah', 'dokumen_upload', { paket_tahap_id: props.paketTahapId, sanggah_id: vendor.sanggahId, ...rest }, { file }), 'dokumen');
}

/** Penyedia: hapus dokumen setelah konfirmasi. */
async function hapus(d) {
  const ok = await confirm('Hapus dokumen?', d.nama || 'Dokumen sanggah', 'Ya, hapus');
  if (!ok) return;
  await run(() => call('dokumen_delete', { sanggah_dokumen_id: d.sanggah_dokumen_id }), null);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Masa Sanggah</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-megaphone" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Masa Sanggah</p>
          <RefStatusTag :status="data.tahap_status" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
        </div>
      </div>
    </section>

    <section class="pl-d-card">
      <div class="aw">
        <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
        <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

        <!-- ── Penyedia: sanggah saya ── -->
        <template v-else-if="data && isPenyedia">
          <Message v-if="!masaBerjalan" severity="info" :closable="false">Masa sanggah sedang tidak berjalan. Sanggah hanya dapat diajukan selama masa sanggah dibuka panitia.</Message>
          <Message v-else-if="!data.adalah_peserta" severity="info" :closable="false">Sanggah hanya dapat diajukan oleh penyedia peserta pengadaan ini.</Message>

          <div class="pd-panel-head">
            <p class="pd-sub" style="margin: 0">{{ sanggah.length }} sanggah Anda pada paket ini</p>
            <Button v-if="data.bisa_ajukan && can('masa_sanggah_ajukan')" label="Ajukan Sanggah" icon="pi pi-plus" size="small" @click="bukaAjukan" />
          </div>
          <p v-if="!sanggah.length" class="pd-empty">Anda belum mengajukan sanggah.</p>
          <section v-for="s in sanggah" :key="s.id" class="pl-d-card">
            <h2 class="pl-d-card-title">
              <i class="pi pi-megaphone" aria-hidden="true"></i>Sanggah
              <span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[s.status] || 'inactive'}`">{{ STATUS_LABEL[s.status] || s.status }}</span>
            </h2>
            <p class="pd-empty">Diajukan {{ formatDate(s.diajukan_pada, 'HARI_DMY_JAM') }}</p>
            <p style="white-space: pre-wrap; font-size: 0.85rem">{{ s.alasan }}</p>
            <Message v-if="s.keputusan" severity="info" :closable="false">Keputusan panitia: {{ s.keputusan }}</Message>
            <p class="pd-sub">Dokumen ({{ s.dokumen.length }})</p>
            <p v-if="!s.dokumen.length" class="pd-empty">Belum ada dokumen.</p>
            <table v-else class="pd-table">
              <thead><tr><th>Jenis</th><th>Nama</th><th>Nomor</th><th></th></tr></thead>
              <tbody>
                <tr v-for="d in s.dokumen" :key="d.sanggah_dokumen_id">
                  <td>{{ d.jenis }}</td>
                  <td><a :href="d.url" target="_blank" rel="noopener">{{ d.nama || 'Lihat berkas' }}</a></td>
                  <td>{{ d.nomor || '—' }}</td>
                  <td class="aw-row-actions"><Button v-if="s.bisa_diubah" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen ${d.nama || ''}`" @click="hapus(d)" /></td>
                </tr>
              </tbody>
            </table>
            <div class="pd-panel-head"><span></span><Button v-if="s.bisa_diubah && can('masa_sanggah_dokumen_upload')" label="Tambah Dokumen" icon="pi pi-upload" size="small" @click="bukaDokumen(s)" /></div>
          </section>
        </template>

        <!-- ── Panitia: seluruh sanggah ── -->
        <template v-else-if="data">
          <div class="pd-panel-head">
            <p class="pd-sub" style="margin: 0">
              Sanggah
              <span class="drc-status-tag" :class="masaBerjalan ? 'drc-status-tag--active' : 'drc-status-tag--inactive'">{{ masaBerjalan ? 'Masa sanggah berjalan' : 'Masa sanggah tidak berjalan' }}</span>
            </p>
            <Button v-if="bisaCatatBaru" label="Catat Sanggah" icon="pi pi-plus" size="small" @click="catat" />
          </div>
          <p class="pd-empty">
            {{ sanggah.length }} sanggah · diajukan {{ counts.diajukan ?? 0 }} · ditinjau {{ counts.diproses ?? 0 }} · diterima {{ counts.diterima ?? 0 }} · ditolak {{ counts.ditolak ?? 0 }}
          </p>
          <Message v-if="!masaBerjalan && can('masa_sanggah_catat')" severity="info" :closable="false">Sanggah baru hanya dapat dicatat selama masa sanggah berjalan (buka tahap Masa Sanggah di Detail Paket terlebih dahulu).</Message>

          <p v-if="!sanggah.length" class="pd-empty">Belum ada sanggah.</p>
          <div v-else class="pl-table-scroll">
            <table class="pd-table">
              <thead><tr><th>Penyedia</th><th>NIB</th><th>Alasan</th><th>Dokumen</th><th>Tanggal</th><th>Status</th><th></th></tr></thead>
              <tbody>
                <tr v-for="s in sanggah" :key="s.sanggah_id">
                  <td>{{ s.vendor_nama }}</td>
                  <td>{{ s.vendor_nib || '—' }}</td>
                  <td>{{ ringkas(s.sanggah_alasan) }}<div v-if="s.sanggah_tindak_lanjut" class="pd-empty">Keputusan: {{ ringkas(s.sanggah_tindak_lanjut) }}</div></td>
                  <td>{{ s.jumlah_dokumen }}</td>
                  <td>{{ formatDate(s.created_at, 'DMY') }}</td>
                  <td><span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[s.sanggah_status] || 'inactive'}`">{{ STATUS_LABEL[s.sanggah_status] || s.sanggah_status }}</span></td>
                  <td class="aw-row-actions"><Button v-if="can('masa_sanggah_detail')" label="Tinjau" icon="pi pi-search" size="small" outlined @click="tinjau(s)" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ── Dialog ── -->
        <SanggahDialog v-model:visible="staf.visible" :module-id="moduleId" :paket-tahap-id="paketTahapId" :sanggah-id="staf.sanggahId" :peserta="data?.peserta || []" @created="onCreated" @changed="onChanged" />
        <SanggahFormDialog v-model:visible="vendor.ajukan" :saving="saving" :error="dlgError" @save="ajukan" />
        <SanggahDokumenDialog v-model:visible="vendor.dokumen" :saving="saving" :error="dlgError" @save="unggah" />
      </div>
    </section>
  </div>
</template>
