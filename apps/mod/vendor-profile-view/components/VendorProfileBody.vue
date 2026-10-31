<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import AppFilePreview from '@/components/ui/AppFilePreview.vue';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';
import VendorAvatar from './VendorAvatar.vue';
import VendorDokumenRiwayat from '../../_shared/VendorDokumenRiwayat.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus } from './vendorStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul halaman dari fw_modules.name. */
  pageTitle: { type: String, default: 'Detail Penyedia' },
  /** Subjudul dari fw_modules.description. */
  pageSubtitle: { type: String, default: '' },
  /** Bundel vendor_get (vendor, detail, dokumen, pengurus, bank, pengalaman, users, …). */
  row: { type: Object, required: true },
  /** Sedang menjalankan aksi. */
  busy: { type: Boolean, default: false },
  /** Tombol Kembali tampil (akun internal dengan daftar). */
  canBack: { type: Boolean, default: true },
});
const emit = defineEmits(['back', 'edit', 'submit', 'delete', 'verify-approve', 'verify-reject', 'compliance', 'blacklist', 'skor', 'tiket', 'resolve-tiket']);

// ============================================================
// COMPOSABLES
// ============================================================
// RBAC modul ini + form entry, formatter tampilan
const { can } = useRbac(props.moduleId);
const { can: canEntry } = useRbac('vendor-profile-edit');
const { formatDate, formatRupiah } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Menu popup Proses Lanjutan. */
const menuRef = ref(null);
/** Tab konten yang sedang terbuka. */
const activeTab = ref('ringkasan');

// ============================================================
// COMPUTED
// ============================================================
/** Vendor, detail, dan daftar anak dari bundel. */
const v = computed(() => props.row.vendor ?? {});
const d = computed(() => props.row.detail ?? {});
const status = computed(() => String(v.value.vendor_status ?? ''));
const isOwn = computed(() => Boolean(props.row.is_own_data));
const perorangan = computed(() => v.value.vendor_tipe === 'perorangan');

/** Ubah hanya bila status mengizinkan dan akun punya hak entry. */
const showEdit = computed(() => canEntry('staff_update') && canEditStatus(status.value, !isOwn.value));

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  const items = [];
  if (can('vendor_submit') && canSubmitStatus(status.value)) {
    items.push({
      label: status.value === 'rejected' ? 'Ajukan ulang verifikasi' : 'Ajukan verifikasi',
      icon: 'pi pi-send',
      command: () => emit('submit'),
    });
  }
  if (can('vendor_skor_submit') && status.value === 'active') {
    items.push({ label: 'Nilai kinerja', icon: 'pi pi-star', command: () => emit('skor') });
  }
  if (can('vendor_tiket_create')) {
    items.push({ label: 'Buat tiket helpdesk', icon: 'pi pi-ticket', command: () => emit('tiket') });
  }
  if (can('vendor_blacklist') && status.value === 'active') {
    items.push({ separator: true });
    items.push({ label: 'Daftar hitam', icon: 'pi pi-ban', class: 'pl-menu-danger', command: () => emit('blacklist') });
  }
  if (can('vendor_delete') && canDeleteStatus(status.value)) {
    if (!items.some((i) => i.separator)) items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => emit('delete') });
  }
  return items;
});

/** Model verifikasi aktif tenant + tombol verifikasi langsung di hero (hanya penyedia menunggu verifikasi). */
const model = computed(() => String(props.row.verification_model ?? 'drt_simple'));
const showSimpleVerify = computed(() => status.value === 'pending' && model.value === 'drt_simple' && can('vendor_verify'));
/** Tombol tinjauan kelengkapan. Disembunyikan bila penyedia sudah aktif. */
const canCompliance = computed(() => can('vendor_compliance_verify') && status.value !== 'active');
/** Sorot tombol saat penyedia memang menunggu review kepatuhan. */
const compliancePrimary = computed(() => status.value === 'pending' && model.value === 'compliance_review' && canCompliance.value);
/** Timeline approval tampil untuk onboarding bertahap atau bila instance pernah ada. */
const showApproval = computed(() => model.value === 'staged_onboarding' || (props.row.approval?.steps ?? []).length > 0);

