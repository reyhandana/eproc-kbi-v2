<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Judul modul untuk breadcrumb. */
  moduleTitle: { type: String, default: '' },
  /** Hasil approval_get: { tugas, paket, approval, boleh_memutuskan }. */
  data: { type: Object, required: true },
  /** Sedang mengirim keputusan. */
  busy: { type: Boolean, default: false },
  /** Galat server untuk dialog keputusan. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['back', 'decide']);

// ============================================================
// COMPOSABLES
// ============================================================
// Formatter tampilan
const { formatDate, formatRupiah } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Dialog keputusan terbuka. */
const dialogVisible = ref(false);
/** Keputusan yang sedang dikonfirmasi: approve | reject | kembali. */
const keputusan = ref('approve');
/** Catatan approver. */
const catatan = ref('');
/** Pesan validasi lokal. */
const localError = ref('');

/** Teks dan gaya dialog per keputusan. */
const KEPUTUSAN_META = {
  approve: { title: 'Setujui paket', variant: 'success', icon: 'pi pi-check', label: 'Setujui', hint: 'Catatan bersifat opsional.' },
  kembali: { title: 'Kembalikan untuk revisi', variant: 'info', icon: 'pi pi-replay', label: 'Kembalikan', hint: 'Jelaskan bagian yang perlu diperbaiki pemohon.' },
  reject: { title: 'Tolak paket', variant: 'danger', icon: 'pi pi-times', label: 'Tolak', hint: 'Jelaskan alasan penolakan. Paket yang ditolak tidak dapat diajukan ulang.' },
};

// ============================================================
// COMPUTED
// ============================================================
/** Paket RUP dari server. */
const paket = computed(() => props.data.paket ?? {});
/** Meta dialog aktif. */
const meta = computed(() => KEPUTUSAN_META[keputusan.value]);
/** Catatan wajib untuk tolak/kembalikan. */
const catatanWajib = computed(() => keputusan.value !== 'approve');
/** Pagu terpakai request (pagu − saldo). */
const terpakai = computed(() => Number(paket.value.plan_item_pagu ?? 0) - Number(paket.value.plan_item_saldo ?? 0));

// ============================================================
// HANDLERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Tanggal atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}

/** Buka dialog keputusan. */
function openDecision(value) {
  keputusan.value = value;
  catatan.value = '';
  localError.value = '';
  dialogVisible.value = true;
}

/** Validasi catatan lalu kirim keputusan ke induk. */
function confirmDecision() {
  localError.value = '';
  if (catatanWajib.value && catatan.value.trim().length < 3) {
    localError.value = 'Catatan wajib diisi (minimal 3 karakter).';
    return;
  }
  emit('decide', { keputusan: keputusan.value, catatan: catatan.value.trim() });
}

/** Tutup dialog (dipanggil induk setelah sukses). */
function closeDialog() {
  dialogVisible.value = false;
}

defineExpose({ closeDialog });
</script>

