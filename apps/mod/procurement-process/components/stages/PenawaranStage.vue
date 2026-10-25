<script setup>
/**
 * Panel tahap Bidding di kertas kerja: pengaturan jadwal, monitoring tersegel,
 * pembukaan sebagai subproses (bukan tahap timeline), dan partisipasi penyedia.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import Message from 'primevue/message';
import ProgressBar from 'primevue/progressbar';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import TahapAktualDialog from '../TahapAktualDialog.vue';
import TahapSummaryAction from '../TahapSummaryAction.vue';
import TahapTutupDialog from '../TahapTutupDialog.vue';
import { useTahapLifecycle } from '../useTahapLifecycle.js';

const props = defineProps({
  /** Tahap aktif dari proses_get. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket. */
  tahapList: { type: Array, default: () => [] },
});
const emit = defineEmits(['changed']);

/** ID modul kertas kerja. */
const MODULE_ID = 'procurement-process';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Hasil penawaran_ringkas. */
const ringkas = ref(null);
/** Spinner muat awal. */
const loading = ref(false);
/** Galat muat. */
const loadError = ref('');
/** Galat simpan/buka di halaman. */
const formError = ref('');
/** Dialog pratinjau register. */
const showRegister = ref(false);
/** Dialog ubah pengaturan (sudah di-default dari metode paket). */
const showPengaturan = ref(false);

/** Skema dokumen yang dipilih (satu_file = 1 amplop, dua_file = 2 amplop). */
const skema = ref('satu_file');
/** Kerahasiaan: tersegel | terbuka. */
const kerahasiaan = ref('tersegel');
/** Mulai pemasukan. */
const mulai = ref(null);
/** Batas akhir pemasukan. */
const selesai = ref(null);
/** Catatan pembukaan. */
const catatan = ref('');

/** Opsi skema 1/2 amplop. */
const SKEMA_OPTS = [
  { value: 'satu_file', label: '1 Amplop (Teknis + Harga)' },
  { value: 'dua_file', label: '2 Amplop (Teknis lalu Harga)' },
];
/** Opsi kerahasiaan penawaran. */
const KERAHASIAAN_OPTS = [
  { value: 'tersegel', label: 'Tersegel (buka setelah finalisasi)' },
  { value: 'terbuka', label: 'Terbuka (terlihat & bisa direvisi)' },
];

const aksi = computed(() => ringkas.value?.aksi ?? {});
const pengaturan = computed(() => ringkas.value?.pengaturan ?? {});
const pembukaan = computed(() => ringkas.value?.pembukaan ?? {});
const register = computed(() => (Array.isArray(ringkas.value?.register) ? ringkas.value.register : []));
const partisipasi = computed(() => ringkas.value?.partisipasi ?? { persen: 0, baris: [] });
const tahapStatus = computed(() => String(ringkas.value?.tahap?.status || props.tahap?.status || 'pending'));
const metodeNama = computed(() => String(ringkas.value?.paket?.metode_nama || props.paket?.metode_nama || '—'));

const canOpenBtn = computed(() => aksi.value.can_open && can('tahap_buka'));
const canCloseBtn = computed(() => aksi.value.can_close && can('tahap_tutup'));
const canSimpan = computed(() => aksi.value.can_simpan && can('penawaran_simpan'));
const canFinalisasi = computed(() => aksi.value.can_buka_pembukaan && can('penawaran_buka'));

const pembukaanLabel = computed(() => {
  const s = String(pembukaan.value.status || 'belum');
  if (s === 'selesai') return 'Dibuka';
  if (s === 'teknis') return 'Dibuka (teknis)';
  return 'Belum Dibuka';
});
const pembukaanTone = computed(() => (pembukaan.value.status === 'belum' ? 'warn' : 'ok'));
const tahapAktif = computed(() => tahapStatus.value === 'ongoing');
const duaFile = computed(() => skema.value === 'dua_file');
/** Mode live: sembunyikan blok pembukaan. */
const modeTerbuka = computed(() => kerahasiaan.value === 'terbuka' || pengaturan.value.kerahasiaan === 'terbuka');
/** Label ringkas skema di hero. */
const skemaLabel = computed(() => (skema.value === 'dua_file' ? '2 Amplop' : '1 Amplop'));
/** Label ringkas kerahasiaan di hero. */
const kerahasiaanLabel = computed(() => (modeTerbuka.value ? 'Terbuka' : 'Tersegel'));

