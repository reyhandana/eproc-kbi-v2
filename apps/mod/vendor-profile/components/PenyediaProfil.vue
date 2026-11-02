<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import ApprovalTimeline from './ApprovalTimeline.vue';
import RefStatusTag from './RefStatusTag.vue';
import UserAvatar from './UserAvatar.vue';
import VendorAvatar from './VendorAvatar.vue';
import VendorDokumenRiwayat from '../../_shared/VendorDokumenRiwayat.vue';
import { reviewStatusLabel, reviewStatusTone } from '../../_shared/eprocVendorDokumenUi.js';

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
/** Langkah sidebar; 3 = Legalitas, 4 = Laporan (tab Pajak / Keuangan). */
const STEPS = [
  { id: 'ringkasan', label: 'Ringkasan Profil', icon: 'pi pi-chart-pie' },
  { id: 'identitas', label: 'Identitas', icon: 'pi pi-id-card', section: 'identitas' },
  { id: 'dokumen', label: 'Legalitas', icon: 'pi pi-folder', section: 'dokumen' },
  { id: 'laporan', label: 'Laporan', icon: 'pi pi-chart-bar', section: 'laporan' },
  { id: 'pic', label: 'PIC', icon: 'pi pi-users', section: 'pic', badanOnly: true },
  { id: 'alamat', label: 'Alamat', icon: 'pi pi-map-marker', section: 'alamat' },
  { id: 'pembayaran', label: 'Pembayaran', icon: 'pi pi-credit-card', section: 'pembayaran' },
  { id: 'pengalaman', label: 'Pengalaman', icon: 'pi pi-briefcase', section: 'pengalaman' },
];

/** Tab di dalam langkah Legalitas. */
const DOKUMEN_BAGIAN = [
  { id: 'nib', label: 'NIB', icon: 'pi pi-file', badanOnly: true },
  { id: 'akta', label: 'Akta', icon: 'pi pi-book', badanOnly: true },
  { id: 'izin', label: 'Izin lainnya', icon: 'pi pi-verified' },
  { id: 'manajerial', label: 'Manajerial', icon: 'pi pi-sitemap', badanOnly: true },
];

/** Tab di dalam langkah Laporan. */
const LAPORAN_BAGIAN = [
  { id: 'pajak', label: 'Pajak', icon: 'pi pi-percentage' },
  { id: 'keuangan', label: 'Keuangan', icon: 'pi pi-wallet' },
];

// ============================================================
// STATE
// ============================================================
/** Langkah aktif + menu aksi tambahan. */
const step = ref('ringkasan');
/** Tab legalitas aktif (NIB / Akta / Izin lainnya / Manajerial). */
const dokumenTab = ref('nib');
/** Tab laporan aktif (Pajak / Keuangan). */
const laporanTab = ref('pajak');
const menuRef = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Data penyedia + anak dari bundel. */
const v = computed(() => props.row.vendor ?? {});
const d = computed(() => props.row.detail ?? {});
const status = computed(() => String(v.value.vendor_status ?? ''));
/** Kolom identitas yang berubah: diubah | peninjauan. */
const ubah = computed(() => props.row.ubah ?? {});
const perorangan = computed(() => v.value.vendor_tipe === 'perorangan');
const dokumen = computed(() => props.row.dokumen ?? []);
const dokNib = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'nib'));
/** NIB utama (baris pertama) untuk panel baca. */
const nibRow = computed(() => dokNib.value[0] ?? null);
const dokIzin = computed(() => dokumen.value.filter((x) => (x.vendor_dokumen_kategori ?? 'izin') === 'izin'));
const dokAkta = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'akta'));
const dokPajak = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'pajak'));
const dokKeuangan = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'keuangan'));
/** Versi dokumen yang panel riwayatnya terbuka. */
const riwayatId = ref('');
/** Tutup riwayat saat pindah langkah agar panel tidak menempel di bagian lain. */
watch(step, () => {
  riwayatId.value = '';
});
/** Perorangan tidak punya langkah PIC. */
watch(perorangan, (ya) => {
  if (ya && step.value === 'pic') step.value = 'ringkasan';
});
/** Judul riwayat dari nama jenis versi yang dipilih. */
const riwayatJudul = computed(() => {
  const doc = dokumen.value.find((d) => d.vendor_dokumen_id === riwayatId.value);
  const nama = doc?.jenis_nama || doc?.vendor_dokumen_jenis || 'dokumen';
  return doc ? `Riwayat ${nama}` : '';
});
/** KBLI + nama dari master (fallback ke kode saja). */
const kbliRows = computed(() => {
  const enriched = props.row.kbli_rows;
  if (Array.isArray(enriched) && enriched.length) return enriched;
  const codes = Array.isArray(d.value.vendor_kbli) ? d.value.vendor_kbli : [];
  return codes.map((k) => ({ kbli_kode: String(k), kbli_nama: null }));
});
const users = computed(() => props.row.users ?? []);
const kantor = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'kantor') ?? null);
const gudang = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'gudang') ?? null);
const kel = computed(() => props.row.kelengkapan ?? { sections: [], percent: 0 });
/** Rekening dan pengalaman untuk penanda checklist opsional (selaras kelengkapan server). */
const bankRows = computed(() => props.row.bank ?? []);
const pengalamanRows = computed(() => props.row.pengalaman ?? []);

