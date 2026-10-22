<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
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
/** Pohon ruang lingkup + rincian kebutuhan. */
const lingkup = computed(() => (Array.isArray(request.value.lingkup) ? request.value.lingkup : []));
/** Dokumen pendukung PR. */
const dokumen = computed(() => (Array.isArray(request.value.dokumen) ? request.value.dokumen : []));
/** Field request_detail + fallback header. */
const reqExtra = computed(() => {
  const r = request.value;
  const d = r.detail && typeof r.detail === 'object' ? r.detail : {};
  return { ...d, request_lokasi: d.request_lokasi ?? r.request_lokasi };
});
/** HPS tampilan (header atau jumlah subtotal rincian). */
const hpsTampilan = computed(() => {
  const r = request.value;
  const dariHeader = r.request_hps;
  if (dariHeader != null && dariHeader !== '' && Number(dariHeader) > 0) return Number(dariHeader);
  const dariRincian = lingkup.value.reduce((sum, row) => sum + lingkupTotal(row), 0);
  return dariRincian > 0 ? dariRincian : dariHeader;
});
/** Selisih pagu − HPS. */
const selisih = computed(() => {
  const pagu = request.value.request_pagu;
  if (pagu == null || pagu === '') return null;
  return Number(pagu) - Number(hpsTampilan.value ?? 0);
});
const jadwalMulaiLabel = computed(() => {
  const d = reqExtra.value;
  if (d.request_tgl_mulai_pengadaan) return tgl(d.request_tgl_mulai_pengadaan);
  const legacy = String(d.request_target_pelaksanaan ?? '').trim();
  if (legacy && !d.request_tgl_selesai_pengadaan) return legacy;
  return '—';
});
const jadwalSelesaiLabel = computed(() => {
  const d = reqExtra.value;
  return d.request_tgl_selesai_pengadaan ? tgl(d.request_tgl_selesai_pengadaan) : '—';
});
const isLumpsumView = computed(() => {
  const s = String(reqExtra.value.request_jenis_kontrak ?? '').trim().toLowerCase();
  return s === 'lumsum' || s === 'lumpsum';
});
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

/** Tanggal tampilan. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}

/** Sumber anggaran CAPEX/OPEX. */
function formatSumberAnggaran(val) {
  const s = String(val ?? '').trim();
  if (!s) return '—';
  const low = s.toLowerCase();
  if (low === 'capex') return 'CAPEX';
  if (low === 'opex') return 'OPEX';
  return s;
}