/** Daftar anak per tab (kosong bila tidak ada). */
const users = computed(() => props.row.users ?? []);
const pengurus = computed(() => props.row.pengurus ?? []);
const bank = computed(() => props.row.bank ?? []);
const pengalaman = computed(() => props.row.pengalaman ?? []);
const dokumen = computed(() => props.row.dokumen ?? []);
const dokNib = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'nib'));
/** Satu baris NIB aktif (model satu data, bukan tabel). */
const nibRow = computed(() => dokNib.value[0] ?? null);
const dokIzin = computed(() => dokumen.value.filter((x) => (x.vendor_dokumen_kategori ?? 'izin') === 'izin'));
const dokAkta = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'akta'));
const alamatKantor = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'kantor') ?? null);
const alamatGudang = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'gudang') ?? null);
/** KBLI + nama dari master (fallback kode saja). */
const kbliRows = computed(() => {
  const enriched = props.row.kbli_rows;
  if (Array.isArray(enriched) && enriched.length) return enriched;
  const codes = Array.isArray(d.value.vendor_kbli) ? d.value.vendor_kbli : [];
  return codes.map((k) => ({ kbli_kode: String(k), kbli_nama: null }));
});
/** Riwayat, verifikasi, skor, tiket, blacklist dari bundel. */
const verifikasi = computed(() => props.row.verifikasi ?? []);
const skor = computed(() => props.row.skor ?? []);
const tiket = computed(() => props.row.tiket ?? []);
const blacklist = computed(() => props.row.blacklist ?? []);
const riwayat = computed(() => props.row.riwayat ?? []);
/** Versi dokumen yang panel riwayatnya terbuka. */
const riwayatId = ref('');
/** Berkas legalitas yang dipratinjau di panel kanan. */
const previewDocId = ref('');
/** Semua berkas tab legalitas (NIB, izin, akta). */
const legalDokumen = computed(() => [...dokNib.value, ...dokIzin.value, ...dokAkta.value]);
/** Baris berkas yang sedang dipratinjau. */
const previewDoc = computed(
  () => legalDokumen.value.find((d) => d.vendor_dokumen_id === previewDocId.value) ?? null,
);
/** Judul riwayat dari nama jenis versi yang dipilih. */
const riwayatJudul = computed(() => {
  const doc = dokumen.value.find((d) => d.vendor_dokumen_id === riwayatId.value);
  const nama = doc?.jenis_nama || doc?.vendor_dokumen_jenis || 'dokumen';
  return doc ? `Riwayat ${nama}` : '';
});

/** Alasan penolakan/pengembalian verifikasi terakhir (status Ditolak atau Draft hasil revisi). */
const alasanTolak = computed(() => {
  if (status.value !== 'rejected' && status.value !== 'draft') return '';
  const want = status.value === 'rejected' ? 'rejected' : 'correction';
  const last = verifikasi.value[0];
  return last && last.vendor_verifikasi_status === want && last.vendor_verifikasi_alasan ? String(last.vendor_verifikasi_alasan) : '';
});

// ============================================================
// HELPERS
// ============================================================
/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Tanggal panjang atau strip. */
function tgl(val) {
  return val ? formatDate(val, 'DMY') : '—';
}

/** Waktu pembaruan terakhir: tanggal panjang dan jam. */
function lastUpdate(val) {
  return val ? formatDate(val, 'DMY_JAM') : '—';
}

/** Periode sanksi: permanen tanpa tanggal akhir. */
function periodeBlacklist(b) {
  const permanen = b.vendor_blacklist_jenis === 'permanen' || !b.vendor_blacklist_selesai;
  const jenis = permanen ? 'Permanen' : 'Sementara';
  const akhir = permanen ? 'tanpa batas' : tgl(b.vendor_blacklist_selesai);
  return `${jenis} · ${tgl(b.vendor_blacklist_mulai)} – ${akhir}`;
}

/** Rupiah atau strip. */
function money(val) {
  return val == null || val === '' ? '—' : formatRupiah(Number(val));
}

/** Daftar teks digabung koma atau strip. */
function list(val) {
  return Array.isArray(val) && val.length ? val.join(', ') : '—';
}

/** Alamat satu baris dari blok alamat. */
function alamatText(a) {
  if (!a) return '—';
  return [a.jalan, a.blok, a.kota, a.kabupaten, a.provinsi, a.kode_pos].filter(Boolean).join(', ') || '—';
}

/** URL berkas bila ada (path storage atau tautan); kosong → tombol lihat disembunyikan. */
function fileHref(v) {
  const t = String(v ?? '').trim();
  return t !== '' ? t : null;
}

/** Pilih berkas untuk pratinjau di panel kanan. */
function selectPreview(doc) {
  const id = String(doc?.vendor_dokumen_id ?? '').trim();
  if (id) previewDocId.value = id;
}

