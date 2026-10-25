<script setup>
/**
 * Detail satu catatan: alasan, periode, bukti, dan tombol cabut.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import { useUtils } from '@/composables/useUtils';
import { labelJenis } from '../helpers.ts';
import RefStatusTag from './RefStatusTag.vue';

const props = defineProps({
  /** Dialog terlihat. */
  visible: { type: Boolean, default: false },
  /** Baris detail dari server. */
  row: { type: Object, default: null },
  /** Boleh mencabut. */
  canRevoke: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'revoke']);

const { formatDate } = useUtils();

/** Tanggal singkat atau strip. */
function tgl(value) {
  return value ? formatDate(value, 'DM3Y') : '—';
}

/** Periode sesuai jenis. */
const periode = computed(() => {
  const row = props.row ?? {};
  const akhir = row.vendor_blacklist_jenis === 'permanen' || !row.vendor_blacklist_selesai
    ? 'tanpa batas'
    : tgl(row.vendor_blacklist_selesai);
  return `${tgl(row.vendor_blacklist_mulai)} – ${akhir}`;
});

/** Masih boleh dicabut. */
const showRevoke = computed(() => props.canRevoke && props.row?.vendor_blacklist_status === 'active');
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="danger"
    icon="pi pi-ban"
    :title="row?.vendor_nama || 'Daftar hitam'"
    :subtitle="row?.vendor_kode || 'Detail sanksi'"
    size="form"
    dialog-class="vbl-dialog"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <div v-if="row" class="vbl-detail">
      <div class="vbl-detail-meta">
        <RefStatusTag :status="row.vendor_blacklist_status" />
        <strong>{{ labelJenis(row.vendor_blacklist_jenis) }}</strong>
        <span>{{ periode }}</span>
      </div>
      <dl class="vbl-dl">
        <dt>Alasan</dt>
        <dd>{{ row.vendor_blacklist_alasan }}</dd>
        <dt>Dicatat</dt>
        <dd>{{ row.pencatat_nama || '—' }} · {{ tgl(row.created_at) }}</dd>
        <template v-if="row.vendor_blacklist_status === 'revoked'">
          <dt>Alasan pencabutan</dt>
          <dd>{{ row.vendor_blacklist_cabut_alasan || '—' }}</dd>
          <dt>Dicabut</dt>
          <dd>{{ tgl(row.vendor_blacklist_cabut_at) }}</dd>
        </template>
      </dl>
      <AppDocumentPreview
        v-if="row.vendor_blacklist_bukti_path"
        :url="row.vendor_blacklist_bukti_path"
        :file-name="row.vendor_blacklist_bukti_nama"
        :mime-or-ext="row.vendor_blacklist_bukti_mime"
      />
      <p v-else class="vbl-empty-bukti">Belum ada bukti terlampir.</p>
    </div>
    <template #footer>
      <Button label="Tutup" severity="secondary" outlined @click="emit('update:visible', false)" />
      <Button
        v-if="showRevoke"
        label="Cabut daftar hitam"
        icon="pi pi-undo"
        severity="danger"
        @click="emit('revoke', row)"
      />
    </template>
  </AppModalDialog>
</template>
