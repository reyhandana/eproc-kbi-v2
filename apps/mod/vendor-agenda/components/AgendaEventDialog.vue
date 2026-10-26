<script setup>
/**
 * Dialog detail kegiatan agenda — baca saja (tanpa simpan/ubah/hapus).
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Detail event: judul, paket_id, paket_kode, paket_judul, tahap_kode, uraian, mulai, selesai, all_day, warna, source. */
  detail: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:visible', 'open-paket']);

// Formatter tampilan SSOT.
const { formatDate } = useUtils();

/** Label rentang waktu; kegiatan sepanjang hari tanpa jam. */
const waktuLabel = computed(() => {
  const d = props.detail ?? {};
  if (!d.mulai) return '-';
  const fmt = d.all_day ? 'DM3Y' : 'HARI_DMY_JAM';
  const mulai = formatDate(d.mulai, fmt);
  const selesai = d.selesai ? formatDate(d.selesai, fmt) : '';
  return selesai && selesai !== mulai ? `${mulai} s/d ${selesai}` : mulai;
});
/** Label paket: kode + judul. */
const paketLabel = computed(() => [props.detail?.paket_kode, props.detail?.paket_judul].filter(Boolean).join(' — ') || '-');
/** Jenis entri untuk label. */
const jenisLabel = computed(() => (props.detail?.source === 'tahap' ? 'Tahap paket' : 'Kegiatan agenda'));
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="primary"
    icon="pi pi-calendar"
    title="Detail Agenda"
    :subtitle="jenisLabel"
    size="md"
    @update:visible="emit('update:visible', $event)"
  >
    <dl class="va-detail">
      <dt>Kegiatan</dt>
      <dd>
        <span class="va-dot" :style="{ background: detail.warna || undefined }" aria-hidden="true"></span>
        {{ detail.judul || '-' }}
      </dd>
      <dt>Paket</dt>
      <dd>{{ paketLabel }}</dd>
      <dt>Waktu</dt>
      <dd>{{ waktuLabel }}</dd>
      <template v-if="detail.uraian">
        <dt>Uraian</dt>
        <dd class="va-detail-uraian">{{ detail.uraian }}</dd>
      </template>
    </dl>

    <template #footer>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="emit('update:visible', false)" />
      <Button
        v-if="detail.paket_id"
        label="Buka Paket"
        icon="pi pi-external-link"
        size="small"
        @click="emit('open-paket')"
      />
    </template>
  </AppModalDialog>
</template>
