<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputGroup from 'primevue/inputgroup';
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
import { canAddCatalog, jenisOptionsFor, reviewStatusLabel, withJenisField } from '../_shared/eprocVendorDokumenUi.js';
import RefStatusTag from './components/RefStatusTag.vue';
import { CURRENCY_OPTIONS, KATEGORI_OPTIONS, KLASIFIKASI_OPTIONS, ROW_TABS, TAB_ORDER } from './components/rowTabs.js';
import { evaluateForm, validateForSave, visibleSections } from './form-rules.ts';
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
/** Tim pengadaan/admin: action `staff_*` menyimpan langsung (bukan alur penyedia). */
const staffLangsung = computed(() => can('staff_update'));

/** Option tulis: penyedia tetap `vendor*`, pengadaan memakai `staff*`. */
function writeOption(option) {
  if (!staffLangsung.value) return option;
  if (option === 'vendor') return 'staff';
  if (String(option).startsWith('vendor_')) return `staff_${String(option).slice('vendor_'.length)}`;
  return option;
}
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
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
/** Error muat halaman + galat simpan di atas form. */
const pageError = ref('');
const formError = ref('');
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
  vendor_npwp_alamat: '',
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

/** Dialog baris generik: tab aktif, mode, isian, dan baris yang diubah. */
const rowDialog = reactive({ visible: false, tab: null, editing: null, values: {}, error: '', fileSize: {} });
/** Versi dokumen yang riwayat tinjauannya dibuka. */
const riwayatId = ref('');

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
/** Judul form. */
const formTitle = computed(() => (hasId.value ? 'Ubah Penyedia' : 'Tambah Penyedia'));
/** Perorangan menyembunyikan tab NIB, Akta, Manajerial. */
const perorangan = computed(() => form.vendor_tipe === 'perorangan');
/** Tab yang tampil. */
const PROFILE_TABS = new Set(['identitas', 'nib', 'izin', 'akta', 'manajerial', 'pajak', 'keuangan', 'pic', 'alamat', 'pembayaran', 'pengalaman']);
const tabs = computed(() => TAB_ORDER.filter((t) => PROFILE_TABS.has(t.id) && !(t.badanOnly && perorangan.value)));

/** Daftar baris per tab (dari bundel). */
function rowsOf(tabId) {
  const def = ROW_TABS[tabId];
  const all = bundle.value?.[def.listKey] ?? [];
  if (def.kategori) return all.filter((r) => (r.vendor_dokumen_kategori ?? 'izin') === def.kategori);
  return all;
}

/** Nilai untuk aturan kelengkapan/validasi (form-rules.ts). */
const ruleValues = computed(() => ({
  ...form,
  perorangan: perorangan.value,
  alamat_kantor: alamat.kantor.jalan,
  pic_count: rowsOf('pic').length,
  nib_count: rowsOf('nib').length,
  kbli_count: kbliList.value.length,
  izin_count: rowsOf('izin').length,
  akta_count: rowsOf('akta').length,
  pengurus_count: rowsOf('manajerial').length,
  pajak_count: rowsOf('pajak').length,
  keuangan_count: rowsOf('keuangan').length,
  bank_count: rowsOf('pembayaran').length,
  pengalaman_count: rowsOf('pengalaman').length,
}));
/** Kelengkapan per tab + persen. */
const completeness = computed(() => evaluateForm(ruleValues.value));
/** Tab yang berlaku menurut aturan (untuk sinkron dengan sidebar). */
const sectionKeys = computed(() => visibleSections(perorangan.value).map((s) => s.key));

/** Baris panel Ringkasan live. */
const summaryRows = computed(() => [
  { icon: 'pi pi-building', label: 'Nama Penyedia', value: form.vendor_nama },
  { icon: 'pi pi-tag', label: 'Kategori', value: form.vendor_kategori.join(', ') },
  { icon: 'pi pi-id-card', label: 'NPWP', value: form.vendor_npwp },
  { icon: 'pi pi-envelope', label: 'Email', value: form.vendor_email },
  { icon: 'pi pi-users', label: 'PIC', value: hasId.value ? `${rowsOf('pic').length} orang` : '' },
  { icon: 'pi pi-file', label: 'Dokumen', value: hasId.value ? `${(bundle.value?.dokumen ?? []).length} berkas` : '' },
  { icon: 'pi pi-briefcase', label: 'Pengalaman', value: hasId.value ? `${rowsOf('pengalaman').length} kontrak` : '' },
]);

