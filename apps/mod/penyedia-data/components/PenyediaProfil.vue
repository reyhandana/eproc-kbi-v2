<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';
import VendorDokumenRiwayat from '../../_shared/VendorDokumenRiwayat.vue';
import { reviewStatusLabel } from '../../_shared/eprocVendorDokumenUi.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Grup menu dan label breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
  /** Hasil penyedia_get (bundel penyedia + kelengkapan + alasan koreksi). */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi. */
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['edit', 'submit', 'tiket']);

// ============================================================
// COMPOSABLES
// ============================================================
// RBAC modul ini + formatter tampilan
const { can } = useRbac(props.moduleId);
const { formatDate, formatRupiah } = useUtils();

// ============================================================
// KONSTANTA
// ============================================================
/** Langkah sidebar (id = tab vendor-edit bila ada); `badanOnly` disembunyikan untuk perorangan. */
const STEPS = [
  { id: 'ringkasan', label: 'Ringkasan Profil', icon: 'pi pi-chart-pie' },
  { id: 'identitas', label: 'Identitas', icon: 'pi pi-id-card', section: 'identitas' },
  { id: 'alamat', label: 'Alamat', icon: 'pi pi-map-marker', section: 'alamat' },
  { id: 'nib', label: 'NIB & KBLI', icon: 'pi pi-file', section: 'nib', badanOnly: true },
  { id: 'izin', label: 'Izin & Dokumen', icon: 'pi pi-verified', section: 'izin' },
  { id: 'akta', label: 'Akta', icon: 'pi pi-book', section: 'akta', badanOnly: true },
  { id: 'manajerial', label: 'Manajerial', icon: 'pi pi-sitemap', section: 'manajerial', badanOnly: true },
  { id: 'pembayaran', label: 'Pembayaran', icon: 'pi pi-credit-card', section: 'pembayaran' },
  { id: 'pengalaman', label: 'Pengalaman', icon: 'pi pi-briefcase', section: 'pengalaman' },
  { id: 'pic', label: 'PIC', icon: 'pi pi-users', section: 'pic' },
];

// ============================================================
// STATE
// ============================================================
/** Langkah aktif + menu aksi tambahan. */
const step = ref('ringkasan');
const menuRef = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Data penyedia + anak dari bundel. */
const v = computed(() => props.row.vendor ?? {});
const d = computed(() => props.row.detail ?? {});
const status = computed(() => String(v.value.vendor_status ?? ''));
const perorangan = computed(() => v.value.vendor_tipe === 'perorangan');
const dokumen = computed(() => props.row.dokumen ?? []);
const dokNib = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'nib'));
const dokIzin = computed(() => dokumen.value.filter((x) => (x.vendor_dokumen_kategori ?? 'izin') === 'izin'));
const dokAkta = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'akta'));
/** Versi dokumen yang panel riwayatnya terbuka. */
const riwayatId = ref('');
/** Judul riwayat dari nama jenis versi yang dipilih. */
const riwayatJudul = computed(() => {
  const doc = dokumen.value.find((d) => d.vendor_dokumen_id === riwayatId.value);
  const nama = doc?.jenis_nama || doc?.vendor_dokumen_jenis || 'dokumen';
  return doc ? `Riwayat ${nama}` : '';
});
const kbli = computed(() => (Array.isArray(d.value.vendor_kbli) ? d.value.vendor_kbli : []));
const users = computed(() => props.row.users ?? []);
const kantor = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'kantor') ?? null);
const gudang = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'gudang') ?? null);
const kel = computed(() => props.row.kelengkapan ?? { sections: [], percent: 0 });

/** Langkah yang berlaku (perorangan menyembunyikan NIB, Akta, Manajerial). */
const visibleSteps = computed(() => STEPS.filter((s) => !(s.badanOnly && perorangan.value)));
/** Status kelengkapan per langkah (kunci section server). */
function sectionOf(s) {
  return s.section ? (kel.value.sections ?? []).find((x) => x.key === s.section) : null;
}
/** Langkah aktif (objek). */
const current = computed(() => visibleSteps.value.find((s) => s.id === step.value) ?? visibleSteps.value[0]);

/** Langkah pertama yang belum lengkap (tujuan tombol Ubah Data dari Ringkasan Profil). */
const firstIncomplete = computed(() => visibleSteps.value.find((s) => s.section && sectionOf(s) && !sectionOf(s).complete)?.section ?? null);

