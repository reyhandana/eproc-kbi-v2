<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import KehadiranCard from './KehadiranCard.vue';
import PresensiDialog from './PresensiDialog.vue';
import { BERKAS_LABEL, METODE_LABEL } from './statusTone.js';
import { useTahapApi } from './tahapApi.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap aanwijzing. */
  paketTahapId: { type: String, required: true },
});
const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API tahap + toast + formatter
const api = useTahapApi(props.moduleId, () => props.paketTahapId);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Tampilan aanwijzing dari server. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');
/** Sedang menyimpan + galat di dalam dialog. */
const saving = ref(false);
const dlgError = ref('');
/** Dialog kehadiran + kotak pertanyaan. */
const dlgHadir = ref(false);
const pertanyaan = ref('');

// ============================================================
// HELPERS
// ============================================================
/** Tanggal + jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat tampilan aanwijzing. */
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

/** Unggah bukti kehadiran (URL dipakai saat kirim). */
async function uploadBukti(file) {
  const res = api.unwrap(await api.upload('bukti_upload', {}, { file }));
  return { url: String(res?.url ?? ''), nama: res?.nama };
}

/** Kirim kehadiran. */
async function kirimHadir(values) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await api.act('presensi', values);
    toast.success(res?.message || 'Kehadiran terkirim.');
    dlgHadir.value = false;
    await load();
    emit('changed');
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Kirim pertanyaan ke forum. */
async function kirimTanya() {
  if (!pertanyaan.value.trim()) return;
  saving.value = true;
  try {
    const res = await api.act('tanya', { pertanyaan: pertanyaan.value });
    toast.success(res?.message || 'Pertanyaan terkirim.');
    pertanyaan.value = '';
    await load();
  } catch (e) {
    toast.error(formatUserFacingError(e));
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
      <Message v-if="!data.aanwijzing" severity="info" :closable="false">Panitia belum membuat jadwal aanwijzing. Informasi akan tampil di sini setelah jadwal dibuat.</Message>

      <template v-else>
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal &amp; Berita Acara</h2>
          <dl class="pl-d-dl">
            <dt>Nomor</dt><dd>{{ data.aanwijzing.aanwijzing_nomor || '—' }}</dd>
            <dt>Mulai</dt><dd>{{ tglJam(data.aanwijzing.aanwijzing_mulai) }}</dd>
            <dt>Selesai</dt><dd>{{ data.aanwijzing.aanwijzing_selesai ? tglJam(data.aanwijzing.aanwijzing_selesai) : 'Sampai selesai' }}</dd>
            <dt>Metode</dt><dd>{{ METODE_LABEL[data.aanwijzing.aanwijzing_metode] || data.aanwijzing.aanwijzing_metode || '—' }}</dd>
            <dt>Tempat / tautan</dt><dd>{{ data.aanwijzing.aanwijzing_lokasi || '—' }}</dd>
            <dt>Kontak panitia</dt><dd>{{ [data.aanwijzing.aanwijzing_pic, data.aanwijzing.aanwijzing_pic_wa].filter(Boolean).join(' · ') || '—' }}</dd>
            <dt>Keterangan</dt><dd class="pp-uraian">{{ data.aanwijzing.aanwijzing_keterangan || '—' }}</dd>
          </dl>
          <p class="pd-sub">Berkas ({{ data.berkas.length }})</p>
          <p v-if="!data.berkas.length" class="pp-muted">Belum ada berkas.</p>
          <ul v-else class="pp-list">
            <li v-for="(b, i) in data.berkas" :key="i"><a :href="b.url" target="_blank" rel="noopener">{{ b.nama || 'Berkas' }}</a> <small class="pp-muted">({{ BERKAS_LABEL[b.jenis] || b.jenis }})</small></li>
          </ul>
        </section>

        <KehadiranCard :kehadiran="data.kehadiran" :bisa-kirim="data.bisa_kirim" @kirim="dlgError = ''; dlgHadir = true" />

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-comments" aria-hidden="true"></i>Tanya Jawab</h2>
          <p v-if="!data.forum.length" class="pp-muted">Belum ada pertanyaan.</p>
          <div v-else class="pl-table-scroll">
            <table class="pd-table">
              <thead><tr><th>Pertanyaan</th><th>Jawaban panitia</th><th></th></tr></thead>
              <tbody>
                <tr v-for="f in data.forum" :key="f.id">
                  <td>{{ f.pertanyaan }}<span v-if="f.milik_saya" class="pl-sub">Pertanyaan Anda · {{ tglJam(f.dikirim_pada) }}</span></td>
                  <td>{{ f.jawaban || 'Belum dijawab' }}</td>
                  <td><span v-if="f.final" class="drc-status-tag drc-status-tag--active">Final</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="data.bisa_kirim" class="pp-section">
            <label for="pv-tanya">Ajukan pertanyaan</label>
            <Textarea id="pv-tanya" v-model="pertanyaan" rows="3" maxlength="2000" size="small" class="w-full" />
            <div class="pp-footer"><span></span><Button label="Kirim Pertanyaan" icon="pi pi-send" size="small" :loading="saving" :disabled="!pertanyaan.trim()" @click="kirimTanya" /></div>
          </div>
        </section>
      </template>
    </template>

    <PresensiDialog v-model:visible="dlgHadir" :value="data?.kehadiran" :saving="saving" :error="dlgError" :upload="uploadBukti" @save="kirimHadir" />
  </div>
</template>