/** Nama berkas untuk pratinjau viewer. */
function previewFileName(doc) {
  if (!doc) return '';
  return String(doc.jenis_nama || doc.vendor_dokumen_jenis || doc.vendor_dokumen_nomor || 'Berkas');
}

/** Baris subteks tanggal: terbit dan diperbarui. */
function docDateLines(doc) {
  const terbit = doc?.vendor_dokumen_tgl_terbit ? tgl(doc.vendor_dokumen_tgl_terbit) : '';
  const ubah = doc?.updated_at ? lastUpdate(doc.updated_at) : '';
  return { terbit, ubah };
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Label status tiket. */
const TIKET_LABEL = { open: 'Terbuka', in_progress: 'Diproses', resolved: 'Selesai', closed: 'Ditutup' };

/** Label keputusan verifikasi. */
const VERIFIKASI_LABEL = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak', in_review: 'Ditinjau', correction: 'Perbaikan' };

/** Rating rata-rata untuk kartu angka. */
const ratingText = computed(() => {
  const n = v.value.vendor_rating_rata;
  return n == null || n === '' ? '—' : Number(n).toLocaleString('id-ID', { maximumFractionDigits: 1 });
});

/** Tab isi profil, selaras pola request-view. */
const contentTabs = computed(() => {
  const usahaCount = pengalaman.value.length + bank.value.length + (perorangan.value ? 0 : pengurus.value.length);
  return [
    { id: 'ringkasan', label: 'Ringkasan', icon: 'pi pi-th-large' },
    { id: 'legalitas', label: 'Legalitas', icon: 'pi pi-id-card', count: dokumen.value.length },
    { id: 'usaha', label: 'Usaha', icon: 'pi pi-briefcase', count: usahaCount },
    { id: 'riwayat', label: 'Riwayat', icon: 'pi pi-history', count: riwayat.value.length },
  ];
});

/** Ganti penyedia → kembali ke tab Ringkasan. */
watch(
  () => v.value.vendor_id,
  () => {
    activeTab.value = 'ringkasan';
    riwayatId.value = '';
    previewDocId.value = '';
  },
);

/** Saat tab legalitas dibuka, pilih berkas pertama yang punya URL bila belum ada pilihan. */
watch(
  [activeTab, legalDokumen],
  () => {
    if (activeTab.value !== 'legalitas') return;
    if (previewDocId.value && legalDokumen.value.some((d) => d.vendor_dokumen_id === previewDocId.value)) return;
    const first = legalDokumen.value.find((d) => fileHref(d.vendor_dokumen_url)) ?? legalDokumen.value[0];
    previewDocId.value = first?.vendor_dokumen_id ?? '';
  },
  { immediate: true },
);
</script>

<template>
  <header class="pl-head">
    <div class="min-w-0">
      <h1 class="pl-title">{{ pageTitle }}</h1>
      <p v-if="pageSubtitle" class="pl-subtitle">{{ pageSubtitle }}</p>
    </div>
    <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
      <Button v-if="canBack" label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" aria-label="Kembali ke daftar penyedia" @click="emit('back')" />
      <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="emit('edit')" />
      <template v-if="showSimpleVerify">
        <Button label="Tolak" icon="pi pi-times" severity="danger" outlined size="small" :disabled="busy" @click="emit('verify-reject')" />
        <Button label="Verifikasi" icon="pi pi-check" size="small" class="rv-btn-primary" :loading="busy" @click="emit('verify-approve')" />
      </template>
      <Button
        v-if="canCompliance"
        label="Review Kepatuhan"
        icon="pi pi-shield"
        size="small"
        :outlined="!compliancePrimary"
        :class="compliancePrimary ? 'rv-btn-primary' : ''"
        :loading="busy"
        @click="emit('compliance')"
      />
      <Button
        v-if="menuItems.length"
        label="Proses Lanjutan"
        icon="pi pi-angle-down"
        icon-pos="right"
        size="small"
        severity="secondary"
        outlined
        :loading="busy"
        aria-haspopup="true"
        @click="toggleMenu"
      />
      <Menu ref="menuRef" :model="menuItems" popup />
    </div>
  </header>

  <section class="rv-ident pl-d-card">
    <div class="rv-ident-head">
      <div class="vpv-ident-main">
        <VendorAvatar :name="v.vendor_nama || ''" :logo-url="v.vendor_logo_url || ''" size="lg" />
        <div class="rv-ident-text min-w-0">
          <h2 class="rv-ident-title">{{ dash(v.vendor_nama) }}</h2>
          <p v-if="v.vendor_kode" class="rv-ident-nomor">{{ v.vendor_kode }}</p>
          <p class="rv-ident-sub">{{ perorangan ? 'Perorangan' : 'Badan usaha' }}<span aria-hidden="true"> • </span>NPWP {{ dash(v.vendor_npwp) }}</p>
        </div>
      </div>
      <div class="rv-ident-side">
        <div class="rv-ident-badges">
          <RefStatusTag :status="status" />
        </div>
      </div>
    </div>
    <p v-if="status === 'pending'" class="rv-meta-hint">
      <span class="rv-meta-lamp rv-meta-lamp--amber" aria-hidden="true" />
      <template v-if="model === 'staged_onboarding'">Penyedia sedang menjalani persetujuan bertahap.</template>
      <template v-else-if="model === 'compliance_review'">Penyedia menunggu review kepatuhan. Data tidak dapat diubah sampai ada keputusan.</template>
      <template v-else>Data penyedia sedang diverifikasi dan tidak dapat diubah sampai ada keputusan.</template>
    </p>
    <p v-else-if="status === 'draft'" class="rv-meta-hint">
      <span class="rv-meta-lamp rv-meta-lamp--amber" aria-hidden="true" />
      Penyedia masih draft. Lengkapi data, lalu pilih Proses Lanjutan → Ajukan verifikasi.
    </p>
  </section>

  <Message v-if="alasanTolak" severity="warn" :closable="false">
    {{ status === 'rejected' ? 'Verifikasi ditolak.' : 'Dikembalikan untuk diperbaiki.' }} Alasan: {{ alasanTolak }}. Perbaiki data lalu ajukan ulang.
  </Message>

  <section class="rv-kpis" aria-label="Ringkasan angka">
    <article class="rv-kpi">
      <span class="rv-kpi-icon rv-kpi-icon--orange" aria-hidden="true"><i class="pi pi-star" /></span>
      <div class="rv-kpi-body">
        <span class="rv-kpi-label">Rating</span>
        <strong class="rv-kpi-value">{{ ratingText }}</strong>
        <span class="rv-kpi-hint">Rata-rata kinerja</span>
      </div>
    </article>
    <article class="rv-kpi">
      <span class="rv-kpi-icon rv-kpi-icon--blue" aria-hidden="true"><i class="pi pi-file" /></span>
      <div class="rv-kpi-body">
        <span class="rv-kpi-label">Dokumen</span>
        <strong class="rv-kpi-value">{{ dokumen.length }}</strong>
        <span class="rv-kpi-hint">Legalitas tercatat</span>
      </div>
    </article>
    <article class="rv-kpi">
      <span class="rv-kpi-icon rv-kpi-icon--green" aria-hidden="true"><i class="pi pi-briefcase" /></span>
      <div class="rv-kpi-body">
        <span class="rv-kpi-label">Pengalaman</span>
        <strong class="rv-kpi-value">{{ pengalaman.length }}</strong>
        <span class="rv-kpi-hint">Kontrak tercatat</span>
      </div>
    </article>
    <article class="rv-kpi">
      <span class="rv-kpi-icon rv-kpi-icon--teal" aria-hidden="true"><i class="pi pi-users" /></span>
      <div class="rv-kpi-body">
        <span class="rv-kpi-label">PIC</span>
        <strong class="rv-kpi-value">{{ users.length }}</strong>
        <span class="rv-kpi-hint">Pengguna terhubung</span>
      </div>
    </article>
  </section>

  <nav class="rv-tabs-nav" role="tablist" aria-label="Bagian detail penyedia">
    <button
      v-for="t in contentTabs"
      :key="t.id"
      type="button"
      role="tab"
      class="rv-tab-btn"
      :class="{ 'rv-tab-btn--on': activeTab === t.id }"
      :aria-selected="activeTab === t.id"
      @click="activeTab = t.id"
    >
      <i :class="t.icon" aria-hidden="true"></i>
      <span>{{ t.label }}</span>
      <span v-if="t.count" class="rv-tab-count">({{ t.count }})</span>
    </button>
  </nav>

  <div v-show="activeTab === 'ringkasan'" class="rv-tab-body">
    <div class="rv-ringkasan-layout">
      <div class="rv-ringkasan-main">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i>Identitas</h2>
          <div class="rv-info-grid">
            <div class="rv-info-col">
              <div class="rv-info-row"><span class="rv-info-label">Kategori</span><span class="rv-info-value">{{ list(v.vendor_kategori) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Jenis pengadaan</span><span class="rv-info-value">{{ list(v.vendor_jenis) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Klasifikasi usaha</span><span class="rv-info-value">{{ list(v.vendor_klasifikasi_usaha) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Bidang usaha</span><span class="rv-info-value">{{ dash(d.vendor_bidang_usaha) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Wilayah layanan</span><span class="rv-info-value">{{ dash(d.vendor_wilayah_layanan) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Status PKP</span><span class="rv-info-value">{{ v.vendor_pkp ? 'PKP' : 'Non-PKP' }}</span></div>
            </div>
            <div class="rv-info-col">
              <div class="rv-info-row"><span class="rv-info-label">Email</span><span class="rv-info-value">{{ dash(v.vendor_email) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Telepon</span><span class="rv-info-value">{{ dash(v.vendor_telp) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">WhatsApp</span><span class="rv-info-value">{{ dash(v.vendor_wa) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Website</span><span class="rv-info-value">{{ dash(v.vendor_web) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Nama pada NPWP</span><span class="rv-info-value">{{ dash(v.vendor_npwp_nama) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Mata uang</span><span class="rv-info-value">{{ list(v.vendor_currency) }}</span></div>
            </div>
          </div>
        </section>
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-map-marker" aria-hidden="true"></i>Alamat</h2>
          <div class="rv-info-grid">
            <div class="rv-info-col">
              <div class="rv-info-row"><span class="rv-info-label">Kantor</span><span class="rv-info-value">{{ alamatText(alamatKantor) || dash(v.vendor_alamat) }}</span></div>
              <div class="rv-info-row"><span class="rv-info-label">Gudang</span><span class="rv-info-value">{{ alamatText(alamatGudang) }}</span></div>
            </div>
            <div class="rv-info-col">
              <div class="rv-info-row"><span class="rv-info-label">Wilayah</span><span class="rv-info-value">{{ [v.vendor_kecamatan, v.vendor_kabupaten, v.vendor_provinsi].filter(Boolean).join(', ') || '—' }}</span></div>
            </div>
          </div>
        </section>
      </div>
      <div class="rv-ringkasan-side">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>PIC</h2>
          <p v-if="!users.length" class="ap-timeline-empty">Belum ada PIC.</p>
          <ul v-else class="pl-d-activity">
            <li v-for="u in users" :key="u.vendor_user_id">
              <UserAvatar :name="u.nama || u.username || ''" size="md" />
              <div class="pl-d-act-main">
                <strong>{{ u.nama || u.username }}</strong>
                <span>{{ u.email || u.username }}{{ u.vendor_user_utama ? ' • Utama' : '' }}</span>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>

  <div v-show="activeTab === 'legalitas'" class="rv-tab-body rv-tab-body--legalitas">
    <div class="rv-legal-split">
      <div class="rv-legal-main">
    <section v-if="!perorangan" class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-id-card" aria-hidden="true"></i>NIB &amp; KBLI</h2>
      <div v-if="!nibRow" class="rv-empty">
        <i class="pi pi-box" aria-hidden="true"></i>
        <p>Belum ada NIB.</p>
      </div>
      <template v-else>
        <dl class="rv-nib-dl">
          <div>
            <dt>Nomor NIB</dt>
            <dd class="rv-nib-mono">{{ dash(nibRow.vendor_dokumen_nomor) }}</dd>
          </div>
          <div>
            <dt>Penerbit</dt>
            <dd>{{ dash(nibRow.vendor_dokumen_pemberi) }}</dd>
          </div>
          <div>
            <dt>Tanggal terbit</dt>
            <dd>{{ docDateLines(nibRow).terbit || '—' }}</dd>
          </div>
          <div>
            <dt>Diperbarui</dt>
            <dd>{{ docDateLines(nibRow).ubah || '—' }}</dd>
          </div>
          <div class="rv-nib-dl-aksi">
            <dt>Berkas</dt>
            <dd class="rv-nib-actions">
              <button
                v-if="fileHref(nibRow.vendor_dokumen_url)"
                type="button"
                class="pl-icon-btn"
                :class="{ 'pl-icon-btn--on': previewDocId === nibRow.vendor_dokumen_id }"
                aria-label="Pratinjau berkas NIB"
                @click="selectPreview(nibRow)"
              ><i class="pi pi-eye" aria-hidden="true"></i></button>
              <span v-else class="pl-sub">—</span>
              <button
                type="button"
                class="pl-icon-btn"
                :aria-label="`Riwayat ${nibRow.jenis_nama || nibRow.vendor_dokumen_nomor || 'NIB'}`"
                @click="riwayatId = riwayatId === nibRow.vendor_dokumen_id ? '' : nibRow.vendor_dokumen_id"
              ><i class="pi pi-history" aria-hidden="true"></i></button>
            </dd>
          </div>
        </dl>
        <div class="rv-kbli-block">
          <div class="rv-kbli-head">
            <h3 class="rv-kbli-title">Kegiatan Usaha (KBLI)</h3>
            <span class="rv-kbli-badge">{{ kbliRows.length }} KBLI</span>
          </div>
          <div class="pl-table-scroll">
            <DataTable :value="kbliRows" data-key="kbli_kode" size="small" striped-rows class="rv-table rv-table--compact">
              <template #empty>
                <div class="rv-empty rv-empty--in-table"><i class="pi pi-box" aria-hidden="true"></i><p>Belum ada KBLI.</p></div>
              </template>
              <Column field="kbli_kode" header="KBLI" style="width: 6.5rem" />
              <Column header="Bidang usaha">
                <template #body="{ data }">{{ dash(data.kbli_nama) }}</template>
              </Column>
            </DataTable>
          </div>
        </div>
      </template>
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Izin &amp; dokumen lainnya</h2>
      <div class="pl-table-scroll">
        <DataTable :value="dokIzin" data-key="vendor_dokumen_id" size="small" striped-rows class="rv-table rv-table--compact">
          <template #empty><div class="rv-empty rv-empty--in-table"><i class="pi pi-box" aria-hidden="true"></i><p>Belum ada izin.</p></div></template>
          <Column header="Dokumen" style="min-width: 8rem">
            <template #body="{ data }">
              <div class="rv-doc-cell">
                <span class="rv-doc-cell-main">{{ data.jenis_nama || data.vendor_dokumen_jenis || '—' }}</span>
                <span class="pl-sub">{{ dash(data.vendor_dokumen_nomor) }}</span>
              </div>
            </template>
          </Column>
          <Column header="Masa berlaku" style="min-width: 8.5rem">
            <template #body="{ data }">
              <div class="rv-doc-cell">
                <span class="rv-doc-cell-main">{{ tgl(data.vendor_dokumen_berlaku_sampai) || '—' }}</span>
                <span v-if="data.updated_at" class="pl-sub">Diperbarui {{ lastUpdate(data.updated_at) }}</span>
              </div>
            </template>
          </Column>
          <Column header="Aksi" style="width: 4.5rem">
            <template #body="{ data }">
              <button
                v-if="fileHref(data.vendor_dokumen_url)"
                type="button"
                class="pl-icon-btn"
                :class="{ 'pl-icon-btn--on': previewDocId === data.vendor_dokumen_id }"
                aria-label="Pratinjau berkas"
                @click="selectPreview(data)"
              ><i class="pi pi-eye" aria-hidden="true"></i></button>
              <span v-else class="pl-sub">—</span>
              <button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'izin'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button>
            </template>
          </Column>
        </DataTable>
      </div>
    </section>
    <section v-if="!perorangan" class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-book" aria-hidden="true"></i>Akta</h2>
      <div class="pl-table-scroll">
        <DataTable :value="dokAkta" data-key="vendor_dokumen_id" size="small" striped-rows class="rv-table rv-table--compact">
          <template #empty><div class="rv-empty rv-empty--in-table"><i class="pi pi-box" aria-hidden="true"></i><p>Belum ada akta.</p></div></template>
          <Column header="Dokumen" style="min-width: 8rem">
            <template #body="{ data }">
              <div class="rv-doc-cell">
                <span class="rv-doc-cell-main">{{ data.jenis_nama || data.vendor_dokumen_jenis || '—' }}</span>
                <span class="pl-sub">{{ dash(data.vendor_dokumen_nomor) }}</span>
              </div>
            </template>
          </Column>
          <Column header="Penerbit &amp; tanggal" style="min-width: 9rem">
            <template #body="{ data }">
              <div class="rv-doc-cell">
                <span class="rv-doc-cell-main">{{ dash(data.vendor_dokumen_pemberi) }}</span>
                <span v-if="docDateLines(data).terbit" class="pl-sub">Terbit {{ docDateLines(data).terbit }}</span>
                <span v-if="docDateLines(data).ubah" class="pl-sub">Diperbarui {{ docDateLines(data).ubah }}</span>
              </div>
            </template>
          </Column>
          <Column header="Aksi" style="width: 4.5rem">
            <template #body="{ data }">
              <button
                v-if="fileHref(data.vendor_dokumen_url)"
                type="button"
                class="pl-icon-btn"
                :class="{ 'pl-icon-btn--on': previewDocId === data.vendor_dokumen_id }"
                aria-label="Pratinjau berkas"
                @click="selectPreview(data)"
              ><i class="pi pi-eye" aria-hidden="true"></i></button>
              <span v-else class="pl-sub">—</span>
              <button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'akta'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button>
            </template>
          </Column>
        </DataTable>
      </div>
    </section>
    <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
      </div>
      <aside class="rv-legal-preview pl-d-card" aria-label="Pratinjau berkas legalitas">
        <h2 class="pl-d-card-title"><i class="pi pi-file-pdf" aria-hidden="true"></i>Pratinjau</h2>
        <div class="rv-legal-preview-pane">
          <AppFilePreview
            v-if="previewDoc && fileHref(previewDoc.vendor_dokumen_url)"
            :url="fileHref(previewDoc.vendor_dokumen_url) || ''"
            :file-name="previewFileName(previewDoc)"
            height="100%"
          />
          <p v-else class="rv-empty"><i class="pi pi-box" aria-hidden="true"></i> Pilih berkas dari tabel untuk pratinjau.</p>
        </div>
      </aside>
    </div>
  </div>

  <div v-show="activeTab === 'usaha'" class="rv-tab-body">
    <section v-if="!perorangan" class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Manajerial</h2>
      <div class="pl-table-scroll">
        <DataTable :value="pengurus" data-key="vendor_pengurus_id" size="small" striped-rows class="rv-table">
          <template #empty><div class="rv-empty rv-empty--in-table"><i class="pi pi-box" aria-hidden="true"></i><p>Belum ada data manajerial.</p></div></template>
          <Column field="nama" header="Nama" />
          <Column field="jabatan" header="Jabatan" />
          <Column field="jenis_kepemilikan" header="Kepemilikan" />
          <Column header="Saham"><template #body="{ data }">{{ data.saham == null ? '—' : `${data.saham}%` }}</template></Column>
          <Column header="Aksi" style="width: 5rem">
            <template #body="{ data }">
              <a v-if="fileHref(data.lampiran_url)" :href="fileHref(data.lampiran_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
              <span v-else>—</span>
            </template>
          </Column>
        </DataTable>
      </div>
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-credit-card" aria-hidden="true"></i>Pembayaran</h2>
      <div class="pl-table-scroll">
        <DataTable :value="bank" data-key="vendor_bank_id" size="small" striped-rows class="rv-table">
          <template #empty><div class="rv-empty rv-empty--in-table"><i class="pi pi-box" aria-hidden="true"></i><p>Belum ada rekening{{ d.vendor_rekening_bank ? ` (tercatat: ${d.vendor_rekening_bank})` : '' }}.</p></div></template>
          <Column field="nama_bank" header="Bank" />
          <Column field="nomor_rekening" header="Nomor rekening" />
          <Column field="pemilik" header="Pemilik" />
          <Column field="cabang" header="Cabang" />
        </DataTable>
      </div>
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-briefcase" aria-hidden="true"></i>Pengalaman</h2>
      <div class="pl-table-scroll">
        <DataTable :value="pengalaman" data-key="vendor_pengalaman_id" size="small" striped-rows class="rv-table">
          <template #empty><div class="rv-empty rv-empty--in-table"><i class="pi pi-box" aria-hidden="true"></i><p>Belum ada pengalaman.</p></div></template>
          <Column field="nama_kontrak" header="Kontrak" />
          <Column field="instansi" header="Instansi" />
          <Column field="tahun_selesai" header="Tahun" />
          <Column header="Nilai"><template #body="{ data }">{{ money(data.nilai) }}</template></Column>
          <Column header="Aksi" style="width: 5rem">
            <template #body="{ data }">
              <a v-if="fileHref(data.lampiran_url)" :href="fileHref(data.lampiran_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
              <span v-else>—</span>
            </template>
          </Column>
        </DataTable>
      </div>
    </section>
  </div>

  <div v-show="activeTab === 'riwayat'" class="rv-tab-body">
    <section v-if="showApproval" class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Persetujuan onboarding</h2>
      <ApprovalTimeline :approval="row.approval" />
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-verified" aria-hidden="true"></i>Riwayat verifikasi</h2>
      <p v-if="!verifikasi.length" class="ap-timeline-empty">Belum ada verifikasi.</p>
      <ul v-else class="pl-d-activity">
        <li v-for="x in verifikasi" :key="x.vendor_verifikasi_id">
          <span class="pl-d-act-icon" :class="x.vendor_verifikasi_status === 'approved' ? 'pl-d-act--success' : x.vendor_verifikasi_status === 'rejected' ? 'pl-d-act--danger' : 'pl-d-act--warn'">
            <i :class="x.vendor_verifikasi_status === 'approved' ? 'pi pi-check' : x.vendor_verifikasi_status === 'rejected' ? 'pi pi-times' : 'pi pi-clock'" aria-hidden="true"></i>
          </span>
          <div class="pl-d-act-main">
            <strong>{{ VERIFIKASI_LABEL[x.vendor_verifikasi_status] || x.vendor_verifikasi_status }}</strong>
            <span>{{ x.vendor_verifikasi_alasan || '—' }}</span>
          </div>
          <time class="pl-d-act-time">{{ formatDate(x.created_at, 'DMY_JAM') }}</time>
        </li>
      </ul>
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-star" aria-hidden="true"></i>Kinerja</h2>
      <p v-if="!skor.length" class="ap-timeline-empty">Belum ada penilaian.</p>
      <ul v-else class="pl-d-activity">
        <li v-for="s in skor" :key="s.vendor_skor_id">
          <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-star" aria-hidden="true"></i></span>
          <div class="pl-d-act-main">
            <strong>{{ s.vendor_skor_predikat || 'Penilaian' }}</strong>
            <span>{{ Object.entries(s.vendor_skor_indikator || {}).map(([k, val]) => `${k}: ${val}`).join(' • ') }}</span>
          </div>
          <time class="pl-d-act-time">{{ formatDate(s.created_at, 'DMY') }}</time>
        </li>
      </ul>
    </section>
    <section v-if="blacklist.length" class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-ban" aria-hidden="true"></i>Daftar hitam</h2>
      <ul class="pl-d-activity">
        <li v-for="b in blacklist" :key="b.vendor_blacklist_id">
          <span class="pl-d-act-icon pl-d-act--danger"><i class="pi pi-ban" aria-hidden="true"></i></span>
          <div class="pl-d-act-main">
            <strong>{{ b.vendor_blacklist_alasan }}</strong>
            <span>{{ periodeBlacklist(b) }}</span>
          </div>
        </li>
      </ul>
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-ticket" aria-hidden="true"></i>Helpdesk</h2>
      <p v-if="!tiket.length" class="ap-timeline-empty">Belum ada tiket.</p>
      <ul v-else class="pl-d-activity">
        <li v-for="t in tiket" :key="t.vendor_tiket_id">
          <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-ticket" aria-hidden="true"></i></span>
          <div class="pl-d-act-main">
            <strong>{{ t.vendor_tiket_judul }}</strong>
            <span>{{ TIKET_LABEL[t.vendor_tiket_status] || t.vendor_tiket_status }}</span>
          </div>
          <Button
            v-if="can('vendor_tiket_resolve') && t.vendor_tiket_status !== 'closed' && t.vendor_tiket_status !== 'resolved'"
            label="Selesaikan"
            size="small"
            text
            @click="emit('resolve-tiket', t, 'resolved')"
          />
        </li>
      </ul>
    </section>
    <section class="pl-d-card">
      <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Aktivitas terakhir</h2>
      <p v-if="!riwayat.length" class="ap-timeline-empty">Belum ada aktivitas.</p>
      <ul v-else class="pl-d-activity">
        <li v-for="r in riwayat.slice(0, 10)" :key="r.vendor_riwayat_id">
          <span class="pl-d-act-icon pl-d-act--info"><i class="pi pi-circle" aria-hidden="true"></i></span>
          <div class="pl-d-act-main">
            <strong>{{ r.vendor_riwayat_kejadian }}</strong>
            <span>{{ r.vendor_riwayat_catatan || '—' }}</span>
          </div>
          <time class="pl-d-act-time">{{ formatDate(r.created_at, 'DMY_JAM') }}</time>
        </li>
      </ul>
    </section>
  </div>
</template>

