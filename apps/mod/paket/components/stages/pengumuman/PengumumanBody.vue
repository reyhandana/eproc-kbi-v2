<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useStageApi } from '../stageApi.js';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import LampiranDialog from './LampiranDialog.vue';
import PengumumanFormDialog from './PengumumanFormDialog.vue';
import TarikDialog from './TarikDialog.vue';
import { STATUS_LABEL, STATUS_TONE } from './pengumumanStatus.js';
import '../stage-dialog.css';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap pengumuman. */
  paketTahapId: { type: String, required: true },
  /** Paket sudah diumumkan dan belum selesai/dibatalkan. */
  paketAktif: { type: Boolean, default: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const stageApi = useStageApi('pengumuman', () => props.paketTahapId);
const { can } = stageApi;
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil view get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan / memproses. */
const saving = ref(false);
/** Dialog terbuka + galat di dalam dialog. */
const dlg = ref({ form: false, lampiran: false, tarik: false });
const dlgError = ref('');
/** Tab dalam: detail | pratinjau. */
const tab = ref('detail');

// ============================================================
// COMPUTED
// ============================================================
/** Pengumuman tersimpan (null = belum dibuat). */
const p = computed(() => data.value?.pengumuman ?? null);
/** Status pengumuman (draf bila belum ada). */
const status = computed(() => p.value?.status ?? 'draf');
/** Hak aksi dari server (tahap berjalan + status) digabung hak UI. */
const bisaUbah = computed(() => props.paketAktif && data.value?.bisa?.ubah === true && can('pengumuman_simpan'));
const bisaTerbit = computed(() => props.paketAktif && data.value?.bisa?.terbitkan === true && can('pengumuman_terbitkan'));
const bisaTarik = computed(() => props.paketAktif && data.value?.bisa?.tarik === true && can('pengumuman_tarik'));
/** Kelengkapan: wajib (memblokir) + peringatan. */
const kel = computed(() => data.value?.kelengkapan ?? { wajib: [], peringatan: [], persen: 0 });

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Teks kosong → strip. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}

