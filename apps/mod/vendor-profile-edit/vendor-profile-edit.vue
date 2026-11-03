<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import MultiSelect from 'primevue/multiselect';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import VendorDokumenRiwayat from '../_shared/VendorDokumenRiwayat.vue';
import { canShowAddRowTab, jenisOptionsFor, reviewStatusLabel, reviewStatusTone, withJenisField } from '../_shared/eprocVendorDokumenUi.js';
import RefStatusTag from './components/RefStatusTag.vue';
import VendorBerkasPreviewDialog from './components/VendorBerkasPreviewDialog.vue';
import VendorLogoField from './components/VendorLogoField.vue';
import { CURRENCY_OPTIONS, KATEGORI_OPTIONS, KLASIFIKASI_OPTIONS, ROW_TABS, TAB_ORDER } from './components/rowTabs.js';
import { evaluateForm, validateTabStep, buildTypeCounts } from './form-rules.ts';
import { buildAjukanVerifikasiConfirmHtml, diffVendorProfileSesi, drafBelumDiajukanChanges, hasPerubahanPenting, perluKonfirmasiBatal } from './vendorProfileEditSesiDiff.ts';
import './vendor-profile-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule (tambah tanpa vendor_id, ubah dengan vendor_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-profile-edit';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + store tab
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(MODULE_ID);
/** Tim pengadaan/admin: action `staff_*` menyimpan langsung. Akun penyedia tetap lewat alur sendiri. */
const staffLangsung = computed(() => can('staff_update') && bundle.value?.is_own_data !== true);

/** Option tulis: penyedia tetap `vendor*`, pengadaan memakai `staff*`. */
function writeOption(option) {
  if (!staffLangsung.value) return option;
  if (option === 'vendor') return 'staff';
  if (String(option).startsWith('vendor_')) return `staff_${String(option).slice('vendor_'.length)}`;
  return option;
}
const toast = useToast();
const { confirm, confirmDelete, fire } = useSwal();
const { formatUserFacingError, formatDate, formatRupiah } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Id vendor tersimpan (null = belum disimpan sebagai draft). */
const vendorId = ref(null);
/** Bundel vendor_get terakhir (vendor, detail, daftar anak per tab). */
const bundle = ref(null);
/** Tab aktif. */
const activeTab = ref('identitas');
/** Sedang memuat / menyimpan. */
const loading = ref(false);
const saving = ref(false);
/** Galat muat halaman (bukan validasi simpan). */
const pageError = ref('');
/** Bagian kelengkapan yang dibuka. */
const openSection = ref({});
/** Opsi KBLI hasil pencarian server + sedang mencari. */
const kbliOptions = ref([]);
const kbliLoading = ref(false);
/** Kode KBLI terpilih pada dialog tambah. */
const kbliPick = ref(null);
const showKbli = ref(false);

/** Isian Identitas (kunci = kolom payload). */
const form = reactive({
  vendor_tipe: 'badan',
  vendor_kode: '',
  vendor_nama: '',
  vendor_kategori: [],
  vendor_jenis: [],
  vendor_klasifikasi_usaha: [],
  vendor_bidang_usaha: '',
  vendor_wilayah_layanan: '',
  vendor_email: '',
  vendor_telp: '',
  vendor_fax: '',
  vendor_wa: '',
  vendor_web: '',
  vendor_provinsi: '',
  vendor_kabupaten: '',
  vendor_kecamatan: '',
  vendor_kode_pos: '',
  vendor_kantor_pusat: false,
  vendor_npwp: '',
  vendor_npwp_nama: '',
  vendor_pkp: false,
  vendor_currency: ['IDR'],
  vendor_logo_url: '',
  vendor_kop_url: '',
});

/** Isian Alamat: blok kantor dan gudang + koordinat. */
const alamat = reactive({
  kantor: { jalan: '', blok: '', kota: '', kabupaten: '', provinsi: '', negara: 'ID', kode_pos: '', gedung_lantai_ruang: '' },
  gudang: { jalan: '', blok: '', kota: '', kabupaten: '', provinsi: '', negara: 'ID', kode_pos: '', gedung_lantai_ruang: '' },
  vendor_latitude: null,
  vendor_longitude: null,
});

/** Kode KBLI terpilih vendor. */
const kbliList = ref([]);
/** Baris tabel KBLI: kode + nama dari bundel, diselaraskan dengan daftar yang sedang diedit. */
const kbliTableRows = computed(() => {
  const named = new Map((bundle.value?.kbli_rows ?? []).map((r) => [String(r.kbli_kode), String(r.kbli_nama ?? '')]));
  return kbliList.value.map((kode) => ({ kbli_kode: kode, kbli_nama: named.get(String(kode)) || '—' }));
});
/** PK dokumen NIB tersimpan (null = belum ada di server). */
const nibDocId = ref(null);
/** Galat validasi/simpan pada form NIB inline. */
const nibFormError = ref('');
/** Sedang mengunggah berkas NIB. */
const nibUploading = ref(false);
/** Input file tersembunyi untuk unggah NIB. */
const nibFileInputRef = ref(null);
/** Zona unggah NIB sedang menerima seretan. */
const nibDragging = ref(false);
/** Berkas NIB disembunyikan sementara (Batal mengembalikan tampilan; server tidak dihapus). */
const nibBerkasDihapusSementara = ref(false);
/** Isian NIB langsung di tab (bukan dialog). */
const nibForm = reactive({
  vendor_dokumen_nomor: '',
  vendor_dokumen_pemberi: '',
  vendor_dokumen_tgl_terbit: null,
  vendor_dokumen_tgl_dibuat: null,
  vendor_dokumen_url: '',
  vendor_dokumen_keterangan: '',
});
/** Nomor NIB valid (13 digit). */
const nibNomorOk = computed(() => /^\d{13}$/.test(String(nibForm.vendor_dokumen_nomor ?? '').trim()));
/** Boleh simpan NIB (insert atau update). */
const canSaveNib = computed(() => {
  const def = ROW_TABS.nib;
  if (!editable.value && !berkasRevisiBoleh('nib')) return false;
  return nibDocId.value ? canMutate(def, 'update') : canMutate(def, 'insert');
});
/** PK dokumen KTP tersimpan (null = belum ada; satu KTP per penyedia perorangan). */
const ktpDocId = ref(null);
/** Galat validasi/simpan pada form KTP inline. */
const ktpFormError = ref('');
/** Sedang mengunggah berkas KTP. */
const ktpUploading = ref(false);
/** Input file tersembunyi untuk unggah KTP. */
const ktpFileInputRef = ref(null);
/** Zona unggah KTP sedang menerima seretan. */
const ktpDragging = ref(false);
/** Berkas KTP disembunyikan sementara (Batal mengembalikan tampilan; server tidak dihapus). */
const ktpBerkasDihapusSementara = ref(false);
/** Isian KTP langsung di tab (bukan dialog tambah). */
const ktpForm = reactive({
  vendor_dokumen_nomor: '',
  vendor_dokumen_url: '',
  vendor_dokumen_keterangan: '',
});
/** Nomor KTP valid (16 digit NIK, pemisah diabaikan). */
const ktpNomorOk = computed(() => String(ktpForm.vendor_dokumen_nomor ?? '').replace(/\D/g, '').length === 16);
/** Boleh simpan KTP (insert atau update). */
const canSaveKtp = computed(() => {
  const def = ROW_TABS.ktp;
  if (!editable.value && !berkasRevisiBoleh('ktp')) return false;
  return ktpDocId.value ? canMutate(def, 'update') : canMutate(def, 'insert');
});

/** Dialog baris generik: tab aktif, mode, isian, dan baris yang diubah. */
const rowDialog = reactive({ visible: false, tab: null, editing: null, values: {}, error: '', fileSize: {} });
/** Versi dokumen yang riwayat tinjauannya dibuka. */
const riwayatId = ref('');
/** Dialog pratinjau berkas (NIB, KTP, baris tabel, logo). */
const berkasPreview = reactive({ visible: false, url: '', fileName: '', title: 'Pratinjau berkas' });

/** Opsi Select kecil. */
const TIPE_OPTIONS = [
  { label: 'Badan Usaha', value: 'badan' },
  { label: 'Perorangan', value: 'perorangan' },
];
const PKP_OPTIONS = [
  { label: 'PKP', value: true },
  { label: 'Non-PKP', value: false },
];

// ============================================================
// COMPUTED
// ============================================================
/** Sudah punya draft tersimpan (tab anak aktif). */
const hasId = computed(() => Boolean(vendorId.value));
/** Status vendor untuk badge (draft bila baru). */
const headerStatus = computed(() => bundle.value?.vendor?.vendor_status || 'draft');
/** Boleh diubah (baru = boleh; selain itu ikut status dari server). */
const editable = computed(() => !hasId.value || bundle.value?.editable !== false);
/** Proses Verifikasi dengan berkas yang dikembalikan petugas. */
const revisiSaja = computed(() => !editable.value && ['nib', 'ktp', 'akta', 'izin', 'pajak', 'keuangan'].some((id) => berkasRevisiBoleh(id)));
/** Isian tab aktif boleh diubah: form biasa, atau tab yang berisi revisi. */
const bolehUbahIsian = computed(() => editable.value || berkasRevisiBoleh(activeTab.value));
/** Tampilkan baris berkas NIB yang sudah ada (bukan mode unggah). */
const nibTampilkanBerkas = computed(() => {
  const u = String(nibForm.vendor_dokumen_url ?? '').trim();
  return u !== '' && !nibBerkasDihapusSementara.value;
});
/** Zona unggah NIB hanya setelah berkas dihapus sementara atau belum pernah ada. */
const nibTampilkanUpload = computed(() => !nibTampilkanBerkas.value && Boolean(vendorId.value) && bolehUbahIsian.value);
/** Nama berkas dari path storage untuk tampilan. */
const nibNamaBerkas = computed(() => {
  const t = String(nibForm.vendor_dokumen_url ?? '').trim();
  if (!t) return 'Berkas NIB';
  try {
    return decodeURIComponent(t.split('/').pop() ?? 'Berkas NIB');
  } catch {
    return t.split('/').pop() ?? 'Berkas NIB';
  }
});
/** Tampilkan baris berkas KTP yang sudah ada (bukan mode unggah). */
const ktpTampilkanBerkas = computed(() => {
  const u = String(ktpForm.vendor_dokumen_url ?? '').trim();
  return u !== '' && !ktpBerkasDihapusSementara.value;
});
/** Zona unggah KTP hanya setelah berkas dihapus sementara atau belum pernah ada. */
const ktpTampilkanUpload = computed(() => !ktpTampilkanBerkas.value && Boolean(vendorId.value) && bolehUbahIsian.value);
/** Nama berkas KTP dari path storage untuk tampilan. */
const ktpNamaBerkas = computed(() => {
  const t = String(ktpForm.vendor_dokumen_url ?? '').trim();
  if (!t) return 'Berkas KTP';
  try {
    return decodeURIComponent(t.split('/').pop() ?? 'Berkas KTP');
  } catch {
    return t.split('/').pop() ?? 'Berkas KTP';
  }
});
/** Daftar berkas yang diminta revisi, untuk kotak peringatan. */
const daftarRevisi = computed(() => ['nib', 'ktp', 'akta', 'izin', 'pajak', 'keuangan'].flatMap((id) => revisiPada(id)));
/** Judul form. */
const formTitle = computed(() => (hasId.value ? 'Ubah Penyedia' : 'Tambah Penyedia'));
/** Perorangan menyembunyikan tab NIB, Akta, Manajerial, dan PIC. */
const perorangan = computed(() => form.vendor_tipe === 'perorangan');
/** Label unggahan: Foto untuk perorangan, Logo untuk badan. */
const fotoLabel = computed(() => (perorangan.value ? 'Foto' : 'Logo'));
/** Blok alamat yang tampil: perorangan hanya domisili, badan kantor dan gudang. */
const alamatBloks = computed(() => (perorangan.value ? ['kantor'] : ['kantor', 'gudang']));
/** Judul kartu alamat menurut tipe penyedia. */
function alamatJudul(blok) {
  if (perorangan.value) return 'Alamat';
  return blok === 'kantor' ? 'Alamat Kantor' : 'Alamat Gudang';
}
/** Tab yang tampil. */
const PROFILE_TABS = new Set(['identitas', 'ktp', 'nib', 'izin', 'akta', 'manajerial', 'pajak', 'keuangan', 'pic', 'alamat', 'pembayaran', 'pengalaman']);
const tabs = computed(() =>
  TAB_ORDER.filter((t) => PROFILE_TABS.has(t.id) && !(t.badanOnly && perorangan.value) && !(t.orangOnly && !perorangan.value)),
);
/** Indeks tab aktif untuk wizard footer. */
const activeTabIndex = computed(() => tabs.value.findIndex((t) => t.id === activeTab.value));
/** Tab terakhir = selesai form (tutup + buka profil). */
const isLastTab = computed(() => activeTabIndex.value >= tabs.value.length - 1);

