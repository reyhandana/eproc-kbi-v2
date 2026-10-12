<script setup>
/**
 * Kartu kehadiran penyedia (aanwijzing & beauty contest): status verifikasi, alasan, bukti, tombol kirim.
 */
import Button from 'primevue/button';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from '../RefStatusTag.vue';
import { KEHADIRAN } from './statusTone.js';

defineProps({
  /** Data kehadiran saya (null = belum mengirim). */
  kehadiran: { type: Object, default: null },
  /** Boleh mengirim/memperbarui (tahap berjalan & sesi belum selesai). */
  bisaKirim: { type: Boolean, default: false },
});
const emit = defineEmits(['kirim']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();
</script>

<template>
  <section class="pl-d-card">
    <h2 class="pl-d-card-title"><i class="pi pi-user-plus" aria-hidden="true"></i>Kehadiran Saya</h2>
    <template v-if="kehadiran?.status">
      <p><RefStatusTag v-bind="KEHADIRAN[kehadiran.status] || {}" /></p>
      <p v-if="kehadiran.alasan" class="pp-alasan">Alasan panitia: {{ kehadiran.alasan }}</p>
      <dl class="pl-d-dl">
        <dt>Dikirim</dt><dd>{{ kehadiran.waktu ? formatDate(kehadiran.waktu, 'HARI_DMY_JAM') : '—' }}</dd>
        <dt>Keterangan</dt><dd>{{ kehadiran.keterangan || '—' }}</dd>
        <dt>Bukti</dt><dd><a v-if="kehadiran.bukti_url" :href="kehadiran.bukti_url" target="_blank" rel="noopener">Lihat bukti</a><template v-else>—</template></dd>
      </dl>
    </template>
    <p v-else class="pp-muted">Anda belum mengirim kehadiran.</p>
    <div class="pp-footer">
      <span></span>
      <Button v-if="bisaKirim" :label="kehadiran?.status ? 'Perbarui Kehadiran' : 'Kirim Kehadiran'" icon="pi pi-send" size="small" @click="emit('kirim')" />
    </div>
  </section>
</template>
