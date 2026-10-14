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
import './pemasukan-penawaran-dialog.css';
import RefStatusTag from './RefStatusTag.vue';
import SphFormDialog from './SphFormDialog.vue';
import SphWizard from './SphWizard.vue';
import { DOKUMEN_LABEL, DOKUMEN_TONE, PEMERIKSAAN_LABEL, PEMERIKSAAN_TONE, RONDE_LABEL, SPH_JENIS_OPTIONS, pemeriksaanLabel, pemeriksaanTone } from './sphStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap pemasukan penawaran yang dibuka. */
  paketTahapId: { type: String, required: true },
  /** Grup menu + label breadcrumb dari metadata fw_modules. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Penyedia: buka dialog kirim penawaran otomatis setelah data termuat (aksi cepat dari daftar). */
  autoOpenKirim: { type: Boolean, default: false },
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
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Hasil penawaran.get (bentuk berbeda untuk panitia dan penyedia). */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Tab dalam panitia: peserta | ronde. */
const tab = ref('peserta');
/** Sedang membuka penawaran (panitia). */
const opening = ref(false);
/** Wizard pemeriksaan: terbuka + penyedia terpilih. */
const wizard = ref({ visible: false, vendorId: '' });
/** Penyedia: dialog kirim + galat di dialog + sedang menyimpan. */
const dlg = ref({ visible: false, ronde: null });
const dlgError = ref('');
const saving = ref(false);
/** Dialog otomatis sudah dibuka sekali (hindari muncul lagi saat muat ulang). */
const opened = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Ringkas paket (judul, kode, status). */
const paket = computed(() => data.value?.paket ?? null);
/** Pemanggil penyedia (own-data). */
const isPenyedia = computed(() => data.value?.peran === 'penyedia');
/** Peserta panitia + ronde. */
const peserta = computed(() => data.value?.peserta ?? []);
const ronde = computed(() => data.value?.ronde ?? []);
/** Jumlah lengkap dan masuk (panitia). */
const lengkap = computed(() => peserta.value.filter((p) => p.status === 'lengkap').length);
const masuk = computed(() => peserta.value.filter((p) => p.sudah_kirim).length);
/** Status tahap SPH untuk pil hero (panitia dari peserta; penyedia dari pemeriksaan sendiri). */
const statusSph = computed(() => {
  if (isPenyedia.value) return data.value?.pemeriksaan?.status === 'lengkap' ? 'selesai' : ronde.value.some((r) => r.penawaran) ? 'diperiksa' : 'belum';
  if (masuk.value <= 0) return 'belum';
  return lengkap.value >= masuk.value ? 'selesai' : 'diperiksa';
});