/** Daftar baris per tab (dari bundel). */
function rowsOf(tabId) {
  const def = ROW_TABS[tabId];
  const all = bundle.value?.[def.listKey] ?? [];
  if (def.kategori) return all.filter((r) => (r.vendor_dokumen_kategori ?? 'izin') === def.kategori);
  return all;
}

/** Proses Verifikasi: tab ini punya berkas yang diminta revisi. */
function berkasRevisiBoleh(tabId) {
  if (String(bundle.value?.vendor?.vendor_status ?? '') !== 'pending') return false;
  if (!ROW_TABS[tabId]?.kategori) return false;
  return rowsOf(tabId).some((doc) => String(doc?.review_status ?? '') === 'revision_required');
}

/** Berkas pada tab yang masih diminta revisi. */
function revisiPada(tabId) {
  if (!ROW_TABS[tabId]?.kategori) return [];
  return rowsOf(tabId).filter((doc) => String(doc?.review_status ?? '') === 'revision_required');
}

/** Catatan petugas bila versi ini diminta direvisi. */
function catatanDiminta(doc) {
  if (String(doc?.review_status ?? '') !== 'revision_required') return '';
  const rev = (bundle.value?.dokumen_review ?? []).find(
    (r) => r.vendor_dokumen_id === doc.vendor_dokumen_id && r.keputusan === 'revision',
  );
  return String(rev?.catatan ?? '').trim();
}

/** Opsi katalog untuk penilaian tab Akta (jenis wajib onboarding). */
const evaluateOptions = computed(() => ({
  jenisKelengkapan: bundle.value?.jenis_kelengkapan ?? [],
}));
/** Nilai untuk aturan kelengkapan/validasi (form-rules.ts). */
const ruleValues = computed(() => {
  const jenis = bundle.value?.jenis_kelengkapan ?? [];
  const docs = bundle.value?.dokumen ?? [];
  return {
    ...form,
    perorangan: perorangan.value,
    alamat_kantor: alamat.kantor.jalan,
    alamat_provinsi: alamat.kantor.provinsi || form.vendor_provinsi,
    alamat_kabupaten: alamat.kantor.kabupaten || form.vendor_kabupaten,
    alamat_kota: alamat.kantor.kota,
    pic_ok: rowsOf('pic').some((r) => String(r.nama ?? '').trim() && (String(r.email ?? '').trim() || String(r.no_hp ?? '').trim())),
    pengurus_ok: rowsOf('manajerial').some((r) => String(r.nama ?? '').trim()),
    dokumen: docs,
    pic_count: rowsOf('pic').length,
    nib_count: rowsOf('nib').length,
    kbli_count: kbliList.value.length,
    izin_count: rowsOf('izin').length,
    akta_count: rowsOf('akta').length,
    type_counts: buildTypeCounts(docs, jenis),
    pengurus_count: rowsOf('manajerial').length,
    pajak_count: rowsOf('pajak').length,
    keuangan_count: rowsOf('keuangan').length,
    bank_count: rowsOf('pembayaran').length,
    pengalaman_count: rowsOf('pengalaman').length,
  };
});
/** Kelengkapan per tab + persen. */
const completeness = computed(() => evaluateForm(ruleValues.value, evaluateOptions.value));
/** Checklist kelengkapan mengikuti unit mesin, termasuk yang tidak punya tab sendiri. */
const completenessSections = computed(() => completeness.value.sections);
/** Selesai hanya bila setiap unit kelengkapan data sudah terisi. */
const kelengkapanSiap = computed(() => completeness.value.configured !== false && completeness.value.canSubmit === true);
/** Label tombol selesai: staf menutup form; penyedia mengajukan verifikasi. */
const selesaiLabel = computed(() => (staffLangsung.value ? 'Selesai' : 'Ajukan Verifikasi'));
/** Pengajuan hanya dari Ajukan Verifikasi, bukan dari Simpan atau Simpan & Lanjutkan. */
const selesaiMengajukan = computed(() => !staffLangsung.value);
/** Vendor_id sesi untuk snapshot perubahan (baseline tidak di-reset tiap reload). */
const sesiVendorKey = ref('');
/** Snapshot isian saat formulir dibuka untuk ringkasan konfirmasi ajukan. */
const sesiBaseline = ref(null);
/** Jejak isian terakhir yang selaras dengan server. */
const savedFp = ref('');
/** Jejak baru dibandingkan setelah data termuat. */
const jejakSiap = ref(false);
/** Perubahan pada sesi ini sudah ditulis ke server. */
const perubahanTersimpan = ref(false);
/** Baris yang dibuat pada sesi ini. Batal yang dikonfirmasi menghapusnya. */
const tandaSesi = ref({ baru: [] });
/** Sidik isian yang belum tentu tersimpan (identitas, alamat, NIB, KTP, KBLI). */
function formFingerprint() {
  return JSON.stringify({
    form: {
      ...form,
      vendor_kategori: [...form.vendor_kategori],
      vendor_jenis: [...form.vendor_jenis],
      vendor_klasifikasi_usaha: [...form.vendor_klasifikasi_usaha],
      vendor_currency: [...form.vendor_currency],
    },
    alamat: {
      kantor: { ...alamat.kantor },
      gudang: { ...alamat.gudang },
      vendor_latitude: alamat.vendor_latitude,
      vendor_longitude: alamat.vendor_longitude,
    },
    kbli: [...kbliList.value],
    nib: {
      nomor: nibForm.vendor_dokumen_nomor,
      pemberi: nibForm.vendor_dokumen_pemberi,
      terbit: toIso(nibForm.vendor_dokumen_tgl_terbit),
      dibuat: toIso(nibForm.vendor_dokumen_tgl_dibuat),
      url: nibBerkasDihapusSementara.value ? '' : nibForm.vendor_dokumen_url,
      ket: nibForm.vendor_dokumen_keterangan,
    },
    ktp: {
      ...ktpForm,
      vendor_dokumen_url: ktpBerkasDihapusSementara.value ? '' : ktpForm.vendor_dokumen_url,
    },
  });
}
/** Samakan jejak dengan isian yang baru dimuat atau disimpan. */
function markClean() {
  savedFp.value = formFingerprint();
  jejakSiap.value = true;
}
/** Ada isian di layar yang belum ditulis ke server. */
const adaPerubahanBelumSimpan = computed(() => jejakSiap.value && formFingerprint() !== savedFp.value);
/** Data penting (nama, NPWP, NIB, izin, pengurus, dan sejenisnya) berubah sejak formulir dibuka. */
const adaPerubahanPenting = computed(() => hasPerubahanPenting(sesiBaseline.value, buildSnapshotToken()));
/** Berkas draf atau revisi yang belum dikirim, termasuk setelah form ditutup lalu dibuka lagi. */
const drafMenunggu = computed(() => drafBelumDiajukanChanges(bundle.value?.dokumen));
/** Ajukan Verifikasi aktif bila kelengkapan lengkap, isian sudah disimpan, dan ada perubahan atau draf yang belum diajukan. */
const ajukanAktif = computed(() => kelengkapanSiap.value && !adaPerubahanBelumSimpan.value && (adaPerubahanPenting.value || drafMenunggu.value.length > 0));
/** Alasan tombol Ajukan Verifikasi belum bisa diklik. */
const ajukanTitle = computed(() => {
  if (!selesaiMengajukan.value || ajukanAktif.value) return '';
  if (adaPerubahanBelumSimpan.value) return 'Simpan perubahan terlebih dahulu.';
  if (!adaPerubahanPenting.value && drafMenunggu.value.length === 0) return 'Ajukan Verifikasi aktif bila ada draf yang belum diajukan, atau data penting sudah diubah dan disimpan.';
  return 'Lengkapi kelengkapan data terlebih dahulu.';
});
/** Token ringkas isian tersimpan untuk diff sesi. */
function buildSnapshotToken() {
  return {
    vendor_nama: String(form.vendor_nama ?? '').trim(),
    vendor_npwp: String(form.vendor_npwp ?? '').trim(),
    vendor_email: String(form.vendor_email ?? '').trim(),
    vendor_telp: String(form.vendor_telp ?? '').trim(),
    vendor_tipe: form.vendor_tipe,
    vendor_pkp: Boolean(form.vendor_pkp),
    vendor_kategori: [...form.vendor_kategori].sort().join('|'),
    alamat_kantor: String(alamat.kantor.jalan ?? '').trim(),
    alamat_gudang: String(alamat.gudang.jalan ?? '').trim(),
    kbli: [...kbliList.value].sort().join(','),
    nib_nomor: String(nibForm.vendor_dokumen_nomor ?? '').trim(),
    ktp_nomor: String(ktpForm.vendor_dokumen_nomor ?? '').replace(/\D/g, ''),
    pic_jumlah: rowsOf('pic').length,
    izin_jumlah: rowsOf('izin').length,
    akta_jumlah: rowsOf('akta').length,
    manajerial_jumlah: rowsOf('manajerial').length,
    pajak_jumlah: rowsOf('pajak').length,
    keuangan_jumlah: rowsOf('keuangan').length,
    bank_jumlah: rowsOf('pembayaran').length,
    pengalaman_jumlah: rowsOf('pengalaman').length,
    dokumen_jumlah: (bundle.value?.dokumen ?? []).length,
  };
}
/** Ambil baseline perubahan sesi sekali, saat formulir pertama kali siap. */
function captureSesiBaselineIfNew() {
  if (sesiBaseline.value) return;
  sesiVendorKey.value = String(vendorId.value ?? '').trim() || 'baru';
  sesiBaseline.value = buildSnapshotToken();
}

/** Baris panel Ringkasan live. */
const summaryRows = computed(() => [
  { icon: perorangan.value ? 'pi pi-user' : 'pi pi-building', label: 'Nama Penyedia', value: form.vendor_nama },
  { icon: 'pi pi-tag', label: 'Kategori', value: form.vendor_kategori.join(', ') },
  { icon: 'pi pi-id-card', label: 'NPWP', value: form.vendor_npwp },
  { icon: 'pi pi-envelope', label: 'Email', value: form.vendor_email },
  ...(perorangan.value ? [] : [{ icon: 'pi pi-users', label: 'PIC', value: hasId.value ? `${rowsOf('pic').length} orang` : '' }]),
  { icon: 'pi pi-file', label: 'Dokumen', value: hasId.value ? `${(bundle.value?.dokumen ?? []).length} berkas` : '' },
  { icon: 'pi pi-briefcase', label: 'Pengalaman', value: hasId.value ? `${rowsOf('pengalaman').length} kontrak` : '' },
]);

