<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Hasil approval_get: { tugas, request, approval, aktivitas, boleh_memutuskan }. */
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
  approve: { title: 'Setujui Purchase Request', variant: 'success', icon: 'pi pi-check', label: 'Setujui', hint: 'Catatan bersifat opsional.' },
  kembali: { title: 'Kembalikan untuk revisi', variant: 'info', icon: 'pi pi-replay', label: 'Kembalikan', hint: 'Jelaskan bagian yang perlu diperbaiki pemohon.' },
  reject: { title: 'Tolak Purchase Request', variant: 'danger', icon: 'pi pi-times', label: 'Tolak', hint: 'Jelaskan alasan penolakan. Purchase Request yang ditolak tidak dapat diajukan ulang.' },
};

// ============================================================
// COMPUTED
// ============================================================
/** Header Purchase Request dari approval_get. */
const request = computed(() => props.data.request ?? {});
/** Tugas approval yang sedang ditinjau. */
const tugas = computed(() => props.data.tugas ?? {});
/** Baris ruang lingkup (tanpa rincian harga; payload get hanya nama/uraian). */
const lingkup = computed(() => (Array.isArray(request.value.lingkup) ? request.value.lingkup : []));
/** Meta dialog aktif. */
const meta = computed(() => KEPUTUSAN_META[keputusan.value]);
/** Catatan wajib untuk tolak/kembalikan. */
const catatanWajib = computed(() => keputusan.value !== 'approve');
/** Aktivitas terakhir dari audit. */
const aktivitas = computed(() => props.data.aktivitas ?? []);

// ============================================================
// HANDLERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Teks atau strip. */
function dash(v) {
  const s = String(v ?? '').trim();
  return s === '' ? '—' : s;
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
    localError.value = 'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan Purchase Request.';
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
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Request</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-file-plus" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ request.request_judul }}</h1>
          <p v-if="request.request_nomor" class="pl-d-kode">{{ request.request_nomor }}</p>
          <p class="pl-d-sub">
            {{ request.unit_nama || 'Unit belum diisi' }}<span aria-hidden="true"> • </span>Tahun {{ request.tahun || '—' }}
          </p>
          <RefStatusTag :status="request.request_status" />
        </div>
      </div>

      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <template v-if="data.boleh_memutuskan">
            <Button label="Kembalikan" icon="pi pi-replay" severity="secondary" outlined size="small" @click="openDecision('kembali')" />
            <Button label="Tolak" icon="pi pi-times" severity="danger" outlined size="small" @click="openDecision('reject')" />
            <Button label="Setujui" icon="pi pi-check" severity="success" size="small" @click="openDecision('approve')" />
          </template>
        </div>
        <div class="pl-d-stats pl-d-stats--hps">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-calculator" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(request.request_hps) }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="!data.boleh_memutuskan" severity="info" :closable="false">
      Anda tidak sedang diminta memutuskan Purchase Request ini. Halaman ini hanya untuk dilihat.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Purchase Request</h2>
          <dl class="pl-d-dl">
            <dt>Judul</dt><dd>{{ dash(request.request_judul) }}</dd>
            <dt>Nomor</dt><dd>{{ dash(request.request_nomor) }}</dd>
            <dt>Unit</dt><dd>{{ dash(request.unit_nama) }}</dd>
            <dt>Metode</dt><dd>{{ dash(request.metode_nama) }}</dd>
            <dt>HPS</dt><dd>{{ money(request.request_hps) }}</dd>
            <dt>Langkah</dt><dd>{{ tugas.urutan ? `Langkah ${tugas.urutan}` : '—' }}</dd>
            <dt>Pemohon</dt>
            <dd class="pl-d-person">
              <template v-if="request.pemohon_nama"><UserAvatar :name="request.pemohon_nama" size="sm" />{{ request.pemohon_nama }}</template>
              <template v-else>—</template>
            </dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Deskripsi</span>
            <p>{{ request.request_deskripsi || '—' }}</p>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Ruang Lingkup</h2>
          <p v-if="!lingkup.length" class="ap-timeline-empty">Belum ada ruang lingkup.</p>
          <div v-else class="pl-table-scroll">
            <DataTable :value="lingkup" data-key="request_lingkup_id" size="small" class="pl-table pl-d-lingkup-table">
              <Column header="No" style="width: 3rem">
                <template #body="{ index }">{{ index + 1 }}</template>
              </Column>
              <Column field="request_lingkup_nama" header="Nama" />
              <Column field="request_lingkup_uraian" header="Uraian">
                <template #body="{ data: row }">{{ row.request_lingkup_uraian || '—' }}</template>
              </Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pendukung</h2>
          <div class="pl-d-empty">
            <i class="pi pi-folder-open" aria-hidden="true"></i>
            <p>Belum ada dokumen pendukung.</p>
            <span>Fitur melampirkan dokumen akan tersedia menyusul.</span>
          </div>
        </section>
      </div>

      <!-- ── Kolom kanan ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Persetujuan</h2>
          <ApprovalTimeline :approval="data.approval" />
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Aktivitas Terakhir</h2>
          <p v-if="!aktivitas.length" class="ap-timeline-empty">Belum ada aktivitas.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="(a, i) in aktivitas" :key="i">
              <span class="pl-d-act-icon" :class="`pl-d-act--${a.nada}`"><i :class="a.ikon" aria-hidden="true"></i></span>
              <div class="pl-d-act-main">
                <strong>{{ a.judul }}</strong>
                <span>Oleh {{ a.aktor_nama || 'Sistem' }}</span>
              </div>
              <time class="pl-d-act-time">{{ formatDate(a.waktu, 'DMY_JAM') }}</time>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <!-- ── Dialog keputusan ── -->
    <AppModalDialog
      v-model:visible="dialogVisible"
      :variant="meta.variant"
      :icon="meta.icon"
      :title="meta.title"
      :subtitle="request.request_judul"
      size="sm"
    >
      <Message v-if="localError || error" severity="error" class="mb-3" :closable="false">{{ localError || error }}</Message>
      <label for="ra-catatan" class="block mb-1 text-sm font-semibold">
        Catatan<span v-if="catatanWajib"> (wajib)</span>
      </label>
      <Textarea id="ra-catatan" v-model="catatan" rows="4" auto-resize class="w-full" />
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