/** Aksi menu tambahan. */
const menuItems = computed(() => (can('penyedia_tiket_create') ? [{ label: 'Buat tiket helpdesk', icon: 'pi pi-ticket', command: () => emit('tiket') }] : []));
/** Tombol ajukan: Draft/Ditolak; label "Ajukan Kembali" bila perlu verifikasi ulang / ditolak. */
const showSubmit = computed(() => Boolean(props.row.boleh_ajukan) && can('penyedia_submit'));
const submitLabel = computed(() => (props.row.perlu_verifikasi_ulang || status.value === 'rejected' ? 'Ajukan Kembali' : 'Ajukan Verifikasi'));
/** Penyedia Aktif/terkunci tidak bisa diubah (pending, blacklist). */
const canEdit = computed(() => Boolean(props.row.boleh_ubah));

// ============================================================
// HELPERS
// ============================================================
/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}
/** Tanggal singkat atau strip. */
function tgl(val) {
  return val ? formatDate(val, 'DMY') : '—';
}
/** Rupiah atau strip. */
function money(val) {
  return val == null || val === '' ? '—' : formatRupiah(Number(val));
}
/** URL berkas bila ada. */
function fileHref(val) {
  const t = String(val ?? '').trim();
  return t !== '' ? t : null;
}
/** Buka editor pada langkah tertentu. */
function edit(section) {
  emit('edit', section);
}
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <span class="pl-d-hero-icon"><i class="pi pi-building" aria-hidden="true"></i></span>
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ v.vendor_nama }}</h1>
          <p v-if="v.vendor_kode" class="pl-d-kode">{{ v.vendor_kode }}</p>
          <p class="pl-d-sub">{{ perorangan ? 'Perorangan' : 'Badan usaha' }}<span aria-hidden="true"> • </span>NPWP {{ dash(v.vendor_npwp) }}</p>
          <RefStatusTag :status="status" />
        </div>
      </div>
      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button v-if="canEdit" label="Ubah Data" icon="pi pi-pencil" outlined size="small" @click="edit(current.section || firstIncomplete || 'identitas')" />
          <Button v-if="showSubmit" :label="submitLabel" icon="pi pi-send" size="small" :loading="busy" @click="emit('submit')" />
          <Button v-if="menuItems.length" icon="pi pi-ellipsis-v" severity="secondary" outlined size="small" aria-label="Aksi lainnya" aria-haspopup="true" @click="(e) => menuRef?.toggle(e)" />
          <Menu ref="menuRef" :model="menuItems" popup />
        </div>
        <div class="pl-d-stats">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-chart-pie" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Kelengkapan</span><strong>{{ kel.percent }}%</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-file" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Dokumen</span><strong>{{ dokumen.length }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-users" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">PIC</span><strong>{{ users.length }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="row.alasan_koreksi" severity="warn" :closable="false">
      {{ status === 'rejected' ? 'Verifikasi ditolak.' : 'Dikembalikan untuk diperbaiki.' }} Alasan: {{ row.alasan_koreksi }}. Perbaiki data lalu ajukan kembali.
    </Message>
    <Message v-else-if="row.perlu_verifikasi_ulang" severity="warn" :closable="false">
      Anda mengubah data legalitas sehingga status kembali ke Draft. Periksa kelengkapan lalu <strong>ajukan kembali</strong> agar diverifikasi ulang.
    </Message>
    <Message v-else-if="status === 'pending'" severity="info" :closable="false">
      Data Anda sedang diverifikasi dan tidak dapat diubah sampai ada keputusan.
    </Message>
    <Message v-else-if="status === 'draft'" severity="info" :closable="false">
      Lengkapi data pada langkah di samping, lalu pilih <strong>{{ submitLabel }}</strong>.
    </Message>

    <div class="pd-layout">
      <!-- ── Sidebar langkah ── -->
      <nav class="pl-d-card" aria-label="Langkah profil">
        <ul class="pd-steps">
          <li v-for="(s, i) in visibleSteps" :key="s.id">
            <button type="button" class="pd-step" :class="{ 'pd-step--on': step === s.id }" :aria-current="step === s.id ? 'step' : undefined" @click="step = s.id">
              <span class="pd-step-num">{{ i + 1 }}</span>
              <span>{{ s.label }}</span>
              <span v-if="sectionOf(s)" class="pd-step-state" :class="{ 'pd-step-state--ok': sectionOf(s).complete }">
                <i v-if="sectionOf(s).complete" class="pi pi-check-circle" aria-hidden="true"></i>
                <template v-else>{{ sectionOf(s).filled }}/{{ sectionOf(s).total }}</template>
              </span>
            </button>
          </li>
        </ul>
      </nav>

      <!-- ── Panel konten ── -->
      <div class="pd-main">
        <!-- Ringkasan -->
        <section v-if="step === 'ringkasan'" class="pl-d-card">
          <div class="pd-panel-head"><h2 class="pl-d-card-title"><i class="pi pi-chart-pie" aria-hidden="true"></i>Ringkasan Profil</h2></div>
          <span class="pd-percent">{{ kel.percent }}%</span> <span class="pl-sub" style="display: inline">kelengkapan data</span>
          <div class="pd-bar" role="progressbar" :aria-valuenow="kel.percent" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${kel.percent}%` }"></span></div>
          <div v-for="s in visibleSteps.filter((x) => x.section)" :key="s.id" class="pd-check-row">
            <i :class="sectionOf(s)?.complete ? 'pi pi-check-circle' : 'pi pi-circle'" :style="{ color: sectionOf(s)?.complete ? 'var(--drc-success)' : 'var(--drc-text-muted)' }" aria-hidden="true"></i>
            <div class="min-w-0">
              <div class="pd-check-name">{{ s.label }}</div>
              <div v-if="sectionOf(s) && !sectionOf(s).complete" class="pd-check-miss">Belum lengkap: {{ sectionOf(s).missing.join(', ') }}</div>
            </div>
            <Button v-if="canEdit && sectionOf(s) && !sectionOf(s).complete" class="ml-auto" label="Lengkapi" size="small" text @click="edit(s.section)" />
          </div>
          <h3 class="vd-sub">Perubahan data setelah terverifikasi</h3>
          <ul class="pd-policy">
            <li>Kontak, alamat, rekening, PIC, pengalaman, serta logo/KOP langsung tersimpan.</li>
            <li>Nama, NPWP, NIB/KBLI, izin, akta, manajerial, dan berkas dokumen yang diubah mengembalikan status ke Draft dan perlu diverifikasi ulang.</li>
          </ul>
        </section>

        <!-- Identitas -->
        <section v-else-if="step === 'identitas'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-id-card" aria-hidden="true"></i>Identitas</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('identitas')" />
          </div>
          <dl class="pl-d-dl">
            <dt>Nama Penyedia</dt><dd>{{ dash(v.vendor_nama) }}</dd>
            <dt>Tipe</dt><dd>{{ perorangan ? 'Perorangan' : 'Badan usaha' }}</dd>
            <dt>NPWP</dt><dd>{{ dash(v.vendor_npwp) }}</dd>
            <dt>Nama pada NPWP</dt><dd>{{ dash(v.vendor_npwp_nama) }}</dd>
            <dt>Alamat NPWP</dt><dd>{{ dash(v.vendor_npwp_alamat) }}</dd>
            <dt>Status PKP</dt><dd>{{ v.vendor_pkp ? 'PKP' : 'Non-PKP' }}</dd>
            <dt>Kategori</dt><dd>{{ (v.vendor_kategori ?? []).join(', ') || '—' }}</dd>
            <dt>Klasifikasi Usaha</dt><dd>{{ (v.vendor_klasifikasi_usaha ?? []).join(', ') || '—' }}</dd>
            <dt>Bidang Usaha</dt><dd>{{ dash(d.vendor_bidang_usaha) }}</dd>
            <dt>Email</dt><dd>{{ dash(v.vendor_email) }}</dd>
            <dt>Telepon</dt><dd>{{ dash(v.vendor_telp) }}</dd>
            <dt>WhatsApp</dt><dd>{{ dash(v.vendor_wa) }}</dd>
            <dt>Website</dt><dd>{{ dash(v.vendor_web) }}</dd>
          </dl>
        </section>

        <!-- Alamat -->
        <section v-else-if="step === 'alamat'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-map-marker" aria-hidden="true"></i>Alamat</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('alamat')" />
          </div>
          <template v-for="(a, label) in { Kantor: kantor, Gudang: gudang }" :key="label">
            <h3 class="vd-sub">{{ label }}</h3>
            <p v-if="!a" class="ap-timeline-empty">Belum diisi.</p>
            <dl v-else class="pl-d-dl">
              <dt>Jalan</dt><dd>{{ dash(a.jalan) }}</dd>
              <dt>Kota/Kabupaten</dt><dd>{{ dash(a.kabupaten || a.kota) }}</dd>
              <dt>Provinsi</dt><dd>{{ dash(a.provinsi) }}</dd>
              <dt>Kode Pos</dt><dd>{{ dash(a.kode_pos) }}</dd>
            </dl>
          </template>
        </section>

        <!-- NIB & KBLI -->
        <section v-else-if="step === 'nib'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>NIB &amp; KBLI</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('nib')" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="dokNib" data-key="vendor_dokumen_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada NIB.</p></div></template>
              <Column field="vendor_dokumen_nomor" header="Nomor NIB" />
              <Column field="vendor_dokumen_pemberi" header="Pemberi Izin" />
              <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
              <Column header="Status"><template #body="{ data }"><span>{{ reviewStatusLabel(data.review_status) }}</span></template></Column>
              <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || data.vendor_dokumen_nomor || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
              <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
            </DataTable>
          </div>
          <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
          <h3 class="vd-sub">KBLI</h3>
          <p v-if="!kbli.length" class="ap-timeline-empty">Belum ada KBLI.</p>
          <ul v-else class="pd-chips"><li v-for="k in kbli" :key="k" class="pd-chip">{{ k }}</li></ul>
        </section>

        <!-- Izin -->
        <section v-else-if="step === 'izin'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-verified" aria-hidden="true"></i>Izin &amp; Dokumen</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('izin')" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="dokIzin" data-key="vendor_dokumen_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada izin.</p></div></template>
              <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
              <Column field="vendor_dokumen_nomor" header="Nomor" />
              <Column header="Berlaku s.d."><template #body="{ data }">{{ tgl(data.vendor_dokumen_berlaku_sampai) }}</template></Column>
              <Column header="Status"><template #body="{ data }"><span>{{ reviewStatusLabel(data.review_status) }}</span></template></Column>
              <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || data.vendor_dokumen_nomor || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
              <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
            </DataTable>
          </div>
          <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
        </section>

        <!-- Akta -->
        <section v-else-if="step === 'akta'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-book" aria-hidden="true"></i>Akta</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('akta')" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="dokAkta" data-key="vendor_dokumen_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada akta.</p></div></template>
              <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
              <Column field="vendor_dokumen_nomor" header="Nomor" />
              <Column field="vendor_dokumen_pemberi" header="Notaris" />
              <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
              <Column header="Status"><template #body="{ data }"><span>{{ reviewStatusLabel(data.review_status) }}</span></template></Column>
              <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || data.vendor_dokumen_nomor || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
              <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
            </DataTable>
          </div>
          <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
        </section>

        <!-- Manajerial -->
        <section v-else-if="step === 'manajerial'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Manajerial</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('manajerial')" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="row.pengurus ?? []" data-key="vendor_pengurus_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada data manajerial.</p></div></template>
              <Column field="nama" header="Nama" />
              <Column field="jabatan" header="Jabatan" />
              <Column field="jenis_kepemilikan" header="Kepemilikan" />
              <Column header="Saham"><template #body="{ data }">{{ data.saham == null ? '—' : `${data.saham}%` }}</template></Column>
              <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.lampiran_url)" :href="fileHref(data.lampiran_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
            </DataTable>
          </div>
        </section>

        <!-- Pembayaran -->
        <section v-else-if="step === 'pembayaran'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-credit-card" aria-hidden="true"></i>Pembayaran</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('pembayaran')" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="row.bank ?? []" data-key="vendor_bank_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada rekening.</p></div></template>
              <Column field="nama_bank" header="Bank" />
              <Column field="nomor_rekening" header="Nomor Rekening" />
              <Column field="pemilik" header="Pemilik" />
              <Column field="cabang" header="Cabang" />
            </DataTable>
          </div>
        </section>

        <!-- Pengalaman -->
        <section v-else-if="step === 'pengalaman'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-briefcase" aria-hidden="true"></i>Pengalaman</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('pengalaman')" />
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="row.pengalaman ?? []" data-key="vendor_pengalaman_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada pengalaman.</p></div></template>
              <Column field="nama_kontrak" header="Kontrak" />
              <Column field="instansi" header="Instansi" />
              <Column field="tahun_selesai" header="Tahun" />
              <Column header="Nilai"><template #body="{ data }">{{ money(data.nilai) }}</template></Column>
              <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.lampiran_url)" :href="fileHref(data.lampiran_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
            </DataTable>
          </div>
        </section>

        <!-- PIC -->
        <section v-else-if="step === 'pic'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>PIC</h2>
            <Button v-if="canEdit" class="pd-edit" label="Ubah" icon="pi pi-pencil" size="small" outlined @click="edit('pic')" />
          </div>
          <p v-if="!users.length" class="ap-timeline-empty">Belum ada PIC.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="u in users" :key="u.vendor_user_id">
              <UserAvatar :name="u.nama || u.username || ''" size="md" />
              <div class="pl-d-act-main"><strong>{{ u.nama || u.username }}</strong><span>{{ u.email || u.username }}{{ u.vendor_user_utama ? ' • Utama' : '' }}</span></div>
            </li>
          </ul>
        </section>

        <section v-if="step === 'ringkasan' && (row.approval?.steps ?? []).length" class="pl-d-card">
          <div class="pd-panel-head"><h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Persetujuan Onboarding</h2></div>
          <ApprovalTimeline :approval="row.approval" />
        </section>
      </div>
    </div>
  </div>
</template>
