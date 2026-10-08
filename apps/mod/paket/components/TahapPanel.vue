<script setup>
/**
 * Panel satu tahap: judul, status, jadwal, aksi tahap (Buka/Tutup/Lewati), tautan modul proses, dan ringkasan data.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import PengumumanBody from './stages/pengumuman/PengumumanBody.vue';
import AanwijzingPanel from './stages/aanwijzing/AanwijzingPanel.vue';
import NegoBody from './stages/klarifikasi_negosiasi/NegoBody.vue';
import PenetapanBody from './stages/penetapan_pemenang/PenetapanBody.vue';
import PenilaianBody from './stages/evaluasi_teknis/PenilaianBody.vue';
import SanggahBody from './stages/masa_sanggah/SanggahBody.vue';
import SpkBody from './stages/po_spk/SpkBody.vue';
import BcSesiBody from './stages/beauty_contest/BcSesiBody.vue';
import SphBody from './stages/penawaran_harga/SphBody.vue';
import TahapRingkasan from './TahapRingkasan.vue';
import { TAHAP_DESC, tahapIcon, tahapStatusLabel } from './prosesStatus.js';

const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Baris tahap dari proses_get. */
  tahap: { type: Object, required: true },
  /** Hasil tahap_get (null selama dimuat). */
  data: { type: Object, default: null },
  /** Sedang memuat ringkasan. */
  loading: { type: Boolean, default: false },
  /** Sedang menjalankan aksi tahap. */
  busy: { type: Boolean, default: false },
  /** Status paket (tahap hanya bisa dikelola saat paket berjalan). */
  paketStatus: { type: String, default: '' },
});
const emit = defineEmits(['open', 'close', 'skip', 'open-module', 'changed']);

// RBAC modul ini + formatter tampilan
const { can } = useRbac(props.moduleId);
const { formatDate } = useUtils();

/** Kode tahap aktif. */
const kode = computed(() => String(props.tahap.tahap_kode ?? ''));
/** Status tahap. */
const status = computed(() => String(props.tahap.paket_tahap_status ?? ''));
/** Paket sudah diumumkan dan belum selesai/dibatalkan. */
const paketAktif = computed(() => ['published', 'berjalan', 'evaluasi'].includes(props.paketStatus));
/** Tombol Buka: tahap menunggu + hak akses. */
const canOpen = computed(() => paketAktif.value && status.value === 'pending' && can(`stage_${kode.value}_open`));
/** Tombol Tutup: tahap berjalan + hak akses. */
const canClose = computed(() => paketAktif.value && status.value === 'ongoing' && can(`stage_${kode.value}_close`));
/** Tombol Lewati hanya untuk tahap opsional. */
const canSkip = computed(() => canClose.value && props.tahap.metode_tahap_wajib === false);

/** Tanggal pendek atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}
</script>

<template>
  <section class="pl-d-card">
    <div class="pd-panel-head">
      <div>
        <h2 class="pl-d-card-title"><i :class="tahapIcon(kode)" aria-hidden="true"></i>{{ tahap.tahap_nama }}</h2>
        <p class="pd-empty">{{ TAHAP_DESC[kode] || 'Tahapan proses pengadaan.' }}</p>
      </div>
      <div class="pd-panel-actions">
        <Button v-if="tahap.module_link" :label="`Buka ${tahap.module_link.label}`" icon="pi pi-external-link" severity="secondary" outlined size="small" @click="emit('open-module', tahap.module_link)" />
        <Button v-if="canOpen" label="Buka Tahap" icon="pi pi-play" size="small" :loading="busy" @click="emit('open')" />
        <Button v-if="canSkip" label="Lewati" icon="pi pi-step-forward" severity="secondary" outlined size="small" :loading="busy" @click="emit('skip')" />
        <Button v-if="canClose" label="Tutup Tahap" icon="pi pi-check" size="small" :loading="busy" @click="emit('close')" />
      </div>
    </div>

    <dl class="pl-d-dl">
      <dt>Status</dt><dd>{{ tahapStatusLabel(status) }}</dd>
      <dt>Dibuka</dt><dd>{{ tgl(tahap.paket_tahap_dibuka_pada) }}</dd>
      <dt>Ditutup</dt><dd>{{ tgl(tahap.paket_tahap_ditutup_pada) }}</dd>
      <dt>Sifat</dt><dd>{{ tahap.metode_tahap_wajib === false ? 'Opsional' : 'Wajib' }}</dd>
    </dl>

    <Message v-if="!paketAktif && status === 'pending'" severity="info" :closable="false">
      Tahap dapat dibuka setelah paket diumumkan.
    </Message>

    <!-- Pengumuman: pengumuman resmi, lampiran, terbit/tarik -->
    <PengumumanBody v-if="kode === 'pengumuman'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- Aanwijzing: panel interaktif sendiri (jadwal, hadir, forum, finalisasi, berkas) -->
    <AanwijzingPanel v-else-if="kode === 'aanwijzing'" :module-id="moduleId" :tahap="tahap" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- Beauty contest: sesi, daftar hadir, berita acara -->
    <BcSesiBody v-else-if="kode === 'beauty_contest'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- Pemasukan SPH: peserta, pemeriksaan, ronde -->
    <SphBody v-else-if="kode === 'penawaran_harga'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" @changed="emit('changed')" />
    <!-- Evaluasi teknis: matriks penilaian dinamis -->
    <PenilaianBody v-else-if="kode === 'evaluasi_teknis'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- Klarifikasi/negosiasi: peserta, detail negosiasi, berita acara -->
    <NegoBody v-else-if="kode === 'klarifikasi_negosiasi'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- Penetapan pemenang: ranking, rekomendasi, penetapan, detail pemenang -->
    <PenetapanBody v-else-if="kode === 'penetapan_pemenang'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- Masa sanggah: daftar sanggah, dokumen, keputusan -->
    <SanggahBody v-else-if="kode === 'masa_sanggah'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <!-- PO/SPK: kontrak, PO/SPK, termin, dokumen SPK -->
    <SpkBody v-else-if="kode === 'po_spk'" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :paket-aktif="paketAktif" @changed="emit('changed')" />
    <div v-else-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <TahapRingkasan v-else-if="data" :data="data" />
  </section>
</template>