/** Subtotal satu ruang lingkup. */
function lingkupTotal(row) {
  return (row?.items || []).reduce((sum, it) => sum + Number(it.request_lingkup_item_subtotal || 0), 0);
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
  <div class="ra-detail-shell">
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
        <div class="pl-d-stats">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-calculator" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(hpsTampilan) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-database" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(request.request_pagu) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-chart-pie" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Selisih Pagu</span><strong>{{ money(selisih) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-paperclip" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Dokumen</span><strong>{{ dokumen.length }}</strong></div>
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
        <section class="pl-d-card pl-d-card--approval-meta">
          <h2 class="pl-d-card-title"><i class="pi pi-check-circle" aria-hidden="true"></i>Konteks persetujuan</h2>
          <dl class="pl-d-dl">
            <dt>Langkah</dt><dd>{{ tugas.urutan ? `Langkah ${tugas.urutan}` : '—' }}</dd>
            <dt>Pemohon</dt>
            <dd class="pl-d-person">
              <template v-if="request.pemohon_nama"><UserAvatar :name="request.pemohon_nama" size="sm" />{{ request.pemohon_nama }}</template>
              <template v-else>—</template>
            </dd>
          </dl>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Request</h2>
          <div class="rv-fields rv-fields--2">
            <div class="rv-field">
              <span class="rv-label">Nomor Request</span>
              <div class="rv-value">{{ dash(request.request_nomor) }}</div>
            </div>
            <div class="rv-field">
              <span class="rv-label">Tanggal Pengajuan</span>
              <div class="rv-value rv-value--icon"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(request.request_tanggal) }}</div>
            </div>
            <div class="rv-field">
              <span class="rv-label">Unit Pemohon</span>
              <div class="rv-value">{{ dash(request.unit_nama) }}</div>
            </div>
            <div class="rv-field rv-span-2">
              <span class="rv-label">Nama Kegiatan</span>
              <div class="rv-value rv-value--strong">{{ dash(request.request_judul) }}</div>
            </div>
            <div class="rv-field rv-span-2 rv-field--area">
              <span class="rv-label">Deskripsi</span>
              <div class="rv-value">{{ request.request_deskripsi || '—' }}</div>
            </div>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Anggaran</h2>
          <div class="rv-fields rv-fields--2">
            <div class="rv-field">
              <span class="rv-label">Sumber Anggaran</span>
              <div class="rv-value">{{ formatSumberAnggaran(request.request_sumber_anggaran) }}</div>
            </div>
            <div class="rv-field">
              <span class="rv-label">Pagu Anggaran</span>
              <div class="rv-value rv-value--money">{{ money(request.request_pagu) }}</div>
            </div>
            <div class="rv-field">
              <span class="rv-label">HPS</span>
              <div class="rv-value rv-value--money">{{ money(hpsTampilan) }}</div>
              <span class="rv-hint">Total otomatis dari rincian kebutuhan.</span>
            </div>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal &amp; Pelaksanaan</h2>
          <div class="rv-fields rv-fields--2">
            <div class="rv-field rv-span-2">
              <span class="rv-label">Lokasi Pekerjaan</span>
              <div class="rv-value">{{ dash(reqExtra.request_lokasi) }}</div>
            </div>
            <div class="rv-field">
              <span class="rv-label">Target mulai pengadaan</span>
              <div class="rv-value rv-value--icon"><i class="pi pi-calendar" aria-hidden="true"></i>{{ jadwalMulaiLabel }}</div>
            </div>
            <div class="rv-field">
              <span class="rv-label">Target selesai pengadaan</span>
              <div class="rv-value rv-value--icon"><i class="pi pi-calendar" aria-hidden="true"></i>{{ jadwalSelesaiLabel }}</div>
            </div>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Lingkup &amp; Rincian</h2>
          <Message v-if="isLumpsumView" severity="info" :closable="false" class="rv-lumpsum-msg">
            Kontrak lumpsum: satu ruang lingkup dan satu baris kebutuhan. HPS = subtotal baris itu.
          </Message>
          <p v-if="!lingkup.length" class="ap-timeline-empty">Belum ada ruang lingkup.</p>
          <article v-for="(row, i) in lingkup" :key="row.request_lingkup_id || i" class="pl-d-lingkup">
            <p class="rv-lingkup-head">Ruang lingkup {{ i + 1 }}</p>
            <div class="rv-fields rv-fields--2 rv-lingkup-meta">
              <div class="rv-field rv-span-2">
                <span class="rv-label">Nama ruang lingkup</span>
                <div class="rv-value">{{ dash(row.request_lingkup_nama) }}</div>
              </div>
              <div class="rv-field rv-span-2 rv-field--area">
                <span class="rv-label">Uraian</span>
                <div class="rv-value">{{ row.request_lingkup_uraian || '—' }}</div>
              </div>
            </div>
            <p class="rv-rincian-head">Rincian kebutuhan</p>
            <div class="pl-table-scroll">
              <DataTable :value="row.items || []" data-key="request_lingkup_item_id" size="small">
                <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada rincian.</p></div></template>
                <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                <Column field="request_lingkup_item_nama" header="Barang/Jasa" />
                <Column field="request_lingkup_item_spesifikasi" header="Spesifikasi" />
                <Column header="Jumlah" style="width: 5rem">
                  <template #body="{ data }"><span class="pl-d-qty">{{ data.request_lingkup_item_qty ?? '—' }}</span></template>
                </Column>
                <Column field="request_lingkup_item_satuan" header="Satuan" style="width: 5.5rem" />
                <Column header="Harga satuan" style="width: 9rem">
                  <template #body="{ data }">{{ money(data.request_lingkup_item_harga_satuan) }}</template>
                </Column>
                <Column header="Subtotal" style="width: 8.5rem">
                  <template #body="{ data }">{{ money(data.request_lingkup_item_subtotal) }}</template>
                </Column>
              </DataTable>
            </div>
            <p class="pl-d-lingkup-total">Subtotal: <strong>{{ money(lingkupTotal(row)) }}</strong></p>
          </article>
          <p v-if="lingkup.length" class="pl-d-lingkup-total">Total HPS: <strong>{{ money(hpsTampilan) }}</strong></p>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pendukung</h2>
          <div class="pl-table-scroll">
            <DataTable :value="dokumen" data-key="request_dokumen_id" size="small">
              <template #empty>
                <div class="pl-d-empty rv-dokumen-empty">
                  <i class="pi pi-folder-open" aria-hidden="true"></i>
                  <p>Belum ada dokumen pendukung.</p>
                </div>
              </template>
              <Column field="request_dokumen_jenis" header="Jenis" style="min-width: 8rem" />
              <Column header="Nomor" style="min-width: 7rem">
                <template #body="{ data }">{{ dash(data.request_dokumen_nomor) }}</template>
              </Column>
              <Column header="Nama" style="min-width: 9rem">
                <template #body="{ data }">{{ dash(data.request_dokumen_nama) }}</template>
              </Column>
              <Column header="Tanggal" style="width: 7rem">
                <template #body="{ data }">{{ data.request_dokumen_tanggal ? tgl(data.request_dokumen_tanggal) : '—' }}</template>
              </Column>
              <Column header="Publik" style="width: 5.5rem">
                <template #body="{ data }">
                  <Tag v-if="data.request_dokumen_publik" value="Ya" severity="success" />
                  <span v-else class="pl-sub">Tidak</span>
                </template>
              </Column>
              <Column header="" style="width: 3.5rem">
                <template #body="{ data }">
                  <a
                    v-if="data.request_dokumen_url"
                    :href="data.request_dokumen_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="pl-icon-btn"
                    aria-label="Buka dokumen"
                  ><i class="pi pi-external-link" aria-hidden="true"></i></a>
                </template>
              </Column>
            </DataTable>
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
  </div>
</template>
