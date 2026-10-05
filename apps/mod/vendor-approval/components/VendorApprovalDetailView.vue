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
  /** Hasil approval_get: { tugas, vendor, approval, boleh_memutuskan }. */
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
const { formatDate } = useUtils();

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
  approve: { title: 'Setujui onboarding penyedia', variant: 'success', icon: 'pi pi-check', label: 'Setujui', hint: 'Catatan bersifat opsional.' },
  kembali: { title: 'Kembalikan untuk revisi', variant: 'info', icon: 'pi pi-replay', label: 'Kembalikan', hint: 'Jelaskan bagian yang perlu diperbaiki pemohon.' },
  reject: { title: 'Tolak penyedia', variant: 'danger', icon: 'pi pi-times', label: 'Tolak', hint: 'Jelaskan alasan penolakan. Penyedia yang ditolak dapat memperbaiki data lalu mengajukan ulang.' },
};

// ============================================================
// COMPUTED
// ============================================================
/** Data penyedia dari approval_get. */
const vendor = computed(() => props.data.vendor ?? {});
/** Tugas approval yang sedang ditinjau. */
const tugas = computed(() => props.data.tugas ?? {});
/** Daftar anak untuk tinjauan: dokumen, PIC, pengurus, rekening. */
const dokumenRows = computed(() => (Array.isArray(vendor.value.dokumen) ? vendor.value.dokumen : []));
const picRows = computed(() => (Array.isArray(vendor.value.pic) ? vendor.value.pic : []));
const pengurusRows = computed(() => (Array.isArray(vendor.value.pengurus) ? vendor.value.pengurus : []));
const bankRows = computed(() => (Array.isArray(vendor.value.bank) ? vendor.value.bank : []));
/** Meta dialog aktif. */
const meta = computed(() => KEPUTUSAN_META[keputusan.value]);
/** Catatan wajib untuk tolak/kembalikan. */
const catatanWajib = computed(() => keputusan.value !== 'approve');

// ============================================================
// HANDLERS
// ============================================================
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
    localError.value = 'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan penyedia.';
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
      <strong>Detail Penyedia</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-building" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ vendor.vendor_nama }}</h1>
          <p v-if="vendor.vendor_kode" class="pl-d-kode">{{ vendor.vendor_kode }}</p>
          <p class="pl-d-sub">NPWP {{ dash(vendor.vendor_npwp) }}<span aria-hidden="true"> • </span>{{ (vendor.vendor_kategori ?? []).join(', ') || 'Kategori belum diisi' }}</p>
          <RefStatusTag :status="vendor.vendor_status" />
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
      </div>
    </section>

    <Message v-if="!data.boleh_memutuskan" severity="info" :closable="false">
      Anda tidak sedang diminta memutuskan penyedia ini. Halaman ini hanya untuk dilihat.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Profil Penyedia</h2>
          <dl class="pl-d-dl">
            <dt>Nama</dt><dd>{{ dash(vendor.vendor_nama) }}</dd>
            <dt>Tipe</dt><dd>{{ vendor.vendor_tipe === 'perorangan' ? 'Perorangan' : 'Badan usaha' }}</dd>
            <dt>NPWP</dt><dd>{{ dash(vendor.vendor_npwp) }}</dd>
            <dt>Email</dt><dd>{{ dash(vendor.vendor_email) }}</dd>
            <dt>Telepon</dt><dd>{{ dash(vendor.vendor_telp) }}</dd>
            <dt>Kategori</dt><dd>{{ (vendor.vendor_kategori ?? []).join(', ') || '—' }}</dd>
            <dt>Langkah</dt><dd>{{ tugas.urutan ? `Langkah ${tugas.urutan}` : '—' }}</dd>
            <dt>Diajukan oleh</dt>
            <dd class="pl-d-person">
              <template v-if="vendor.pemohon_nama"><UserAvatar :name="vendor.pemohon_nama" size="sm" />{{ vendor.pemohon_nama }}</template>
              <template v-else>—</template>
            </dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-map-marker" aria-hidden="true"></i>Alamat</span>
            <p>{{ vendor.vendor_alamat || '—' }}</p>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Legalitas</h2>
          <p v-if="!dokumenRows.length" class="ap-timeline-empty">Belum ada dokumen.</p>
          <div v-else class="pl-table-scroll">
            <DataTable :value="dokumenRows" data-key="vendor_dokumen_id" size="small" class="pl-table pl-d-lingkup-table">
              <Column header="Jenis"><template #body="{ data: row }">{{ dash(row.vendor_dokumen_kategori || row.vendor_dokumen_jenis) }}</template></Column>
              <Column header="Nomor"><template #body="{ data: row }">{{ dash(row.vendor_dokumen_nomor) }}</template></Column>
              <Column header="Berlaku sampai"><template #body="{ data: row }">{{ row.vendor_dokumen_berlaku_sampai ? formatDate(row.vendor_dokumen_berlaku_sampai, 'DMY') : '—' }}</template></Column>
              <Column header="Berkas">
                <template #body="{ data: row }">
                  <a v-if="row.vendor_dokumen_url" :href="row.vendor_dokumen_url" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Buka dokumen">
                    <i class="pi pi-external-link" aria-hidden="true"></i>
                  </a>
                  <span v-else>—</span>
                </template>
              </Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>PIC, Pengurus &amp; Rekening</h2>
          <p v-if="!picRows.length && !pengurusRows.length && !bankRows.length" class="ap-timeline-empty">Belum ada data.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="(p, i) in picRows" :key="`pic-${i}`">
              <UserAvatar :name="p.nama || ''" size="md" />
              <div class="pl-d-act-main"><strong>{{ p.nama }}</strong><span>PIC{{ p.vendor_user_utama ? ' utama' : '' }} • {{ dash(p.email) }}</span></div>
            </li>
            <li v-for="(p, i) in pengurusRows" :key="`pg-${i}`">
              <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-id-card" aria-hidden="true"></i></span>
              <div class="pl-d-act-main"><strong>{{ p.nama || p.vendor_pengurus_nama }}</strong><span>{{ dash(p.jabatan || p.vendor_pengurus_jabatan) }}</span></div>
            </li>
            <li v-for="(b, i) in bankRows" :key="`bk-${i}`">
              <span class="pl-d-act-icon pl-d-act--success"><i class="pi pi-wallet" aria-hidden="true"></i></span>
              <div class="pl-d-act-main"><strong>{{ b.nama_bank || b.vendor_bank_nama || 'Rekening' }}</strong><span>{{ dash(b.nomor_rekening || b.vendor_bank_rekening) }}</span></div>
            </li>
          </ul>
        </section>
      </div>

      <!-- ── Kolom kanan ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Persetujuan</h2>
          <ApprovalTimeline :approval="data.approval" />
        </section>
      </div>
    </div>

    <!-- ── Dialog keputusan ── -->
    <AppModalDialog
      v-model:visible="dialogVisible"
      :variant="meta.variant"
      :icon="meta.icon"
      :title="meta.title"
      :subtitle="vendor.vendor_nama"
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