/** Langkah yang berlaku. */
const visibleSteps = computed(() => STEPS.filter((s) => !(s.badanOnly && perorangan.value)));
/** Tab dokumen yang tampil (perorangan tanpa NIB/akta/manajerial). */
const dokumenBagian = computed(() => DOKUMEN_BAGIAN.filter((b) => !(b.badanOnly && perorangan.value)));
/** Tab laporan (Pajak / Keuangan). */
const laporanBagian = computed(() => LAPORAN_BAGIAN);
/** Pastikan tab dokumen valid saat tipe/isi berubah. */
watch(
  dokumenBagian,
  (list) => {
    if (!list.some((b) => b.id === dokumenTab.value)) {
      dokumenTab.value = list[0]?.id || 'izin';
    }
  },
  { immediate: true },
);
/** Gabung kelengkapan beberapa kunci bagian menjadi satu status langkah. */
function mergeSections(keys) {
  const parts = keys.map((k) => (kel.value.sections ?? []).find((x) => x.key === k)).filter(Boolean);
  const filled = parts.reduce((a, p) => a + Number(p.filled ?? 0), 0);
  const total = parts.reduce((a, p) => a + Number(p.total ?? 0), 0);
  const missing = parts.flatMap((p) => (Array.isArray(p.missing) ? p.missing : []));
  return { filled, total, complete: total > 0 && missing.length === 0, missing };
}
/** Status bagian profil opsional (pembayaran/pengalaman) bila belum ada di payload kelengkapan. */
function optionalProfileSection(key) {
  if (key === 'pembayaran') {
    const ok = bankRows.value.length > 0;
    return { filled: ok ? 1 : 0, total: 1, complete: ok, missing: ok ? [] : ['Rekening bank'] };
  }
  if (key === 'pengalaman') {
    const ok = pengalamanRows.value.length > 0;
    return { filled: ok ? 1 : 0, total: 1, complete: ok, missing: ok ? [] : ['Pengalaman kerja'] };
  }
  return null;
}
/** Berkas satu tab legalitas atau laporan. */
function dokumenBagianId(id) {
  if (id === 'nib') return dokNib.value;
  if (id === 'akta') return dokAkta.value;
  if (id === 'izin') return dokIzin.value;
  if (id === 'pajak') return dokPajak.value;
  if (id === 'keuangan') return dokKeuangan.value;
  return [];
}

/** Versi pada tab ini yang diminta direvisi petugas. */
function revisiPada(id) {
  return dokumenBagianId(id).filter((doc) => String(doc.review_status ?? '') === 'revision_required');
}

/** Semua berkas perlu revisi pada langkah Legalitas atau Laporan. */
function revisiLangkah(stepId) {
  const bagian = stepId === 'dokumen' ? dokumenBagian.value : stepId === 'laporan' ? laporanBagian.value : [];
  return bagian.flatMap((b) => revisiPada(b.id).map((doc) => ({ doc, bagian: b.label })));
}

/** Langkah sidebar punya berkas yang masih diminta revisi. */
function stepPunyaRevisi(s) {
  return revisiLangkah(s.id).length > 0;
}

