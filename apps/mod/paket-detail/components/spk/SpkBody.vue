<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import SpkDokumenDialog from './SpkDokumenDialog.vue';
import SpkKontrakDialog from './SpkKontrakDialog.vue';
import SpkPoDialog from './SpkPoDialog.vue';
import { KONTRAK_LABEL, KONTRAK_TONE, PO_LABEL, PO_TONE, TIPE_LABEL } from './spkStatus.js';
import './sph-dialog.css';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap po_spk. */
  paketTahapId: { type: String, required: true },
  /** Paket sudah diumumkan dan belum selesai/dibatalkan. */
  paketAktif: { type: Boolean, default: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + konfirmasi + formatter
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil spk get. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan + galat di dalam dialog. */
const saving = ref(false);
const dlgError = ref('');
/** Dialog terbuka. */
const dlg = ref({ kontrak: false, po: false, dokumen: false, baru: false });

// ============================================================
// COMPUTED
// ============================================================
/** Kontrak, PO/SPK, termin, dokumen. */
const kontrak = computed(() => data.value?.kontrak ?? null);
const po = computed(() => data.value?.po_spk ?? null);
const termin = computed(() => data.value?.termin ?? []);
const dokumen = computed(() => data.value?.dokumen ?? []);
/** Punya hak tulis SPK (tim pengadaan/legal). */
const bisaTulis = computed(() => props.paketAktif && can('spk_simpan'));
/** Kontrak masih dapat diubah. */
const bisaUbah = computed(() => bisaTulis.value && !!kontrak.value && !kontrak.value.terkunci);

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Teks kosong → strip. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}

/** Tanggal pendek atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail SPK paket. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, 'spk', 'get', { paket_tahap_id: props.paketTahapId }));
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Jalankan aksi tulis; galat tampil di dialog bila `closeKey`. */
async function run(action, payload, closeKey) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await module(props.moduleId, 'spk', action, { paket_tahap_id: props.paketTahapId, ...payload });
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

/** Buka dialog kontrak (baru/ubah). */
function bukaKontrak(baru) {
  dlgError.value = '';
  dlg.value.baru = baru;
  dlg.value.kontrak = true;
}

/** Simpan data kontrak (buat baru atau ubah). */
async function simpanKontrak(values) {
  await run(dlg.value.baru ? 'kontrak_buat' : 'kontrak_ubah', values, 'kontrak');
}

/** Buka dialog PO/SPK. */
function bukaPo() {
  dlgError.value = '';
  dlg.value.po = true;
}

/** Simpan PO/SPK + termin. */
async function simpanPo(values) {
  await run('simpan', values, 'po');
}

/** Buka dialog unggah dokumen. */
function bukaDokumen() {
  dlgError.value = '';
  dlg.value.dokumen = true;
}

