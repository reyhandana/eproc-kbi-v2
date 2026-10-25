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
import { polaLabel } from './procReqStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Hasil approval_get: { tugas, proc_req, approval, aktivitas, boleh_memutuskan }. */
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
  approve: { title: 'Setujui Procurement Request', variant: 'success', icon: 'pi pi-check', label: 'Setujui', hint: 'Catatan bersifat opsional.' },
  kembali: { title: 'Kembalikan untuk revisi', variant: 'info', icon: 'pi pi-replay', label: 'Kembalikan', hint: 'Jelaskan bagian yang perlu diperbaiki pemohon.' },
  reject: { title: 'Tolak Procurement Request', variant: 'danger', icon: 'pi pi-times', label: 'Tolak', hint: 'Jelaskan alasan penolakan. Procurement Request yang ditolak tidak dapat diajukan ulang.' },
};

// ============================================================
// COMPUTED
// ============================================================
/** Header Procurement Request dari approval_get. */
const request = computed(() => props.data.proc_req ?? {});
/** Tugas approval yang sedang ditinjau. */
const tugas = computed(() => props.data.tugas ?? {});
/** Item pengadaan beserta sumber alokasinya. */
const itemRows = computed(() => (Array.isArray(request.value.items) ? request.value.items : []));
/** Mode multi ruang lingkup. */
const isMultiLingkup = computed(() => String(request.value.struktur_lingkup ?? '') === 'multi');
/** Kartu ruang lingkup. */
const lingkupRows = computed(() => (Array.isArray(request.value.lingkup) ? request.value.lingkup : []));
/** Jadwal tahapan dan persyaratan untuk tinjauan. */
const tahapRows = computed(() => (Array.isArray(request.value.tahap) ? request.value.tahap : []));
const syaratRows = computed(() => (Array.isArray(request.value.persyaratan) ? request.value.persyaratan : []));
const dokumenRows = computed(() => (Array.isArray(request.value.dokumen) ? request.value.dokumen : []));
const timUser = computed(() => (Array.isArray(request.value.tim) ? request.value.tim : []).filter((t) => t.peran === 'user'));
const timPengadaan = computed(() => (Array.isArray(request.value.tim) ? request.value.tim : []).filter((t) => t.peran === 'pengadaan'));
const vendorRows = computed(() => (Array.isArray(request.value.vendors) ? request.value.vendors : []));
const prNomors = computed(() => {
  const set = new Set();
  for (const it of itemRows.value) {
    for (const s of it.sources ?? []) {
      if (s.request_nomor) set.add(String(s.request_nomor));
    }
  }
  return [...set];
});

/** Sumber item sebagai teks: "PR-2026-0001 (3)" atau kode paket RUP. */
function sumberItem(it) {
  return (it.sources ?? [])
    .map((s) => `${s.request_nomor || s.plan_item_kode || s.plan_item_nama || 'Sumber'} (${Number(s.qty_alokasi)})`)
    .join(', ');
}

/** Item milik satu ruang lingkup. */
function itemsForLingkup(lingkupId) {
  const lid = String(lingkupId ?? '');
  return itemRows.value.filter((it) => String(it.paket_lingkup_id ?? '') === lid);
}

/** Label skema PO/SPK. */
function skemaLabel(v) {
  return String(v ?? '').toLowerCase() === 'spk' ? 'SPK' : 'PO';
}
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