/** Tanggal + jam singkat atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat tampilan pengumuman. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await stageApi.call('get', { paket_tahap_id: props.paketTahapId }));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Jalankan aksi tulis; galat tampil di dialog bila `closeKey`, selain itu lewat toast. */
async function run(action, payload, closeKey, upload = null) {
  saving.value = true;
  dlgError.value = '';
  try {
    const body = { paket_tahap_id: props.paketTahapId, ...payload };
    const res = upload ? await stageApi.upload(action, body, upload) : await stageApi.call(action, body);
    toast.success(res?.message || 'Tersimpan');
    if (closeKey) dlg.value[closeKey] = false;
    await load();
    emit('changed');
    return true;
  } catch (e) {
    const msg = formatUserFacingError(e);
    if (closeKey) dlgError.value = msg;
    else toast.error(msg);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Buka dialog isi pengumuman. */
function bukaForm() {
  dlgError.value = '';
  dlg.value.form = true;
}

/** Simpan isi pengumuman. */
async function simpan(values) {
  await run('simpan', values, 'form');
}

/** Terbitkan pengumuman setelah konfirmasi. */
async function terbitkan() {
  const ok = await confirm('Terbitkan pengumuman?', 'Pengumuman akan berlaku dan tidak dapat diubah kecuali ditarik terlebih dahulu.', 'Ya, terbitkan');
  if (!ok) return;
  await run('terbitkan', {}, null);
}

/** Buka dialog tarik. */
function bukaTarik() {
  dlgError.value = '';
  dlg.value.tarik = true;
}

/** Tarik pengumuman dengan alasan. */
async function tarik(alasan) {
  await run('tarik', { alasan }, 'tarik');
}

/** Buka dialog lampiran. */
function bukaLampiran() {
  dlgError.value = '';
  dlg.value.lampiran = true;
}

/** Unggah lampiran. */
async function unggah({ file, nama }) {
  await run('lampiran_upload', { nama }, 'lampiran', { file });
}

/** Hapus lampiran setelah konfirmasi. */
async function hapusLampiran(l) {
  const ok = await confirm('Hapus lampiran?', l.paket_dokumen_nama || 'Lampiran pengumuman', 'Ya, hapus');
  if (!ok) return;
  await run('lampiran_delete', { paket_dokumen_id: l.paket_dokumen_id }, null);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
defineExpose({ reload: load });
</script>

<template>
  <div class="aw">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <!-- ── Kartu ringkas ── -->
      <section class="pl-kpis" aria-label="Ringkasan pengumuman">
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-megaphone" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Status</span><strong class="pl-kpi-value">{{ p ? STATUS_LABEL[status] || status : 'Belum dibuat' }}</strong></div></article>
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-square" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Kelengkapan</span><strong class="pl-kpi-value">{{ kel.persen }}%</strong></div></article>
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-list" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Persyaratan</span><strong class="pl-kpi-value">{{ data.persyaratan.length }}</strong></div></article>
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-paperclip" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Lampiran</span><strong class="pl-kpi-value">{{ data.lampiran.length }}</strong></div></article>
      </section>

      <Message v-if="!can('pengumuman_simpan')" severity="info" :closable="false">Anda dapat melihat pengumuman. Mengubah dan menerbitkan hanya untuk tim pengadaan.</Message>
      <Message v-else-if="!paketAktif" severity="info" :closable="false">Pengumuman dapat diubah setelah paket diumumkan.</Message>
      <Message v-else-if="data.tahap_status !== 'ongoing'" severity="info" :closable="false">Buka tahap Pengumuman terlebih dahulu untuk membuat atau mengubah pengumuman.</Message>
      <Message v-if="status === 'ditarik'" severity="warn" :closable="false">Pengumuman ditarik{{ p.ditarik_alasan ? `: ${p.ditarik_alasan}` : '.' }} Perbaiki lalu terbitkan kembali.</Message>
      <Message v-if="status !== 'diterbitkan' && p && kel.wajib.length" severity="warn" :closable="false">Belum dapat diterbitkan: {{ kel.wajib.join(' ') }}</Message>

      <!-- ── Belum ada pengumuman ── -->
      <div v-if="!p" class="aw-empty">
        <i class="pi pi-megaphone" aria-hidden="true"></i>
        <strong>Pengumuman belum dibuat</strong>
        <p class="pd-empty">Buat pengumuman resmi berisi uraian, periode, dan kontak. Isian awal diambil dari data paket.</p>
        <Button v-if="bisaUbah" label="Buat Pengumuman" icon="pi pi-plus" size="small" @click="bukaForm" />
      </div>

      <template v-else>
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">
            {{ p.nomor }}
            <span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[status] || 'inactive'}`">{{ STATUS_LABEL[status] || status }}</span>
            <small v-if="Number(p.revisi) > 0"> · revisi {{ p.revisi }}</small>
          </p>
          <div class="aw-row-actions">
            <Button v-if="bisaUbah" label="Ubah" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="bukaForm" />
            <Button v-if="bisaTerbit" label="Terbitkan" icon="pi pi-send" size="small" :loading="saving" @click="terbitkan" />
            <Button v-if="bisaTarik" label="Tarik" icon="pi pi-undo" severity="danger" outlined size="small" @click="bukaTarik" />
          </div>
        </div>

        <div class="aw-tabs" role="tablist" aria-label="Tampilan pengumuman">
          <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'detail' }" :aria-selected="tab === 'detail'" @click="tab = 'detail'">Detail</button>
          <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'pratinjau' }" :aria-selected="tab === 'pratinjau'" @click="tab = 'pratinjau'">Tampilan untuk penyedia</button>
        </div>

        <!-- ── Detail ── -->
        <template v-if="tab === 'detail'">
          <dl class="pl-d-dl">
            <dt>Judul</dt><dd><strong>{{ dash(p.judul) }}</strong></dd>
            <dt>Uraian</dt><dd>{{ dash(p.uraian) }}</dd>
            <dt>Mulai diumumkan</dt><dd>{{ tglJam(p.mulai) }}</dd>
            <dt>Batas akhir</dt><dd>{{ tglJam(p.batas_akhir) }}</dd>
            <dt>Kontak</dt><dd>{{ dash([p.kontak_nama, p.kontak_telp, p.kontak_email].filter(Boolean).join(' · ')) }}</dd>
            <dt v-if="p.diterbitkan_pada">Diterbitkan</dt><dd v-if="p.diterbitkan_pada">{{ tglJam(p.diterbitkan_pada) }}</dd>
          </dl>
          <Message v-for="w in kel.peringatan" :key="w" severity="info" :closable="false">{{ w }}</Message>

          <p class="pd-sub">Persyaratan ({{ data.persyaratan.length }})</p>
          <p v-if="!data.persyaratan.length" class="pd-empty">Belum ada persyaratan yang dipilih. Persyaratan diatur pada form paket.</p>
          <ul v-else class="pd-list">
            <li v-for="(r, i) in data.persyaratan" :key="i">{{ r.nama }}<small v-if="r.wajib"> (wajib)</small></li>
          </ul>

          <p class="pd-sub">Dokumen paket ({{ data.dokumen.length }})</p>
          <p v-if="!data.dokumen.length" class="pd-empty">Tidak ada dokumen paket yang dapat dilihat penyedia. Dokumen diatur pada form paket.</p>
          <ul v-else class="pd-list">
            <li v-for="d in data.dokumen" :key="d.paket_dokumen_id"><a v-if="d.paket_dokumen_url" :href="d.paket_dokumen_url" target="_blank" rel="noopener">{{ d.paket_dokumen_label || d.paket_dokumen_nama || d.paket_dokumen_jenis }}</a><template v-else>{{ d.paket_dokumen_label || d.paket_dokumen_nama || d.paket_dokumen_jenis }}</template></li>
          </ul>

          <div class="pd-panel-head">
            <p class="pd-sub" style="margin: 0">Lampiran pengumuman ({{ data.lampiran.length }})</p>
            <Button v-if="bisaUbah" label="Tambah Lampiran" icon="pi pi-upload" size="small" @click="bukaLampiran" />
          </div>
          <p v-if="!data.lampiran.length" class="pd-empty">Belum ada lampiran.</p>
          <table v-else class="pd-table">
            <thead><tr><th>Nama</th><th>Diunggah</th><th></th></tr></thead>
            <tbody>
              <tr v-for="l in data.lampiran" :key="l.paket_dokumen_id">
                <td><a v-if="l.paket_dokumen_url" :href="l.paket_dokumen_url" target="_blank" rel="noopener">{{ dash(l.paket_dokumen_nama) }}</a><template v-else>{{ dash(l.paket_dokumen_nama) }}</template></td>
                <td>{{ l.created_at ? formatDate(l.created_at, 'DMY') : '—' }}</td>
                <td class="aw-row-actions"><Button v-if="bisaUbah" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus lampiran ${l.paket_dokumen_nama || ''}`" @click="hapusLampiran(l)" /></td>
              </tr>
            </tbody>
          </table>
        </template>

        <!-- ── Pratinjau untuk penyedia ── -->
        <template v-else>
          <Message severity="info" :closable="false">Beginilah isi pengumuman bagi calon penyedia. HPS dan dokumen rahasia tidak ditampilkan.</Message>
          <article class="pl-d-card">
            <h3 class="pd-sub" style="margin-top: 0">{{ dash(data.pratinjau?.judul) }}</h3>
            <p class="pd-empty">Periode: {{ tglJam(data.pratinjau?.mulai) }} – {{ tglJam(data.pratinjau?.batas_akhir) }}</p>
            <p>{{ dash(data.pratinjau?.uraian) }}</p>
            <p class="pd-sub">Persyaratan</p>
            <p v-if="!data.pratinjau?.persyaratan?.length" class="pd-empty">Tidak ada persyaratan.</p>
            <ul v-else class="pd-list"><li v-for="(r, i) in data.pratinjau.persyaratan" :key="i">{{ r.nama }}<small v-if="r.wajib"> (wajib)</small></li></ul>
            <p class="pd-sub">Dokumen</p>
            <p v-if="!data.pratinjau?.dokumen?.length" class="pd-empty">Tidak ada dokumen.</p>
            <ul v-else class="pd-list"><li v-for="(d, i) in data.pratinjau.dokumen" :key="i">{{ dash(d.nama) }}</li></ul>
            <p class="pd-sub">Kontak</p>
            <p>{{ dash([data.pratinjau?.kontak_nama, data.pratinjau?.kontak_telp, data.pratinjau?.kontak_email].filter(Boolean).join(' · ')) }}</p>
          </article>
        </template>
      </template>
    </template>

    <PengumumanFormDialog v-model:visible="dlg.form" :value="p" :awal="data?.isian_awal" :saving="saving" :error="dlgError" @save="simpan" />
    <LampiranDialog v-model:visible="dlg.lampiran" :saving="saving" :error="dlgError" @save="unggah" />
    <TarikDialog v-model:visible="dlg.tarik" :saving="saving" :error="dlgError" @save="tarik" />
  </div>
</template>
