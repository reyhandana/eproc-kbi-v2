<script setup>
/**
 * Panel ringkas generik: status, jadwal, pesan kunci, pintasan modul kerja bila can_act.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** Baris tahap dari proses_get. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Label tombol kerja (opsional override). */
  actionLabel: { type: String, default: '' },
});

const emit = defineEmits(['open-kerja']);

const { formatDate } = useUtils();

/** Status tahap. */
const status = computed(() => String(props.tahap?.status || 'pending'));
/** Label status Indonesia. */
const STATUS_LABEL = { pending: 'Menunggu', ongoing: 'Berjalan', closed: 'Selesai', skipped: 'Dilewati' };
/** Boleh buka modul kerja. */
const canAct = computed(() => props.tahap?.can_act === true);
/** Pesan terkunci. */
const kunci = computed(() => props.tahap?.kunci_pesan || null);
/** Label tombol. */
const btnLabel = computed(
  () => props.actionLabel || (props.tahap?.module_kerja_nama ? `Buka ${props.tahap.module_kerja_nama}` : 'Buka modul kerja'),
);

/** Format tanggal singkat. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}
</script>

<template>
  <div class="ppv-panel">
    <div class="ppv-panel-hero">
      <div class="ppv-panel-icon" aria-hidden="true">
        <i :class="tahap.module_kerja_icon || 'pi pi-info-circle'" />
      </div>
      <div class="min-w-0">
        <h2 class="ppv-panel-title">{{ tahap.tahap_nama }}</h2>
        <p class="ppv-panel-sub">
          Status: <strong>{{ STATUS_LABEL[status] || status }}</strong>
          <span aria-hidden="true"> · </span>
          Jadwal {{ tgl(tahap.mulai) }} – {{ tgl(tahap.selesai) }}
        </p>
      </div>
    </div>

    <Message v-if="kunci" severity="warn" :closable="false" class="ppv-panel-msg">{{ kunci }}</Message>

    <Message
      v-else-if="status === 'closed' && !canAct"
      severity="info"
      :closable="false"
      class="ppv-panel-msg"
    >
      Tahap ini sudah selesai. Tidak ada aksi lanjutan untuk Anda di sini.
    </Message>

    <Message
      v-else-if="status === 'ongoing' && !tahap.module_kerja"
      severity="info"
      :closable="false"
      class="ppv-panel-msg"
    >
      Tahap sedang berjalan. Pantau pengumuman dari panitia; aksi khusus belum tersedia di kertas kerja ini.
    </Message>

    <dl v-if="tahap.keterangan" class="ppv-dl">
      <dt>Catatan tahap</dt>
      <dd>{{ tahap.keterangan }}</dd>
    </dl>

    <div v-if="canAct" class="ppv-panel-actions">
      <Button
        :label="btnLabel"
        :icon="tahap.module_kerja_icon || 'pi pi-external-link'"
        size="small"
        @click="emit('open-kerja')"
      />
    </div>
  </div>
</template>