/** Ada berkas yang dikembalikan petugas. */
const adaDokumenRevisi = computed(() => dokumen.value.some((doc) => String(doc.review_status ?? '') === 'revision_required'));
/** Tab pertama yang berisi berkas perlu revisi. */
function tabRevisiPertama() {
  const urutan = ['nib', 'akta', 'izin', 'pajak', 'keuangan', 'ktp'];
  const ketemu = urutan.find((id) => dokumenBagianId(id).some((doc) => String(doc.review_status ?? '') === 'revision_required'));
  return ketemu || 'nib';
}

/** Nama tampilan berkas yang diminta revisi. */
function namaRevisi(doc) {
  const nama = String(doc?.jenis_nama || doc?.vendor_dokumen_jenis || 'Dokumen').trim();
  const nomor = String(doc?.vendor_dokumen_nomor ?? '').trim();
  return nomor ? `${nama} · ${nomor}` : nama;
}

/** Status kelengkapan per langkah; `dokumen` / `laporan` digabung dari sub-bagian. */
function sectionOf(s) {
  if (!s.section) return null;
  if (s.section === 'dokumen') return mergeSections(dokumenBagian.value.map((b) => b.id));
  if (s.section === 'laporan') return mergeSections(laporanBagian.value.map((b) => b.id));
  const fromKel = (kel.value.sections ?? []).find((x) => x.key === s.section);
  if (fromKel) return fromKel;
  return optionalProfileSection(s.section);
}
/** Tab form dari langkah Legalitas (tab aktif, atau bagian belum lengkap). */
function editDokumenTab() {
  if (dokumenBagian.value.some((b) => b.id === dokumenTab.value)) return dokumenTab.value;
  const incomplete = dokumenBagian.value.find((b) => {
    const sec = (kel.value.sections ?? []).find((x) => x.key === b.id);
    return sec && !sec.complete;
  });
  return incomplete?.id || dokumenBagian.value[0]?.id || 'izin';
}
/** Tab form dari langkah Laporan. */
function editLaporanTab() {
  if (laporanBagian.value.some((b) => b.id === laporanTab.value)) return laporanTab.value;
  const incomplete = laporanBagian.value.find((b) => {
    const sec = (kel.value.sections ?? []).find((x) => x.key === b.id);
    return sec && !sec.complete;
  });
  return incomplete?.id || 'pajak';
}
/** Section → tab editor (dokumen/laporan memakai tab aktif). */
function editSection(section) {
  if (section === 'dokumen') return editDokumenTab();
  if (section === 'laporan') return editLaporanTab();
  return section;
}
/** Bagian editor untuk langkah sidebar dan tab dalam yang sedang terbuka. Kosong di Ringkasan. */
const activeEditSection = computed(() => {
  const current = visibleSteps.value.find((s) => s.id === step.value);
  if (!current?.section) return '';
  return editSection(current.section);
});
/** Aksi menu tambahan. */
const menuItems = computed(() => (can('profil_tiket_create') ? [{ label: 'Buat tiket helpdesk', icon: 'pi pi-ticket', command: () => emit('tiket') }] : []));
/** Tombol ajukan: Draft/Ditolak; label "Ajukan Kembali" bila perlu verifikasi ulang / ditolak. */
const showSubmit = computed(() => Boolean(props.row.boleh_ajukan) && can('profil_submit'));
const submitLabel = computed(() => (props.row.perlu_verifikasi_ulang || status.value === 'rejected' ? 'Ajukan Kembali' : 'Ajukan Verifikasi'));
/** Penyedia Aktif/terkunci tidak bisa diubah (pending, blacklist), kecuali ada berkas yang diminta revisi. */
const canEdit = computed(() => Boolean(props.row.boleh_ubah));
/** Tombol Ubah Data: form biasa, atau perbaikan berkas yang dikembalikan. */
const tampilUbah = computed(() => (canEdit.value && Boolean(activeEditSection.value)) || adaDokumenRevisi.value);

