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
import VendorAvatar from './VendorAvatar.vue';
import VendorDokumenRiwayat from '../../_shared/VendorDokumenRiwayat.vue';
import { reviewStatusLabel } from '../../_shared/eprocVendorDokumenUi.js';
import { canDeleteStatus, canEditStatus, canSubmitStatus } from './vendorStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb modul. */
  breadcrumbCurrent: { type: String, default: '' },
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
const showComplianceVerify = computed(() => status.value === 'pending' && model.value === 'compliance_review' && can('vendor_compliance_verify'));
/** Timeline approval tampil untuk onboarding bertahap atau bila instance pernah ada. */
const showApproval = computed(() => model.value === 'staged_onboarding' || (props.row.approval?.steps ?? []).length > 0);

/** Daftar anak per tab (kosong bila tidak ada). */
const users = computed(() => props.row.users ?? []);
const pengurus = computed(() => props.row.pengurus ?? []);
const bank = computed(() => props.row.bank ?? []);
const pengalaman = computed(() => props.row.pengalaman ?? []);
const dokumen = computed(() => props.row.dokumen ?? []);
const dokNib = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'nib'));
const dokIzin = computed(() => dokumen.value.filter((x) => (x.vendor_dokumen_kategori ?? 'izin') === 'izin'));
const dokAkta = computed(() => dokumen.value.filter((x) => x.vendor_dokumen_kategori === 'akta'));
const alamatKantor = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'kantor') ?? null);
const alamatGudang = computed(() => (props.row.alamat ?? []).find((a) => a.vendor_alamat_tipe === 'gudang') ?? null);
/** Kode KBLI vendor. */
const kbli = computed(() => (Array.isArray(d.value.vendor_kbli) ? d.value.vendor_kbli : []));
/** Riwayat, verifikasi, skor, tiket, blacklist dari bundel. */
const verifikasi = computed(() => props.row.verifikasi ?? []);
const skor = computed(() => props.row.skor ?? []);
const tiket = computed(() => props.row.tiket ?? []);
const blacklist = computed(() => props.row.blacklist ?? []);
const riwayat = computed(() => props.row.riwayat ?? []);
/** Versi dokumen yang panel riwayatnya terbuka. */
const riwayatId = ref('');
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

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Label status tiket. */
const TIKET_LABEL = { open: 'Terbuka', in_progress: 'Diproses', resolved: 'Selesai', closed: 'Ditutup' };

/** Label keputusan verifikasi. */
const VERIFIKASI_LABEL = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak', in_review: 'Ditinjau', correction: 'Perbaikan' };
</script>