<template>
  <div class="drc-list-root">
    <div class="drc-shell">
      <!-- ── Header detail: kembali + breadcrumb + aksi keputusan ── -->
      <header class="drc-shell-header">
        <div class="drc-shell-header-text min-w-0">
          <div class="pl-topbar">
            <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
            <nav class="pl-breadcrumb" aria-label="Breadcrumb">
              <button type="button" class="pl-crumb-link" @click="emit('back')">{{ moduleTitle }}</button>
              <span aria-hidden="true">/</span>
              <span class="pl-crumb-current">Detail paket</span>
            </nav>
          </div>
        </div>
        <div v-if="data.boleh_memutuskan" class="drc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button label="Setujui" icon="pi pi-check" severity="success" size="small" @click="openDecision('approve')" />
          <Button label="Kembalikan" icon="pi pi-replay" severity="secondary" outlined size="small" @click="openDecision('kembali')" />
          <Button label="Tolak" icon="pi pi-times" severity="danger" outlined size="small" @click="openDecision('reject')" />
        </div>
      </header>

      <!-- ── Body ── -->
      <div class="drc-shell-body drc-shell-body--scroll">
        <section class="drc-card pl-hero">
          <div class="pl-hero-main">
            <h2 class="pl-hero-title">{{ paket.plan_item_nama }}</h2>
            <p class="pl-hero-sub">{{ paket.plan_item_unit || 'Unit belum diisi' }} · Tahun {{ paket.plan_tahun }}</p>
            <RefStatusTag :status="paket.plan_item_status" />
          </div>
          <div class="pl-hero-stats">
            <div><span class="pl-stat-label">Pagu</span><strong class="pl-stat-value">{{ money(paket.plan_item_pagu) }}</strong></div>
            <div><span class="pl-stat-label">Saldo</span><strong class="pl-stat-value">{{ money(paket.plan_item_saldo) }}</strong></div>
            <div><span class="pl-stat-label">Terpakai</span><strong class="pl-stat-value">{{ money(terpakai) }}</strong></div>
          </div>
        </section>

        <Message v-if="!data.boleh_memutuskan" severity="info" :closable="false">
          Anda tidak sedang diminta memutuskan paket ini. Halaman ini hanya untuk dilihat.
        </Message>

        <div class="pl-detail-grid">
          <section class="drc-card pl-block">
            <h3 class="pl-block-title">Informasi paket</h3>
            <dl class="pl-dl">
              <dt>Jenis pengadaan</dt><dd>{{ paket.jenis_pengadaan_nama || '—' }}</dd>
              <dt>Metode</dt><dd>{{ paket.metode_nama || '—' }}</dd>
              <dt>Sumber anggaran</dt><dd>{{ paket.plan_item_sumber_anggaran || '—' }}</dd>
              <dt>Penanggung jawab</dt><dd>{{ paket.plan_item_pic || '—' }}</dd>
              <dt>Target mulai pengadaan</dt><dd>{{ tgl(paket.plan_item_tgl_mulai_pengadaan) }}</dd>
              <dt>Target kontrak</dt><dd>{{ tgl(paket.plan_item_tgl_target_kontrak) }}</dd>
            </dl>
            <template v-if="paket.plan_item_uraian">
              <h4 class="pl-block-sub">Uraian</h4>
              <p class="pl-text">{{ paket.plan_item_uraian }}</p>
            </template>
            <template v-if="paket.plan_item_catatan">
              <h4 class="pl-block-sub">Catatan pemohon</h4>
              <p class="pl-text">{{ paket.plan_item_catatan }}</p>
            </template>
          </section>

          <section class="drc-card pl-block">
            <h3 class="pl-block-title">Riwayat persetujuan</h3>
            <ApprovalTimeline :approval="data.approval" />
          </section>
        </div>
      </div>
    </div>

    <!-- ── Dialog keputusan ── -->
    <AppModalDialog
      v-model:visible="dialogVisible"
      :variant="meta.variant"
      :icon="meta.icon"
      :title="meta.title"
      :subtitle="paket.plan_item_nama"
      size="sm"
    >
      <Message v-if="localError || error" severity="error" class="mb-3" :closable="false">{{ localError || error }}</Message>
      <label for="pa-catatan" class="block mb-1 text-sm font-semibold">
        Catatan<span v-if="catatanWajib"> (wajib)</span>
      </label>
      <Textarea id="pa-catatan" v-model="catatan" rows="4" auto-resize class="w-full" />
      <p class="mt-2 text-sm" style="color: var(--fw-text-muted, #64748b)">{{ meta.hint }}</p>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="dialogVisible = false" />
        <Button
          :label="meta.label"
          :icon="meta.icon"
          :severity="keputusan === 'reject' ? 'danger' : keputusan === 'approve' ? 'success' : undefined"
          :loading="busy"
          @click="confirmDecision"
        />
      </template>
    </AppModalDialog>
  </div>
</template>