const { busy, showAktual, showTutup, tahapNomor, tahapTotal, bukaBerikutnyaNama, onBuka, onTutup, onAktualConfirm, onTutupConfirm } =
  useTahapLifecycle({
    moduleId: MODULE_ID,
    getPaket: () => props.paket,
    getTahap: () => props.tahap,
    getTahapList: () => props.tahapList,
    reload: () => loadRingkas(),
    sendKode: true,
    onChanged: () => emit('changed'),
  });

/** Tanggal singkat. */
function tgl(v, fmt = 'DM3Y_JAM') {
  return v ? formatDate(v, fmt) : '—';
}

/** Ringkasan jadwal untuk hero. */
const jadwalRingkas = computed(() => {
  const a = mulai.value ? tgl(mulai.value, 'DM3Y_JAM') : '—';
  const b = selesai.value ? tgl(selesai.value, 'DM3Y_JAM') : '—';
  return `${a} → ${b}`;
});

/** Nilai rupiah atau kunci. */
function nilaiTampil(row) {
  if (row?.terkunci || row?.nilai == null) return null;
  return formatRupiah(Number(row.nilai));
}

/** Isi form dari ringkasan server. */
function applyForm(r) {
  const p = r?.pengaturan || {};
  skema.value = p.skema === 'dua_file' ? 'dua_file' : 'satu_file';
  kerahasiaan.value = p.kerahasiaan === 'terbuka' ? 'terbuka' : 'tersegel';
  mulai.value = p.mulai ? new Date(p.mulai) : null;
  selesai.value = p.selesai ? new Date(p.selesai) : null;
  catatan.value = r?.pembukaan?.catatan ? String(r.pembukaan.catatan) : '';
}

/** Buka dialog ubah pengaturan. */
function openPengaturan() {
  applyForm(ringkas.value);
  formError.value = '';
  showPengaturan.value = true;
}

/** Muat ringkasan Bidding. */
async function loadRingkas() {
  const paketId = String(props.paket?.paket_id || '').trim();
  const tahapId = String(props.tahap?.paket_tahap_id || '').trim();
  if (!paketId || !tahapId) {
    ringkas.value = null;
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const res = await module(MODULE_ID, 'penawaran', 'ringkas', { paket_id: paketId, paket_tahap_id: tahapId });
    const data = res?.result?.result ?? res?.result ?? null;
    ringkas.value = data;
    applyForm(data);
  } catch (e) {
    loadError.value = formatUserFacingError(e);
    ringkas.value = null;
  } finally {
    loading.value = false;
  }
}

/** Simpan pengaturan & jadwal. */
async function onSimpan() {
  formError.value = '';
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'penawaran', 'simpan', {
      paket_id: props.paket?.paket_id,
      paket_tahap_id: props.tahap?.paket_tahap_id,
      skema: skema.value,
      kerahasiaan: kerahasiaan.value,
      mulai: mulai.value ? new Date(mulai.value).toISOString() : null,
      selesai: selesai.value ? new Date(selesai.value).toISOString() : null,
    });
    toast.success(res?.message || 'Pengaturan Bidding disimpan.');
    showPengaturan.value = false;
    emit('changed');
    await loadRingkas();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Finalisasi pembukaan setelah konfirmasi. */
async function onFinalisasi() {
  const ok = await confirm(
    'Finalisasi pembukaan?',
    duaFile.value
      ? 'Untuk skema dua file, dokumen teknis dicatat terbuka. Harga tetap terkunci sampai evaluasi teknis memenuhi syarat.'
      : 'Sampul penawaran akan dibuka. Harga dan dokumen menjadi terlihat oleh panitia.',
    'Ya, finalisasi',
  );
  if (!ok) return;
  formError.value = '';
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'penawaran', 'buka', {
      paket_id: props.paket?.paket_id,
      paket_tahap_id: props.tahap?.paket_tahap_id,
      catatan: catatan.value,
    });
    toast.success(res?.message || 'Pembukaan dicatat.');
    emit('changed');
    await loadRingkas();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Buka modul Bidding (detail pemasukan) untuk satu penyedia atau seluruh tahap. */
function openModul(vendorId) {
  void modulesStore.openModule(
    { module_id: 'stage-bidding', name: 'Bidding', icon: 'pi pi-inbox' },
    false,
    {
      paket_id: props.paket?.paket_id,
      paket_tahap_id: props.tahap?.paket_tahap_id,
      vendor_id: vendorId || undefined,
    },
    true,
  );
}