<template>
  <div class="pl-page">
    <!-- ── Breadcrumb ── -->
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <button v-if="canBack" type="button" class="pl-crumb-link" @click="emit('back')">{{ breadcrumbCurrent }}</button>
      <span v-else>{{ breadcrumbCurrent }}</span>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Detail Penyedia</strong>
    </nav>

    <!-- ── Hero ── -->
    <section class="pl-d-card pl-d-hero">
      <div class="pl-d-hero-main">
        <VendorAvatar :name="v.vendor_nama || ''" :logo-url="v.vendor_logo_url || ''" size="lg" />
        <div class="min-w-0">
          <h1 class="pl-d-title">{{ v.vendor_nama }}</h1>
          <p v-if="v.vendor_kode" class="pl-d-kode">{{ v.vendor_kode }}</p>
          <p class="pl-d-sub">
            {{ perorangan ? 'Perorangan' : 'Badan usaha' }}<span aria-hidden="true"> • </span>NPWP {{ dash(v.vendor_npwp) }}
          </p>
          <RefStatusTag :status="status" />
        </div>
      </div>

      <div class="pl-d-hero-side">
        <div class="pl-d-actions">
          <Button v-if="canBack" label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="emit('edit')" />
          <template v-if="showSimpleVerify">
            <Button label="Tolak" icon="pi pi-times" severity="danger" outlined size="small" :disabled="busy" @click="emit('verify-reject')" />
            <Button label="Verifikasi" icon="pi pi-check" severity="success" size="small" :loading="busy" @click="emit('verify-approve')" />
          </template>
          <Button v-if="showComplianceVerify" label="Verifikasi Kepatuhan" icon="pi pi-shield" severity="success" size="small" :loading="busy" @click="emit('compliance')" />
          <Button
            v-if="menuItems.length"
            label="Proses Lanjutan"
            icon="pi pi-angle-down"
            icon-pos="right"
            size="small"
            :loading="busy"
            aria-haspopup="true"
            @click="toggleMenu"
          />
          <Menu ref="menuRef" :model="menuItems" popup />
        </div>
        <div class="pl-d-stats">
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-star" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Rating</span><strong>{{ v.vendor_rating_rata == null ? '—' : Number(v.vendor_rating_rata).toLocaleString('id-ID', { maximumFractionDigits: 1 }) }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-file" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Dokumen</span><strong>{{ dokumen.length }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">Pengalaman</span><strong>{{ pengalaman.length }}</strong></div>
          </div>
          <div class="pl-d-stat">
            <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-users" aria-hidden="true"></i></span>
            <div><span class="pl-d-stat-label">PIC</span><strong>{{ users.length }}</strong></div>
          </div>
        </div>
      </div>
    </section>

    <Message v-if="alasanTolak" severity="warn" :closable="false">
      {{ status === 'rejected' ? 'Verifikasi ditolak.' : 'Dikembalikan untuk diperbaiki.' }} Alasan: {{ alasanTolak }}. Perbaiki data lalu ajukan ulang.
    </Message>
    <Message v-else-if="status === 'pending'" severity="info" :closable="false">
      <template v-if="model === 'staged_onboarding'">Penyedia sedang menjalani persetujuan bertahap. Keputusan diambil oleh approver di menu Approval Vendor.</template>
      <template v-else-if="model === 'compliance_review'">Penyedia menunggu review kepatuhan. Data tidak dapat diubah sampai ada keputusan.</template>
      <template v-else>Data penyedia sedang diverifikasi dan tidak dapat diubah sampai ada keputusan.</template>
    </Message>
    <Message v-else-if="status === 'draft'" severity="info" :closable="false">
      Penyedia masih draft. Lengkapi data, lalu pilih Proses Lanjutan → Ajukan verifikasi.
    </Message>

    <div class="pl-d-grid">
      <!-- ── Kolom kiri ── -->
      <div class="pl-d-col">
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Identitas</h2>
          <dl class="pl-d-dl">
            <dt>Kategori</dt><dd>{{ list(v.vendor_kategori) }}</dd>
            <dt>Jenis Pengadaan</dt><dd>{{ list(v.vendor_jenis) }}</dd>
            <dt>Klasifikasi Usaha</dt><dd>{{ list(v.vendor_klasifikasi_usaha) }}</dd>
            <dt>Bidang Usaha</dt><dd>{{ dash(d.vendor_bidang_usaha) }}</dd>
            <dt>Wilayah Layanan</dt><dd>{{ dash(d.vendor_wilayah_layanan) }}</dd>
            <dt>Email</dt><dd>{{ dash(v.vendor_email) }}</dd>
            <dt>Telepon</dt><dd>{{ dash(v.vendor_telp) }}</dd>
            <dt>WhatsApp</dt><dd>{{ dash(v.vendor_wa) }}</dd>
            <dt>Website</dt><dd>{{ dash(v.vendor_web) }}</dd>
            <dt>Status PKP</dt><dd>{{ v.vendor_pkp ? 'PKP' : 'Non-PKP' }}</dd>
            <dt>Nama pada NPWP</dt><dd>{{ dash(v.vendor_npwp_nama) }}</dd>
            <dt>Mata Uang</dt><dd>{{ list(v.vendor_currency) }}</dd>
          </dl>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-map-marker" aria-hidden="true"></i>Alamat</h2>
          <dl class="pl-d-dl">
            <dt>Kantor</dt><dd>{{ alamatText(alamatKantor) || dash(v.vendor_alamat) }}</dd>
            <dt>Gudang</dt><dd>{{ alamatText(alamatGudang) }}</dd>
            <dt>Wilayah</dt><dd>{{ [v.vendor_kecamatan, v.vendor_kabupaten, v.vendor_provinsi].filter(Boolean).join(', ') || '—' }}</dd>
          </dl>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-id-card" aria-hidden="true"></i>Legalitas</h2>
          <h3 class="vd-sub">NIB &amp; KBLI</h3>
          <div class="pl-table-scroll">
            <DataTable :value="dokNib" data-key="vendor_dokumen_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada NIB.</p></div></template>
              <Column field="vendor_dokumen_nomor" header="Nomor NIB" />
              <Column field="vendor_dokumen_pemberi" header="Pemberi Izin" />
              <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
              <Column header="Status"><template #body="{ data }"><span>{{ reviewStatusLabel(data.review_status) }}</span></template></Column>
              <Column header="Aksi" style="width: 6rem">
                <template #body="{ data }">
                  <a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas" title="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
                  <button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_nomor || 'dokumen'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button>
                </template>
              </Column>
            </DataTable>
          </div>
          <p class="pl-sub">KBLI: {{ kbli.length ? kbli.join(', ') : '—' }}</p>
          <h3 class="vd-sub">Izin &amp; Dokumen Lainnya</h3>
          <div class="pl-table-scroll">
            <DataTable :value="dokIzin" data-key="vendor_dokumen_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada izin.</p></div></template>
              <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
              <Column field="vendor_dokumen_nomor" header="Nomor" />
              <Column header="Berlaku s.d."><template #body="{ data }">{{ tgl(data.vendor_dokumen_berlaku_sampai) }}</template></Column>
              <Column header="Status"><template #body="{ data }"><span>{{ reviewStatusLabel(data.review_status) }}</span></template></Column>
              <Column header="Aksi" style="width: 6rem">
                <template #body="{ data }">
                  <a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas" title="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
                  <button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'izin'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button>
                </template>
              </Column>
            </DataTable>
          </div>
          <template v-if="!perorangan">
            <h3 class="vd-sub">Akta</h3>
            <div class="pl-table-scroll">
              <DataTable :value="dokAkta" data-key="vendor_dokumen_id" size="small">
                <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada akta.</p></div></template>
                <Column header="Jenis"><template #body="{ data }"><span>{{ data.jenis_nama || data.vendor_dokumen_jenis }}</span></template></Column>
                <Column field="vendor_dokumen_nomor" header="Nomor" />
                <Column field="vendor_dokumen_pemberi" header="Notaris" />
                <Column header="Terbit"><template #body="{ data }">{{ tgl(data.vendor_dokumen_tgl_terbit) }}</template></Column>
                <Column header="Status"><template #body="{ data }"><span>{{ reviewStatusLabel(data.review_status) }}</span></template></Column>
                <Column header="Aksi" style="width: 6rem">
                <template #body="{ data }">
                  <a v-if="fileHref(data.vendor_dokumen_url)" :href="fileHref(data.vendor_dokumen_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas" title="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
                  <button type="button" class="pl-icon-btn" :aria-label="`Riwayat ${data.jenis_nama || data.vendor_dokumen_jenis || 'akta'}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id"><i class="pi pi-history" aria-hidden="true"></i></button>
                </template>
              </Column>
            </DataTable>
            </div>
          </template>
          <VendorDokumenRiwayat :reviews="row.dokumen_review || []" :dokumen-id="riwayatId" :judul="riwayatJudul" />
        </section>

        <section v-if="!perorangan" class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Manajerial</h2>
          <div class="pl-table-scroll">
            <DataTable :value="pengurus" data-key="vendor_pengurus_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada data manajerial.</p></div></template>
              <Column field="nama" header="Nama" />
              <Column field="jabatan" header="Jabatan" />
              <Column field="jenis_kepemilikan" header="Kepemilikan" />
              <Column header="Saham"><template #body="{ data }">{{ data.saham == null ? '—' : `${data.saham}%` }}</template></Column>
            <Column header="Aksi" style="width: 5rem">
                <template #body="{ data }">
                  <a v-if="fileHref(data.lampiran_url)" :href="fileHref(data.lampiran_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas" title="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
                  <span v-else class="pl-sub">—</span>
                </template>
              </Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-credit-card" aria-hidden="true"></i>Pembayaran</h2>
          <div class="pl-table-scroll">
            <DataTable :value="bank" data-key="vendor_bank_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada rekening{{ d.vendor_rekening_bank ? ` (tercatat: ${d.vendor_rekening_bank})` : '' }}.</p></div></template>
              <Column field="nama_bank" header="Bank" />
              <Column field="nomor_rekening" header="Nomor Rekening" />
              <Column field="pemilik" header="Pemilik" />
              <Column field="cabang" header="Cabang" />
            </DataTable>
          </div>
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-briefcase" aria-hidden="true"></i>Pengalaman</h2>
          <div class="pl-table-scroll">
            <DataTable :value="pengalaman" data-key="vendor_pengalaman_id" size="small">
              <template #empty><div class="pl-empty"><span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span><p>Belum ada pengalaman.</p></div></template>
              <Column field="nama_kontrak" header="Kontrak" />
              <Column field="instansi" header="Instansi" />
              <Column field="tahun_selesai" header="Tahun" />
              <Column header="Nilai"><template #body="{ data }">{{ money(data.nilai) }}</template></Column>
            <Column header="Aksi" style="width: 5rem">
                <template #body="{ data }">
                  <a v-if="fileHref(data.lampiran_url)" :href="fileHref(data.lampiran_url)" target="_blank" rel="noopener noreferrer" class="pl-icon-btn" aria-label="Lihat berkas" title="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
                  <span v-else class="pl-sub">—</span>
                </template>
              </Column>
            </DataTable>
          </div>
        </section>
      </div>

      <!-- ── Kolom kanan ── -->
      <div class="pl-d-col">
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

        <section v-if="showApproval" class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Persetujuan Onboarding</h2>
          <ApprovalTimeline :approval="row.approval" />
        </section>

        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-verified" aria-hidden="true"></i>Riwayat Verifikasi</h2>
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
          <h2 class="pl-d-card-title"><i class="pi pi-ban" aria-hidden="true"></i>Blacklist</h2>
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
          <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Aktivitas Terakhir</h2>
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
    </div>
  </div>
</template>