/** Info status di card hero: lampu + teks kecil (warn/info). */
const heroNotice = computed(() => {
  if (props.row.alasan_koreksi) {
    const head = status.value === 'rejected' ? 'Verifikasi ditolak.' : 'Dikembalikan untuk diperbaiki.';
    return {
      tone: 'warn',
      text: `${head} Alasan: ${props.row.alasan_koreksi}. Perbaiki data lalu ajukan kembali.`,
    };
  }
  if (props.row.perlu_verifikasi_ulang) {
    return {
      tone: 'warn',
      text: 'Anda mengubah data legalitas sehingga status kembali ke Draft. Periksa kelengkapan lalu ajukan kembali agar diverifikasi ulang.',
    };
  }
  if (status.value === 'pending' && adaDokumenRevisi.value) {
    return {
      tone: 'warn',
      text: 'Ada dokumen yang perlu direvisi. Perbaiki berkas itu, lalu ajukan kembali. Data lain tetap tidak dapat diubah.',
    };
  }
  if (status.value === 'pending') {
    return {
      tone: 'info',
      text: 'Data Anda sedang diverifikasi dan tidak dapat diubah sampai ada keputusan.',
    };
  }
  if (status.value === 'draft') {
    return {
      tone: 'info',
      text: `Lengkapi data pada langkah di samping, lalu pilih ${submitLabel.value}.`,
    };
  }
  return null;
});

/** Baris tab Identitas (ikon + label + nilai) untuk daftar bergaris. */
const identitasRows = computed(() => {
  const vendor = v.value;
  const detail = d.value;
  const pkp = vendor.vendor_pkp ? 'PKP' : 'Non-PKP';
  const kategori = (vendor.vendor_kategori ?? []).join(', ') || '—';
  const klasifikasi = (vendor.vendor_klasifikasi_usaha ?? []).join(', ') || '—';
  return [
    { key: 'vendor_nama', icon: 'pi pi-building', label: 'Nama Penyedia', value: dash(vendor.vendor_nama) },
    { key: 'vendor_tipe', icon: 'pi pi-sitemap', label: 'Tipe', value: perorangan.value ? 'Perorangan' : 'Badan usaha' },
    { key: 'vendor_npwp', icon: 'pi pi-id-card', label: 'NPWP', value: dash(vendor.vendor_npwp) },
    { key: 'vendor_npwp_nama', icon: 'pi pi-user', label: 'Nama pada NPWP', value: dash(vendor.vendor_npwp_nama) },
    { key: 'vendor_pkp', icon: 'pi pi-verified', label: 'Status PKP', value: pkp },
    { key: 'vendor_kategori', icon: 'pi pi-tags', label: 'Kategori', value: kategori },
    { key: 'vendor_klasifikasi_usaha', icon: 'pi pi-objects-column', label: 'Klasifikasi Usaha', value: klasifikasi },
    { key: '', icon: 'pi pi-briefcase', label: 'Bidang Usaha', value: dash(detail.vendor_bidang_usaha) },
    { key: 'vendor_email', icon: 'pi pi-envelope', label: 'Email', value: dash(vendor.vendor_email) },
    { key: 'vendor_telp', icon: 'pi pi-phone', label: 'Telepon', value: dash(vendor.vendor_telp) },
    { key: 'vendor_wa', icon: 'pi pi-whatsapp', label: 'WhatsApp', value: dash(vendor.vendor_wa) },
    { key: 'vendor_web', icon: 'pi pi-globe', label: 'Website', value: dash(vendor.vendor_web) },
  ];
});

// ============================================================
// HELPERS
// ============================================================
/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Teks kecil di samping nilai yang berubah: draf atau sudah diajukan. */
function ubahText(key) {
  const mark = ubah.value[key];
  if (mark === 'peninjauan') return 'Dalam Peninjauan';
  if (mark === 'diubah') return 'Diubah';
  return '';
}

/** Keterangan versi dokumen: draf "Diubah", diajukan "Dalam Peninjauan", dikembalikan "Diminta Revisi". */
function docUbahText(status) {
  const s = String(status ?? '');
  if (s === 'pending_review') return 'Dalam Peninjauan';
  if (s === 'revision_required') return 'Diminta Revisi';
  if (s === 'draft') return 'Diubah';
  return reviewStatusLabel(s);
}

/** Catatan petugas pada versi yang diminta direvisi. */
function catatanDiminta(doc) {
  if (String(doc?.review_status ?? '') !== 'revision_required') return '';
  const rev = (props.row?.dokumen_review ?? []).find(
    (r) => r.vendor_dokumen_id === doc.vendor_dokumen_id && r.keputusan === 'revision',
  );
  return String(rev?.catatan ?? '').trim();
}

