<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import { durationDays, relativeDays, utilisasiPersen } from '../../_shared/eprocDetailRules.ts';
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
  /** Hasil approval_get: { tugas, paket, approval, aktivitas, boleh_memutuskan }. */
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
/** Pagu terpakai request dan utilisasinya. */
const terpakai = computed(() => Number(paket.value.plan_item_pagu ?? 0) - Number(paket.value.plan_item_saldo ?? 0));
const utilisasi = computed(() => utilisasiPersen(paket.value.plan_item_pagu, paket.value.plan_item_saldo));
/** Durasi jadwal (hari) dan teks relatif tiap target. */
const tglSelesaiPengadaan = computed(
  () => paket.value.plan_item_tgl_selesai_pengadaan || paket.value.plan_item_tgl_target_kontrak,
);
const durasi = computed(() => durationDays(paket.value.plan_item_tgl_mulai_pengadaan, tglSelesaiPengadaan.value));
const mulaiRelatif = computed(() => relativeDays(paket.value.plan_item_tgl_mulai_pengadaan));
const selesaiRelatif = computed(() => relativeDays(tglSelesaiPengadaan.value));
const kontrakRelatif = computed(() => relativeDays(paket.value.plan_item_tgl_target_kontrak));
/** Aktivitas terakhir dari audit. */
const aktivitas = computed(() => props.data.aktivitas ?? []);

// ============================================================
// HANDLERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Tanggal panjang atau strip. */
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
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Paket</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ paket.plan_item_nama }}</h1>
          <p v-if="paket.plan_item_kode" class="pl-d-kode">{{ paket.plan_item_kode }}</p>
          <p class="pl-d-sub">{{ paket.plan_item_unit || 'Unit belum diisi' }}<span aria-hidden="true"> • </span>Tahun {{ paket.plan_tahun }}</p>
          <RefStatusTag :status="paket.plan_item_status" />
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
        <div class="pl-d-stats">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-database" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(paket.plan_item_pagu) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-wallet" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Terpakai</span><strong>{{ money(terpakai) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-chart-pie" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Saldo</span><strong>{{ money(paket.plan_item_saldo) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-chart-bar" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Utilisasi</span><strong>{{ utilisasi }}%</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="!data.boleh_memutuskan" severity="info" :closable="false">
      Anda tidak sedang diminta memutuskan paket ini. Halaman ini hanya untuk dilihat.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Paket</h2>
          <dl class="pl-d-dl">
            <dt>Jenis Pengadaan</dt><dd>{{ paket.jenis_pengadaan_nama || '—' }}</dd>
            <dt>Saran Metode Pengadaan</dt><dd>{{ paket.metode_nama || '—' }}</dd>
            <dt>Sumber Anggaran</dt><dd>{{ paket.plan_item_sumber_anggaran || '—' }}</dd>
            <dt>Penanggung Jawab</dt>
            <dd class="pl-d-person">
              <template v-if="paket.plan_item_pic"><UserAvatar :name="paket.plan_item_pic" size="sm" />{{ paket.plan_item_pic }}</template>
              <template v-else>—</template>
            </dd>
            <dt>Target Mulai Pengadaan</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(paket.plan_item_tgl_mulai_pengadaan) }}</dd>
            <dt>Target Selesai Pengadaan</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(paket.plan_item_tgl_selesai_pengadaan) }}</dd>
            <dt>Target Kontrak</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(paket.plan_item_tgl_target_kontrak) }}</dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Uraian</span>
            <p>{{ paket.plan_item_uraian || '—' }}</p>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal Pengadaan</h2>
          <div class="pl-d-tiles">
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Target Mulai Pengadaan</span>
                <strong>{{ tgl(paket.plan_item_tgl_mulai_pengadaan) }}</strong>
                <span class="pl-d-tile-sub">{{ mulaiRelatif }}</span>
              </div>
            </div>
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Target Selesai Pengadaan</span>
                <strong>{{ tgl(paket.plan_item_tgl_selesai_pengadaan) }}</strong>
                <span class="pl-d-tile-sub">{{ selesaiRelatif }}</span>
              </div>
            </div>
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-calendar" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Target Kontrak</span>
                <strong>{{ tgl(paket.plan_item_tgl_target_kontrak) }}</strong>
                <span class="pl-d-tile-sub">{{ kontrakRelatif }}</span>
              </div>
            </div>
            <div class="pl-d-tile">
              <span class="pl-d-tile-icon pl-d-tone--blue"><i class="pi pi-clock" aria-hidden="true"></i></span>
              <div>
                <span class="pl-d-tile-label">Durasi pengadaan</span>
                <strong>{{ durasi == null ? '—' : `${durasi} hari` }}</strong>
                <span class="pl-d-tile-sub">Dari mulai hingga kontrak</span>
              </div>
            </div>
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