/** Definisi tab berbaris yang sedang aktif (null bila form langsung: Identitas, Alamat, NIB, KTP). */
const activeRowTab = computed(() => {
  const def = ROW_TABS[activeTab.value];
  if (!def || def.inline) return null;
  return def;
});
/** Judul dialog baris. */
const dialogTitle = computed(() => {
  const def = ROW_TABS[rowDialog.tab];
  if (!def) return '';
  return rowDialog.editing ? `Ubah ${def.title}` : def.addLabel;
});
/** Isian dialog yang berlaku untuk mode tambah/ubah. Jenis berkas diambil dari katalog. */
const dialogFields = computed(() => {
  const def = ROW_TABS[rowDialog.tab];
  if (!def) return [];
  const fields = def.fields.filter((f) => (rowDialog.editing ? !f.createOnly : !f.editOnly));
  if (!def.kategori) return fields;
  const options = jenisOptionsFor(bundle.value?.jenis_kelengkapan, def.kategori, bundle.value?.dokumen);
  return withJenisField(fields, options, Boolean(rowDialog.editing));
});

/** Isian biasa (kartu Informasi) dan isian berkas (kartu Dokumen Pendukung) pada dialog. */
const infoFields = computed(() => dialogFields.value.filter((f) => f.type !== 'file'));
const fileFields = computed(() => dialogFields.value.filter((f) => f.type === 'file'));

/** Isian terisi? (teks tidak kosong, angka/bool/tanggal ada). */
function filled(v) {
  return v !== null && v !== undefined && v !== false && String(v).trim() !== '';
}

/** Isian wajib + kelengkapan dialog (persen dari isian wajib; tanpa wajib → dari semua isian). */
const rowPercent = computed(() => {
  const req = dialogFields.value.filter((f) => f.req);
  const basis = req.length ? req : dialogFields.value;
  if (!basis.length) return 0;
  return Math.round((basis.filter((f) => filled(rowDialog.values[f.key])).length / basis.length) * 100);
});
/** Semua isian wajib terisi. */
const rowValid = computed(() => dialogFields.value.filter((f) => f.req).every((f) => filled(rowDialog.values[f.key])));

/** Nilai isian untuk ringkasan: tanggal diformat, pilihan diberi label. */
function summaryValue(f) {
  const v = rowDialog.values[f.key];
  if (!filled(v)) return '';
  if (f.type === 'date') return formatDate(v, 'DMY');
  if (f.type === 'select' && Array.isArray(f.options) && typeof f.options[0] === 'object') return f.options.find((o) => o.value === v)?.label ?? String(v);
  return String(v);
}

/** Baris ringkasan kanan: maksimal 4 isian utama + jumlah berkas. */
const rowSummary = computed(() => {
  const rows = infoFields.value
    .filter((f) => f.type !== 'textarea' && f.type !== 'bool')
    .slice(0, 4)
    .map((f) => ({ icon: ICON_BY_TYPE[f.type] ?? 'pi pi-file', label: f.label, value: summaryValue(f) }));
  if (fileFields.value.length) {
    rows.push({ icon: 'pi pi-paperclip', label: 'Dokumen', value: `${fileFields.value.filter((f) => filled(rowDialog.values[f.key])).length} berkas` });
  }
  return rows;
});

/** Ikon ringkasan per jenis isian. */
const ICON_BY_TYPE = { date: 'pi pi-calendar', number: 'pi pi-hashtag', select: 'pi pi-tag', password: 'pi pi-lock' };

/** Petunjuk isian bertanda digit: hijau bila tepat N digit angka, jingga bila belum. */
function digitsOk(f) {
  return f.digits ? new RegExp(`^\\d{${f.digits}}$`).test(String(rowDialog.values[f.key] ?? '').trim()) : null;
}

// ============================================================
// HELPERS
// ============================================================
/** DatePicker/teks → YYYY-MM-DD. */
function toIso(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
  }
  const t = String(val).trim();
  return t ? t.slice(0, 10) : null;
}

