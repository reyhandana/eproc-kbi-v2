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
import { statusLabel } from './vendorStatus.js';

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
  { id: 'pic', label: 'PIC', icon: 'pi pi-users', section: 'pic' },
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
const perorangan = computed(() => v.value.vendor_tipe === 'perorangan');
const dokumen = computed(() => props.row.dokumen ?? []);
const dokNib = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'nib'));
/** NIB utama (baris pertama) untuk panel baca. */
const nibRow = computed(() => dokNib.value[0] ?? null);
const dokIzin = computed(() => dokumen.value.filter((x) => (x.vendor_dokumen_kategori ?? 'izin') === 'izin'));
const dokAkta = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'akta'));
const dokPajak = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'pajak'));
const dokKeuangan = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'keuangan'));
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
/** Status kelengkapan per langkah; `dokumen` / `laporan` digabung dari sub-bagian. */
function sectionOf(s) {
  if (!s.section) return null;
  if (s.section === 'dokumen') return mergeSections(dokumenBagian.value.map((b) => b.id));
  if (s.section === 'laporan') return mergeSections(laporanBagian.value.map((b) => b.id));
  return (kel.value.sections ?? []).find((x) => x.key === s.section) ?? null;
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
/** Langkah aktif (objek). */
const current = computed(() => visibleSteps.value.find((s) => s.id === step.value) ?? visibleSteps.value[0]);

/** Langkah pertama yang belum lengkap (tujuan tombol Ubah Data dari Ringkasan Profil). */
const firstIncomplete = computed(() => visibleSteps.value.find((s) => s.section && sectionOf(s) && !sectionOf(s).complete)?.section ?? null);

/** Aksi menu tambahan. */
const menuItems = computed(() => (can('profil_tiket_create') ? [{ label: 'Buat tiket helpdesk', icon: 'pi pi-ticket', command: () => emit('tiket') }] : []));
/** Tombol ajukan: Draft/Ditolak; label "Ajukan Kembali" bila perlu verifikasi ulang / ditolak. */
const showSubmit = computed(() => Boolean(props.row.boleh_ajukan) && can('profil_submit'));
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
/** Label status verifikasi untuk panel NIB. */
function nibVerifikasiLabel(st) {
  if (st === 'active') return 'Terverifikasi Internal';
  if (st === 'pending') return 'Menunggu Verifikasi';
  if (st === 'rejected') return 'Ditolak';
  if (st === 'draft') return 'Belum Diverifikasi';
  return st ? statusLabel(st) : '—';
}
/** Nada badge status NIB. */
function nibVerifikasiTone(st) {
  if (st === 'active') return 'active';
  if (st === 'pending') return 'warn';
  if (st === 'rejected') return 'danger';
  return 'inactive';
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
          <Button
            v-if="canEdit"
            label="Ubah Data"
            icon="pi pi-pencil"
            outlined
            size="small"
            @click="edit(editSection(current.section || firstIncomplete || 'identitas'))"
          />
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
            <li>Kontak, alamat, rekening, PIC, pengalaman, serta logo/KOP langsung tersimpan.</li>
            <li>Nama, NPWP, NIB/KBLI, izin, akta, manajerial, laporan pajak/keuangan, dan berkas dokumen yang diubah mengembalikan status ke Draft dan perlu diverifikasi ulang.</li>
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

        <!-- Legalitas (tab: NIB / Akta / Izin lainnya / Manajerial) -->
        <section v-else-if="step === 'dokumen'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-folder" aria-hidden="true"></i>Legalitas</h2>
            <Button
              v-if="canEdit && dokumenTab !== 'nib'"
              class="pd-edit"
              label="Lengkapi"
              icon="pi pi-pencil"
              size="small"
              outlined
              @click="edit(editDokumenTab())"
            />
          </div>
          <Tabs v-model:value="dokumenTab" class="pd-dokumen-tabs">
            <TabList>
              <Tab v-for="b in dokumenBagian" :key="b.id" :value="b.id">{{ b.label }}</Tab>
            </TabList>
            <TabPanels>
              <TabPanel v-if="!perorangan" value="nib">
                <div class="pd-nib">
                  <div class="pd-nib-head">
                    <div class="min-w-0">
                      <h3 class="pd-nib-title">Nomor Induk Berusaha</h3>
                      <p class="pd-nib-sub">Identitas usaha yang diterbitkan OSS</p>
                    </div>
                    <Button
                      v-if="canEdit"
                      label="Edit NIB"
                      icon="pi pi-pencil"
                      size="small"
                      rounded
                      outlined
                      @click="edit('nib')"
                    />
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
                        <dt>Status Verifikasi</dt>
                        <dd>
                          <span class="drc-status-tag" :class="`drc-status-tag--${nibVerifikasiTone(status)}`">
                            {{ nibVerifikasiLabel(status) }}
                          </span>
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
                  </template>
                </div>
              </TabPanel>
              <TabPanel v-if="!perorangan" value="akta">
                <div class="pl-table-scroll">
                  <DataTable :value="dokAkta" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada akta.</p></div></template>
                    <Column field="vendor_dokumen_jenis" header="Jenis" />
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column field="vendor_dokumen_pemberi" header="Notaris" />
                    <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
              <TabPanel value="izin">
                <div class="pl-table-scroll">
                  <DataTable :value="dokIzin" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada izin.</p></div></template>
                    <Column field="vendor_dokumen_jenis" header="Jenis" />
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column header="Berlaku s.d."><template #body="{ data }">{{ tgl(data.vendor_dokumen_berlaku_sampai) }}</template></Column>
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
        </section>

        <!-- Laporan (tab: Pajak / Keuangan) -->
        <section v-else-if="step === 'laporan'" class="pl-d-card">
          <div class="pd-panel-head">
            <h2 class="pl-d-card-title"><i class="pi pi-chart-bar" aria-hidden="true"></i>Laporan</h2>
            <Button v-if="canEdit" class="pd-edit" label="Lengkapi" icon="pi pi-pencil" size="small" outlined @click="edit(editLaporanTab())" />
          </div>
          <Tabs v-model:value="laporanTab" class="pd-dokumen-tabs">
            <TabList>
              <Tab v-for="b in laporanBagian" :key="b.id" :value="b.id">{{ b.label }}</Tab>
            </TabList>
            <TabPanels>
              <TabPanel value="pajak">
                <div class="pl-table-scroll">
                  <DataTable :value="dokPajak" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada laporan pajak.</p></div></template>
                    <Column field="vendor_dokumen_jenis" header="Jenis" />
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column header="Tahun / Periode"><template #body="{ data }">{{ dash(data.vendor_dokumen_keterangan) }}</template></Column>
                    <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
              <TabPanel value="keuangan">
                <div class="pl-table-scroll">
                  <DataTable :value="dokKeuangan" data-key="vendor_dokumen_id" size="small">
                    <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada laporan keuangan.</p></div></template>
                    <Column field="vendor_dokumen_jenis" header="Jenis" />
                    <Column field="vendor_dokumen_nomor" header="Nomor" />
                    <Column header="Tahun / Periode"><template #body="{ data }">{{ dash(data.vendor_dokumen_keterangan) }}</template></Column>
                    <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                    <Column header="Berkas" style="width: 5rem"><template #body="{ data }"><a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a><span v-else class="pl-sub">—</span></template></Column>
                  </DataTable>
                </div>
              </TabPanel>
            </TabPanels>
          </Tabs>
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