/** Definisi tab berbaris yang sedang aktif (null bila Identitas/Alamat). */
const activeRowTab = computed(() => ROW_TABS[activeTab.value] ?? null);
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
  logo: '.png,.jpg,.jpeg,.webp',
  kop: '.png,.jpg,.jpeg,.webp',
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

/** Buka pemilih berkas (field di luar dialog: logo, KOP) lalu unggah. */
function pickAndUpload(key, purpose, onDone) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = ACCEPT[purpose] ?? ACCEPT.dokumen;
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) void uploadFile(key, purpose, file, onDone);
  };
  input.click();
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
}

/** Muat ulang bundel dari server. */
async function reload() {
  if (!vendorId.value) return;
  const res = await module(MODULE_ID, 'vendor', 'get', { vendor_id: vendorId.value });
  applyBundle(res?.result?.result ?? res?.result ?? res);
}

/** Boot: muat vendor bila mode ubah. */
async function boot() {
  loading.value = true;
  pageError.value = '';
  try {
    const id = String(props.payload?.vendor_id ?? '').trim();
    if (id) {
      vendorId.value = id;
      await reload();
      // Tab awal dari pemanggil (mis. tombol Ubah per langkah di profil).
      applyInitialTab();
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
  };
}

/** Simpan Identitas (insert/update) lalu Alamat; true bila berhasil. */
async function persist() {
  if (!editable.value) {
    formError.value = 'Data penyedia sedang diverifikasi atau tidak dapat diubah pada status ini.';
    return false;
  }
  saving.value = true;
  try {
    if (!vendorId.value) {
      formError.value = 'Data perusahaan belum ada. Hubungi pengelola pengadaan.';
      return false;
    }
    await module(MODULE_ID, writeOption('vendor'), 'update', { ...identitasPayload(), vendor_id: vendorId.value });
    if (vendorId.value) {
      await module(MODULE_ID, writeOption('vendor_alamat'), 'save', { vendor_id: vendorId.value, alamat: { kantor: alamat.kantor, gudang: alamat.gudang } });
      await reload();
    }
    notifySaved(false);
    return true;
  } catch (e) {
    formError.value = formatUserFacingError(e);
    return false;
  } finally {
    saving.value = false;
  }
}

/** Simpan dari footer: draf (tetap di form) atau lanjutkan (tutup form, buka detail). */
async function handleSave(mode) {
  formError.value = '';
  const err = validateForSave(ruleValues.value, mode);
  if (err) {
    formError.value = err;
    return;
  }
  const ok = await persist();
  if (!ok) return;
  toast.success('Data penyedia disimpan.');
  if (mode === 'lanjut') {
    notifySaved(true);
    closeForm();
    await modulesStore.openModule('vendor-profile');
  }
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

/** Penyedia Aktif yang mengubah datanya sendiri (kebijakan: data kritis → verifikasi ulang). */
const activeOwnVendor = computed(() => Boolean(bundle.value?.is_own_data) && bundle.value?.vendor?.vendor_status === 'active');

/** Buka dialog tambah/ubah baris; penyedia Aktif diminta konfirmasi dulu untuk tab data kritis. */
async function openRowDialog(tabId, row = null) {
  if (!staffLangsung.value && activeOwnVendor.value && tabId === 'manajerial') {
    const ok = await confirm(
      'Ubah data legalitas?',
      'Mengubah data pengurus mengembalikan status penyedia ke Draft dan perlu diverifikasi ulang sebelum dapat mengikuti pengadaan.',
      'Ya, lanjutkan',
    );
    if (!ok) return;
  }
  if (!staffLangsung.value && activeOwnVendor.value && ['nib', 'izin', 'akta', 'pajak', 'keuangan'].includes(tabId)) {
    const ok = await confirm(
      'Simpan versi baru?',
      'Penyedia tetap aktif. Versi baru menunggu tinjauan. Versi yang sudah disetujui tetap berlaku sampai versi baru disetujui.',
      'Ya, lanjutkan',
    );
    if (!ok) return;
  }
  openRowDialogNow(tabId, row);
}

/** Buka dialog tambah/ubah baris pada tab. */
function openRowDialogNow(tabId, row = null) {
  const def = ROW_TABS[tabId];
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
    toast.success(res?.message || 'Tersimpan.');
    rowDialog.visible = false;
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
    await reload();
    notifySaved(false);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Boleh tambah/ubah/hapus pada entitas tab (hak akses + status). */
function canMutate(def, action) {
  return editable.value && can(`${def.entity}_${action}`);
}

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

/** Terapkan tab awal dari payload (buka dari profil / buka ulang tab yang sudah ada). */
function applyInitialTab() {
  const initial = String(props.payload?.initial_tab ?? '').trim();
  if (TAB_ORDER.some((t) => t.id === initial)) activeTab.value = initial;
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(boot);
/** Saat profil membuka lagi form yang sudah terbuka, pindah ke tab yang diminta. */
watch(
  () => String(props.payload?.initial_tab ?? ''),
  () => applyInitialTab(),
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
      <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
      <Message v-if="!editable" severity="info" :closable="false">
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
        </button>
      </nav>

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
                  <Select id="ve-tipe" v-model="form.vendor_tipe" :options="TIPE_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="ve-kode">Kode Penyedia</label>
                  <InputText id="ve-kode" v-model="form.vendor_kode" size="small" class="w-full" placeholder="Otomatis" :disabled="!editable" />
                  <small class="pld-hint">Kosongkan agar kode dibuat otomatis (VND-urutan).</small>
                </div>
                <div class="pld-field pld-span-2">
                  <label for="ve-nama">Nama Penyedia <span class="pld-req">*</span></label>
                  <InputText id="ve-nama" v-model="form.vendor_nama" maxlength="255" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="ve-kategori">Kategori</label>
                  <MultiSelect id="ve-kategori" v-model="form.vendor_kategori" :options="KATEGORI_OPTIONS" placeholder="Pilih kategori" size="small" class="w-full" display="chip" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="ve-klas">Klasifikasi Usaha</label>
                  <MultiSelect id="ve-klas" v-model="form.vendor_klasifikasi_usaha" :options="KLASIFIKASI_OPTIONS" placeholder="Pilih klasifikasi" size="small" class="w-full" display="chip" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="ve-bidang">Bidang Usaha</label>
                  <InputText id="ve-bidang" v-model="form.vendor_bidang_usaha" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="ve-wilayah">Wilayah Layanan</label>
                  <InputText id="ve-wilayah" v-model="form.vendor_wilayah_layanan" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="ve-currency">Mata Uang</label>
                  <MultiSelect id="ve-currency" v-model="form.vendor_currency" :options="CURRENCY_OPTIONS" size="small" class="w-full" display="chip" :disabled="!editable" />
                </div>
                <div class="pld-field ve-check">
                  <Checkbox v-model="form.vendor_kantor_pusat" input-id="ve-pusat" binary :disabled="!editable" />
                  <label for="ve-pusat">Kantor pusat</label>
                </div>
              </div>
            </section>

            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-phone" aria-hidden="true"></i>Kontak</h2>
              <div class="pld-fields pld-fields--3">
                <div class="pld-field"><label for="ve-email">Email</label><InputText id="ve-email" v-model="form.vendor_email" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-telp">Telepon</label><InputText id="ve-telp" v-model="form.vendor_telp" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-fax">Faksimile</label><InputText id="ve-fax" v-model="form.vendor_fax" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-wa">WhatsApp</label><InputText id="ve-wa" v-model="form.vendor_wa" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field pld-span-2"><label for="ve-web">Website</label><InputText id="ve-web" v-model="form.vendor_web" size="small" class="w-full" :disabled="!editable" /></div>
              </div>
            </section>

            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Pajak</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="ve-npwp">NPWP <span class="pld-req">*</span></label>
                  <InputText id="ve-npwp" v-model="form.vendor_npwp" maxlength="32" size="small" class="w-full" :disabled="!editable" />
                  <small class="pld-hint">15 atau 16 digit angka.</small>
                </div>
                <div class="pld-field">
                  <label for="ve-npwp-nama">Nama pada NPWP</label>
                  <InputText id="ve-npwp-nama" v-model="form.vendor_npwp_nama" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field pld-span-2">
                  <label for="ve-npwp-alamat">Alamat pada NPWP</label>
                  <Textarea id="ve-npwp-alamat" v-model="form.vendor_npwp_alamat" rows="2" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label>Status PKP</label>
                  <SelectButton v-model="form.vendor_pkp" :options="PKP_OPTIONS" option-label="label" option-value="value" :allow-empty="false" :disabled="!editable" />
                </div>
              </div>
            </section>

            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-image" aria-hidden="true"></i>Logo &amp; KOP</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="ve-logo">Logo</label>
                  <InputGroup>
                    <InputText id="ve-logo" v-model="form.vendor_logo_url" placeholder="Unggah logo atau isi tautan" size="small" class="w-full" :disabled="!editable" />
                    <Button icon="pi pi-upload" label="Unggah" severity="secondary" size="small" :disabled="!editable" :loading="uploadingKey === 'logo'" aria-label="Unggah logo" @click="pickAndUpload('logo', 'logo', (url) => (form.vendor_logo_url = url))" />
                  </InputGroup>
                  <img v-if="fileHref(form.vendor_logo_url)" :src="fileHref(form.vendor_logo_url)" alt="Pratinjau logo" class="ve-preview" />
                  <a v-if="fileHref(form.vendor_logo_url)" :href="fileHref(form.vendor_logo_url)" target="_blank" rel="noopener noreferrer" class="ve-view-link"><i class="pi pi-eye" aria-hidden="true"></i> Lihat berkas</a>
                  <small v-if="!hasId" class="pld-hint">Simpan draft terlebih dahulu untuk mengunggah berkas.</small>
                </div>
                <div class="pld-field">
                  <label for="ve-kop">KOP surat</label>
                  <InputGroup>
                    <InputText id="ve-kop" v-model="form.vendor_kop_url" placeholder="Unggah KOP surat atau isi tautan" size="small" class="w-full" :disabled="!editable" />
                    <Button icon="pi pi-upload" label="Unggah" severity="secondary" size="small" :disabled="!editable" :loading="uploadingKey === 'kop'" aria-label="Unggah KOP surat" @click="pickAndUpload('kop', 'kop', (url) => (form.vendor_kop_url = url))" />
                  </InputGroup>
                  <img v-if="fileHref(form.vendor_kop_url)" :src="fileHref(form.vendor_kop_url)" alt="Pratinjau KOP surat" class="ve-preview" />
                  <a v-if="fileHref(form.vendor_kop_url)" :href="fileHref(form.vendor_kop_url)" target="_blank" rel="noopener noreferrer" class="ve-view-link"><i class="pi pi-eye" aria-hidden="true"></i> Lihat berkas</a>
                </div>
              </div>
            </section>
          </template>

          <!-- Alamat -->
          <template v-else-if="activeTab === 'alamat'">
            <section v-for="blok in ['kantor', 'gudang']" :key="blok" class="pld-card">
              <h2 class="pld-card-title"><i :class="blok === 'kantor' ? 'pi pi-building' : 'pi pi-warehouse'" aria-hidden="true"></i>Alamat {{ blok === 'kantor' ? 'Kantor' : 'Gudang' }}</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field pld-span-2"><label :for="`ve-${blok}-jalan`">Jalan {{ blok === 'kantor' ? '*' : '' }}</label><InputText :id="`ve-${blok}-jalan`" v-model="alamat[blok].jalan" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Blok</label><InputText v-model="alamat[blok].blok" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Gedung / Lantai / Ruang</label><InputText v-model="alamat[blok].gedung_lantai_ruang" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Kota</label><InputText v-model="alamat[blok].kota" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Kabupaten</label><InputText v-model="alamat[blok].kabupaten" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Provinsi</label><InputText v-model="alamat[blok].provinsi" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Kode Pos</label><InputText v-model="alamat[blok].kode_pos" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label>Negara</label><InputText v-model="alamat[blok].negara" size="small" class="w-full" :disabled="!editable" /></div>
              </div>
            </section>
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-map" aria-hidden="true"></i>Wilayah &amp; Koordinat</h2>
              <div class="pld-fields pld-fields--3">
                <div class="pld-field"><label for="ve-prov">Provinsi</label><InputText id="ve-prov" v-model="form.vendor_provinsi" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-kab">Kabupaten / Kota</label><InputText id="ve-kab" v-model="form.vendor_kabupaten" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-kec">Kecamatan</label><InputText id="ve-kec" v-model="form.vendor_kecamatan" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-pos">Kode Pos</label><InputText id="ve-pos" v-model="form.vendor_kode_pos" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-lat">Latitude</label><InputNumber id="ve-lat" v-model="alamat.vendor_latitude" :min-fraction-digits="0" :max-fraction-digits="7" size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="ve-lng">Longitude</label><InputNumber id="ve-lng" v-model="alamat.vendor_longitude" :min-fraction-digits="0" :max-fraction-digits="7" size="small" class="w-full" :disabled="!editable" /></div>
              </div>
            </section>
          </template>

          <!-- Tab berbaris (PIC, NIB, Izin, Akta, Manajerial, Pembayaran, Pengalaman) -->
          <template v-else-if="activeRowTab">
            <section class="pld-card">
              <div class="ve-toolbar">
                <h2 class="pld-card-title m-0"><i :class="activeRowTab.icon" aria-hidden="true"></i>{{ activeRowTab.title }}</h2>
                <Button v-if="canMutate(activeRowTab, 'insert') && (!activeRowTab.kategori || canAddCatalog(bundle?.jenis_kelengkapan, activeRowTab.kategori, bundle?.dokumen))" class="ml-auto" :label="activeRowTab.addLabel" icon="pi pi-plus" size="small" @click="openRowDialog(activeTab)" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="rowsOf(activeTab)" :data-key="activeRowTab.pk" size="small">
                  <template #empty><div class="ve-empty">{{ activeRowTab.empty }}</div></template>
                  <Column v-for="col in activeRowTab.columns" :key="col.label" :header="col.label">
                    <template #body="{ data }">{{ cell(data, col) }}</template>
                  </Column>
                  <Column v-if="activeRowTab.kategori" header="Status">
                    <template #body="{ data }">
                      <span class="pl-name">{{ reviewStatusLabel(data.review_status) }}</span>
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 8rem">
                    <template #body="{ data }">
                      <div class="ve-actions">
                        <a v-if="fileHref(rowFile(activeRowTab, data))" :href="fileHref(rowFile(activeRowTab, data))" target="_blank" rel="noopener noreferrer" class="p-button p-component p-button-icon-only p-button-text p-button-rounded p-button-sm" aria-label="Lihat berkas" title="Lihat berkas"><i class="pi pi-eye" aria-hidden="true"></i></a>
                        <Button v-if="activeRowTab.kategori" icon="pi pi-history" text rounded size="small" :aria-label="`Riwayat ${cell(data, { field: 'vendor_dokumen_jenis' })}`" @click="riwayatId = riwayatId === data.vendor_dokumen_id ? '' : data.vendor_dokumen_id" />
                        <Button v-if="canMutate(activeRowTab, 'update')" icon="pi pi-pencil" text rounded size="small" aria-label="Ubah data" @click="openRowDialog(activeTab, data)" />
                        <Button v-if="canMutate(activeRowTab, 'delete')" icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus data" @click="removeRow(activeTab, data)" />
                      </div>
                    </template>
                  </Column>
                </DataTable>
              </div>
              <VendorDokumenRiwayat v-if="activeRowTab.kategori && rowsOf(activeTab).some((d) => d.vendor_dokumen_id === riwayatId)" :reviews="bundle?.dokumen_review || []" :dokumen-id="riwayatId" />
            </section>

            <!-- KBLI (khusus tab NIB) -->
            <section v-if="activeTab === 'nib'" class="pld-card">
              <div class="ve-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-list" aria-hidden="true"></i>KBLI</h2>
                <Button v-if="editable && can('vendor_update')" class="ml-auto" label="Tambah KBLI" icon="pi pi-plus" size="small" severity="secondary" outlined @click="openKbli" />
              </div>
              <p v-if="!kbliList.length" class="ve-empty">Belum ada KBLI.</p>
              <ul v-else class="ve-chips">
                <li v-for="k in kbliList" :key="k" class="ve-chip">
                  {{ k }}
                  <button v-if="editable" type="button" class="ve-chip-x" :aria-label="`Hapus KBLI ${k}`" @click="removeKbli(k)"><i class="pi pi-times" aria-hidden="true"></i></button>
                </li>
              </ul>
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
              <strong>{{ completeness.percent }}%</strong>
            </div>
            <div class="pld-bar" role="progressbar" :aria-valuenow="completeness.percent" aria-valuemin="0" aria-valuemax="100">
              <span :style="{ width: `${completeness.percent}%` }"></span>
            </div>
            <ul class="pld-checks">
              <li v-for="s in completeness.sections" :key="s.key">
                <button type="button" class="pld-check-row" :aria-expanded="Boolean(openSection[s.key])" @click="toggleSection(s.key)">
                  <span class="pld-check-dot" :class="{ 'pld-check-dot--ok': s.complete }">
                    <i :class="s.complete ? 'pi pi-check' : 'pi pi-minus'" aria-hidden="true"></i>
                  </span>
                  <span class="pld-check-name">{{ s.title }}</span>
                  <span class="pld-check-count">{{ s.filled }}/{{ s.total }}</span>
                  <i :class="openSection[s.key] ? 'pi pi-angle-up' : 'pi pi-angle-down'" aria-hidden="true"></i>
                </button>
                <p v-if="openSection[s.key]" class="pld-check-detail">
                  {{ s.missing.length ? `Belum diisi: ${s.missing.join(', ')}` : 'Semua isian sudah lengkap.' }}
                </p>
              </li>
            </ul>
            <div v-if="!hasId" class="pld-doc-warn">
              <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
              <div>
                <strong>Draft belum tersimpan.</strong>
                <span>Simpan draft agar PIC, dokumen, dan tab lain dapat diisi.</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <!-- ── Footer aksi ── -->
    <footer class="re-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
      <Button v-if="tabs.findIndex((t) => t.id === activeTab) > 0" label="Sebelumnya" icon="pi pi-arrow-left" severity="secondary" text size="small" @click="stepTab(-1)" />
      <Button v-if="tabs.findIndex((t) => t.id === activeTab) < tabs.length - 1" label="Berikutnya" icon="pi pi-arrow-right" icon-pos="right" severity="secondary" text size="small" @click="stepTab(1)" />
      <span class="re-footer-spacer"></span>
      <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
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
            :url="String(rowDialog.values[f.key] ?? '')"
            :size="rowDialog.fileSize[f.key] ?? 0"
            :uploading="uploadingKey === f.key"
            :accept="ACCEPT[f.purpose] ?? ACCEPT.dokumen"
            hint="PDF, JPG, PNG, Word, atau Excel · Maks. 10 MB"
            @select="(file) => uploadFile(f.key, f.purpose, file, (url, fl) => { rowDialog.values[f.key] = url; rowDialog.fileSize[f.key] = fl.size; })"
            @clear="rowDialog.values[f.key] = ''"
            @invalid="(msg) => (rowDialog.error = msg)"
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
  </div>
</template>