/** YYYY-MM-DD → Date lokal. */
function fromIso(val) {
  if (!val) return null;
  const d = new Date(`${String(val).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Sel tabel menurut jenis kolom (tanggal, rupiah, teks). */
function cell(row, col) {
  const v = col.field === 'vendor_dokumen_jenis' ? row.jenis_nama || row.vendor_dokumen_jenis : col.fn ? col.fn(row) : row[col.field];
  if (v == null || v === '') return '—';
  if (col.type === 'date') return formatDate(v, 'DMY');
  if (col.type === 'rupiah') return formatRupiah(Number(v));
  return String(v);
}

/** Tutup tab form ini. */
function closeForm() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Kosongkan penanda sesi tanpa menghapus data yang sudah disimpan. */
function lepasTandaSesi() {
  if (sesiBaseline.value) {
    sesiBaseline.value = { ...sesiBaseline.value, kbli: [...kbliList.value].sort().join(',') };
  }
  tandaSesi.value = { baru: [] };
}

/** Catat baris baru agar Batal bisa mereset unggahan yang belum disimpan. */
function catatBaruSesi(entity, pk, id) {
  const key = String(id ?? '').trim();
  if (!key) return;
  if (tandaSesi.value.baru.some((item) => item.id === key)) return;
  tandaSesi.value = { baru: [...tandaSesi.value.baru, { entity, pk, id: key }] };
}

/** Hapus baris baru sesi dan kembalikan KBLI bila belum dikunci lewat Simpan. */
async function resetTandaSesi() {
  const items = [...tandaSesi.value.baru];
  for (const item of items) {
    try {
      await module(MODULE_ID, writeOption(item.entity), 'delete', {
        vendor_id: vendorId.value,
        [item.pk]: item.id,
      });
    } catch (e) {
      toast.error(formatUserFacingError(e));
    }
  }
  const awal = String(sesiBaseline.value?.kbli ?? '');
  const kini = [...kbliList.value].sort().join(',');
  if (sesiBaseline.value && awal !== kini) {
    try {
      await module(MODULE_ID, writeOption('vendor'), 'update', {
        vendor_id: vendorId.value,
        vendor_kbli: awal.split(',').filter(Boolean),
      });
    } catch (e) {
      toast.error(formatUserFacingError(e));
    }
  }
  lepasTandaSesi();
}

/** Batal: konfirmasi bila ada isian atau unggahan sesi yang belum disimpan. */
async function mintaBatal() {
  const kbliAwal = String(sesiBaseline.value?.kbli ?? '');
  const kbliKini = [...kbliList.value].sort().join(',');
  const perlu = perluKonfirmasiBatal({
    formKotor: adaPerubahanBelumSimpan.value,
    dialogTerbuka: rowDialog.visible,
    kbliBerubah: Boolean(sesiBaseline.value) && kbliAwal !== kbliKini,
    tanda: tandaSesi.value,
  });
  if (perlu) {
    const ok = await confirm(
      'Batalkan perubahan?',
      'Data yang diubah atau diunggah dan belum disimpan akan direset.',
      'Ya, reset',
    );
    if (!ok) return;
    saving.value = true;
    try {
      await resetTandaSesi();
      syncNibForm();
      syncKtpForm();
      markClean();
    } finally {
      saving.value = false;
    }
  }
  closeForm();
}

/** Beritahu modul daftar agar memuat ulang (dan membuka detail bila diminta). */
function notifySaved(openDetail) {
  window.dispatchEvent(new CustomEvent('fw:vendor-profile-saved', { detail: { vendor_id: vendorId.value, open_detail: openDetail } }));
}

/** Buka/tutup rincian isian kosong satu bagian kelengkapan. */
function toggleSection(key) {
  openSection.value = { ...openSection.value, [key]: !openSection.value[key] };
}

/** Pindah tab (tab anak butuh draft tersimpan). */
function selectTab(id) {
  if (id !== 'identitas' && id !== 'alamat' && !hasId.value) {
    toast.info('Simpan draft Identitas terlebih dahulu untuk mengisi tab ini.');
    return;
  }
  activeTab.value = id;
}

/** Maju/mundur satu tab. */
function stepTab(dir) {
  const i = tabs.value.findIndex((t) => t.id === activeTab.value);
  const next = tabs.value[i + dir];
  if (next) selectTab(next.id);
}

// ============================================================
// UNGGAH BERKAS
// ============================================================
/** Kunci isian yang sedang mengunggah (spinner tombol). */
const uploadingKey = ref('');

/** Ekstensi yang diterima pemilih berkas per tujuan. */
const ACCEPT = {
  dokumen: '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx',
  lampiran: '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx',
};

/** Unggah satu berkas ke server lalu teruskan URL hasil ke `onDone`. */
async function uploadFile(key, purpose, file, onDone) {
  if (!vendorId.value) {
    toast.info('Simpan draft penyedia terlebih dahulu sebelum mengunggah berkas.');
    return;
  }
  uploadingKey.value = key;
  try {
    const res = await moduleWithFiles(MODULE_ID, writeOption('vendor'), 'file_upload', { vendor_id: vendorId.value, purpose }, { file });
    const out = res?.result?.result ?? res?.result ?? res;
    onDone(String(out?.url ?? ''), file);
    toast.success(res?.message || 'Berkas diunggah.');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    uploadingKey.value = '';
  }
}

/** Nilai URL berkas pada baris tab (isian bertipe file), '' bila tab tidak punya berkas. */
function rowFile(def, row) {
  const f = def?.fields?.find((x) => x.type === 'file');
  return f ? row?.[f.key] : '';
}

/** Tautan berkas dapat dibuka bila berupa path storage atau URL. */
function fileHref(v) {
  const t = String(v ?? '').trim();
  return t !== '' ? t : null;
}

/** Nama berkas dari path URL untuk judul pratinjau. */
function namaBerkasDariUrl(url, fallback = 'Berkas') {
  const t = String(url ?? '').trim();
  if (!t) return fallback;
  try {
    return decodeURIComponent(t.split('/').pop() ?? fallback);
  } catch {
    return t.split('/').pop() ?? fallback;
  }
}

/** Buka dialog pratinjau berkas inline (tanpa tab baru). */
function bukaPratinjauBerkas(url, fileName = '', title = 'Pratinjau berkas') {
  const href = fileHref(url);
  if (!href) return;
  berkasPreview.url = href;
  berkasPreview.fileName = String(fileName || '').trim() || namaBerkasDariUrl(href);
  berkasPreview.title = title;
  berkasPreview.visible = true;
}

/** Pratinjau berkas satu baris dokumen pada tab aktif. */
function bukaPratinjauBaris(row) {
  const def = activeRowTab.value;
  if (!def) return;
  const raw = rowFile(def, row);
  const label = row.jenis_nama || row.vendor_dokumen_jenis || row.vendor_dokumen_nomor || def.title;
  bukaPratinjauBerkas(raw, namaBerkasDariUrl(raw, label), `Pratinjau ${def.title}`);
}

/** Tutup tab form ini. */
// ============================================================
/** Isi form Identitas + Alamat dari bundel vendor_get. */
function applyBundle(b) {
  bundle.value = b;
  const v = b.vendor ?? {};
  const d = b.detail ?? {};
  vendorId.value = v.vendor_id ?? null;
  for (const key of Object.keys(form)) {
    if (key in v && v[key] != null) form[key] = Array.isArray(form[key]) ? [...v[key]] : v[key];
  }
  form.vendor_bidang_usaha = d.vendor_bidang_usaha ?? '';
  form.vendor_wilayah_layanan = d.vendor_wilayah_layanan ?? '';
  form.vendor_kantor_pusat = Boolean(v.vendor_kantor_pusat);
  form.vendor_pkp = Boolean(v.vendor_pkp);
  form.vendor_kategori = Array.isArray(v.vendor_kategori) ? [...v.vendor_kategori] : [];
  kbliList.value = Array.isArray(d.vendor_kbli) ? [...d.vendor_kbli] : [];
  alamat.vendor_latitude = v.vendor_latitude != null ? Number(v.vendor_latitude) : null;
  alamat.vendor_longitude = v.vendor_longitude != null ? Number(v.vendor_longitude) : null;
  for (const tipe of ['kantor', 'gudang']) {
    const row = (b.alamat ?? []).find((a) => a.vendor_alamat_tipe === tipe);
    for (const k of Object.keys(alamat[tipe])) alamat[tipe][k] = row?.[k] ?? (k === 'negara' ? 'ID' : '');
  }
  syncNibForm();
  syncKtpForm();
  markClean();
  captureSesiBaselineIfNew();
}

/** Muat isian form NIB dari versi yang diminta revisi, atau baris terbaru. */
function syncNibForm() {
  const docs = bundle.value?.dokumen ?? [];
  const nibs = docs.filter((d) => (d.vendor_dokumen_kategori ?? 'izin') === 'nib');
  const row = nibs.find((d) => String(d.review_status ?? '') === 'revision_required') ?? nibs[0] ?? null;
  nibDocId.value = row?.vendor_dokumen_id ?? null;
  nibForm.vendor_dokumen_nomor = String(row?.vendor_dokumen_nomor ?? '');
  nibForm.vendor_dokumen_pemberi = String(row?.vendor_dokumen_pemberi ?? '');
  nibForm.vendor_dokumen_tgl_terbit = fromIso(row?.vendor_dokumen_tgl_terbit);
  nibForm.vendor_dokumen_tgl_dibuat = fromIso(row?.vendor_dokumen_tgl_dibuat);
  nibForm.vendor_dokumen_url = String(row?.vendor_dokumen_url ?? '');
  nibForm.vendor_dokumen_keterangan = String(row?.vendor_dokumen_keterangan ?? '');
  nibBerkasDihapusSementara.value = false;
  nibFormError.value = '';
}

/** Muat isian form KTP dari baris dokumen pertama (satu KTP per penyedia). */
function syncKtpForm() {
  const docs = bundle.value?.dokumen ?? [];
  const ktps = docs.filter((d) => (d.vendor_dokumen_kategori ?? 'izin') === 'ktp');
  const row = ktps.find((d) => String(d.review_status ?? '') === 'revision_required') ?? ktps[0] ?? null;
  ktpDocId.value = row?.vendor_dokumen_id ?? null;
  ktpForm.vendor_dokumen_nomor = String(row?.vendor_dokumen_nomor ?? '');
  ktpForm.vendor_dokumen_url = String(row?.vendor_dokumen_url ?? '');
  ktpForm.vendor_dokumen_keterangan = String(row?.vendor_dokumen_keterangan ?? '');
  ktpBerkasDihapusSementara.value = false;
  ktpFormError.value = '';
}

/** Muat ulang bundel dari server. */
async function reload() {
  if (!vendorId.value) return;
  const res = await module(MODULE_ID, 'vendor', 'get', { vendor_id: vendorId.value });
  applyBundle(res?.result?.result ?? res?.result ?? res);
}

/** Ambil vendor_id dari payload, atau milik akun penyedia lewat data_list. */
async function resolveBootVendorId() {
  const fromPayload = String(props.payload?.vendor_id ?? '').trim();
  if (fromPayload) return fromPayload;
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    const meta = res?.result?.result ?? res?.result ?? res;
    return String(meta?.own_vendor_id ?? '').trim();
  } catch {
    return '';
  }
}

/** Boot: muat vendor bila mode ubah. */
async function boot() {
  loading.value = true;
  pageError.value = '';
  try {
    const id = await resolveBootVendorId();
    if (id) {
      vendorId.value = id;
      await reload();
      applyInitialTab();
    } else if (String(props.payload?.mode ?? '') === 'create') {
      activeTab.value = 'identitas';
      markClean();
      captureSesiBaselineIfNew();
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

// ============================================================
// SIMPAN IDENTITAS + ALAMAT
// ============================================================
/** Payload identitas untuk vendor_insert/update. */
function identitasPayload() {
  return {
    ...form,
    vendor_kode: String(form.vendor_kode ?? '').trim(),
    vendor_nama: String(form.vendor_nama ?? '').trim(),
    vendor_npwp: String(form.vendor_npwp ?? '').trim(),
    vendor_latitude: alamat.vendor_latitude,
    vendor_longitude: alamat.vendor_longitude,
    vendor_alamat: alamat.kantor.jalan || undefined,
    vendor_kantor_pusat: perorangan.value ? false : Boolean(form.vendor_kantor_pusat),
  };
}

/** Galat validasi atau simpan lewat toast. Banner di atas tab tidak terbaca. */
function showFormError(message) {
  const text = String(message ?? '').trim();
  if (text) toast.error(text);
}

/** Simpan Identitas (insert/update) lalu Alamat; true bila berhasil. */
async function persist() {
  if (!editable.value) {
    showFormError('Data penyedia sedang diverifikasi atau tidak dapat diubah pada status ini.');
    return false;
  }
  saving.value = true;
  try {
    /** Pembaruan profil yang sudah punya id, bukan penyedia baru. */
    const existed = Boolean(vendorId.value);
    if (!vendorId.value) {
      const canInsert = staffLangsung.value || String(props.payload?.mode ?? '') === 'create';
      if (!canInsert) {
        showFormError('Data perusahaan belum ada. Hubungi pengelola pengadaan.');
        return false;
      }
      const res = await module(MODULE_ID, writeOption('vendor'), 'insert', identitasPayload());
      const out = res?.result?.result ?? res?.result ?? res;
      const newId = String(out?.vendor_id ?? '').trim();
      if (!newId) {
        showFormError('Draft penyedia gagal dibuat. Coba lagi.');
        return false;
      }
      vendorId.value = newId;
    }
    if (vendorId.value) {
      await module(MODULE_ID, writeOption('vendor_alamat'), 'save', { vendor_id: vendorId.value, alamat: { kantor: alamat.kantor, gudang: alamat.gudang } });
    }
    if (vendorId.value && existed) {
      await module(MODULE_ID, writeOption('vendor'), 'update', { ...identitasPayload(), vendor_id: vendorId.value });
    }
    if (vendorId.value) await reload();
    notifySaved(false);
    return true;
  } catch (e) {
    showFormError(formatUserFacingError(e));
    return false;
  } finally {
    saving.value = false;
  }
}

/** Tab yang isiannya disimpan lewat vendor_update + vendor_alamat.save. */
function tabNeedsPersist(tabId) {
  return tabId === 'identitas' || tabId === 'alamat';
}

/** Daftar isian kelengkapan yang masih kosong. */
function pesanKelengkapanBelum() {
  if (completeness.value.configured === false) return 'Kelengkapan belum dikonfigurasi.';
  const missing = completeness.value.sections.filter((s) => !s.complete).flatMap((s) => s.missing);
  if (!missing.length) return 'Kelengkapan informasi belum lengkap.';
  return `Lengkapi dulu: ${missing.join(', ')}.`;
}

/** Konfirmasi ajukan verifikasi dengan ringkasan perubahan sesi. */
async function confirmAjukanVerifikasi() {
  const changes = [
    ...diffVendorProfileSesi(sesiBaseline.value, buildSnapshotToken()),
    ...drafMenunggu.value,
  ];
  const html = buildAjukanVerifikasiConfirmHtml(changes);
  const result = await fire({
    title: 'Ajukan Verifikasi?',
    html: `<p class="ve-ajukan-lead">Periksa data yang berubah sebelum mengirim peninjauan.</p>${html}`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'Ya, Ajukan',
    cancelButtonText: 'Batal',
    focusCancel: true,
    customClass: { htmlContainer: 've-ajukan-swal' },
  });
  return Boolean(result.isConfirmed);
}

/** Ajukan peninjauan setelah data wajib lengkap. */
async function ajukanPeninjauan() {
  if (!(await confirmAjukanVerifikasi())) return false;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'submit', { vendor_id: vendorId.value });
    toast.success(res?.message || 'Data diajukan untuk peninjauan.');
    return true;
  } catch (e) {
    showFormError(formatUserFacingError(e));
    return false;
  } finally {
    saving.value = false;
  }
}

/** Pesan bila isian tab aktif tidak lolos validasi lanjutkan. */
function validateCurrentTab(tabId) {
  if (tabId === 'nib') {
    if (!nibNomorOk.value) return 'Nomor NIB wajib 13 digit angka.';
    return null;
  }
  if (tabId === 'ktp') {
    if (!ktpNomorOk.value) return 'Nomor KTP wajib 16 digit angka.';
    if (!String(ktpForm.vendor_dokumen_url ?? '').trim()) return 'Unggah berkas KTP.';
    return null;
  }
  return validateTabStep(tabId, ruleValues.value, 'step', evaluateOptions.value);
}

/** Tulis tab aktif. `validate` false menyimpan draf apa adanya. */
async function saveCurrentTab(tabId, validate) {
  if (tabId === 'nib') return saveNib({ fromFooter: true, validate });
  if (tabId === 'ktp') return saveKtp({ fromFooter: true, validate });
  if (tabNeedsPersist(tabId) || !vendorId.value) {
    const saved = await persist();
    if (!saved) return false;
  }
  return true;
}

/** Simpan dari footer: draf tanpa validasi, lanjutkan dengan validasi, atau ajukan. */
async function handleSave(mode) {
  const tabId = activeTab.value;
  const wasDirty = adaPerubahanBelumSimpan.value;
  if (mode === 'draft') {
    const saved = await saveCurrentTab(tabId, false);
    if (!saved) {
      const msg = nibFormError.value || ktpFormError.value;
      if (msg) showFormError(msg);
      return;
    }
    if (wasDirty) perubahanTersimpan.value = true;
    lepasTandaSesi();
    toast.success('Data penyedia disimpan.');
    return;
  }
  if (mode === 'lanjut') {
    const err = validateCurrentTab(tabId);
    if (err) {
      if (tabId === 'nib') nibFormError.value = err;
      if (tabId === 'ktp') ktpFormError.value = err;
      showFormError(err);
      return;
    }
    const saved = await saveCurrentTab(tabId, true);
    if (!saved) return;
    if (wasDirty) perubahanTersimpan.value = true;
    lepasTandaSesi();
    toast.success('Disimpan. Lanjut ke tab berikutnya.');
    stepTab(1);
    return;
  }
  if (!kelengkapanSiap.value) {
    showFormError(pesanKelengkapanBelum());
    return;
  }
  if (selesaiMengajukan.value) {
    if (!ajukanAktif.value) {
      showFormError(ajukanTitle.value || pesanKelengkapanBelum());
      return;
    }
    if (!(await ajukanPeninjauan())) return;
  } else {
    const saved = await saveCurrentTab(tabId, true);
    if (!saved) return;
    toast.success('Profil penyedia disimpan.');
  }
  notifySaved(true);
  lepasTandaSesi();
  closeForm();
  await modulesStore.openModule('vendor-profile');
}

// ============================================================
// TAB BERBARIS (PIC, NIB, Izin, Akta, Manajerial, Pembayaran, Pengalaman)
// ============================================================
/** Isian awal dialog: dari baris yang diubah atau nilai default. */
function buildDialogValues(def, row) {
  const values = {};
  for (const f of def.fields) {
    const raw = row ? row[f.key] : undefined;
    if (f.type === 'date') values[f.key] = fromIso(raw);
    else if (f.type === 'bool') values[f.key] = row ? Boolean(raw ?? f.default) : Boolean(f.default);
    else if (f.type === 'number') values[f.key] = raw != null && raw !== '' ? Number(raw) : null;
    else values[f.key] = raw ?? '';
  }
  return values;
}

/** Buka dialog tambah/ubah baris pada tab. */
function openRowDialog(tabId, row = null) {
  const def = ROW_TABS[tabId];
  if (!def) return;
  if (revisiSaja.value && String(row?.review_status ?? '') !== 'revision_required') return;
  rowDialog.tab = tabId;
  rowDialog.editing = row;
  rowDialog.values = buildDialogValues(def, row);
  rowDialog.error = '';
  rowDialog.fileSize = {};
  rowDialog.visible = true;
}

/** Simpan baris dialog (insert/update) lalu muat ulang bundel. */
async function saveRow() {
  const def = ROW_TABS[rowDialog.tab];
  if (!def) return;
  for (const f of dialogFields.value) {
    const v = rowDialog.values[f.key];
    if (f.req && (v == null || String(v).trim() === '')) {
      rowDialog.error = `${f.label} wajib diisi.`;
      return;
    }
  }
  const payload = { vendor_id: vendorId.value };
  for (const f of dialogFields.value) {
    const v = rowDialog.values[f.key];
    if (f.type === 'date') payload[f.key] = toIso(v);
    else if (f.type === 'password' && (v == null || v === '') && rowDialog.editing) continue;
    else payload[f.key] = v;
  }
  if (def.kategori) payload.vendor_dokumen_kategori = def.kategori;
  const picked = (bundle.value?.jenis_kelengkapan ?? []).find((t) => t.vendor_requirement_type_id === payload.requirement_type_id);
  if (picked) {
    payload.vendor_dokumen_jenis = picked.nama;
    payload.vendor_dokumen_kategori = picked.kategori || def.kategori;
  } else if (rowDialog.editing?.requirement_type_id) {
    payload.requirement_type_id = rowDialog.editing.requirement_type_id;
  }
  if (rowDialog.editing) payload[def.pk] = rowDialog.editing[def.pk];
  rowDialog.error = '';
  saving.value = true;
  try {
    const res = await module(MODULE_ID, writeOption(def.entity), rowDialog.editing ? 'update' : 'insert', payload);
    const hasil = res?.result?.result ?? res?.result ?? {};
    const idBaru = String(hasil?.[def.pk] ?? '').trim();
    const idLama = String(rowDialog.editing?.[def.pk] ?? '').trim();
    if (idBaru && idBaru !== idLama) catatBaruSesi(def.entity, def.pk, idBaru);
    toast.success(res?.message || 'Tersimpan.');
    rowDialog.visible = false;
    perubahanTersimpan.value = true;
    await reload();
    notifySaved(false);
  } catch (e) {
    rowDialog.error = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus baris setelah konfirmasi. */
async function removeRow(tabId, row) {
  const def = ROW_TABS[tabId];
  const ok = await confirmDelete('Hapus data ini?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, writeOption(def.entity), 'delete', { vendor_id: vendorId.value, [def.pk]: row[def.pk] });
    toast.success(res?.message || 'Dihapus.');
    tandaSesi.value = { baru: tandaSesi.value.baru.filter((item) => item.id !== String(row[def.pk] ?? '')) };
    perubahanTersimpan.value = true;
    await reload();
    notifySaved(false);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Action RBAC selaras `writeOption` (penyedia `vendor_*`, pengadaan `staff_*`). */
function permissionAction(def, action) {
  const raw = `${def.entity}_${action}`;
  if (staffLangsung.value && raw.startsWith('vendor_')) {
    return `staff_${raw.slice('vendor_'.length)}`;
  }
  return raw;
}

/** Boleh tambah/ubah/hapus pada entitas tab (hak akses + status). */
function canMutate(def, action) {
  if (!def) return false;
  const tabId = Object.keys(ROW_TABS).find((id) => ROW_TABS[id] === def) || '';
  const revisiUpdate = action === 'update' && berkasRevisiBoleh(tabId);
  if (!editable.value && !revisiUpdate) return false;
  return can(permissionAction(def, action));
}

/** Baris tabel boleh diubah: semua saat form terbuka, atau hanya yang diminta revisi. */
function barisBolehUbah(row) {
  if (editable.value) return true;
  return String(row?.review_status ?? '') === 'revision_required';
}

/** Tombol tambah baris: RBAC staff/vendor + aturan katalog/jenis manual (semua tab berkas). */
function canShowAddRow(def) {
  if (!def || !canMutate(def, 'insert')) return false;
  const nibCount = def.kategori === 'nib' ? rowsOf('nib').length : 0;
  return canShowAddRowTab(def, bundle.value?.jenis_kelengkapan, bundle.value?.dokumen, nibCount);
}

/** Boleh ubah identitas / KBLI (penyedia atau pengadaan). */
const canUpdateVendor = computed(() => editable.value && (can('vendor_update') || can('staff_update')));

// ============================================================
// KBLI
// ============================================================
/** Cari KBLI di server menurut kata kunci filter Select. */
async function searchKbli(keyword) {
  kbliLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'kbli_picklist', { keyword: keyword || undefined });
    kbliOptions.value = unwrapList(res.result).map((r) => ({ label: `${r.kbli_kode} — ${r.kbli_nama}`, value: r.kbli_kode }));
  } catch {
    kbliOptions.value = [];
  } finally {
    kbliLoading.value = false;
  }
}

/** Buka dialog tambah KBLI. */
async function openKbli() {
  kbliPick.value = null;
  showKbli.value = true;
  if (!kbliOptions.value.length) await searchKbli('');
}

/** Simpan daftar KBLI ke vendor (update detail). */
async function saveKbli(next) {
  saving.value = true;
  try {
    await module(MODULE_ID, writeOption('vendor'), 'update', { vendor_id: vendorId.value, vendor_kbli: next });
    kbliList.value = next;
    showKbli.value = false;
    perubahanTersimpan.value = true;
    await reload();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tambah KBLI terpilih ke daftar. */
async function addKbli() {
  const kode = kbliPick.value;
  if (!kode || kbliList.value.includes(kode)) {
    showKbli.value = false;
    return;
  }
  await saveKbli([...kbliList.value, kode]);
}

/** Hapus satu KBLI dari daftar. */
async function removeKbli(kode) {
  await saveKbli(kbliList.value.filter((k) => k !== kode));
}

/** Buka pemilih berkas NIB. */
function pilihNibBerkas() {
  if (!nibTampilkanUpload.value || nibUploading.value) return;
  nibFileInputRef.value?.click();
}

/** Unggah berkas NIB ke storage (satu berkas). */
async function onNibUpload(file) {
  if (!vendorId.value) {
    toast.info('Simpan tab Identitas terlebih dahulu.');
    return false;
  }
  if (file.size > 10 * 1024 * 1024) {
    nibFormError.value = 'Ukuran berkas maksimal 10 MB.';
    return false;
  }
  nibUploading.value = true;
  nibFormError.value = '';
  try {
    const res = await moduleWithFiles(MODULE_ID, writeOption('vendor'), 'file_upload', { vendor_id: vendorId.value, purpose: 'dokumen' }, { file });
    const out = res?.result?.result ?? res?.result ?? res;
    nibForm.vendor_dokumen_url = String(out?.url ?? '');
    nibBerkasDihapusSementara.value = false;
    toast.success(res?.message || 'Berkas diunggah.');
    return true;
  } catch (e) {
    nibFormError.value = formatUserFacingError(e);
    return false;
  } finally {
    nibUploading.value = false;
  }
}

/** Berkas dipilih lewat dialog atau seret-lepas. */
async function onNibFilePicked(file) {
  if (!file) return;
  await onNibUpload(file);
}

/** Hapus berkas NIB dari tampilan form saja; server tidak berubah sampai Simpan. */
function hapusNibBerkasSementara() {
  if (!bolehUbahIsian.value || !nibTampilkanBerkas.value) return;
  nibBerkasDihapusSementara.value = true;
}

/** Simpan NIB dari form inline tab; dipanggil footer wizard atau legacy. */
async function saveNib(options = {}) {
  const fromFooter = Boolean(options.fromFooter);
  const enforce = options.validate !== false;
  nibFormError.value = '';
  if (!canSaveNib.value) return true;
  if (!vendorId.value) {
    nibFormError.value = 'Simpan tab Identitas terlebih dahulu sebelum mengisi NIB.';
    return false;
  }
  const nomor = String(nibForm.vendor_dokumen_nomor ?? '').trim();
  if ((nomor || enforce) && !/^\d{13}$/.test(nomor)) {
    nibFormError.value = 'Nomor NIB wajib 13 digit angka.';
    return false;
  }
  if (!enforce && !nomor && !nibDocId.value && !nibTampilkanBerkas.value) return true;
  const urlNib = nibBerkasDihapusSementara.value ? '' : String(nibForm.vendor_dokumen_url ?? '').trim();
  if (enforce && /^\d{13}$/.test(nomor) && !urlNib) {
    nibFormError.value = 'Berkas NIB wajib diunggah.';
    return false;
  }
  const def = ROW_TABS.nib;
  const payload = {
    vendor_id: vendorId.value,
    vendor_dokumen_kategori: 'nib',
    vendor_dokumen_nomor: String(nibForm.vendor_dokumen_nomor).trim(),
    vendor_dokumen_pemberi: String(nibForm.vendor_dokumen_pemberi ?? '').trim() || null,
    vendor_dokumen_tgl_terbit: toIso(nibForm.vendor_dokumen_tgl_terbit),
    vendor_dokumen_tgl_dibuat: toIso(nibForm.vendor_dokumen_tgl_dibuat),
    vendor_dokumen_url: urlNib || null,
    vendor_dokumen_keterangan: String(nibForm.vendor_dokumen_keterangan ?? '').trim() || null,
    vendor_dokumen_jenis: 'NIB',
  };
  const nibType = (bundle.value?.jenis_kelengkapan ?? []).find((t) => t.kategori === 'nib' && String(t.kode ?? '').toUpperCase() === 'NIB')
    ?? (bundle.value?.jenis_kelengkapan ?? []).find((t) => t.kategori === 'nib');
  if (nibType?.vendor_requirement_type_id) {
    payload.requirement_type_id = nibType.vendor_requirement_type_id;
    payload.vendor_dokumen_jenis = nibType.nama || 'NIB';
  } else if (nibDocId.value) {
    const existing = rowsOf('nib').find((r) => r.vendor_dokumen_id === nibDocId.value);
    if (existing?.requirement_type_id) payload.requirement_type_id = existing.requirement_type_id;
  }
  if (nibDocId.value) payload.vendor_dokumen_id = nibDocId.value;
  saving.value = true;
  try {
    const action = nibDocId.value ? 'update' : 'insert';
    const res = await module(MODULE_ID, writeOption(def.entity), action, payload);
    if (!fromFooter) toast.success(res?.message || 'NIB disimpan.');
    await reload();
    notifySaved(false);
    return true;
  } catch (e) {
    nibFormError.value = formatUserFacingError(e);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Buka pemilih berkas KTP. */
function pilihKtpBerkas() {
  if (!ktpTampilkanUpload.value || ktpUploading.value) return;
  ktpFileInputRef.value?.click();
}

/** Unggah berkas KTP ke storage (satu berkas). */
async function onKtpUpload(file) {
  if (!vendorId.value) {
    toast.info('Simpan tab Identitas terlebih dahulu.');
    return false;
  }
  if (file.size > 10 * 1024 * 1024) {
    ktpFormError.value = 'Ukuran berkas maksimal 10 MB.';
    return false;
  }
  ktpUploading.value = true;
  ktpFormError.value = '';
  try {
    const res = await moduleWithFiles(MODULE_ID, writeOption('vendor'), 'file_upload', { vendor_id: vendorId.value, purpose: 'dokumen' }, { file });
    const out = res?.result?.result ?? res?.result ?? res;
    ktpForm.vendor_dokumen_url = String(out?.url ?? '');
    ktpBerkasDihapusSementara.value = false;
    toast.success(res?.message || 'Berkas diunggah.');
    return true;
  } catch (e) {
    ktpFormError.value = formatUserFacingError(e);
    return false;
  } finally {
    ktpUploading.value = false;
  }
}

/** Berkas KTP dipilih lewat dialog atau seret-lepas. */
async function onKtpFilePicked(file) {
  if (!file) return;
  await onKtpUpload(file);
}

/** Hapus berkas KTP dari tampilan form saja; server tidak berubah sampai Simpan. */
function hapusKtpBerkasSementara() {
  if (!bolehUbahIsian.value || !ktpTampilkanBerkas.value) return;
  ktpBerkasDihapusSementara.value = true;
}

/** Simpan satu KTP dari form inline tab. */
async function saveKtp(options = {}) {
  const fromFooter = Boolean(options.fromFooter);
  const enforce = options.validate !== false;
  ktpFormError.value = '';
  if (!canSaveKtp.value) return true;
  if (!vendorId.value) {
    ktpFormError.value = 'Simpan tab Identitas terlebih dahulu sebelum mengisi KTP.';
    return false;
  }
  const nomor = String(ktpForm.vendor_dokumen_nomor ?? '').replace(/\D/g, '');
  const adaNomor = String(ktpForm.vendor_dokumen_nomor ?? '').trim() !== '';
  if ((adaNomor || enforce) && nomor.length !== 16) {
    ktpFormError.value = 'Nomor KTP wajib 16 digit angka.';
    return false;
  }
  const urlKtp = ktpBerkasDihapusSementara.value ? '' : String(ktpForm.vendor_dokumen_url ?? '').trim();
  if (enforce && !urlKtp) {
    ktpFormError.value = 'Unggah berkas KTP.';
    return false;
  }
  if (!enforce && !adaNomor && !ktpDocId.value && !ktpTampilkanBerkas.value && !urlKtp) return true;
  const def = ROW_TABS.ktp;
  const payload = {
    vendor_id: vendorId.value,
    vendor_dokumen_kategori: 'ktp',
    vendor_dokumen_nomor: nomor,
    vendor_dokumen_url: urlKtp || null,
    vendor_dokumen_keterangan: String(ktpForm.vendor_dokumen_keterangan ?? '').trim() || null,
    vendor_dokumen_jenis: 'KTP',
  };
  const jenis = bundle.value?.jenis_kelengkapan ?? [];
  const ktpType = jenis.find((t) => String(t.kode ?? '').toUpperCase() === 'KTP')
    ?? jenis.find((t) => t.kategori === 'ktp');
  if (ktpType?.vendor_requirement_type_id) {
    payload.requirement_type_id = ktpType.vendor_requirement_type_id;
    payload.vendor_dokumen_jenis = ktpType.nama || 'KTP';
  } else if (ktpDocId.value) {
    const existing = rowsOf('ktp').find((r) => r.vendor_dokumen_id === ktpDocId.value);
    if (existing?.requirement_type_id) payload.requirement_type_id = existing.requirement_type_id;
  }
  if (ktpDocId.value) payload.vendor_dokumen_id = ktpDocId.value;
  saving.value = true;
  try {
    const action = ktpDocId.value ? 'update' : 'insert';
    const res = await module(MODULE_ID, writeOption(def.entity), action, payload);
    if (!fromFooter) toast.success(res?.message || 'KTP disimpan.');
    await reload();
    notifySaved(false);
    return true;
  } catch (e) {
    ktpFormError.value = formatUserFacingError(e);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Terapkan tab awal dari payload (buka dari profil / buka ulang tab yang sudah ada). */
function applyInitialTab() {
  const initial = String(props.payload?.initial_tab ?? '').trim();
  if (TAB_ORDER.some((t) => t.id === initial)) activeTab.value = initial;
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(boot);
/** Keep-alive: muat vendor bila tab sudah terbuka sebelumnya tanpa id. */
onActivated(async () => {
  if (vendorId.value || loading.value) return;
  const id = await resolveBootVendorId();
  if (!id) return;
  loading.value = true;
  try {
    vendorId.value = id;
    await reload();
    applyInitialTab();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
});
/** Saat profil membuka lagi form yang sudah terbuka, pindah ke tab yang diminta. */
watch(
  () => [String(props.payload?.initial_tab ?? ''), String(props.payload?.nav_at ?? '')],
  () => applyInitialTab(),
);
/** Ganti tipe melepas isian kantor yang tidak berlaku, dan pindah dari tab yang tersembunyi. */
watch(perorangan, (ya) => {
  if (ya) form.vendor_kantor_pusat = false;
  if (!tabs.value.some((t) => t.id === activeTab.value)) activeTab.value = 'identitas';
});
/** Tab keep-alive: muat ulang bila vendor_id payload berubah tanpa remount. */
watch(
  () => String(props.payload?.vendor_id ?? ''),
  async (next, prev) => {
    const id = String(next ?? '').trim();
    if (!id || id === String(prev ?? '').trim() || id === String(vendorId.value ?? '')) return;
    sesiVendorKey.value = '';
    sesiBaseline.value = null;
    perubahanTersimpan.value = false;
    lepasTandaSesi();
    vendorId.value = id;
    await reload();
    applyInitialTab();
  },
);
</script>

<template>
  <div class="module-vendor-profile-edit">
    <!-- ── Header form ── -->
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-building" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">Lengkapi data penyedia per tab. Tab lain aktif setelah draft Identitas tersimpan.</p>
      </div>
      <RefStatusTag :status="headerStatus" class="re-head-status" />
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="re-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-if="revisiSaja" severity="warn" :closable="false">
        Ada dokumen yang perlu direvisi. Hanya berkas itu yang dapat diubah. Perbaiki, simpan, lalu ajukan kembali.
      </Message>
      <Message v-else-if="!editable" severity="info" :closable="false">
        Data penyedia sedang diverifikasi atau tidak dapat diubah pada status ini.
      </Message>

      <!-- ── Strip tab bernomor ── -->
      <nav v-if="!loading" class="ve-tabs" aria-label="Tab data penyedia">
        <button
          v-for="(t, i) in tabs"
          :key="t.id"
          type="button"
          class="ve-tab"
          :class="{ 've-tab--on': activeTab === t.id, 've-tab--lock': t.id !== 'identitas' && t.id !== 'alamat' && !hasId }"
          :aria-current="activeTab === t.id ? 'step' : undefined"
          @click="selectTab(t.id)"
        >
          <span class="ve-tab-num">{{ i + 1 }}</span>
          <i :class="t.icon" aria-hidden="true"></i>
          <span>{{ t.label }}</span>
          <i v-if="revisiPada(t.id).length" class="pi pi-exclamation-triangle ve-tab-warn" aria-label="Perlu revisi"></i>
        </button>
      </nav>

      <div v-if="!loading && daftarRevisi.length" class="ve-revisi-info" role="status">
        <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
        <div>
          <p class="ve-revisi-title">Dokumen yang perlu direvisi</p>
          <ul>
            <li v-for="doc in daftarRevisi" :key="doc.vendor_dokumen_id">
              <strong>{{ doc.jenis_nama || doc.vendor_dokumen_jenis || 'Dokumen' }}<template v-if="doc.vendor_dokumen_nomor"> · {{ doc.vendor_dokumen_nomor }}</template></strong>
              <span v-if="catatanDiminta(doc)"> — {{ catatanDiminta(doc) }}</span>
            </li>
          </ul>
        </div>
      </div>

      <div v-if="!loading" class="pld-grid">
        <!-- ── Kolom kiri: isi tab aktif ── -->
        <div class="pld-main">
          <!-- Identitas -->
          <template v-if="activeTab === 'identitas'">
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-id-card" aria-hidden="true"></i>Informasi Penyedia</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="ve-tipe">Tipe Penyedia</label>
                  <Select id="ve-tipe" v-model="form.vendor_tipe" :options="TIPE_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-kode">Kode Penyedia</label>
                  <InputText id="ve-kode" v-model="form.vendor_kode" size="small" class="w-full" placeholder="Otomatis" :disabled="!bolehUbahIsian" />
                  <small class="pld-hint">Kosongkan agar kode dibuat otomatis (VND-urutan).</small>
                </div>
                <div class="pld-field pld-span-2">
                  <label for="ve-nama">Nama Penyedia <span class="pld-req">*</span></label>
                  <InputText id="ve-nama" v-model="form.vendor_nama" maxlength="255" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-kategori">Kategori</label>
                  <MultiSelect id="ve-kategori" v-model="form.vendor_kategori" :options="KATEGORI_OPTIONS" placeholder="Pilih kategori" size="small" class="w-full" display="chip" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-klas">Klasifikasi Usaha</label>
                  <MultiSelect id="ve-klas" v-model="form.vendor_klasifikasi_usaha" :options="KLASIFIKASI_OPTIONS" placeholder="Pilih klasifikasi" size="small" class="w-full" display="chip" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-bidang">Bidang Usaha</label>
                  <InputText id="ve-bidang" v-model="form.vendor_bidang_usaha" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-wilayah">Wilayah Layanan</label>
                  <InputText id="ve-wilayah" v-model="form.vendor_wilayah_layanan" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-currency">Mata Uang</label>
                  <MultiSelect id="ve-currency" v-model="form.vendor_currency" :options="CURRENCY_OPTIONS" size="small" class="w-full" display="chip" :disabled="!bolehUbahIsian" />
                </div>
                <div v-if="!perorangan" class="pld-field ve-check">
                  <Checkbox v-model="form.vendor_kantor_pusat" input-id="ve-pusat" binary :disabled="!bolehUbahIsian" />
                  <label for="ve-pusat">Kantor pusat</label>
                </div>
              </div>
            </section>

            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-phone" aria-hidden="true"></i>Kontak</h2>
              <div class="pld-fields pld-fields--3">
                <div class="pld-field"><label for="ve-email">Email <span class="pld-req">*</span></label><InputText id="ve-email" v-model="form.vendor_email" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-telp">Telepon <span class="pld-req">*</span></label><InputText id="ve-telp" v-model="form.vendor_telp" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-fax">Faksimile</label><InputText id="ve-fax" v-model="form.vendor_fax" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-wa">WhatsApp</label><InputText id="ve-wa" v-model="form.vendor_wa" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field pld-span-2"><label for="ve-web">Website</label><InputText id="ve-web" v-model="form.vendor_web" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
              </div>
            </section>

            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Pajak</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="ve-npwp">NPWP <span class="pld-req">*</span></label>
                  <InputText id="ve-npwp" v-model="form.vendor_npwp" maxlength="32" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                  <small class="pld-hint">Minimal 14 digit angka.</small>
                </div>
                <div class="pld-field">
                  <label for="ve-npwp-nama">Nama pada NPWP</label>
                  <InputText id="ve-npwp-nama" v-model="form.vendor_npwp_nama" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label>Status PKP</label>
                  <SelectButton v-model="form.vendor_pkp" :options="PKP_OPTIONS" option-label="label" option-value="value" :allow-empty="false" :disabled="!bolehUbahIsian" />
                </div>
              </div>
            </section>

            <section class="pld-card">
              <h2 class="pld-card-title"><i :class="perorangan ? 'pi pi-user' : 'pi pi-image'" aria-hidden="true"></i>{{ fotoLabel }}</h2>
              <VendorLogoField
                :url="fileHref(form.vendor_logo_url) || ''"
                :label="fotoLabel"
                :disabled="!bolehUbahIsian"
                :needs-draft="!hasId"
                :uploading="uploadingKey === 'logo'"
                @file="(file) => uploadFile('logo', 'logo', file, (url) => { form.vendor_logo_url = url; })"
                @clear="form.vendor_logo_url = ''"
                @preview="(u) => bukaPratinjauBerkas(u, fotoLabel, `Pratinjau ${fotoLabel}`)"
              />
              <small v-if="!hasId" class="pld-hint">Simpan draft terlebih dahulu untuk mengunggah berkas.</small>
            </section>
          </template>

          <!-- Alamat -->
          <template v-else-if="activeTab === 'alamat'">
            <section v-for="blok in alamatBloks" :key="blok" class="pld-card">
              <h2 class="pld-card-title"><i :class="blok === 'gudang' ? 'pi pi-warehouse' : (perorangan ? 'pi pi-home' : 'pi pi-building')" aria-hidden="true"></i>{{ alamatJudul(blok) }}</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field pld-span-2"><label :for="`ve-${blok}-jalan`">Jalan {{ blok === 'kantor' ? '*' : '' }}</label><InputText :id="`ve-${blok}-jalan`" v-model="alamat[blok].jalan" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label>Blok</label><InputText v-model="alamat[blok].blok" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div v-if="!perorangan" class="pld-field"><label>Gedung / Lantai / Ruang</label><InputText v-model="alamat[blok].gedung_lantai_ruang" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label>Kota</label><InputText v-model="alamat[blok].kota" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label>Kabupaten</label><InputText v-model="alamat[blok].kabupaten" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label>Provinsi</label><InputText v-model="alamat[blok].provinsi" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label>Kode Pos</label><InputText v-model="alamat[blok].kode_pos" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label>Negara</label><InputText v-model="alamat[blok].negara" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
              </div>
            </section>
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-map" aria-hidden="true"></i>Wilayah &amp; Koordinat</h2>
              <div class="pld-fields pld-fields--3">
                <div class="pld-field"><label for="ve-prov">Provinsi</label><InputText id="ve-prov" v-model="form.vendor_provinsi" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-kab">Kabupaten / Kota</label><InputText id="ve-kab" v-model="form.vendor_kabupaten" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-kec">Kecamatan</label><InputText id="ve-kec" v-model="form.vendor_kecamatan" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-pos">Kode Pos</label><InputText id="ve-pos" v-model="form.vendor_kode_pos" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-lat">Latitude</label><InputNumber id="ve-lat" v-model="alamat.vendor_latitude" :min-fraction-digits="0" :max-fraction-digits="7" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
                <div class="pld-field"><label for="ve-lng">Longitude</label><InputNumber id="ve-lng" v-model="alamat.vendor_longitude" :min-fraction-digits="0" :max-fraction-digits="7" size="small" class="w-full" :disabled="!bolehUbahIsian" /></div>
              </div>
            </section>
          </template>

          <!-- NIB: form inline + tabel KBLI -->
          <template v-else-if="activeTab === 'nib'">
            <section class="pld-card ve-nib-form">
              <div class="ve-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-id-card" aria-hidden="true"></i>Nomor Induk Berusaha</h2>
                <span v-if="nibDocId && rowsOf('nib')[0]?.review_status" class="drc-status-tag" :class="`drc-status-tag--${reviewStatusTone(rowsOf('nib')[0].review_status)}`">{{ reviewStatusLabel(rowsOf('nib')[0].review_status) }}</span>
              </div>
              <p v-if="catatanDiminta(rowsOf('nib')[0])" class="pld-hint ve-revisi-note">Catatan petugas: {{ catatanDiminta(rowsOf('nib')[0]) }}</p>
              <Message v-if="nibFormError" severity="error" :closable="false" class="ve-nib-form-msg">{{ nibFormError }}</Message>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="ve-nib-nomor">Nomor NIB <span class="pld-req">*</span></label>
                  <InputText id="ve-nib-nomor" v-model="nibForm.vendor_dokumen_nomor" size="small" class="w-full ve-nib-mono-input" maxlength="13" inputmode="numeric" :disabled="!bolehUbahIsian" />
                  <small class="pld-hint" :class="{ 've-hint-ok': nibNomorOk }">NIB terdiri dari 13 digit angka.</small>
                </div>
                <div class="pld-field">
                  <label for="ve-nib-terbit">Tanggal Terbit</label>
                  <DatePicker id="ve-nib-terbit" v-model="nibForm.vendor_dokumen_tgl_terbit" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-nib-dibuat">Tanggal Dibuat</label>
                  <DatePicker id="ve-nib-dibuat" v-model="nibForm.vendor_dokumen_tgl_dibuat" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field">
                  <label for="ve-nib-pemberi">Pemberi Izin</label>
                  <InputText id="ve-nib-pemberi" v-model="nibForm.vendor_dokumen_pemberi" size="small" class="w-full" placeholder="OSS / lembaga penerbit" :disabled="!bolehUbahIsian" />
                </div>
                <div class="pld-field pld-span-2">
                  <label for="ve-nib-ket">Keterangan</label>
                  <Textarea id="ve-nib-ket" v-model="nibForm.vendor_dokumen_keterangan" rows="2" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
              </div>

              <h3 class="ve-nib-subtitle"><i class="pi pi-cloud-upload" aria-hidden="true"></i>Dokumen NIB</h3>
              <input
                ref="nibFileInputRef"
                type="file"
                class="ve-nib-file-input"
                tabindex="-1"
                aria-hidden="true"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                @change="onNibFilePicked($event.target.files?.[0]); $event.target.value = ''"
              />
              <div v-if="nibTampilkanBerkas" class="ve-nib-file-row">
                <span class="ve-nib-file-type">{{ (nibNamaBerkas.split('.').pop() || 'FILE').toUpperCase().slice(0, 4) }}</span>
                <div class="ve-nib-file-main">
                  <strong :title="nibNamaBerkas">{{ nibNamaBerkas }}</strong>
                </div>
                <button
                  type="button"
                  class="ve-nib-file-action"
                  aria-label="Lihat berkas NIB"
                  @click="bukaPratinjauBerkas(nibForm.vendor_dokumen_url, nibNamaBerkas, 'Pratinjau NIB')"
                ><i class="pi pi-eye" aria-hidden="true"></i></button>
                <button
                  type="button"
                  class="ve-nib-file-action ve-nib-file-action--danger"
                  :disabled="!bolehUbahIsian || nibUploading"
                  aria-label="Hapus berkas NIB dari form"
                  @click="hapusNibBerkasSementara"
                ><i class="pi pi-trash" aria-hidden="true"></i></button>
              </div>
              <div
                v-else-if="nibTampilkanUpload"
                class="ve-nib-drop"
                :class="{ 've-nib-drop--on': nibDragging, 've-nib-drop--busy': nibUploading }"
                role="button"
                tabindex="0"
                aria-label="Unggah berkas NIB"
                @click="pilihNibBerkas"
                @keydown.enter.prevent="pilihNibBerkas"
                @keydown.space.prevent="pilihNibBerkas"
                @dragover.prevent="nibDragging = true"
                @dragleave.prevent="nibDragging = false"
                @drop.prevent="nibDragging = false; onNibFilePicked($event.dataTransfer?.files?.[0])"
              >
                <i class="pi pi-cloud-upload" aria-hidden="true"></i>
                <p>{{ nibUploading ? 'Mengunggah…' : 'Klik atau seret berkas ke sini untuk mengunggah' }}</p>
                <small>PDF, JPG, atau PNG · Maks. 10 MB</small>
              </div>
              <p v-else-if="!vendorId" class="pld-hint ve-nib-upload-hint">Simpan tab Identitas terlebih dahulu sebelum mengunggah NIB.</p>
              <VendorDokumenRiwayat v-if="nibDocId" :reviews="bundle?.dokumen_review || []" :dokumen-id="nibDocId" judul="Riwayat NIB" />
            </section>

            <section class="pld-card">
              <div class="ve-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-list" aria-hidden="true"></i>KBLI</h2>
                <Button v-if="canUpdateVendor" class="ml-auto" label="Tambah KBLI" icon="pi pi-plus" size="small" severity="secondary" outlined @click="openKbli" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="kbliTableRows" data-key="kbli_kode" size="small">
                  <template #empty>
                    <div class="ve-empty">
                      <span class="ve-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada KBLI.</p>
                    </div>
                  </template>
                  <Column field="kbli_kode" header="Kode" style="width: 8rem" />
                  <Column field="kbli_nama" header="Nama KBLI" />
                  <Column v-if="editable" header="" style="width: 4rem">
                    <template #body="{ data }">
                      <Button icon="pi pi-trash" severity="danger" text rounded size="small" :aria-label="`Hapus KBLI ${data.kbli_kode}`" @click="removeKbli(data.kbli_kode)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- KTP: satu form, bukan daftar tambah -->
          <template v-else-if="activeTab === 'ktp'">
            <section class="pld-card ve-nib-form">
              <div class="ve-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-id-card" aria-hidden="true"></i>Kartu Tanda Penduduk</h2>
                <span v-if="ktpDocId && rowsOf('ktp')[0]?.review_status" class="drc-status-tag" :class="`drc-status-tag--${reviewStatusTone(rowsOf('ktp')[0].review_status)}`">{{ reviewStatusLabel(rowsOf('ktp')[0].review_status) }}</span>
              </div>
              <p v-if="catatanDiminta(rowsOf('ktp')[0])" class="pld-hint ve-revisi-note">Catatan petugas: {{ catatanDiminta(rowsOf('ktp')[0]) }}</p>
              <Message v-if="ktpFormError" severity="error" :closable="false" class="ve-nib-form-msg">{{ ktpFormError }}</Message>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field pld-span-2">
                  <label for="ve-ktp-nomor">Nomor KTP <span class="pld-req">*</span></label>
                  <InputText id="ve-ktp-nomor" v-model="ktpForm.vendor_dokumen_nomor" size="small" class="w-full ve-nib-mono-input" maxlength="24" inputmode="numeric" :disabled="!bolehUbahIsian" />
                  <small class="pld-hint" :class="{ 've-hint-ok': ktpNomorOk }">NIK terdiri dari 16 digit angka.</small>
                </div>
                <div class="pld-field pld-span-2">
                  <label for="ve-ktp-ket">Keterangan</label>
                  <Textarea id="ve-ktp-ket" v-model="ktpForm.vendor_dokumen_keterangan" rows="2" size="small" class="w-full" :disabled="!bolehUbahIsian" />
                </div>
              </div>
              <h3 class="ve-nib-subtitle"><i class="pi pi-cloud-upload" aria-hidden="true"></i>Berkas KTP <span class="pld-req">*</span></h3>
              <input
                ref="ktpFileInputRef"
                type="file"
                class="ve-nib-file-input"
                tabindex="-1"
                aria-hidden="true"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                @change="onKtpFilePicked($event.target.files?.[0]); $event.target.value = ''"
              />
              <div v-if="ktpTampilkanBerkas" class="ve-nib-file-row">
                <span class="ve-nib-file-type">{{ (ktpNamaBerkas.split('.').pop() || 'FILE').toUpperCase().slice(0, 4) }}</span>
                <div class="ve-nib-file-main">
                  <strong :title="ktpNamaBerkas">{{ ktpNamaBerkas }}</strong>
                </div>
                <button
                  type="button"
                  class="ve-nib-file-action"
                  aria-label="Lihat berkas KTP"
                  @click="bukaPratinjauBerkas(ktpForm.vendor_dokumen_url, ktpNamaBerkas, 'Pratinjau KTP')"
                ><i class="pi pi-eye" aria-hidden="true"></i></button>
                <button
                  type="button"
                  class="ve-nib-file-action ve-nib-file-action--danger"
                  :disabled="!bolehUbahIsian || ktpUploading"
                  aria-label="Hapus berkas KTP dari form"
                  @click="hapusKtpBerkasSementara"
                ><i class="pi pi-trash" aria-hidden="true"></i></button>
              </div>
              <div
                v-else-if="ktpTampilkanUpload"
                class="ve-nib-drop"
                :class="{ 've-nib-drop--on': ktpDragging, 've-nib-drop--busy': ktpUploading }"
                role="button"
                tabindex="0"
                aria-label="Unggah berkas KTP"
                @click="pilihKtpBerkas"
                @keydown.enter.prevent="pilihKtpBerkas"
                @keydown.space.prevent="pilihKtpBerkas"
                @dragover.prevent="ktpDragging = true"
                @dragleave.prevent="ktpDragging = false"
                @drop.prevent="ktpDragging = false; onKtpFilePicked($event.dataTransfer?.files?.[0])"
              >
                <i class="pi pi-id-card" aria-hidden="true"></i>
                <p>{{ ktpUploading ? 'Mengunggah…' : 'Klik atau seret foto atau pindaian KTP ke sini' }}</p>
                <small>PDF, JPG, atau PNG · Maks. 10 MB</small>
              </div>
              <p v-else-if="!vendorId" class="pld-hint ve-nib-upload-hint">Simpan tab Identitas terlebih dahulu sebelum mengunggah KTP.</p>
              <VendorDokumenRiwayat v-if="ktpDocId" :reviews="bundle?.dokumen_review || []" :dokumen-id="ktpDocId" judul="Riwayat KTP" />
            </section>
          </template>

          <!-- Tab berbaris (PIC, Izin, Akta, Manajerial, Pembayaran, Pengalaman) -->
          <template v-else-if="activeRowTab">
            <section class="pld-card">
              <div class="ve-toolbar">
                <h2 class="pld-card-title m-0"><i :class="activeRowTab.icon" aria-hidden="true"></i>{{ activeRowTab.title }}</h2>
                <Button v-if="canShowAddRow(activeRowTab)" class="ml-auto" :label="activeRowTab.addLabel" icon="pi pi-plus" size="small" @click="openRowDialog(activeTab)" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="rowsOf(activeTab)" :data-key="activeRowTab.pk" size="small">
                  <template #empty>
                    <div class="ve-empty">
                      <span class="ve-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>{{ activeRowTab.empty }}</p>
                    </div>
                  </template>
                  <Column v-for="col in activeRowTab.columns" :key="col.label" :header="col.label">
                    <template #body="{ data }">{{ cell(data, col) }}</template>
                  </Column>
                  <Column v-if="activeRowTab.kategori" header="Status">
                    <template #body="{ data }">
                      <span class="pl-name">{{ reviewStatusLabel(data.review_status) }}</span>
                      <small v-if="catatanDiminta(data)" class="pld-hint ve-revisi-note">Catatan petugas: {{ catatanDiminta(data) }}</small>
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 8rem">
                    <template #body="{ data }">
                      <div class="ve-actions">
                        <button v-if="fileHref(rowFile(activeRowTab, data))" type="button" class="p-button p-component p-button-icon-only p-button-text p-button-rounded p-button-sm" aria-label="Lihat berkas" title="Lihat berkas" @click="bukaPratinjauBaris(data)"><i class="pi pi-eye" aria-hidden="true"></i></button>
                        <Button v-if="activeRowTab.kategori" icon="pi pi-history" text rounded size="small" :aria-label="`Riwayat ${cell(data, { field: 'vendor_dokumen_jenis' })}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id" />
                        <Button v-if="canMutate(activeRowTab, 'update') && barisBolehUbah(data)" icon="pi pi-pencil" text rounded size="small" aria-label="Ubah data" @click="openRowDialog(activeTab, data)" />
                        <Button v-if="canMutate(activeRowTab, 'delete')" icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus data" @click="removeRow(activeTab, data)" />
                      </div>
                    </template>
                  </Column>
                </DataTable>
              </div>
              <VendorDokumenRiwayat v-if="activeRowTab.kategori && rowsOf(activeTab).some((d) => d.vendor_dokumen_id === riwayatId)" :reviews="bundle?.dokumen_review || []" :dokumen-id="riwayatId" />
            </section>
          </template>
        </div>

        <!-- ── Kolom kanan: ringkasan + kelengkapan ── -->
        <aside class="pld-side">
          <section class="pld-card pld-summary">
            <div class="pld-summary-head">
              <span class="pld-tile"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
              <div>
                <h3 class="pld-summary-title">Ringkasan Penyedia</h3>
                <p class="pld-summary-sub">Pastikan informasi sudah sesuai sebelum disimpan.</p>
              </div>
            </div>
            <dl class="pld-summary-list">
              <div v-for="r in summaryRows" :key="r.label" class="pld-summary-row">
                <dt><i :class="r.icon" aria-hidden="true"></i>{{ r.label }}</dt>
                <dd>{{ r.value || '—' }}</dd>
              </div>
            </dl>
          </section>

          <section class="pld-card pld-progress">
            <div class="pld-progress-head">
              <h3>Kelengkapan Informasi</h3>
              <strong v-if="completeness.configured === false">Belum dikonfigurasi</strong>
              <strong v-else>{{ completeness.percent ?? 0 }}%</strong>
            </div>
            <p v-if="completeness.configured !== false" class="pld-summary-sub">Terverifikasi {{ completeness.verifiedPercent ?? 0 }}%</p>
            <div class="pld-bar" role="progressbar" :aria-valuenow="completeness.percent ?? 0" aria-valuemin="0" aria-valuemax="100">
              <span :style="{ width: `${completeness.percent ?? 0}%` }"></span>
            </div>
            <ul class="pld-checks">
              <li v-for="s in completenessSections" :key="s.key">
                <button type="button" class="pld-check-row" :aria-expanded="Boolean(openSection[s.key])" @click="toggleSection(s.key)">
                  <span class="pld-check-dot" :class="{ 'pld-check-dot--ok': s.complete && !revisiPada(s.key).length, 'pld-check-dot--warn': revisiPada(s.key).length }">
                    <i :class="revisiPada(s.key).length ? 'pi pi-exclamation-triangle' : (s.complete ? 'pi pi-check' : 'pi pi-minus')" aria-hidden="true"></i>
                  </span>
                  <span class="pld-check-name">{{ s.title }}</span>
                  <span class="pld-check-count">{{ s.filled }}/{{ s.total }}</span>
                  <i :class="openSection[s.key] ? 'pi pi-angle-up' : 'pi pi-angle-down'" aria-hidden="true"></i>
                </button>
                <p v-if="openSection[s.key]" class="pld-check-detail">
                  {{ revisiPada(s.key).length ? 'Ada dokumen yang perlu direvisi.' : (s.missing.length ? `Belum diisi: ${s.missing.join(', ')}` : 'Semua isian sudah lengkap.') }}
                </p>
              </li>
            </ul>
            <div v-if="!hasId" class="pld-doc-warn">
              <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
              <div>
                <strong>Draft belum tersimpan.</strong>
                <span>{{ perorangan ? 'Simpan draft agar dokumen dan tab lain dapat diisi.' : 'Simpan draft agar PIC, dokumen, dan tab lain dapat diisi.' }}</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <!-- ── Footer aksi ── -->
    <footer class="re-footer">
      <Button v-if="tabs.findIndex((t) => t.id === activeTab) > 0" label="Sebelumnya" icon="pi pi-arrow-left" severity="secondary" text size="small" @click="stepTab(-1)" />
      <Button v-if="tabs.findIndex((t) => t.id === activeTab) < tabs.length - 1" label="Berikutnya" icon="pi pi-arrow-right" icon-pos="right" severity="secondary" text size="small" @click="stepTab(1)" />
      <span class="re-footer-spacer"></span>
      <div class="re-footer-actions">
        <Button label="Batal" severity="secondary" outlined size="small" @click="mintaBatal" />
        <Button v-if="bolehUbahIsian" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
        <Button v-if="bolehUbahIsian && !isLastTab" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
        <Button
          v-if="(editable || revisiSaja) && kelengkapanSiap"
          :label="selesaiLabel"
          icon="pi pi-check"
          size="small"
          :loading="saving"
          :disabled="loading || (selesaiMengajukan && !ajukanAktif)"
          :title="ajukanTitle"
          @click="handleSave('selesai')"
        />
      </div>
    </footer>

    <!-- ── Dialog baris (tambah / ubah) — standar AppFormDialog ── -->
    <AppFormDialog
      v-model:visible="rowDialog.visible"
      :icon="activeRowTab?.icon || 'pi pi-pencil'"
      :title="dialogTitle"
      :badge="rowDialog.editing ? 'Ubah Data' : 'Data Baru'"
      :subtitle="activeRowTab?.dialogSubtitle || 'Lengkapi isian lalu simpan.'"
      :save-label="rowDialog.editing ? 'Simpan Perubahan' : activeRowTab?.saveLabel || 'Simpan'"
      :saving="saving"
      :error="rowDialog.error"
      :percent="rowPercent"
      :valid="rowValid"
      :summary-rows="rowSummary"
      :info="activeRowTab?.info || 'Pastikan data sesuai dengan dokumen resmi.'"
      @save="saveRow"
    >
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i :class="activeRowTab?.icon || 'pi pi-file'"></i></span>
          <div>
            <h3 class="afd-section-title">{{ activeRowTab?.sectionTitle || `Informasi ${activeRowTab?.title ?? ''}` }}</h3>
            <p class="afd-section-hint">{{ activeRowTab?.sectionHint || 'Lengkapi isian di bawah ini.' }}</p>
          </div>
        </div>
        <div class="afd-grid">
          <div v-for="f in infoFields" :key="f.key + (f.editOnly ? '-e' : '')" class="afd-field" :class="{ 'afd-span-2': f.type === 'textarea' }">
            <label :for="`ve-f-${f.key}`">{{ f.label }} <span v-if="f.req" class="afd-req">*</span></label>
            <DatePicker v-if="f.type === 'date'" v-model="rowDialog.values[f.key]" :input-id="`ve-f-${f.key}`" date-format="dd MM yy" show-icon size="small" class="w-full" />
            <InputNumber v-else-if="f.type === 'number'" v-model="rowDialog.values[f.key]" :input-id="`ve-f-${f.key}`" :min="0" :max-fraction-digits="2" size="small" class="w-full" />
            <Textarea v-else-if="f.type === 'textarea'" :id="`ve-f-${f.key}`" v-model="rowDialog.values[f.key]" rows="3" size="small" class="w-full" />
            <Select v-else-if="f.type === 'select'" v-model="rowDialog.values[f.key]" :input-id="`ve-f-${f.key}`" :options="f.options" :option-label="typeof f.options[0] === 'object' ? 'label' : undefined" :option-value="typeof f.options[0] === 'object' ? 'value' : undefined" show-clear size="small" class="w-full" />
            <div v-else-if="f.type === 'bool'" class="afd-check"><Checkbox v-model="rowDialog.values[f.key]" binary :input-id="`ve-f-${f.key}`" /><label :for="`ve-f-${f.key}`">Ya</label></div>
            <InputText v-else :id="`ve-f-${f.key}`" v-model="rowDialog.values[f.key]" :type="f.type === 'password' ? 'password' : 'text'" :autocomplete="f.type === 'password' ? 'new-password' : undefined" size="small" class="w-full" />
            <small v-if="f.hint" class="afd-hint" :class="digitsOk(f) === true ? 'afd-hint--ok' : digitsOk(f) === false && filled(rowDialog.values[f.key]) ? 'afd-hint--warn' : ''">
              <i v-if="digitsOk(f) === true" class="pi pi-check-circle" aria-hidden="true"></i>{{ f.hint }}
            </small>
          </div>
        </div>
      </section>

      <section v-if="fileFields.length" class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-cloud-upload"></i></span>
          <div>
            <h3 class="afd-section-title">Dokumen Pendukung</h3>
            <p class="afd-section-hint">Unggah salinan dokumen pendukung (opsional namun disarankan).</p>
          </div>
        </div>
        <div v-for="f in fileFields" :key="f.key" class="afd-field">
          <AppFileDropzone
            preview-in-dialog
            :url="String(rowDialog.values[f.key] ?? '')"
            :size="rowDialog.fileSize[f.key] ?? 0"
            :uploading="uploadingKey === f.key"
            :accept="ACCEPT[f.purpose] ?? ACCEPT.dokumen"
            hint="PDF, JPG, PNG, Word, atau Excel · Maks. 10 MB"
            @select="(file) => uploadFile(f.key, f.purpose, file, (url, fl) => { rowDialog.values[f.key] = url; rowDialog.fileSize[f.key] = fl.size; })"
            @clear="rowDialog.values[f.key] = ''"
            @invalid="(msg) => (rowDialog.error = msg)"
            @view="(url) => bukaPratinjauBerkas(url, namaBerkasDariUrl(url, f.label), `Pratinjau ${f.label}`)"
          />
        </div>
      </section>
    </AppFormDialog>

    <!-- ── Dialog tambah KBLI ── -->
    <AppModalDialog v-model:visible="showKbli" variant="primary" icon="pi pi-list" title="Tambah KBLI" subtitle="Cari berdasarkan kode atau nama" size="md">
      <Select v-model="kbliPick" :options="kbliOptions" option-label="label" option-value="value" filter :loading="kbliLoading" placeholder="Ketik kode atau nama KBLI" class="w-full" @filter="(e) => searchKbli(e.value)" />
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showKbli = false" />
        <Button label="Tambah" icon="pi pi-check" :disabled="!kbliPick" :loading="saving" @click="addKbli" />
      </template>
    </AppModalDialog>

    <VendorBerkasPreviewDialog
      v-model:visible="berkasPreview.visible"
      :url="berkasPreview.url"
      :file-name="berkasPreview.fileName"
      :title="berkasPreview.title"
    />
  </div>
</template>
