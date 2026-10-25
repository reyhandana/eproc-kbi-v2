<script setup>
/**
 * Kerangka panel kertas kerja satu tahap: hero (judul + aksi Buka/Tutup), peringatan hambatan, lalu isi tahap.
 * Dipakai tahap baru (GenericStage dan panel khusus berikutnya) agar tampilan & perilaku seragam.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import TahapSummaryAction from './TahapSummaryAction.vue';

const props = defineProps({
  /** Sedang memuat ringkasan tahap. */
  loading: { type: Boolean, default: false },
  /** Galat muat (pesan ramah pengguna). */
  loadError: { type: String, default: '' },
  /** Teks kecil di atas judul (mis. "Beauty Contest · Tahap berjalan"). */
  eyebrow: { type: String, default: '' },
  /** Hero bernada "hidup" (tahap sedang berlangsung). */
  live: { type: Boolean, default: false },
  /** Status tahap: pending | ongoing | closed | skipped. */
  status: { type: String, default: 'pending' },
  /** Paket berstatus boleh mengubah tahap. */
  paketAktif: { type: Boolean, default: true },
  /** Hambatan buka (tahap sebelumnya belum selesai, dst.). */
  openBlockers: { type: Array, default: () => [] },
  /** Hambatan keras tutup tahap. */
  closeBlockers: { type: Array, default: () => [] },
  /** Tombol Buka Tahap tampil (sudah memperhitungkan RBAC + server). */
  canOpen: { type: Boolean, default: false },
  /** Tombol Tutup Tahap tampil. */
  canClose: { type: Boolean, default: false },
  /** Aksi sedang berjalan. */
  busy: { type: Boolean, default: false },
  /** Judul dialog ringkasan tahap selesai. */
  summaryTitle: { type: String, default: '' },
  /** Catatan penutupan tahap. */
  summaryCatatan: { type: String, default: '' },
  /** Checklist yang ditampilkan di ringkasan. */
  summaryChecklist: { type: Array, default: () => [] },
  /** Info singkat di dialog ringkasan. */
  summaryInfo: { type: String, default: '' },
  /** Waktu aktual dibuka (ringkasan). */
  dibukaPada: { type: [String, Date], default: null },
  /** Waktu aktual ditutup (ringkasan). */
  ditutupPada: { type: [String, Date], default: null },
  /** Indeks tahap 1-based. */
  tahapNomor: { type: Number, default: 1 },
  /** Total tahap paket. */
  tahapTotal: { type: Number, default: 1 },
});

const emit = defineEmits(['buka', 'tutup']);

/** Pesan peringatan yang relevan untuk status saat ini (satu saja agar tidak ramai). */
const warning = computed(() => {
  if (!props.paketAktif) return { severity: 'info', text: 'Tahap dapat dibuka setelah paket diumumkan.' };
  if (props.status === 'pending' && props.openBlockers.length) {
    return { severity: 'warn', text: props.openBlockers.join(' ') };
  }
  if (props.status === 'ongoing' && props.closeBlockers.length) {
    return { severity: 'warn', text: `Sebelum menutup tahap: ${props.closeBlockers.join(' ')}` };
  }
  return null;
});
</script>

<template>
  <div class="pp-pg-info">
    <div v-if="loading" class="pp-pg-info-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else>
      <section class="pp-pg-info-hero" :class="{ 'pp-pg-info-hero--live': live }">
        <div class="pp-pg-info-hero-text">
          <span v-if="eyebrow" class="pp-pg-info-eyebrow">{{ eyebrow }}</span>
          <slot name="hero" />
        </div>
        <div class="pp-pg-info-actions">
          <Button v-if="canOpen" label="Buka Tahap" icon="pi pi-play" size="small" :loading="busy" @click="emit('buka')" />
          <Button
            v-if="canClose"
            label="Tutup Tahap"
            icon="pi pi-check"
            size="small"
            severity="success"
            :loading="busy"
            @click="emit('tutup')"
          />
          <TahapSummaryAction
            v-if="status === 'closed'"
            :title="summaryTitle || 'Ringkasan tahap'"
            :checklist="summaryChecklist"
            :info="summaryInfo"
            :catatan="summaryCatatan"
            :dibuka-pada="dibukaPada"
            :ditutup-pada="ditutupPada"
            :tahap-nomor="tahapNomor"
            :tahap-total="tahapTotal"
          />
          <slot name="actions" />
        </div>
      </section>

      <Message v-if="warning" :severity="warning.severity" :closable="false">{{ warning.text }}</Message>

      <slot />
    </template>

    <slot name="dialogs" />
  </div>
</template>