watch(() => [props.tahap?.paket_tahap_id, props.paket?.paket_id], () => loadRingkas());
onMounted(() => loadRingkas());
</script>

<template>
  <div class="pp-pg-info pp-bd">
    <div v-if="loading && !ringkas" class="pp-pg-info-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else>
      <section class="pp-pg-info-hero" :class="{ 'pp-pg-info-hero--live': tahapAktif }">
        <div class="pp-pg-info-hero-text">
          <span class="pp-pg-info-eyebrow">Bidding · {{ metodeNama }}</span>
          <h3>Pemasukan penawaran</h3>
          <p class="pp-bd-hero-meta">
            <span class="pp-pg-info-badge">{{ skemaLabel }}</span>
            <span class="pp-pg-info-badge" :class="modeTerbuka ? 'pp-pg-info-badge--ok' : 'pp-pg-info-badge--warn'">{{ kerahasiaanLabel }}</span>
            <span class="pp-pg-info-muted">{{ jadwalRingkas }}</span>
          </p>
          <p v-if="modeTerbuka">Mode terbuka: isi terlihat dan dapat direvisi sampai batas akhir.</p>
          <p v-else>Pembukaan adalah subproses di tahap ini (bukan tahap timeline terpisah).</p>
        </div>
        <div class="pp-pg-info-actions">
          <Button
            v-if="canSimpan"
            label="Ubah Pengaturan"
            icon="pi pi-cog"
            size="small"
            outlined
            severity="secondary"
            @click="openPengaturan"
          />
          <Button v-if="canOpenBtn" label="Buka Tahap" icon="pi pi-play" size="small" :loading="busy" @click="onBuka" />
          <Button v-if="canCloseBtn" label="Tutup Tahap" icon="pi pi-check" size="small" severity="success" :loading="busy" @click="onTutup(aksi.close_blockers || [])" />
          <TahapSummaryAction
            v-if="tahapStatus === 'closed'"
            title="Bidding"
            icon="pi pi-inbox"
            :catatan="tahap.keterangan"
            :dibuka-pada="ringkas?.tahap?.dibuka_pada || tahap.dibuka_pada"
            :ditutup-pada="ringkas?.tahap?.ditutup_pada || tahap.ditutup_pada"
            :tahap-nomor="tahapNomor"
            :tahap-total="tahapTotal"
          />
        </div>
      </section>

      <Message v-if="!aksi.paket_aktif" severity="info" :closable="false">Tahap dapat dikelola setelah paket diumumkan.</Message>
      <Message v-else-if="aksi.open_blockers?.length && tahapStatus === 'pending'" severity="warn" :closable="false">
        {{ aksi.open_blockers.join(' ') }}
      </Message>
      <Message v-else-if="aksi.close_blockers?.length && tahapStatus === 'ongoing'" severity="warn" :closable="false">
        {{ aksi.close_blockers.join(' ') }}
      </Message>
      <Message v-if="formError && !showPengaturan" severity="error" :closable="false">{{ formError }}</Message>

      <!-- Monitoring + pembukaan (hanya mode tersegel) -->
      <section class="pp-pg-info-card" aria-label="Monitoring penawaran vendor">
        <header class="pp-pg-info-card-head">
          <div>
            <h4><i class="pi pi-users" aria-hidden="true"></i> Monitoring Penawaran Vendor</h4>
            <p class="pp-pg-info-muted">{{ modeTerbuka ? 'Status pengiriman dan nilai yang sudah terlihat' : 'Status pengiriman tanpa membuka isi penawaran' }}</p>
          </div>
        </header>

        <div v-if="!modeTerbuka" class="pp-bd-sub">
          <header class="pp-bd-sub-head">
            <div>
              <h5>Pembukaan Penawaran</h5>
              <p>Subproses dalam tahap Bidding — bukan tahap timeline terpisah</p>
            </div>
            <span class="pp-pg-info-badge" :class="pembukaanTone === 'ok' ? 'pp-pg-info-badge--ok' : 'pp-pg-info-badge--warn'">{{ pembukaanLabel }}</span>
          </header>

          <p class="pp-bd-lock">
            <i class="pi pi-lock" aria-hidden="true"></i>
            Dokumen dan harga vendor masih tersegel selama pemasukan penawaran.
          </p>

          <div class="pp-bd-stat">
            <article>
              <span>Jenis dokumen</span>
              <strong>{{ pembukaan.jenis_dokumen || (duaFile ? 'Dua File' : 'Satu File') }}</strong>
            </article>
            <article>
              <span>Penawaran diterima</span>
              <strong>{{ pembukaan.diterima ?? register.length }} penawaran</strong>
            </article>
            <article>
              <span>Petugas pembukaan</span>
              <strong>{{ pembukaan.petugas || '—' }}</strong>
            </article>
          </div>

          <div class="pp-bd-reg-head">
            <h6>Register pembukaan</h6>
            <Button label="Lihat Register" size="small" outlined :disabled="!register.length" @click="showRegister = true" />
          </div>

          <div class="pp-pg-table-wrap">
            <table class="pp-pg-info-table">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Waktu submit</th>
                  <th>Status pembukaan</th>
                  <th>Nilai penawaran</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="!register.length">
                  <td colspan="5" class="pp-pg-info-muted">Belum ada penawaran yang masuk.</td>
                </tr>
                <tr v-for="row in register" :key="row.vendor_id">
                  <td>{{ row.nama }}</td>
                  <td>{{ tgl(row.dikirim_pada) }}</td>
                  <td>
                    <span class="pp-pg-info-badge" :class="row.status_pembukaan === 'dibuka' ? 'pp-pg-info-badge--ok' : 'pp-pg-info-badge--warn'">
                      {{ row.status_pembukaan === 'dibuka' ? 'Dibuka' : 'Tersegel' }}
                    </span>
                  </td>
                  <td>
                    <span v-if="nilaiTampil(row)">{{ nilaiTampil(row) }}</span>
                    <span v-else class="pp-bd-kunci"><i class="pi pi-lock" aria-hidden="true"></i> Terkunci</span>
                  </td>
                  <td>
                    <Button label="Terkunci" size="small" outlined disabled v-if="row.terkunci" />
                    <Button v-else label="Lihat" size="small" outlined @click="openModul(row.vendor_id)" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p v-if="duaFile" class="pp-bd-hint">
            Untuk skema 2 amplop, pembukaan harga tetap terkunci sampai evaluasi teknis dinyatakan memenuhi syarat (gate di tahap Evaluasi Harga).
          </p>

          <div class="pp-bd-field pp-bd-span">
            <label for="bd-catatan">Catatan pembukaan</label>
            <Textarea
              id="bd-catatan"
              v-model="catatan"
              rows="2"
              class="w-full"
              auto-resize
              :disabled="!canFinalisasi && pembukaan.status === 'belum'"
              placeholder="Catatan petugas atas hasil pembukaan (opsional)"
            />
          </div>
          <div class="pp-bd-foot">
            <Button label="Pratinjau BA / Register" size="small" outlined :disabled="!register.length" @click="showRegister = true" />
            <Button
              v-if="canFinalisasi"
              label="Finalisasi Pembukaan"
              size="small"
              :loading="busy"
              @click="onFinalisasi"
            />
          </div>
        </div>

        <div v-else class="pp-pg-table-wrap">
          <table class="pp-pg-info-table">
            <thead>
              <tr>
                <th>Vendor</th>
                <th>Waktu submit</th>
                <th>Nilai penawaran</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!register.length">
                <td colspan="4" class="pp-pg-info-muted">Belum ada penawaran yang masuk.</td>
              </tr>
              <tr v-for="row in register" :key="`live-${row.vendor_id}`">
                <td>{{ row.nama }}</td>
                <td>{{ tgl(row.dikirim_pada) }}</td>
                <td>{{ nilaiTampil(row) || '—' }}</td>
                <td>
                  <Button label="Lihat" size="small" outlined @click="openModul(row.vendor_id)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Partisipasi -->
      <section class="pp-pg-info-card" aria-label="Partisipasi vendor">
        <header class="pp-pg-info-card-head">
          <h4>Partisipasi vendor</h4>
          <strong class="pp-bd-pct">{{ partisipasi.persen || 0 }}%</strong>
        </header>
        <ProgressBar :value="partisipasi.persen || 0" class="pp-bd-bar" />
        <div class="pp-pg-table-wrap">
          <table class="pp-pg-info-table">
            <thead>
              <tr>
                <th>Vendor</th>
                <th>Status</th>
                <th>Revisi</th>
                <th>Pengiriman terakhir</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!(partisipasi.baris || []).length">
                <td colspan="5" class="pp-pg-info-muted">Belum ada penyedia terdaftar pada paket ini.</td>
              </tr>
              <tr v-for="row in partisipasi.baris" :key="row.vendor_id">
                <td>{{ row.nama }}</td>
                <td>
                  <span class="pp-pg-info-badge" :class="row.status === 'terkirim' ? 'pp-pg-info-badge--ok' : 'pp-pg-info-badge--warn'">
                    {{ row.status === 'terkirim' ? 'Terkirim' : 'Belum Submit' }}
                  </span>
                </td>
                <td>{{ row.status === 'terkirim' ? row.revisi || 1 : '—' }}</td>
                <td>{{ row.dikirim_pada ? tgl(row.dikirim_pada) : '—' }}</td>
                <td>
                  <Button label="Lihat Status" size="small" outlined @click="openModul(row.vendor_id)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <TahapAktualDialog
      v-model:visible="showAktual"
      mode="buka"
      :tahap-nama="tahap.tahap_nama"
      :tahap-nomor="tahapNomor"
      :tahap-total="tahapTotal"
      :jadwal-mulai="tahap.mulai"
      :jadwal-selesai="tahap.selesai"
      :loading="busy"
      @confirm="onAktualConfirm"
    />
    <TahapTutupDialog
      v-model:visible="showTutup"
      :tahap-nama="tahap.tahap_nama"
      :close-blockers="aksi.close_blockers || []"
      :close-saran="aksi.close_saran || []"
      :buka-berikutnya-nama="bukaBerikutnyaNama"
      :loading="busy"
      @confirm="onTutupConfirm"
    />

    <AppModalDialog
      v-model:visible="showPengaturan"
      variant="primary"
      icon="pi pi-cog"
      title="Ubah pengaturan Bidding"
      subtitle="Default dari metode paket — dapat diganti untuk paket ini"
      size="form"
    >
      <Message v-if="formError" severity="error" :closable="false" class="mb-2">{{ formError }}</Message>
      <div class="pp-bd-form">
        <div class="pp-bd-field">
          <label>Metode Pengadaan</label>
          <div class="pp-bd-ro">{{ metodeNama }}</div>
        </div>
        <div class="pp-bd-field">
          <label for="bd-skema">Skema amplop</label>
          <Select
            input-id="bd-skema"
            v-model="skema"
            :options="SKEMA_OPTS"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div class="pp-bd-field">
          <label for="bd-kerahasiaan">Kerahasiaan</label>
          <Select
            input-id="bd-kerahasiaan"
            v-model="kerahasiaan"
            :options="KERAHASIAAN_OPTS"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div class="pp-bd-field">
          <label for="bd-mulai">Mulai pemasukan</label>
          <DatePicker
            input-id="bd-mulai"
            v-model="mulai"
            show-time
            hour-format="24"
            date-format="dd/mm/yy"
            size="small"
            class="w-full"
            show-icon
          />
        </div>
        <div class="pp-bd-field">
          <label for="bd-selesai">Batas akhir pemasukan</label>
          <DatePicker
            input-id="bd-selesai"
            v-model="selesai"
            show-time
            hour-format="24"
            date-format="dd/mm/yy"
            size="small"
            class="w-full"
            show-icon
          />
        </div>
      </div>
      <p v-if="kerahasiaan === 'terbuka'" class="pp-bd-lock">
        <i class="pi pi-eye" aria-hidden="true"></i>
        Mode terbuka: isi penawaran terlihat segera setelah dikirim; vendor boleh merevisi sampai batas akhir.
      </p>
      <p v-else class="pp-bd-lock">
        <i class="pi pi-lock" aria-hidden="true"></i>
        Mode tersegel: isi tersembunyi sampai finalisasi pembukaan.
      </p>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showPengaturan = false" />
        <Button label="Simpan" icon="pi pi-save" size="small" :loading="busy" @click="onSimpan" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showRegister"
      variant="info"
      icon="pi pi-list"
      title="Register pembukaan"
      subtitle="Daftar penerimaan penawaran (isi tetap tersegel bila belum dibuka)"
      size="form"
    >
      <table class="pp-pg-info-table">
        <thead>
          <tr>
            <th>Vendor</th>
            <th>Waktu submit</th>
            <th>Status</th>
            <th>Nilai</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in register" :key="`reg-${row.vendor_id}`">
            <td>{{ row.nama }}</td>
            <td>{{ tgl(row.dikirim_pada) }}</td>
            <td>{{ row.status_pembukaan === 'dibuka' ? 'Dibuka' : 'Tersegel' }}</td>
            <td>{{ nilaiTampil(row) || 'Terkunci' }}</td>
          </tr>
        </tbody>
      </table>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined size="small" @click="showRegister = false" />
      </template>
    </AppModalDialog>
  </div>
</template>