/** Tanggal singkat selaras form. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

/** Label Ya/Tidak. */
function ynFlag(v) {
  return v ? 'Ya' : 'Tidak';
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
    localError.value = 'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan Procurement Request.';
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
          <h1 class="pl-d-title">{{ request.proc_req_judul }}</h1>
          <p v-if="request.proc_req_nomor" class="pl-d-kode">{{ request.proc_req_nomor }}</p>
          <p class="pl-d-sub">
            {{ request.unit_nama || 'Unit belum diisi' }}<span aria-hidden="true"> • </span>Tahun {{ request.tahun_anggaran || request.tahun || '—' }}<span aria-hidden="true"> • </span>{{ polaLabel(request.proc_req_pola) }}
          </p>
          <RefStatusTag :status="request.proc_req_status" />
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
            <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(request.hps) }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="!data.boleh_memutuskan" severity="info" :closable="false">
      Anda tidak sedang diminta memutuskan Procurement Request ini. Halaman ini hanya untuk dilihat.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Procurement Request</h2>
          <dl class="pl-d-dl">
            <dt>Pola</dt><dd>{{ polaLabel(request.proc_req_pola) }}</dd>
            <dt v-if="prNomors.length">Purchase Request</dt>
            <dd v-if="prNomors.length">{{ prNomors.join(', ') }}</dd>
            <dt>Metode</dt><dd>{{ dash(request.metode_nama) }}</dd>
            <dt>Struktur</dt>
            <dd>{{ isMultiLingkup ? 'Multi ruang lingkup' : 'Satu ruang lingkup' }}</dd>
            <template v-if="!isMultiLingkup">
              <dt>Jenis Pengadaan</dt><dd>{{ dash(request.jenis_pengadaan_nama) }}</dd>
              <dt>Kategori</dt><dd>{{ dash(request.kategori) }}</dd>
            </template>
            <dt>Sumber Anggaran</dt><dd>{{ dash(request.sumber_anggaran) }}</dd>
            <dt>Pagu</dt><dd>{{ money(request.pagu) }}</dd>
            <dt>HPS</dt><dd>{{ money(request.hps) }}</dd>
            <dt>Langkah persetujuan</dt><dd>{{ tugas.urutan ? `Langkah ${tugas.urutan}` : '—' }}</dd>
            <dt>Pemohon</dt>
            <dd class="pl-d-person">
              <template v-if="request.pemohon_nama"><UserAvatar :name="request.pemohon_nama" size="sm" />{{ request.pemohon_nama }}</template>
              <template v-else>—</template>
            </dd>
          </dl>
          <div class="pl-d-uraian">
            <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Deskripsi</span>
            <p>{{ request.proc_req_deskripsi || '—' }}</p>
          </div>
        </section>

        <section v-if="isMultiLingkup" class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-objects-column" aria-hidden="true"></i>Ruang Lingkup</h2>
          <p v-if="!lingkupRows.length" class="ap-timeline-empty">Belum ada ruang lingkup.</p>
          <div v-for="(L, li) in lingkupRows" :key="L.paket_lingkup_id || li" class="pl-d-lingkup" style="margin-bottom: 0.75rem">
            <strong>{{ li + 1 }}. {{ L.nama || 'Ruang lingkup' }}</strong>
            <p class="pl-sub" style="margin: 0.2rem 0 0.5rem">
              {{ dash(L.jenis_pengadaan_nama) }} · {{ dash(L.jenis_kontrak) }} · {{ skemaLabel(L.skema_pengikatan) }}
            </p>
            <div class="pl-table-scroll">
              <DataTable :value="itemsForLingkup(L.paket_lingkup_id)" data-key="proc_req_item_id" size="small">
                <template #empty><p class="ap-timeline-empty">Tidak ada item.</p></template>
                <Column header="Item">
                  <template #body="{ data: row }">
                    {{ row.nama }}
                    <span v-if="row.spesifikasi" class="pl-sub">{{ row.spesifikasi }}</span>
                  </template>
                </Column>
                <Column header="Qty"><template #body="{ data: row }">{{ Number(row.qty) }} {{ row.satuan || '' }}</template></Column>
                <Column header="Subtotal"><template #body="{ data: row }">{{ money(row.subtotal) }}</template></Column>
              </DataTable>
            </div>
          </div>
        </section>

        <section v-else class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Sumber &amp; Item</h2>
          <p v-if="!itemRows.length" class="ap-timeline-empty">Belum ada item.</p>
          <div v-else class="pl-table-scroll">
            <DataTable :value="itemRows" data-key="proc_req_item_id" size="small" class="pl-table pl-d-lingkup-table">
              <Column header="No" style="width: 3rem">
                <template #body="{ index }">{{ index + 1 }}</template>
              </Column>
              <Column header="Item">
                <template #body="{ data: row }">
                  {{ row.nama }}
                  <span v-if="row.spesifikasi" class="pl-sub">{{ row.spesifikasi }}</span>
                </template>
              </Column>
              <Column header="Qty"><template #body="{ data: row }">{{ Number(row.qty) }} {{ row.satuan || '' }}</template></Column>
              <Column header="Harga Satuan"><template #body="{ data: row }">{{ money(row.harga_satuan) }}</template></Column>
              <Column header="Subtotal"><template #body="{ data: row }">{{ money(row.subtotal) }}</template></Column>
              <Column header="Sumber"><template #body="{ data: row }">{{ sumberItem(row) || '—' }}</template></Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Rentang &amp; Jadwal</h2>
          <dl class="pl-d-dl">
            <dt>Mulai</dt><dd>{{ tgl(request.tgl_mulai) }}</dd>
            <dt>Selesai</dt><dd>{{ tgl(request.tgl_selesai) }}</dd>
            <dt>Pengumuman</dt><dd>{{ tgl(request.tgl_publish) }}</dd>
          </dl>
          <div class="pl-table-scroll">
            <DataTable :value="tahapRows" data-key="proc_req_tahap_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada tahapan.</p></div></template>
              <Column field="tahap_nama" header="Tahap" />
              <Column header="Mulai"><template #body="{ data }">{{ tgl(data.mulai) }}</template></Column>
              <Column header="Selesai"><template #body="{ data }">{{ tgl(data.selesai) }}</template></Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-check-square" aria-hidden="true"></i>Persyaratan</h2>
          <div class="pl-table-scroll">
            <DataTable :value="syaratRows" data-key="proc_req_persyaratan_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada persyaratan.</p></div></template>
              <Column header="Dipakai" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.dipilih) }}</template></Column>
              <Column field="nama" header="Persyaratan" />
              <Column header="Wajib" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.wajib) }}</template></Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pengadaan</h2>
          <div class="pl-table-scroll">
            <DataTable :value="dokumenRows" data-key="proc_req_dokumen_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada dokumen.</p></div></template>
              <Column field="jenis" header="Jenis" />
              <Column header="Nama"><template #body="{ data }">{{ dash(data.nama) }}</template></Column>
              <Column header="Publik" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.publik) }}</template></Column>
              <Column header="" style="width: 3rem">
                <template #body="{ data }">
                  <a v-if="data.url" :href="data.url" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Buka dokumen"><i class="pi pi-external-link" aria-hidden="true"></i></a>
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
          <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>Tim &amp; Penyedia</h2>
          <h3 class="pr-sub">Tim Pengadaan</h3>
          <p v-if="!timPengadaan.length" class="ap-timeline-empty">—</p>
          <ul v-else class="pl-d-activity">
            <li v-for="t in timPengadaan" :key="t.proc_req_tim_id"><UserAvatar :name="t.nama || t.username || ''" size="sm" /><strong>{{ t.nama || t.username }}</strong></li>
          </ul>
          <h3 class="pr-sub">Penyedia Diundang</h3>
          <p v-if="!vendorRows.length" class="ap-timeline-empty">—</p>
          <ul v-else class="pl-d-activity">
            <li v-for="v in vendorRows" :key="v.proc_req_vendor_id"><strong>{{ v.vendor_nama }}</strong></li>
          </ul>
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
      :subtitle="request.proc_req_judul"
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