/** Kelas teks kecil untuk status draf, peninjauan, atau permintaan revisi. */
function docMarkClass(status) {
  const text = docUbahText(status);
  if (text === 'Dalam Peninjauan') return 'pd-ubah pd-ubah--review';
  if (text === 'Diubah') return 'pd-ubah';
  if (text === 'Diminta Revisi') return 'drc-status-tag drc-status-tag--warn';
  return '';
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
/** Nama berkas dari URL atau path. */
function fileName(val) {
  const href = fileHref(val);
  if (!href) return null;
  try {
    const path = href.includes('://') ? new URL(href).pathname : href;
    const base = path.split('/').filter(Boolean).pop();
    return base ? decodeURIComponent(base) : 'Berkas';
  } catch {
    return 'Berkas';
  }
}
/** Buka editor pada langkah tertentu. */
function edit(section) {
  emit('edit', section);
}
</script>

<template>
  <div class="vp-profil">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-row">
        <div class="pl-d-hero-main">
          <VendorAvatar :name="v.vendor_nama || ''" :logo-url="v.vendor_logo_url || ''" size="lg" />
          <div class="min-w-0">
            <div class="pl-d-title-row">
              <h1 class="pl-d-title">{{ v.vendor_nama }}</h1>
              <span v-if="ubahText('vendor_nama')" class="pd-ubah" :class="{ 'pd-ubah--review': ubahText('vendor_nama') === 'Dalam Peninjauan' }">{{ ubahText('vendor_nama') }}</span>
              <RefStatusTag :status="status" />
            </div>
            <p class="pl-d-sub">{{ perorangan ? 'Perorangan' : 'Badan usaha' }}<span aria-hidden="true"> • </span>NPWP {{ dash(v.vendor_npwp) }}</p>
          </div>
        </div>
        <div v-if="tampilUbah || showSubmit || menuItems.length" class="pl-d-hero-side">
          <div class="pl-d-actions">
            <Button
              v-if="tampilUbah"
              label="Ubah Data"
              icon="pi pi-pencil"
              size="small"
              outlined
              @click="edit(canEdit && activeEditSection ? activeEditSection : tabRevisiPertama())"
            />
            <Button v-if="showSubmit" :label="submitLabel" icon="pi pi-send" size="small" :loading="busy" @click="emit('submit')" />
            <Button v-if="menuItems.length" icon="pi pi-ellipsis-v" severity="secondary" outlined size="small" aria-label="Aksi lainnya" aria-haspopup="true" @click="(e) => menuRef?.toggle(e)" />
            <Menu ref="menuRef" :model="menuItems" popup />
          </div>
        </div>
      </div>
      <div
        v-if="heroNotice"
        class="pd-hero-notice"
        :class="`pd-hero-notice--${heroNotice.tone}`"
        role="status"
      >
        <span class="pd-hero-lamp" aria-hidden="true"></span>
        <p class="pd-hero-notice-text">{{ heroNotice.text }}</p>
      </div>
    </section>

    <div class="pd-layout">
      <!-- ── Sidebar langkah ── -->
      <nav class="pl-d-card pd-sidebar" aria-label="Langkah profil">
        <ul class="pd-steps">
          <li v-for="(s, i) in visibleSteps" :key="s.id">
            <button type="button" class="pd-step" :class="{ 'pd-step--on': step === s.id }" :aria-current="step === s.id ? 'step' : undefined" @click="step = s.id">
              <span class="pd-step-num">{{ i + 1 }}</span>
              <span>{{ s.label }}</span>
              <span
                v-if="sectionOf(s)"
                class="pd-step-state"
                :class="{ 'pd-step-state--ok': sectionOf(s).complete && !stepPunyaRevisi(s), 'pd-step-state--warn': stepPunyaRevisi(s) }"
              >
                <i v-if="stepPunyaRevisi(s)" class="pi pi-exclamation-triangle" :aria-label="`${s.label} ada dokumen yang perlu direvisi`" aria-hidden="false"></i>
                <i v-else-if="sectionOf(s).complete" class="pi pi-check-circle" :aria-label="`${s.label} lengkap`" aria-hidden="false"></i>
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
            <i
              :class="stepPunyaRevisi(s) ? 'pi pi-exclamation-triangle' : (sectionOf(s)?.complete ? 'pi pi-check-circle' : 'pi pi-circle')"
              :style="{ color: stepPunyaRevisi(s) ? 'var(--p-orange-600, #c2410c)' : (sectionOf(s)?.complete ? 'var(--drc-success)' : 'var(--drc-text-muted)') }"
              :aria-label="stepPunyaRevisi(s) ? `${s.label} ada dokumen yang perlu direvisi` : (sectionOf(s)?.complete ? `${s.label} lengkap` : `${s.label} belum lengkap`)"
              aria-hidden="false"
            ></i>
            <div class="min-w-0">
              <div class="pd-check-name">{{ s.label }}</div>
              <div v-if="stepPunyaRevisi(s)" class="pd-check-miss">Perlu direvisi: {{ revisiLangkah(s.id).map((item) => namaRevisi(item.doc)).join(', ') }}</div>
              <div v-else-if="sectionOf(s) && !sectionOf(s).complete" class="pd-check-miss">Belum lengkap: {{ sectionOf(s).missing.join(', ') }}</div>
            </div>
            <Button
              v-if="canEdit && sectionOf(s) && !sectionOf(s).complete"
              class="ml-auto"
              label="Lengkapi"
              size="small"
              text
              @click="edit(editSection(s.section))"
            />
          </div>
          <h3 class="vd-sub">Perubahan data setelah terverifikasi</h3>
          <ul class="pd-policy">
            <li>{{ perorangan ? 'Kontak, alamat, rekening, pengalaman, serta foto langsung tersimpan.' : 'Kontak, alamat, rekening, PIC, pengalaman, serta logo langsung tersimpan.' }}</li>
            <li>Nama, NPWP, NIB/KBLI, izin, akta, manajerial, laporan pajak/keuangan, dan berkas dokumen yang diubah mengembalikan status ke Draft dan perlu diverifikasi ulang.</li>
          </ul>
        </section>

        <!-- Identitas -->
        <section v-else-if="step === 'identitas'" class="pl-d-card pl-d-card--identitas">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-id-card" aria-hidden="true"></i>Identitas</h2>
          </div>
          <dl class="pl-d-dl pl-d-dl--striped">
            <div v-for="item in identitasRows" :key="item.label" class="pd-identitas-row">
              <dt>
                <i class="pd-identitas-ico" :class="item.icon" aria-hidden="true"></i>
                {{ item.label }}
              </dt>
              <dd>
                <span>{{ item.value }}</span>
                <span v-if="ubahText(item.key)" class="pd-ubah" :class="{ 'pd-ubah--review': ubahText(item.key) === 'Dalam Peninjauan' }">{{ ubahText(item.key) }}</span>
              </dd>
            </div>
          </dl>
        </section>

        <!-- Alamat -->
        <section v-else-if="step === 'alamat'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-map-marker" aria-hidden="true"></i>Alamat</h2>
          </div>
          <template v-for="(a, label) in { Kantor: kantor, Gudang: gudang }" :key="label">
            <h3 class="vd-sub">{{ label }}</h3>
            <div v-if="!a" class="pd-empty-slot" role="status">Belum diisi.</div>
            <dl v-else class="pl-d-dl pl-d-dl--block">
              <dt>Jalan</dt><dd>{{ dash(a.jalan) }}</dd>
              <dt>Kota/Kabupaten</dt><dd>{{ dash(a.kabupaten || a.kota) }}</dd>
              <dt>Provinsi</dt><dd>{{ dash(a.provinsi) }}</dd>
              <dt>Kode Pos</dt><dd>{{ dash(a.kode_pos) }}</dd>
            </dl>
          </template>
        </section>

        <!-- Legalitas (tab: NIB / Akta / Izin lainnya / Manajerial) -->
        <section v-else-if="step === 'dokumen'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-folder" aria-hidden="true"></i>Legalitas</h2>
          </div>
          <div v-if="revisiLangkah('dokumen').length" class="pd-revisi-info" role="status">
            <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
            <div>
              <p class="pd-revisi-title">Dokumen yang perlu direvisi</p>
              <ul>
                <li v-for="item in revisiLangkah('dokumen')" :key="item.doc.vendor_dokumen_id">
                  <strong>{{ namaRevisi(item.doc) }}</strong>
                  <span v-if="catatanDiminta(item.doc)"> — {{ catatanDiminta(item.doc) }}</span>
                </li>
              </ul>
            </div>
          </div>
          <Tabs v-model:value="dokumenTab" class="pd-dokumen-tabs">
            <TabList>
              <Tab v-for="b in dokumenBagian" :key="b.id" :value="b.id">
                <span class="pd-tab-label">
                  {{ b.label }}
                  <i v-if="revisiPada(b.id).length" class="pi pi-exclamation-triangle pd-tab-warn" aria-label="Perlu revisi"></i>
                </span>
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel v-if="!perorangan" value="nib">
                <div class="pd-nib">
                  <div class="pd-nib-head">
                    <div class="min-w-0">
                      <h3 class="pd-nib-title">Nomor Induk Berusaha</h3>
                      <p class="pd-nib-sub">Identitas usaha yang diterbitkan OSS</p>
                    </div>
                  </div>

                  <div v-if="!nibRow" class="pl-empty">
                    <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                    <p>Belum ada NIB.</p>
                    <Button v-if="canEdit" label="Lengkapi NIB" icon="pi pi-plus" size="small" @click="edit('nib')" />
                  </div>

                  <template v-else>
                    <dl class="pd-nib-grid">
                      <div>
                        <dt>Nomor NIB</dt>
                        <dd class="pd-nib-mono">{{ dash(nibRow.vendor_dokumen_nomor) }}</dd>
                      </div>
                      <div>
                        <dt>Tanggal Terbit</dt>
                        <dd>{{ nibRow.vendor_dokumen_tgl_terbit ? formatDate(nibRow.vendor_dokumen_tgl_terbit, 'DMY') : '—' }}</dd>
                      </div>
                      <div>
                        <dt>Status dokumen</dt>
                        <dd>
                          <span
                            v-if="docUbahText(nibRow.review_status) === 'Diubah' || docUbahText(nibRow.review_status) === 'Dalam Peninjauan'"
                            class="pd-ubah"
                            :class="{ 'pd-ubah--review': docUbahText(nibRow.review_status) === 'Dalam Peninjauan' }"
                          >{{ docUbahText(nibRow.review_status) }}</span>
                          <span v-else class="drc-status-tag" :class="`drc-status-tag--${reviewStatusTone(nibRow.review_status)}`">
                            {{ docUbahText(nibRow.review_status) }}
                          </span>
                          <small v-if="catatanDiminta(nibRow)" class="pl-sub pd-revisi-note">{{ catatanDiminta(nibRow) }}</small>
                        </dd>
                      </div>
                      <div>
                        <dt>Dokumen NIB</dt>
                        <dd>
                          <a
                            v-if="fileHref(nibRow.vendor_dokumen_url)"
                            :href="fileHref(nibRow.vendor_dokumen_url)"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="pd-nib-file"
                          >
                            <i class="pi pi-file-pdf" aria-hidden="true"></i>
                            {{ fileName(nibRow.vendor_dokumen_url) }}
                          </a>
                          <span v-else class="pl-sub">—</span>
                        </dd>
                      </div>
                    </dl>

                    <div class="pd-nib-kbli">
                      <div class="pd-nib-kbli-head">
                        <h4 class="pd-nib-kbli-title">Kegiatan Usaha (KBLI)</h4>
                        <span class="pd-nib-kbli-badge">{{ kbliRows.length }} KBLI</span>
                      </div>
                      <div class="pl-table-scroll">
                        <DataTable :value="kbliRows" data-key="kbli_kode" size="small" class="pd-nib-table">
                          <template #empty>
                            <div class="pl-empty">
                              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                              <p>Belum ada KBLI.</p>
                            </div>
                          </template>
                          <Column field="kbli_kode" header="KBLI" style="width: 7rem" />
                          <Column header="Bidang Usaha">
                            <template #body="{ data }">{{ dash(data.kbli_nama) }}</template>
                          </Column>
                          <Column header="Risiko" style="width: 8rem">
                            <template #body>—</template>
                          </Column>
                        </DataTable>
                      </div>
                      <p class="pd-nib-note">
                        Tingkat risiko aktual ditentukan dari kegiatan dan parameter perizinan OSS.
                      </p>
                    </div>
                    <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="nibRow.vendor_dokumen_id" judul="Riwayat NIB" />
                  </template>
                </div>
              </TabPanel>
              <TabPanel v-if="!perorangan" value="akta">
                <div class="pl-table-scroll">
                  <DataTable :value="dokAkta" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada akta.</p></div></template>
                    <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column field="vendor_dokumen_pemberi" header="Notaris" />
                    <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                    <Column header="Status"><template #body="{ data }"><span :class="docMarkClass(data.review_status)">{{ docUbahText(data.review_status) }}</span><small v-if="catatanDiminta(data)" class="pl-sub pd-revisi-note">{{ catatanDiminta(data) }}</small></template></Column>
                    <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
              <TabPanel value="izin">
                <div class="pl-table-scroll">
                  <DataTable :value="dokIzin" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada izin.</p></div></template>
                    <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column header="Berlaku s.d."><template #body="{ data }">{{ tgl(data.vendor_dokumen_berlaku_sampai) }}</template></Column>
                    <Column header="Status"><template #body="{ data }"><span :class="docMarkClass(data.review_status)">{{ docUbahText(data.review_status) }}</span><small v-if="catatanDiminta(data)" class="pl-sub pd-revisi-note">{{ catatanDiminta(data) }}</small></template></Column>
                    <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
              <TabPanel v-if="!perorangan" value="manajerial">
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
              </TabPanel>
            </TabPanels>
          </Tabs>
          <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
        </section>

        <!-- Laporan (tab: Pajak / Keuangan) -->
        <section v-else-if="step === 'laporan'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-chart-bar" aria-hidden="true"></i>Laporan</h2>
          </div>
          <div v-if="revisiLangkah('laporan').length" class="pd-revisi-info" role="status">
            <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
            <div>
              <p class="pd-revisi-title">Dokumen yang perlu direvisi</p>
              <ul>
                <li v-for="item in revisiLangkah('laporan')" :key="item.doc.vendor_dokumen_id">
                  <strong>{{ namaRevisi(item.doc) }}</strong>
                  <span v-if="catatanDiminta(item.doc)"> — {{ catatanDiminta(item.doc) }}</span>
                </li>
              </ul>
            </div>
          </div>
          <Tabs v-model:value="laporanTab" class="pd-dokumen-tabs">
            <TabList>
              <Tab v-for="b in laporanBagian" :key="b.id" :value="b.id">
                <span class="pd-tab-label">
                  {{ b.label }}
                  <i v-if="revisiPada(b.id).length" class="pi pi-exclamation-triangle pd-tab-warn" aria-label="Perlu revisi"></i>
                </span>
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel value="pajak">
                <div class="pl-table-scroll">
                  <DataTable :value="dokPajak" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada laporan pajak.</p></div></template>
                    <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column header="Tahun / Periode"><template #body="{ data }">{{ dash(data.vendor_dokumen_keterangan) }}</template></Column>
                    <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                    <Column header="Status"><template #body="{ data }"><span :class="docMarkClass(data.review_status)">{{ docUbahText(data.review_status) }}</span><small v-if="catatanDiminta(data)" class="pl-sub pd-revisi-note">{{ catatanDiminta(data) }}</small></template></Column>
                    <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
              <TabPanel value="keuangan">
                <div class="pl-table-scroll">
                  <DataTable :value="dokKeuangan" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada laporan keuangan.</p></div></template>
                    <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column header="Tahun / Periode"><template #body="{ data }">{{ dash(data.vendor_dokumen_keterangan) }}</template></Column>
                    <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                    <Column header="Status"><template #body="{ data }"><span :class="docMarkClass(data.review_status)">{{ docUbahText(data.review_status) }}</span><small v-if="catatanDiminta(data)" class="pl-sub pd-revisi-note">{{ catatanDiminta(data) }}</small></template></Column>
                    <Column header="Riwayat" style="width: 5rem"><template #body="{ data }"><button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button></template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
            </TabPanels>
          </Tabs>
          <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
        </section>

        <!-- Pembayaran -->
        <section v-else-if="step === 'pembayaran'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-credit-card" aria-hidden="true"></i>Pembayaran</h2>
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
        <section v-else-if="step === 'pic' && !perorangan" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-users" aria-hidden="true"></i>PIC</h2>
          </div>
          <div v-if="!users.length" class="pd-empty-slot" role="status">Belum ada PIC.</div>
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