// ============================================================
// HELPERS
// ============================================================
/** Tanggal+jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

/** Rupiah atau strip. */
function rp(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Label jenis dokumen penawaran. */
function jenisLabel(v) {
  return SPH_JENIS_OPTIONS.find((o) => o.value === v)?.label || v;
}

/** Panggil aksi modul ini (option `penawaran`). */
function call(action, payload = {}) {
  return module(props.moduleId, 'penawaran', action, { ...payload, paket_tahap_id: props.paketTahapId });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail tahap. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await call('get'));
    if (props.autoOpenKirim && !opened.value && isPenyedia.value) {
      opened.value = true;
      const r = ronde.value.find((x) => x.bisa_kirim);
      if (r) buka(r);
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

/** Panitia: buka (unseal) penawaran setelah konfirmasi. */
async function bukaPenawaran() {
  const ok = await confirm('Buka penawaran?', 'Harga dan dokumen semua penyedia akan terlihat panitia. Tindakan ini tidak dapat dibatalkan.', 'Ya, buka');
  if (!ok) return;
  opening.value = true;
  try {
    const res = await call('submission_buka');
    toast.success(res?.message || 'Penawaran dibuka');
    await onChanged();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    opening.value = false;
  }
}

/** Panitia: buka wizard pemeriksaan untuk satu penyedia. */
function periksa(row) {
  wizard.value = { visible: true, vendorId: row.vendor_id };
}

/** Penyedia: unggah dokumen penawaran (URL dikirim saat Kirim Penawaran). */
async function uploadDokumen(file) {
  const res = unwrap(await moduleWithFiles(props.moduleId, 'penawaran', 'dokumen_upload', { paket_tahap_id: props.paketTahapId }, { file }));
  return { url: String(res?.url ?? ''), nama: res?.nama };
}

/** Penyedia: impor rincian dari berkas Excel/CSV (hanya dibaca server; tersimpan saat penawaran dikirim). */
async function importRincian(file) {
  const res = unwrap(await moduleWithFiles(props.moduleId, 'penawaran', 'rincian_import', { paket_tahap_id: props.paketTahapId }, { file }));
  return Array.isArray(res?.baris) ? res.baris : [];
}

/** Penyedia: unduh template Excel rincian harga (item paket tanpa harga). */
async function unduhTemplate() {
  try {
    const res = unwrap(await call('rincian_template'));
    const bin = atob(String(res?.base64 ?? ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = res?.file_name || 'template-rincian-harga.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Penyedia: buka dialog kirim penawaran untuk satu ronde. */
function buka(r) {
  dlgError.value = '';
  dlg.value = { visible: true, ronde: r };
}

/** Penyedia: kirim penawaran setelah konfirmasi. */
async function kirim(values) {
  const ok = await confirm('Kirim penawaran?', 'Harga tersimpan rahasia dan baru dibuka panitia setelah pemasukan ditutup. Anda dapat memperbarui selama periode masih dibuka.', 'Ya, kirim');
  if (!ok) return;
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await call('submit', values);
    toast.success(res?.message || 'Penawaran terkirim.');
    dlg.value.visible = false;
    await onChanged();
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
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
      <strong>Detail Pemasukan Penawaran</strong>
    </nav>

    <!-- ── Hero ── -->
    <section v-if="paket" class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-inbox" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
          <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}</p>
          <p class="pl-d-sub">Pemasukan Surat Penawaran Harga (SPH)<template v-if="!isPenyedia && paket.paket_hps"> • HPS {{ rp(paket.paket_hps) }}</template></p>
          <RefStatusTag :status="statusSph" />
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

        <!-- ── Penyedia: ronde + penawaran saya ── -->
        <template v-else-if="data && isPenyedia">
          <Message v-if="!ronde.length" severity="info" :closable="false">Pemasukan penawaran belum dibuka oleh panitia. Anda akan dapat mengirim penawaran di sini setelah tahap dibuka.</Message>

          <section v-if="data.pemeriksaan" class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Hasil Pemeriksaan Panitia</h2>
            <p><span class="drc-status-tag" :class="`drc-status-tag--${PEMERIKSAAN_TONE[data.pemeriksaan.status] || 'inactive'}`">{{ PEMERIKSAAN_LABEL[data.pemeriksaan.status] || data.pemeriksaan.status }}</span></p>
            <p v-if="data.pemeriksaan.alasan" class="pd-empty">Catatan panitia: {{ data.pemeriksaan.alasan }}</p>
          </section>

          <section v-for="r in ronde" :key="r.bidding_ronde_id" class="pl-d-card">
            <h2 class="pl-d-card-title">
              <i class="pi pi-wallet" aria-hidden="true"></i>{{ r.label || `Ronde ${r.urutan}` }}
              <span class="drc-status-tag" :class="r.status === 'ongoing' ? 'drc-status-tag--active' : 'drc-status-tag--inactive'">{{ RONDE_LABEL[r.status] || r.status }}</span>
            </h2>
            <dl class="pl-d-dl">
              <dt>Periode</dt><dd>{{ tglJam(r.mulai) }} – {{ tglJam(r.selesai) }}</dd>
              <dt>Ketentuan</dt><dd>{{ [r.wajib_harga ? 'Wajib harga' : null, r.wajib_dokumen ? 'Wajib dokumen' : null, r.ceiling ? 'Harga dibatasi ronde sebelumnya' : null, r.perbaikan ? 'Harga harus lebih rendah dari sebelumnya' : null].filter(Boolean).join(' · ') || '—' }}</dd>
              <dt>Keikutsertaan</dt><dd>{{ r.peserta_status === 'included' ? 'Anda terdaftar sebagai peserta' : 'Anda tidak diikutsertakan' }}</dd>
            </dl>

            <template v-if="r.penawaran">
              <p class="pd-sub">Penawaran Anda <small class="pd-empty">· dikirim {{ tglJam(r.penawaran.dikirim_pada) }}</small></p>
              <dl class="pl-d-dl">
                <dt>Harga</dt><dd><strong>{{ rp(r.penawaran.harga) }}</strong></dd>
                <dt>TKDN</dt><dd>{{ r.penawaran.tkdn != null ? `${r.penawaran.tkdn}%` : '—' }}</dd>
              </dl>
              <div v-if="r.penawaran.rincian?.length" class="pl-table-scroll">
                <table class="pd-table">
                  <thead><tr><th>Rincian</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Subtotal</th></tr></thead>
                  <tbody>
                    <tr v-for="(it, i) in r.penawaran.rincian" :key="i">
                      <td>{{ it.nama }}<div v-if="it.spesifikasi" class="pd-empty">{{ it.spesifikasi }}</div></td>
                      <td>{{ it.qty }}</td>
                      <td>{{ it.satuan || '—' }}</td>
                      <td>{{ rp(it.harga_satuan) }}</td>
                      <td>{{ rp(it.subtotal) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="pl-table-scroll">
                <table class="pd-table">
                  <thead><tr><th>Dokumen</th><th>Berkas</th><th>Verifikasi</th></tr></thead>
                  <tbody>
                    <tr v-for="(d, i) in r.penawaran.dokumen" :key="i">
                      <td>{{ jenisLabel(d.jenis) }}</td>
                      <td><a :href="d.url" target="_blank" rel="noopener">Lihat berkas</a></td>
                      <td>
                        <span class="drc-status-tag" :class="`drc-status-tag--${DOKUMEN_TONE[d.verifikasi_status || 'menunggu'] || 'inactive'}`">{{ DOKUMEN_LABEL[d.verifikasi_status || 'menunggu'] }}</span>
                        <div v-if="d.verifikasi_alasan" class="pd-empty">{{ d.verifikasi_alasan }}</div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>
            <p v-else class="pd-empty">Anda belum mengirim penawaran.</p>

            <div class="pd-panel-head">
              <span></span>
              <Button v-if="r.bisa_kirim && can('penawaran_submit')" :label="r.penawaran ? 'Perbarui Penawaran' : 'Kirim Penawaran'" icon="pi pi-send" size="small" @click="buka(r)" />
            </div>
          </section>
        </template>

        <!-- ── Panitia: peserta & ronde ── -->
        <template v-else-if="data">
          <div class="aw-tabs" role="tablist" aria-label="Pemasukan penawaran">
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'peserta' }" :aria-selected="tab === 'peserta'" @click="tab = 'peserta'"><i class="pi pi-users" aria-hidden="true"></i>Peserta &amp; Pemeriksaan</button>
            <button type="button" role="tab" class="aw-tab" :class="{ 'aw-tab--active': tab === 'ronde' }" :aria-selected="tab === 'ronde'" @click="tab = 'ronde'"><i class="pi pi-history" aria-hidden="true"></i>Ronde</button>
          </div>

          <div v-show="tab === 'peserta'">
            <div class="pd-panel-head">
              <p class="pd-sub" style="margin: 0">{{ masuk }} penyedia mengirim penawaran · {{ lengkap }} dinyatakan lengkap</p>
              <Button v-if="data.bisa_dibuka && can('penawaran_submission_buka')" label="Buka Penawaran" icon="pi pi-lock-open" size="small" :loading="opening" @click="bukaPenawaran" />
            </div>
            <Message v-if="data.bisa_dibuka" severity="info" :closable="false">Ronde sudah ditutup. Buka penawaran agar panitia dapat memeriksa harga dan dokumen.</Message>
            <p v-if="!peserta.length" class="pd-empty">Belum ada penyedia yang diundang atau mengirim penawaran.</p>
            <div v-else class="pl-table-scroll">
              <table class="pd-table">
                <thead><tr><th>Penyedia</th><th>NIB</th><th>Dikirim</th><th>Harga</th><th>% HPS</th><th>TKDN</th><th>Dokumen</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  <tr v-for="p in peserta" :key="p.vendor_id">
                    <td>{{ p.vendor_nama }}<div class="pd-empty">{{ p.alasan || '' }}</div></td>
                    <td>{{ p.vendor_nib || '—' }}</td>
                    <td>{{ p.sudah_kirim ? tglJam(p.dikirim_pada) : '—' }}</td>
                    <td>{{ !p.sudah_kirim ? '—' : p.terbuka ? rp(p.harga) : 'Tertutup' }}</td>
                    <td>{{ p.terbuka && p.persen_hps != null ? `${p.persen_hps}%` : '—' }}</td>
                    <td>{{ p.terbuka && p.tkdn != null ? `${p.tkdn}%` : '—' }}</td>
                    <td>{{ p.sudah_kirim ? `${p.dokumen_ok}/${p.dokumen_total}` : '—' }}</td>
                    <td><span class="drc-status-tag" :class="`drc-status-tag--${pemeriksaanTone(p)}`">{{ pemeriksaanLabel(p) }}</span></td>
                    <td class="aw-row-actions"><Button v-if="p.sudah_kirim && can('penawaran_periksa_get')" icon="pi pi-search" text rounded size="small" aria-label="Periksa penawaran" @click="periksa(p)" /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div v-show="tab === 'ronde'">
            <p class="pd-sub" style="margin-top: 0">Ronde penawaran paket ini</p>
            <p v-if="!ronde.length" class="pd-empty">Belum ada ronde. Atur ronde di e-Bidding.</p>
            <table v-else class="pd-table">
              <thead><tr><th>Ronde</th><th>Status</th><th>Mulai</th><th>Selesai</th><th>Penawaran</th><th>Tersegel</th></tr></thead>
              <tbody>
                <tr v-for="r in ronde" :key="r.bidding_ronde_id"><td>{{ r.label }}</td><td>{{ RONDE_LABEL[r.status] || r.status }}</td><td>{{ tglJam(r.mulai) }}</td><td>{{ tglJam(r.selesai) }}</td><td>{{ r.jumlah_penawaran }}</td><td>{{ r.jumlah_tersegel }}</td></tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ── Dialog ── -->
        <SphWizard v-model:visible="wizard.visible" :module-id="moduleId" :paket-tahap-id="paketTahapId" :vendor-id="wizard.vendorId" @changed="onChanged" />
        <SphFormDialog v-model:visible="dlg.visible" :ronde="dlg.ronde" :saving="saving" :error="dlgError" :upload="uploadDokumen" :item-paket="data?.item_paket ?? []" :import-rincian="importRincian" :unduh-template="unduhTemplate" @save="kirim" />
      </div>
    </section>
  </div>
</template>
