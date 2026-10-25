<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from '../RefStatusTag.vue';
import SphFormDialog from './SphFormDialog.vue';
import { DOKUMEN_VERIFIKASI, PEMERIKSAAN, RONDE_LABEL, SPH_JENIS_OPTIONS } from './statusTone.js';
import { useTahapApi } from './tahapApi.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap pemasukan SPH. */
  paketTahapId: { type: String, required: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API tahap + konfirmasi + toast + formatter
const api = useTahapApi(props.moduleId, () => props.paketTahapId);
const { confirm } = useSwal();
const toast = useToast();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Tampilan SPH dari server. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan + galat di dialog + ronde yang sedang diisi. */
const saving = ref(false);
const dlgError = ref('');
const dlg = ref({ visible: false, ronde: null });

// ============================================================
// HELPERS
// ============================================================
/** Tanggal + jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

/** Label jenis dokumen penawaran. */
function jenisLabel(v) {
  return SPH_JENIS_OPTIONS.find((o) => o.value === v)?.label || v;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat tampilan SPH. */
async function load() {
  loadError.value = '';
  try {
    data.value = (await api.get()).data;
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Unggah dokumen penawaran (URL dikirim saat Kirim Penawaran). */
async function uploadDokumen(file) {
  const res = api.unwrap(await api.upload('dokumen_upload', {}, { file }));
  return { url: String(res?.url ?? ''), nama: res?.nama };
}

/** Buka dialog kirim penawaran untuk satu ronde. */
function buka(ronde) {
  dlgError.value = '';
  dlg.value = { visible: true, ronde };
}

/** Kirim penawaran setelah konfirmasi. */
async function kirim(values) {
  const ok = await confirm('Kirim penawaran?', 'Harga tersimpan rahasia dan baru dibuka panitia setelah pemasukan ditutup. Anda dapat memperbarui selama periode masih dibuka.', 'Ya, kirim');
  if (!ok) return;
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await api.act('submit', values);
    toast.success(res?.message || 'Penawaran terkirim.');
    dlg.value.visible = false;
    await load();
    emit('changed');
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
  <div class="pp-section">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <Message v-if="!data.ronde.length" severity="info" :closable="false">Pemasukan penawaran belum dibuka oleh panitia. Anda akan dapat mengirim penawaran di sini setelah tahap dibuka.</Message>

      <!-- ── Status pemeriksaan panitia ── -->
      <section v-if="data.pemeriksaan" class="pl-d-card">
        <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Hasil Pemeriksaan Panitia</h2>
        <p><RefStatusTag v-bind="PEMERIKSAAN[data.pemeriksaan.status] || {}" /></p>
        <p v-if="data.pemeriksaan.alasan" class="pp-alasan">Catatan panitia: {{ data.pemeriksaan.alasan }}</p>
      </section>

      <section v-for="r in data.ronde" :key="r.bidding_ronde_id" class="pl-d-card">
        <h2 class="pl-d-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>{{ r.label || `Ronde ${r.urutan}` }} <RefStatusTag :label="RONDE_LABEL[r.status] || r.status" :tone="r.status === 'ongoing' ? 'active' : 'inactive'" /></h2>
        <dl class="pl-d-dl">
          <dt>Periode</dt><dd>{{ tglJam(r.mulai) }} – {{ tglJam(r.selesai) }}</dd>
          <dt>Ketentuan</dt><dd>{{ [r.wajib_harga ? 'Wajib harga' : null, r.wajib_dokumen ? 'Wajib dokumen' : null, r.ceiling ? 'Harga dibatasi ronde sebelumnya' : null, r.perbaikan ? 'Harga harus lebih rendah dari sebelumnya' : null].filter(Boolean).join(' · ') || '—' }}</dd>
          <dt>Keikutsertaan</dt><dd>{{ r.peserta_status === 'included' ? 'Anda terdaftar sebagai peserta' : 'Anda tidak diikutsertakan' }}</dd>
        </dl>

        <template v-if="r.penawaran">
          <p class="pd-sub">Penawaran Anda <small class="pp-muted">· dikirim {{ tglJam(r.penawaran.dikirim_pada) }}</small></p>
          <dl class="pl-d-dl">
            <dt>Harga</dt><dd><strong>{{ r.penawaran.harga != null ? formatRupiah(Number(r.penawaran.harga)) : '—' }}</strong></dd>
            <dt>TKDN</dt><dd>{{ r.penawaran.tkdn != null ? `${r.penawaran.tkdn}%` : '—' }}</dd>
          </dl>
          <div class="pl-table-scroll">
            <table class="pd-table">
              <thead><tr><th>Dokumen</th><th>Berkas</th><th>Verifikasi</th></tr></thead>
              <tbody>
                <tr v-for="(d, i) in r.penawaran.dokumen" :key="i">
                  <td>{{ jenisLabel(d.jenis) }}</td>
                  <td><a :href="d.url" target="_blank" rel="noopener">Lihat berkas</a></td>
                  <td>
                    <RefStatusTag v-bind="{ label: (DOKUMEN_VERIFIKASI[d.verifikasi_status || 'menunggu'] || {}).label, tone: (DOKUMEN_VERIFIKASI[d.verifikasi_status || 'menunggu'] || {}).tone }" />
                    <span v-if="d.verifikasi_alasan" class="pp-alasan">{{ d.verifikasi_alasan }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p v-else class="pp-muted">Anda belum mengirim penawaran.</p>

        <div class="pp-footer">
          <span></span>
          <Button v-if="r.bisa_kirim" :label="r.penawaran ? 'Perbarui Penawaran' : 'Kirim Penawaran'" icon="pi pi-send" size="small" @click="buka(r)" />
        </div>
      </section>
    </template>

    <SphFormDialog v-model:visible="dlg.visible" :ronde="dlg.ronde" :saving="saving" :error="dlgError" :upload="uploadDokumen" @save="kirim" />
  </div>
</template>