/** Unggah dokumen SPK. */
async function unggahDokumen({ file, tipe, nama, ket }) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await moduleWithFiles(props.moduleId, 'spk', 'dokumen_upload', { paket_tahap_id: props.paketTahapId, tipe, nama, ket }, { file });
    toast.success(res?.message || 'Dokumen ditambahkan');
    dlg.value.dokumen = false;
    await load();
    emit('changed');
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus dokumen setelah konfirmasi. */
async function hapusDokumen(d) {
  const ok = await confirm('Hapus dokumen?', d.kontrak_versi_nama || `Versi ${d.kontrak_versi_nomor}`, 'Ya, hapus');
  if (!ok) return;
  await run('dokumen_delete', { kontrak_versi_id: d.kontrak_versi_id }, null);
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
      <section class="pl-kpis" aria-label="Ringkasan SPK">
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-folder-open" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Dokumen</span><strong class="pl-kpi-value">{{ dokumen.length }}</strong></div></article>
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-file-edit" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Kontrak</span><strong class="pl-kpi-value">{{ kontrak ? 1 : 0 }}</strong></div></article>
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-calendar" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Termin</span><strong class="pl-kpi-value">{{ termin.length }}</strong></div></article>
        <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Status PO/SPK</span><strong class="pl-kpi-value">{{ po ? PO_LABEL[po.status] || po.status : 'Belum ada' }}</strong></div></article>
      </section>

      <Message v-if="!can('spk_simpan')" severity="info" :closable="false">Aksi SPK hanya tersedia untuk tim pengadaan dan legal. Anda dapat melihat data kontrak.</Message>
      <Message v-else-if="!paketAktif" severity="info" :closable="false">Data SPK dapat diubah setelah paket diumumkan.</Message>

      <!-- ── Belum ada kontrak ── -->
      <div v-if="!kontrak" class="aw-empty">
        <i class="pi pi-file-edit" aria-hidden="true"></i>
        <strong>Kontrak belum dibuat</strong>
        <p class="pd-empty">{{ data.bisa_buat ? `Pemenang ${data.penetapan?.vendor_nama || ''} sudah ditetapkan. Buat kontrak untuk melanjutkan ke PO/SPK.` : 'Kontrak dapat dibuat setelah pemenang ditetapkan pada tahap Penetapan Pemenang.' }}</p>
        <Button v-if="data.bisa_buat && bisaTulis && can('spk_kontrak_buat')" label="Buat Kontrak" icon="pi pi-plus" size="small" @click="bukaKontrak(true)" />
      </div>

      <template v-else>
        <!-- ── Detail kontrak ── -->
        <div class="pd-panel-head">
          <p class="pd-sub" style="margin: 0">Detail Kontrak <span class="drc-status-tag" :class="`drc-status-tag--${KONTRAK_TONE[kontrak.status] || 'inactive'}`">{{ KONTRAK_LABEL[kontrak.status] || kontrak.status }}</span></p>
          <Button v-if="bisaUbah && can('spk_kontrak_ubah')" label="Ubah Data" icon="pi pi-pencil" severity="secondary" outlined size="small" @click="bukaKontrak(false)" />
        </div>
        <dl class="pl-d-dl">
          <dt>Penyedia pemenang</dt><dd>{{ dash(kontrak.vendor_nama) }}</dd>
          <dt>Nomor kontrak</dt><dd>{{ dash(kontrak.nomor) }}</dd>
          <dt>Nama pekerjaan</dt><dd>{{ dash(data.paket.paket_judul) }}</dd>
          <dt>Lingkup pekerjaan</dt><dd>{{ dash(po?.ruang_lingkup || data.paket.lingkup) }}</dd>
          <dt>Nilai pekerjaan</dt><dd><strong>{{ rp(kontrak.nilai) }}</strong></dd>
          <dt>Tanggal mulai</dt><dd>{{ tgl(kontrak.mulai) }}</dd>
          <dt>Tanggal selesai</dt><dd>{{ tgl(kontrak.selesai) }}</dd>
        </dl>

        <!-- ── PO/SPK + termin ── -->
        <div class="pd-panel-head">
          <p class="pd-sub">PO/SPK <span v-if="po" class="drc-status-tag" :class="`drc-status-tag--${PO_TONE[po.status] || 'inactive'}`">{{ PO_LABEL[po.status] || po.status }}</span></p>
          <Button v-if="bisaUbah" :label="po ? 'Ubah PO/SPK' : 'Isi PO/SPK'" icon="pi pi-file" size="small" @click="bukaPo" />
        </div>
        <p v-if="!po" class="pd-empty">PO/SPK belum diisi. Tahap ini hanya dapat ditutup setelah PO/SPK tersimpan.</p>
        <template v-else>
          <p class="pd-empty">Nominal {{ rp(po.nominal) }}</p>
          <p class="pd-sub">Termin pembayaran</p>
          <p v-if="!termin.length" class="pd-empty">Belum ada termin.</p>
          <div v-else class="pl-table-scroll">
            <table class="pd-table">
              <thead><tr><th>Termin</th><th>Persen</th><th>Nominal</th><th>Jatuh tempo</th><th>Keterangan</th></tr></thead>
              <tbody>
                <tr v-for="(t, i) in termin" :key="i"><td>{{ t.nama }}</td><td>{{ t.persen != null ? `${t.persen}%` : '—' }}</td><td>{{ rp(t.nominal) }}</td><td>{{ tgl(t.tanggal) }}</td><td>{{ dash(t.keterangan) }}</td></tr>
                <tr><td><strong>Total</strong></td><td><strong>{{ data.ringkas_termin.total_persen }}%</strong></td><td colspan="3"><strong>{{ rp(data.ringkas_termin.total_nominal) }}</strong><template v-if="data.ringkas_termin.selisih_nominal"> · sisa {{ rp(data.ringkas_termin.selisih_nominal) }}</template></td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ── Dokumen SPK ── -->
        <div class="pd-panel-head">
          <p class="pd-sub">Dokumen SPK ({{ dokumen.length }})</p>
          <Button v-if="bisaUbah && can('spk_dokumen_upload')" label="Unggah Dokumen" icon="pi pi-upload" size="small" @click="bukaDokumen" />
        </div>
        <p v-if="!dokumen.length" class="pd-empty">Belum ada dokumen SPK.</p>
        <table v-else class="pd-table">
          <thead><tr><th>Versi</th><th>Tipe</th><th>Nama</th><th>Diunggah</th><th></th></tr></thead>
          <tbody>
            <tr v-for="d in dokumen" :key="d.kontrak_versi_id">
              <td>{{ d.kontrak_versi_nomor }}</td>
              <td>{{ TIPE_LABEL[d.kontrak_versi_tipe] || d.kontrak_versi_tipe }}</td>
              <td><a v-if="d.kontrak_versi_url" :href="d.kontrak_versi_url" target="_blank" rel="noopener">{{ d.kontrak_versi_nama || 'Lihat berkas' }}</a><template v-else>{{ dash(d.kontrak_versi_nama) }}</template><div v-if="d.kontrak_versi_ket" class="pd-empty">{{ d.kontrak_versi_ket }}</div></td>
              <td>{{ tgl(d.created_at) }}</td>
              <td class="aw-row-actions"><Button v-if="bisaUbah && can('spk_dokumen_delete')" icon="pi pi-trash" text rounded size="small" severity="danger" :aria-label="`Hapus dokumen versi ${d.kontrak_versi_nomor}`" @click="hapusDokumen(d)" /></td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>

    <SpkKontrakDialog v-model:visible="dlg.kontrak" :baru="dlg.baru" :nomor="dlg.baru ? '' : kontrak?.nomor || ''" :nilai="dlg.baru ? (data?.paket?.paket_hps != null ? Number(data.paket.paket_hps) : null) : (kontrak?.nilai != null ? Number(kontrak.nilai) : null)" :mulai="dlg.baru ? '' : kontrak?.mulai || ''" :selesai="dlg.baru ? '' : kontrak?.selesai || ''" :vendor-nama="kontrak?.vendor_nama || data?.penetapan?.vendor_nama || ''" :saving="saving" :error="dlgError" @save="simpanKontrak" />
    <SpkPoDialog v-model:visible="dlg.po" :po="po" :termin="termin" :nilai-kontrak="kontrak?.nilai != null ? Number(kontrak.nilai) : null" :lingkup-paket="data?.paket?.lingkup || ''" :bisa-ubah-termin="data?.bisa_ubah_termin === true" :saving="saving" :error="dlgError" @save="simpanPo" />
    <SpkDokumenDialog v-model:visible="dlg.dokumen" :saving="saving" :error="dlgError" @save="unggahDokumen" />
  </div>
</template>
