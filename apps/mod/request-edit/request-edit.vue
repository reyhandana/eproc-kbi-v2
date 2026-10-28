<script setup>
/**
 * Form buat/ubah request (satu tab penuh) — dibuka sebagai panel/tab (`payload.request_id`).
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUserInstansi } from '@/composables/useUserInstansi';
import { useRequestView } from '@/composables/useRequestView';
import { useRequestWorkContext } from '@/composables/useRequestWorkContext';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { compareJenisNama } from '../_shared/eprocMdItemTree.ts';
import { EPROC_KATEGORI_OPTIONS } from '../_shared/eprocKategoriOptions.ts';
import { normalizeLingkupItemNumbers } from '../_shared/eprocRequestHelpers.ts';
import { evaluateForm, validateForSave } from './form-rules.ts';
import CalonVendorDialog from './components/CalonVendorDialog.vue';
import ItemBaruDialog from './components/ItemBaruDialog.vue';
import ItemRincianDialog from './components/ItemRincianDialog.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import './request-edit.css';

/** Payload dari openModule (create tanpa id, edit dengan request_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-edit';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + tutup tab panel
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency, formatDateOnly } = useUtils();
const modulesStore = useModulesStore();
// Buka detail request setelah "Simpan & Lanjutkan"
const { openRequestView } = useRequestView(MODULE_ID);
/** Penempatan jabatan aktif login — picklist hierarki Unit Pemohon lewat modul ini. */
const {
  jabatanOptions,
  activeUserJabatanId,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useRequestWorkContext(MODULE_ID);
/** Konteks instansi/unit dari boot (fallback create). */
const { activeOrganisasi } = useUserInstansi();

/** Opsi jenis kontrak dari master (value = kode). */
const jenisKontrakOptions = ref([]);
/** Preview nomor PR (create, indikatif dari API). */
const nomorPreview = ref('');
/** Opsi prioritas permintaan (opsional). */
const prioritasOptions = [
  { label: 'Normal', value: 'Normal' },
  { label: 'Mendesak', value: 'Mendesak' },
  { label: 'Sangat Mendesak', value: 'Sangat Mendesak' },
];
/** Opsi kategori kebutuhan — sama dengan paket pengadaan (`EPROC_KATEGORI_OPTIONS`). */
const kategoriOptions = [...EPROC_KATEGORI_OPTIONS];
/** Opsi usulan metode dari master (+ sentinel diserahkan ke tim). */
const metodeOptions = ref([]);
/** Opsi vendor aktif untuk calon vendor terdaftar. */
const vendorOptions = ref([]);
/** Apakah unit punya calon vendor: '' | ya | tidak. */
const punyaCalonVendor = ref('');
/** Daftar calon vendor usulan (kartu). */
const calonVendors = ref([]);
/** Opsi sudah punya calon vendor. */
const punyaCalonVendorOptions = [
  { label: 'Belum / tidak', value: 'tidak' },
  { label: 'Ya, ingin mengusulkan vendor', value: 'ya' },
];

/** Error muat / validasi halaman. */
const pageError = ref('');
/** Sedang memuat detail atau picklist. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Ringkasan flag tenant dari data_list. */
const summary = ref(null);
/** Detail request setelah tersimpan (anak: dokumen). */
const detail = ref(null);
/** Opsi master item (picklist modul ini). */
const mdItemOptions = ref([]);
/** Jenis pengadaan tenant, untuk menyelaraskan kategori kebutuhan dengan katalog item. */
const jenisPengadaanOptions = ref([]);
/** Kelompok induk untuk dialog tambah item (kosong bila pohon belum tersedia). */
const kelompokOptions = ref([]);
/** Dialog "Tambah item baru" ke master item: terbuka, indeks baris rincian tujuan, nama awal, simpan, galat. */
const itemBaru = reactive({ visible: false, namaAwal: '', saving: false, error: '' });
/** Dialog isi rincian (tambah / ubah): terbuka, mode, indeks baris yang diubah (null = baru), baris awal. */
const itemDlg = reactive({ visible: false, mode: 'tambah', index: null, item: null });
/** Ref dialog rincian (untuk memilihkan master item yang baru dibuat). */
const itemDialogRef = ref(null);
/** Dialog calon vendor: terbuka, mode, indeks (null = baru), baris awal. */
const calonDlg = reactive({ visible: false, mode: 'tambah', index: null, item: null });
/** Sedang unggah quotation di dialog calon vendor. */
const calonUploading = ref(false);
/** Kata kunci terakhir di pencarian master item (jadi nama awal item baru). */
const lastItemKeyword = ref('');
/** Galat unggah lampiran. */
const dokumenError = ref('');
/** Sedang mengunggah berkas lampiran. */
const uploadingDokumen = ref(false);
/** Input file tersembunyi untuk zona lampiran. */
const lampiranInputRef = ref(null);
/** Status seret berkas di zona lampiran. */
const lampiranDragging = ref(false);

/** Form header, identitas, anggaran, dan justifikasi. */
const form = reactive({
  request_id: null,
  request_nomor: '',
  request_tanggal: new Date(),
  request_judul: '',
  request_deskripsi: '',
  metode_id: null,
  /** Penempatan jabatan aktif login. */
  user_jabatan_id: null,
  /** Organisasi login (bukan Unit Pemohon). */
  organisasi_id: null,
  organisasi_nama: '',
  unit_id: '',
  jabatan_id: null,
  jabatan_nama: '',
  user_id: null,
  /** Unit Pemohon (picklist hierarki). */
  pengusul_organisasi_id: null,
  pengusul_organisasi_nama: '',
  request_pic: '',
  jenis_pengadaan_id: null,
  request_kategori: '',
  request_tanggal_dibutuhkan: null,
  request_prioritas: '',
  request_sumber_anggaran: '',
  request_kode_anggaran: '',
  request_pagu: null,
  request_lokasi: '',
  request_jangka_waktu: '',
  request_jenis_kontrak: null,
  request_cara_pembayaran: '',
  request_tkdn: '',
  request_pic_teknis: '',
  request_justifikasi: '',
  request_penunjukan_ke: '',
  request_potensi_kenaikan_harga: '',
});

/** Daftar ruang lingkup + rincian kebutuhan. */
const lingkup = ref([]);
/** Dialog ruang lingkup (tambah / ubah / detail). */
const showLingkupDialog = ref(false);
/** Key remount dialog agar state maximize tidak menempel. */
const lingkupDialogKey = ref(0);
/** Indeks baris yang diubah; null = tambah baru. */
const lingkupEditIndex = ref(null);
/** Draf isian di dalam dialog. */
const lingkupDraft = ref(null);

/** Form mandiri aktif menurut flag. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Request sudah punya PK (langkah anak boleh dibuka). */
const hasId = computed(() => Boolean(form.request_id));
/** Status masih boleh diedit. */
const editable = computed(() => {
  const s = detail.value?.request_status ?? 'draft';
  return s === 'draft' || s === 'dikembalikan';
});
/** Kontrak lumsum: tepat 1 lingkup dan 1 baris. */
const isLumpsum = computed(() => isLumpsumValue(form.request_jenis_kontrak));
/** Judul form. */
const formTitle = computed(() => (hasId.value ? 'Ubah Request' : 'Buat Request'));
/** Nomor tampilan: tersimpan atau preview (selalu read-only). */
const displayRequestNomor = computed(() => String(form.request_nomor || nomorPreview.value || '').trim());
/** Status untuk badge header (draft bila belum tersimpan). */
const headerStatus = computed(() => detail.value?.request_status || 'draft');

/** Opsi Select usulan metode (null = diserahkan ke tim pengadaan). */
const metodeUsulanOptions = computed(() => [
  { label: 'Diserahkan kepada tim pengadaan', metode_id: null },
  ...metodeOptions.value,
]);

/** Baris daftar kebutuhan (satu lingkup implisit). */
const kebutuhanItems = computed(() => lingkup.value[0]?.items ?? []);
/** Jumlah subtotal semua item (total estimasi anggaran). */
const totalEstimasiAnggaran = computed(() =>
  kebutuhanItems.value.reduce((sum, it) => sum + itemSubtotal(it), 0),
);
/**
 * True bila daftar kebutuhan siap lanjut/ajukan:
 * setiap baris punya nama, satuan, jumlah > 0, dan harga satuan (selaras assertLingkupForSubmit).
 */
const lingkupLengkap = computed(() => {
  const items = kebutuhanItems.value;
  if (items.length === 0) return false;
  return items.every((it) => {
    const nama = String(it.request_lingkup_item_nama || '').trim();
    const satuan = String(it.request_lingkup_item_satuan || '').trim();
    const qty = Number(it.request_lingkup_item_qty);
    const hargaRaw = it.request_lingkup_item_harga_satuan;
    const hargaEmpty = hargaRaw === null || hargaRaw === undefined || String(hargaRaw).trim() === '';
    const harga = Number(hargaRaw);
    return (
      nama !== '' &&
      satuan !== '' &&
      Number.isFinite(qty) &&
      qty > 0 &&
      !hargaEmpty &&
      Number.isFinite(harga) &&
      harga >= 0
    );
  });
});

/** Nilai form untuk aturan kelengkapan/validasi (form-rules.ts). */
const ruleValues = computed(() => ({
  ...form,
  lingkup_lengkap: lingkupLengkap.value,
  justifikasi_wajib: false,
}));
/** Kelengkapan per bagian + persen (maks. 90 sampai lampiran ada). */
const completeness = computed(() => {
  const r = evaluateForm(ruleValues.value);
  const bonus = (detail.value?.dokumen || []).length > 0 ? 100 - r.percent : 0;
  return { ...r, percent: Math.min(100, r.percent + Math.min(bonus, 10)) };
});
/** Bagian checklist yang sedang dibuka (lihat isian kosong). */
const openSection = reactive({});

/** Opsi Select Unit Pemohon (jalur hierarki organisasi → akar; tanpa jabatan). */
const unitPemohonOptions = computed(() =>
  jabatanOptions.value.map((j) => ({
    ...j,
    label: String(j.label || j.organisasi_nama || 'Unit'),
  })),
);

/** v-model Unit Pemohon = pengusul_organisasi_id. */
const unitPemohonModel = computed({
  get: () => form.pengusul_organisasi_id || null,
  set: (id) => {
    applyUnitPemohon(id);
  },
});

/** Baris Ringkasan Request (live). */
const summaryRows = computed(() => [
  { icon: 'pi pi-building', label: 'Unit Pemohon', value: unitPemohonLabel() },
  { icon: 'pi pi-database', label: 'Pagu', value: form.request_pagu ? money(form.request_pagu) : '' },
  {
    icon: 'pi pi-list',
    label: 'Daftar Kebutuhan',
    value: kebutuhanItems.value.length ? `${kebutuhanItems.value.length} item` : '',
  },
  {
    icon: 'pi pi-calculator',
    label: 'Total Estimasi',
    value: kebutuhanItems.value.length ? money(totalEstimasiAnggaran.value) : '',
  },
  { icon: 'pi pi-paperclip', label: 'Dokumen', value: hasId.value ? `${(detail.value?.dokumen || []).length} berkas` : '' },
]);

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Format uang tampilan. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Label Unit Pemohon = nama organisasi pengusul. */
function unitPemohonLabel() {
  const id = String(form.pengusul_organisasi_id || '').trim();
  const opt = unitPemohonOptions.value.find((j) => String(j.organisasi_id) === id);
  if (opt?.label) return opt.label;
  return String(form.pengusul_organisasi_nama || '').trim();
}

/** Pastikan opsi Select memuat Unit Pemohon yang sudah tersimpan. */
function ensureJabatanOption(row) {
  const organisasiId = String(
    row?.pengusul_organisasi_id ?? row?.organisasi_id ?? '',
  ).trim();
  if (!organisasiId) return;
  if (jabatanOptions.value.some((o) => String(o.organisasi_id) === organisasiId)) return;
  const organisasiNama = String(
    row.pengusul_organisasi_nama || row.organisasi_nama || 'Unit',
  );
  const actorUj = String(row.user_jabatan_id || row.actor_user_jabatan_id || activeUserJabatanId.value || '');
  jabatanOptions.value = [
    {
      actor_user_jabatan_id: actorUj,
      user_jabatan_id: actorUj,
      user_id: row.user_id != null ? String(row.user_id) : '',
      jabatan_id: row.jabatan_id != null ? String(row.jabatan_id) : '',
      jabatan_nama: String(row.jabatan_nama || ''),
      organisasi_id: organisasiId,
      organisasi_nama: organisasiNama,
      label: organisasiNama,
    },
    ...jabatanOptions.value,
  ];
}

/** Sinkron jabatan form dari penempatan login aktif (bukan dari Unit Pemohon). */
function syncJabatanFromLogin(opt) {
  const actorUj = String(
    opt?.actor_user_jabatan_id || opt?.user_jabatan_id || activeUserJabatanId.value || '',
  );
  if (actorUj) {
    form.user_jabatan_id = actorUj;
    setActiveUserJabatanId(actorUj);
  }
  if (opt?.user_id) form.user_id = opt.user_id;
  if (opt?.jabatan_id) form.jabatan_id = opt.jabatan_id;
  if (opt?.jabatan_nama) form.jabatan_nama = String(opt.jabatan_nama);
}

/** Terapkan Unit Pemohon ke pengusul_organisasi_*; jabatan/org login terpisah. */
function applyUnitPemohon(organisasiId) {
  const id = String(organisasiId ?? '').trim();
  if (!id) {
    form.pengusul_organisasi_id = null;
    form.pengusul_organisasi_nama = '';
    return;
  }
  const opt = jabatanOptions.value.find((j) => String(j.organisasi_id) === id);
  form.pengusul_organisasi_id = id;
  form.pengusul_organisasi_nama = opt
    ? String(opt.organisasi_nama || '')
    : String(form.pengusul_organisasi_nama || '');
  // Jabatan tetap dari penempatan login (field actor di opsi hierarchy).
  syncJabatanFromLogin(opt || jabatanOptions.value[0]);
  // organisasi_* login dari boot/penempatan — bukan dari picklist Unit Pemohon.
  const loginOrgId = String(activeOrganisasi.value?.organisasi_id || '').trim();
  if (loginOrgId && !form.organisasi_id) {
    form.organisasi_id = loginOrgId;
    form.organisasi_nama = String(activeOrganisasi.value?.organisasi_nama || '');
  }
}

/** Default Unit Pemohon: tersimpan → unit actor → opsi pertama. */
function applyDefaultUnitPemohon() {
  const saved = String(form.pengusul_organisasi_id || '').trim();
  if (saved) {
    ensureJabatanOption({
      user_jabatan_id: form.user_jabatan_id || activeUserJabatanId.value,
      user_id: form.user_id,
      jabatan_id: form.jabatan_id,
      jabatan_nama: form.jabatan_nama,
      pengusul_organisasi_id: form.pengusul_organisasi_id,
      pengusul_organisasi_nama: form.pengusul_organisasi_nama,
      organisasi_id: form.pengusul_organisasi_id,
      organisasi_nama: form.pengusul_organisasi_nama,
    });
    applyUnitPemohon(saved);
    return;
  }
  const fromBoot = String(activeOrganisasi.value?.organisasi_id || '').trim();
  const selfOpt =
    (fromBoot && jabatanOptions.value.find((j) => String(j.organisasi_id) === fromBoot)) ||
    jabatanOptions.value[0];
  if (selfOpt?.organisasi_id) {
    applyUnitPemohon(selfOpt.organisasi_id);
  }
}

/** Tanggal tampilan (lokal) dari Date atau string ISO. */
function tanggalLabel(val) {
  if (!val) return '—';
  try {
    return formatDateOnly(val) || '—';
  } catch {
    return String(val);
  }
}

/** Label ekstensi berkas untuk baris lampiran. */
function fileExtLabel(nameOrUrl) {
  const base = decodeURIComponent(String(nameOrUrl || '').split('/').pop() || '');
  const ext = (base.split('.').pop() || '').toUpperCase().slice(0, 4);
  return ext || 'FILE';
}

/** Date → `YYYY-MM-DD` (kalender lokal). */
function toYmd(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/** String/Date API → DatePicker lokal. */
function parseDateInput(val) {
  const ymd = toYmd(val);
  if (!ymd) return new Date();
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Opsi jenis kontrak + nilai tersimpan yang di luar katalog. */
const jenisKontrakSelectOptions = computed(() => {
  const base = jenisKontrakOptions.value;
  const cur = String(form.request_jenis_kontrak || '').trim();
  if (cur && !base.some((o) => o.value === cur)) {
    return [...base, { label: cur, value: cur }];
  }
  return base;
});

/** Kunci baris lokal untuk v-for. */
function newRowKey() {
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Baris rincian kosong. */
function emptyItem() {
  return {
    _key: newRowKey(),
    request_lingkup_item_id: null,
    item_id: null,
    request_lingkup_item_nama: '',
    request_lingkup_item_spesifikasi: '',
    request_lingkup_item_qty: null,
    request_lingkup_item_satuan: '',
    request_lingkup_item_harga_satuan: null,
  };
}

/** Lingkup implisit untuk daftar kebutuhan (backend tetap request_lingkup). */
function emptyLingkup(items = []) {
  return {
    _key: newRowKey(),
    request_lingkup_id: null,
    request_lingkup_nama: 'Kebutuhan',
    request_lingkup_uraian: '',
    items,
  };
}

/** Pastikan ada satu lingkup penampung daftar kebutuhan. */
function ensureKebutuhanLingkup() {
  if (!lingkup.value.length) {
    lingkup.value = [emptyLingkup([])];
  } else if (!String(lingkup.value[0].request_lingkup_nama || '').trim()) {
    lingkup.value[0].request_lingkup_nama = 'Kebutuhan';
  }
}

/** Hapus baris daftar kebutuhan. */
async function hapusKebutuhanItem(index) {
  const row = kebutuhanItems.value[index];
  const label = row?.request_lingkup_item_nama || `Item ${index + 1}`;
  const ok = await confirm('Hapus item?', label);
  if (!ok) return;
  ensureKebutuhanLingkup();
  lingkup.value[0].items.splice(index, 1);
}

/** Kartu calon vendor kosong. */
function emptyCalonVendor() {
  return {
    _key: newRowKey(),
    request_vendor_id: null,
    vendor_id: null,
    request_vendor_nama: '',
    request_vendor_status: 'terdaftar',
    request_vendor_estimasi_harga: null,
    request_vendor_quotation_url: null,
    request_vendor_quotation_nama: null,
    request_vendor_alasan: '',
    uploading: false,
  };
}

/** Saat ganti jawaban punya calon vendor. */
function onPunyaCalonVendorChange(val) {
  punyaCalonVendor.value = val;
  if (val === 'tidak') {
    calonVendors.value = [];
  }
}

/** Label status calon vendor di tabel. */
function labelStatusCalon(status) {
  return status === 'terdaftar' ? 'Terdaftar' : 'Baru';
}

/** Buka dialog calon vendor: `index` null = tambah. */
function bukaCalonVendorDialog(index = null) {
  calonDlg.index = index;
  calonDlg.mode = index === null ? 'tambah' : 'ubah';
  calonDlg.item = index === null ? emptyCalonVendor() : { ...calonVendors.value[index] };
  calonDlg.visible = true;
  void searchVendor('');
}

/** Simpan baris dari dialog ke daftar calon vendor. */
function simpanCalonVendor(baris) {
  const row = {
    ...emptyCalonVendor(),
    ...baris,
    _key: baris._key || newRowKey(),
  };
  if (calonDlg.index === null) {
    calonVendors.value.push(row);
  } else {
    calonVendors.value.splice(calonDlg.index, 1, row);
  }
  calonDlg.visible = false;
}

/** Hapus baris calon vendor. */
async function hapusCalonVendor(index) {
  const row = calonVendors.value[index];
  const label = row?.request_vendor_nama || `Calon Vendor ${index + 1}`;
  const ok = await confirm('Hapus calon vendor?', label);
  if (!ok) return;
  calonVendors.value.splice(index, 1);
}

/** Cari vendor aktif (filter Select). */
async function searchVendor(keyword) {
  try {
    const res = await module(
      MODULE_ID,
      'request',
      'vendor_picklist',
      withWorkContext({ keyword: String(keyword ?? '').trim() || undefined }),
    );
    vendorOptions.value = unwrapList(res.result);
  } catch {
    if (!vendorOptions.value.length) vendorOptions.value = [];
  }
}

/** Unggah quotation dari dialog calon vendor; `done(result)` mengisi draf dialog. */
async function onCalonQuotationUpload(file, done) {
  if (!file || !editable.value) return;
  if (!hasId.value) {
    toast.info('Simpan draft terlebih dahulu untuk mengunggah quotation.');
    return;
  }
  const maxMb = 10;
  if (file.size > maxMb * 1024 * 1024) {
    toast.error(`Ukuran berkas maksimal ${maxMb} MB.`);
    return;
  }
  calonUploading.value = true;
  try {
    const up = await moduleWithFiles(
      MODULE_ID,
      'request',
      'file_upload',
      withWorkContext({ request_id: form.request_id }),
      { file },
    );
    const out = up?.result?.result ?? up?.result ?? up;
    const url = String(out?.url ?? '').trim();
    if (!url) throw new Error('Berkas gagal diunggah.');
    done?.({ url, nama: file.name || out?.nama || 'quotation' });
    toast.success('Quotation diunggah.');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    calonUploading.value = false;
  }
}

/** Apakah nilai jenis kontrak lumsum (kode master atau legacy Lumpsum). */
function isLumpsumValue(val) {
  const s = String(val || '').trim().toLowerCase();
  return s === 'lumsum' || s === 'lumpsum';
}

/** Ada isian lingkup/rincian yang akan hilang saat ganti ke lumpsum. */
function lingkupHasContent() {
  if (lingkup.value.length > 1) return true;
  for (const row of lingkup.value) {
    if (String(row.request_lingkup_nama || '').trim()) return true;
    if (String(row.request_lingkup_uraian || '').trim()) return true;
    const items = row.items || [];
    if (items.length > 1) return true;
    for (const it of items) {
      if (String(it.request_lingkup_item_nama || '').trim()) return true;
      if (String(it.request_lingkup_item_satuan || '').trim()) return true;
      if (it.request_lingkup_item_qty != null && it.request_lingkup_item_qty !== '') return true;
      if (it.request_lingkup_item_harga_satuan != null && it.request_lingkup_item_harga_satuan !== '') return true;
    }
  }
  return false;
}

/** Reset ke 1 lingkup kosong + 1 baris kosong. */
function resetLumpsumLingkup() {
  showLingkupDialog.value = false;
  lingkup.value = [emptyLingkup()];
}

/** Pastikan bentuk 1+1 tanpa mengosongkan isian yang ada. */
function ensureLumpsumLingkupShape() {
  if (lingkup.value.length === 0) {
    lingkup.value = [emptyLingkup()];
    return;
  }
  const first = cloneLingkup(lingkup.value[0]);
  first.items = first.items.length ? [first.items[0]] : [emptyItem()];
  lingkup.value = [first];
}

/** Ganti jenis kontrak; Lumpsum menghapus rincian lama setelah konfirmasi. */
async function onJenisKontrakChange(next) {
  const prev = form.request_jenis_kontrak;
  if (next === prev) return;
  if (isLumpsumValue(next) && !isLumpsumValue(prev)) {
    if (lingkupHasContent()) {
      const ok = await confirm(
        'Ganti ke Lumpsum?',
        'Semua ruang lingkup dan rincian yang sudah diisi akan dihapus, lalu tersisa 1 lingkup dan 1 baris kosong.',
      );
      if (!ok) return;
    }
    resetLumpsumLingkup();
  }
  form.request_jenis_kontrak = next || null;
}

/** Subtotal satu baris rincian (tampilan klien). */
function itemSubtotal(item) {
  const q = Number(item.request_lingkup_item_qty);
  const h = Number(item.request_lingkup_item_harga_satuan);
  if (!Number.isFinite(q) || !Number.isFinite(h)) return 0;
  return Math.round(q * h * 100) / 100;
}

/** Subtotal satu ruang lingkup. */
function lingkupSubtotal(row) {
  return (row.items || []).reduce((sum, it) => sum + itemSubtotal(it), 0);
}

/** Revisi hitung subtotal dialog (InputNumber kadang tidak menyentuh nested ref). */
const draftCalcRev = ref(0);

/** Subtotal lingkup di dialog; ikut qty dan harga satuan. */
const draftLingkupSubtotal = computed(() => {
  void draftCalcRev.value;
  return lingkupDraft.value ? lingkupSubtotal(lingkupDraft.value) : 0;
});

/** Judul dialog lingkup. */
const lingkupDialogTitle = computed(() => {
  if (!editable.value) return 'Detail ruang lingkup';
  return lingkupEditIndex.value === null ? 'Tambah ruang lingkup' : 'Ubah ruang lingkup';
});

/** Salin objek lingkup (hindari mutasi daftar saat batal). */
function cloneLingkup(row) {
  return {
    _key: row._key || newRowKey(),
    request_lingkup_id: row.request_lingkup_id ?? null,
    request_lingkup_nama: row.request_lingkup_nama || '',
    request_lingkup_uraian: row.request_lingkup_uraian || '',
    items: (row.items || []).map((it) => {
      const nums = normalizeLingkupItemNumbers(it);
      return {
        _key: it._key || newRowKey(),
        request_lingkup_item_id: it.request_lingkup_item_id ?? null,
        item_id: it.item_id ?? null,
        request_lingkup_item_nama: it.request_lingkup_item_nama || '',
        request_lingkup_item_spesifikasi: it.request_lingkup_item_spesifikasi || '',
        request_lingkup_item_qty: nums.request_lingkup_item_qty,
        request_lingkup_item_satuan: it.request_lingkup_item_satuan || '',
        request_lingkup_item_harga_satuan: nums.request_lingkup_item_harga_satuan,
      };
    }),
  };
}

/** Id jenis yang cocok dengan teks kategori; kategori bebas tidak memakai id lama. */
function jenisIdUntukItem() {
  const text = String(form.request_kategori ?? '').trim().toLowerCase();
  if (text && jenisPengadaanOptions.value.length) {
    const hit = jenisPengadaanOptions.value.find(
      (row) => String(row.jenis_pengadaan_nama ?? '').trim().toLowerCase() === text,
    );
    return hit?.jenis_pengadaan_id ?? null;
  }
  return form.jenis_pengadaan_id || null;
}

/** Samakan jenis tersimpan dengan kategori kebutuhan. Teks yang tidak cocok mengosongkan jenis. */
function syncJenisDariKategori() {
  if (!jenisPengadaanOptions.value.length) return;
  const text = String(form.request_kategori ?? '').trim().toLowerCase();
  if (!text) return;
  const hit = jenisPengadaanOptions.value.find(
    (row) => String(row.jenis_pengadaan_nama ?? '').trim().toLowerCase() === text,
  );
  form.jenis_pengadaan_id = hit?.jenis_pengadaan_id ?? null;
}

/** Muat / cari master item di server (filter Select), disaring jenis bila kategori cocok. */
async function searchMdItem(keyword) {
  try {
    const kw = String(keyword ?? '').trim();
    lastItemKeyword.value = kw;
    const jenisId = jenisIdUntukItem();
    const res = await module(
      MODULE_ID,
      'data',
      'item_picklist',
      withWorkContext({ keyword: kw || undefined, jenis_pengadaan_id: jenisId || undefined }),
    );
    const found = unwrapList(res.result);
    const selectedIds = new Set(
      (lingkupDraft.value?.items ?? [])
        .concat((lingkup.value ?? []).flatMap((l) => l?.items ?? []))
        .map((it) => it?.item_id)
        .filter(Boolean)
        .map(String),
    );
    const keep = mdItemOptions.value.filter((o) => selectedIds.has(String(o.item_id)));
    const merged = [...keep];
    for (const row of found) {
      if (!merged.some((m) => String(m.item_id) === String(row.item_id))) {
        merged.push(row);
      }
    }
    mdItemOptions.value = merged;
  } catch {
    if (!mdItemOptions.value.length) {
      mdItemOptions.value = [];
    }
  }
}

/** Kelompok sejenis untuk induk item baru. */
async function muatKelompokItem() {
  try {
    const res = await module(MODULE_ID, 'data', 'item_picklist', withWorkContext({ item_tipe: 'kelompok' }));
    kelompokOptions.value = unwrapList(res.result);
  } catch {
    kelompokOptions.value = [];
  }
}

/** Buka dialog tambah master item baru (dari pilihan master di dialog rincian). */
function bukaItemBaru(keyword) {
  itemBaru.namaAwal = String(keyword || lastItemKeyword.value || '');
  itemBaru.error = '';
  itemBaru.visible = true;
  void muatKelompokItem();
}

/** Simpan master item baru lalu pilih di dialog item. */
async function simpanItemBaru(payload) {
  if (!can('data_item_insert')) return;
  itemBaru.saving = true;
  itemBaru.error = '';
  try {
    const res = await module(
      MODULE_ID,
      'data',
      'item_insert',
      withWorkContext({
        ...payload,
        jenis_pengadaan_id: payload?.jenis_pengadaan_id || jenisIdUntukItem() || undefined,
      }),
    );
    const dibuat = res.result?.result ?? res.result;
    mdItemOptions.value = [dibuat, ...mdItemOptions.value.filter((o) => String(o.item_id) !== String(dibuat.item_id))];
    itemDialogRef.value?.pilihMaster(dibuat);
    itemBaru.visible = false;
    toast.success('Item ditambahkan ke master item.');
  } catch (e) {
    itemBaru.error = formatUserFacingError(e);
  } finally {
    itemBaru.saving = false;
  }
}

/** Buka dialog item: `index` null = tambah, angka = ubah baris. */
function bukaItemDialog(index = null) {
  ensureKebutuhanLingkup();
  itemDlg.index = index;
  itemDlg.mode = index === null ? 'tambah' : 'ubah';
  itemDlg.item = index === null ? emptyItem() : { ...kebutuhanItems.value[index] };
  itemDlg.visible = true;
  void searchMdItem('');
}

/** Masukkan baris dari dialog ke daftar kebutuhan. */
function simpanItemRincian(baris) {
  ensureKebutuhanLingkup();
  const row = {
    ...baris,
    _key: baris._key || newRowKey(),
  };
  if (itemDlg.index === null) {
    lingkup.value[0].items.push(row);
  } else {
    lingkup.value[0].items.splice(itemDlg.index, 1, row);
  }
  itemDlg.visible = false;
}

/** Buka dialog tambah ruang lingkup. */
function openLingkupCreate() {
  if (isLumpsum.value) return;
  lingkupEditIndex.value = null;
  lingkupDraft.value = { ...emptyLingkup(), items: [] };
  draftCalcRev.value = 0;
  lingkupDialogKey.value += 1;
  showLingkupDialog.value = true;
}

/** Buka dialog ubah/detail baris daftar. */
function openLingkupEdit(index) {
  const row = lingkup.value[index];
  if (!row) return;
  lingkupEditIndex.value = index;
  const draft = cloneLingkup(row);
  lingkupDraft.value = draft;
  draftCalcRev.value = 0;
  lingkupDialogKey.value += 1;
  showLingkupDialog.value = true;
}

/** Tutup dialog tanpa menyimpan draf. */
function closeLingkupDialog() {
  showLingkupDialog.value = false;
}

/** Terapkan draf dialog ke daftar. */
function applyLingkupDialog() {
  if (!lingkupDraft.value) return;
  if (!String(lingkupDraft.value.request_lingkup_nama || '').trim()) {
    toast.error('Nama ruang lingkup wajib diisi.');
    return;
  }
  const snapshot = cloneLingkup(lingkupDraft.value);
  /** Baris bernama tapi qty kosong/nol — draft boleh, submit nanti ditolak server. */
  const invalidQty = (snapshot.items || []).some((it) => {
    const q = Number(it.request_lingkup_item_qty);
    return it.request_lingkup_item_nama && (!Number.isFinite(q) || q <= 0);
  });
  if (invalidQty) {
    toast.warning('Ada rincian tanpa jumlah yang valid. Lengkapi jumlah sebelum mengajukan.');
  }
  if (lingkupEditIndex.value === null) {
    lingkup.value.push(snapshot);
  } else {
    lingkup.value.splice(lingkupEditIndex.value, 1, snapshot);
  }
  showLingkupDialog.value = false;
}

/** Hapus ruang lingkup dari daftar setelah konfirmasi. */
async function removeLingkup(index) {
  const ok = await confirm('Hapus ruang lingkup?', 'Rincian di dalamnya ikut terhapus.');
  if (!ok) return;
  lingkup.value.splice(index, 1);
}

/** Hapus baris rincian di dialog. */
function removeDraftItem(index) {
  if (!lingkupDraft.value) return;
  lingkupDraft.value.items.splice(index, 1);
  draftCalcRev.value += 1;
}

/** Isi form dari bundel get. */
function applyDetail(row) {
  detail.value = row;
  form.request_id = row.request_id;
  form.request_nomor = row.request_nomor || '';
  form.request_tanggal = parseDateInput(row.request_tanggal);
  form.request_judul = row.request_judul || '';
  form.request_deskripsi = row.request_deskripsi || '';
  form.metode_id = row.metode_id || null;
  form.user_jabatan_id = row.user_jabatan_id || null;
  form.user_id = row.user_id || null;
  form.jabatan_id = row.jabatan_id || null;
  form.jabatan_nama = row.jabatan_nama || '';
  form.organisasi_id = row.organisasi_id || null;
  form.organisasi_nama = row.organisasi_nama || '';
  // Unit Pemohon; fallback data lama yang hanya punya organisasi_id.
  form.pengusul_organisasi_id = row.pengusul_organisasi_id || row.organisasi_id || null;
  form.pengusul_organisasi_nama =
    row.pengusul_organisasi_nama || row.organisasi_nama || row.unit_nama || '';
  form.unit_id = row.unit_id || '';
  form.request_pic = row.request_pic || '';
  form.jenis_pengadaan_id = row.jenis_pengadaan_id || null;
  // Kategori = teks tetap (sama paket); fallback nama jenis lama bila request_kategori kosong.
  form.request_kategori =
    String(row.request_kategori || '').trim() ||
    String(row.jenis_pengadaan?.jenis_pengadaan_nama || '').trim() ||
    '';
  syncJenisDariKategori();
  form.request_tanggal_dibutuhkan = row.request_tanggal_dibutuhkan
    ? parseDateInput(row.request_tanggal_dibutuhkan)
    : null;
  form.request_prioritas = row.request_prioritas || '';
  form.request_sumber_anggaran = row.request_sumber_anggaran || '';
  form.request_kode_anggaran = row.request_kode_anggaran || '';
  form.request_pagu = row.request_pagu != null && row.request_pagu !== '' ? Number(row.request_pagu) : null;
  form.request_lokasi = row.request_lokasi || '';
  const d = row.detail || {};
  form.request_jangka_waktu = d.request_jangka_waktu || '';
  form.request_jenis_kontrak = d.request_jenis_kontrak || null;
  form.request_cara_pembayaran = d.request_cara_pembayaran || '';
  form.request_tkdn = d.request_tkdn || '';
  form.request_pic_teknis = d.request_pic_teknis || '';
  form.request_justifikasi = d.request_justifikasi || '';
  form.request_penunjukan_ke = d.request_penunjukan_ke || '';
  form.request_potensi_kenaikan_harga = d.request_potensi_kenaikan_harga || '';
  /** Gabung rincian ke satu lingkup (UI daftar kebutuhan datar). */
  const rows = Array.isArray(row.lingkup) ? row.lingkup : [];
  const flatItems = rows.flatMap((L) =>
    (Array.isArray(L.items) ? L.items : []).map((it) => {
      const nums = normalizeLingkupItemNumbers(it);
      return {
        _key: it.request_lingkup_item_id || newRowKey(),
        request_lingkup_item_id: it.request_lingkup_item_id || null,
        item_id: it.item_id || null,
        request_lingkup_item_nama: it.request_lingkup_item_nama || '',
        request_lingkup_item_spesifikasi: it.request_lingkup_item_spesifikasi || '',
        request_lingkup_item_qty: nums.request_lingkup_item_qty,
        request_lingkup_item_satuan: it.request_lingkup_item_satuan || '',
        request_lingkup_item_harga_satuan: nums.request_lingkup_item_harga_satuan,
      };
    }),
  );
  const first = rows[0];
  lingkup.value = [
    {
      _key: first?.request_lingkup_id || newRowKey(),
      request_lingkup_id: first?.request_lingkup_id || null,
      request_lingkup_nama: first?.request_lingkup_nama || 'Kebutuhan',
      request_lingkup_uraian: first?.request_lingkup_uraian || '',
      items: flatItems,
    },
  ];
  // Preferensi pengadaan: calon vendor usulan (metode_id sudah diisi di atas)
  const vendorRows = Array.isArray(row.vendors) ? row.vendors : [];
  const punyaFlag = row.request_punya_calon_vendor;
  if (punyaFlag === true || punyaFlag === 1 || String(punyaFlag) === 'true') {
    punyaCalonVendor.value = 'ya';
  } else if (punyaFlag === false || punyaFlag === 0 || String(punyaFlag) === 'false') {
    punyaCalonVendor.value = 'tidak';
  } else {
    punyaCalonVendor.value = vendorRows.length ? 'ya' : '';
  }
  calonVendors.value = vendorRows.map((v) => {
    const status = String(v.request_vendor_status || '').toLowerCase() === 'terdaftar' || v.vendor_id
      ? 'terdaftar'
      : 'baru';
    const nama =
      String(v.request_vendor_nama || '').trim() ||
      String(v.master_vendor_nama || v.vendor_nama || '').trim();
    return {
      _key: v.request_vendor_id || newRowKey(),
      request_vendor_id: v.request_vendor_id || null,
      vendor_id: v.vendor_id || null,
      request_vendor_nama: nama,
      request_vendor_status: status,
      request_vendor_estimasi_harga:
        v.request_vendor_estimasi_harga != null && v.request_vendor_estimasi_harga !== ''
          ? Number(v.request_vendor_estimasi_harga)
          : null,
      request_vendor_quotation_url: v.request_vendor_quotation_url || null,
      request_vendor_quotation_nama: v.request_vendor_quotation_nama || null,
      request_vendor_alasan: v.request_vendor_alasan || '',
      uploading: false,
    };
  });
  // Pastikan opsi Select memuat vendor yang sudah dipilih
  for (const cv of calonVendors.value) {
    if (cv.vendor_id && !vendorOptions.value.some((o) => String(o.vendor_id) === String(cv.vendor_id))) {
      vendorOptions.value = [
        { vendor_id: cv.vendor_id, vendor_nama: cv.request_vendor_nama },
        ...vendorOptions.value,
      ];
    }
  }
}

/** Payload header + detail untuk insert/update. */
function headerPayload() {
  return {
    request_tanggal: toYmd(form.request_tanggal),
    request_judul: form.request_judul,
    request_deskripsi: form.request_deskripsi,
    metode_id: form.metode_id || null,
    request_punya_calon_vendor: punyaCalonVendor.value === 'ya',
    vendors:
      punyaCalonVendor.value === 'ya'
        ? calonVendors.value
            .filter((v) => {
              if (v.request_vendor_status === 'terdaftar') return Boolean(v.vendor_id);
              return String(v.request_vendor_nama || '').trim() !== '';
            })
            .map((v) => ({
              request_vendor_id: v.request_vendor_id,
              vendor_id: v.request_vendor_status === 'terdaftar' ? v.vendor_id : null,
              request_vendor_nama: v.request_vendor_nama,
              request_vendor_status: v.request_vendor_status,
              request_vendor_estimasi_harga: v.request_vendor_estimasi_harga,
              request_vendor_quotation_url: v.request_vendor_quotation_url,
              request_vendor_quotation_nama: v.request_vendor_quotation_nama,
              request_vendor_alasan: v.request_vendor_alasan,
            }))
        : [],
    // Resolve jabatan aktif login di server.
    user_jabatan_id: form.user_jabatan_id || activeUserJabatanId.value || null,
    // Unit Pemohon → pengusul_organisasi_* (bukan organisasi login).
    pengusul_organisasi_id: form.pengusul_organisasi_id,
    pengusul_organisasi_nama: form.pengusul_organisasi_nama || null,
    unit_id: form.unit_id || null,
    request_pic: null,
    jenis_pengadaan_id: form.jenis_pengadaan_id || null,
    /** Kategori kebutuhan — opsi sama paket pengadaan (teks, bukan FK jenis). */
    request_kategori: form.request_kategori || null,
    request_tanggal_dibutuhkan: toYmd(form.request_tanggal_dibutuhkan),
    request_prioritas: form.request_prioritas || null,
    plan_item_id: null,
    request_sumber_anggaran: form.request_sumber_anggaran,
    request_kode_anggaran: null,
    request_pagu: form.request_pagu,
    request_lokasi: form.request_lokasi,
    detail: {
      request_justifikasi: form.request_justifikasi,
      request_penunjukan_ke: form.request_penunjukan_ke,
      request_potensi_kenaikan_harga: form.request_potensi_kenaikan_harga,
      request_jangka_waktu: form.request_jangka_waktu,
      request_jenis_kontrak: form.request_jenis_kontrak,
      request_cara_pembayaran: form.request_cara_pembayaran,
      request_tkdn: form.request_tkdn,
      request_pic_teknis: form.request_pic_teknis,
    },
    lingkup: (() => {
      ensureKebutuhanLingkup();
      const L = lingkup.value[0];
      return [
        {
          request_lingkup_id: L.request_lingkup_id,
          request_lingkup_nama: L.request_lingkup_nama || 'Kebutuhan',
          request_lingkup_uraian: L.request_lingkup_uraian || null,
          items: (L.items || [])
            .filter((it) => String(it.request_lingkup_item_nama || '').trim() !== '')
            .map((it) => ({
              request_lingkup_item_id: it.request_lingkup_item_id,
              item_id: it.item_id || null,
              request_lingkup_item_nama: it.request_lingkup_item_nama,
              request_lingkup_item_spesifikasi: it.request_lingkup_item_spesifikasi || null,
              request_lingkup_item_qty: it.request_lingkup_item_qty,
              request_lingkup_item_satuan: it.request_lingkup_item_satuan,
              request_lingkup_item_harga_satuan: it.request_lingkup_item_harga_satuan,
            })),
        },
      ];
    })(),
  };
}

/** Beritahu daftar request agar memuat ulang. */
function notifySaved() {
  window.dispatchEvent(
    new CustomEvent('fw:request-saved', {
      detail: { request_id: form.request_id },
    }),
  );
}

/** Tutup tab panel wizard ini. */
function closeWizard() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Muat picklist lokal modul ini. */
async function loadPicklists() {
  try {
    const res = await module(MODULE_ID, 'request', 'jenis_kontrak_picklist', withWorkContext({}));
    jenisKontrakOptions.value = unwrapList(res.result).map((m) => ({
      label: m.jenis_kontrak,
      value: m.jenis_kontrak_kode,
      is_boq: m.is_boq,
      is_milestone: m.is_milestone,
      is_kpi: m.is_kpi,
      is_po_turunan: m.is_po_turunan,
    }));
  } catch {
    jenisKontrakOptions.value = [];
  }
  try {
    const res = await module(MODULE_ID, 'request', 'jenis_pengadaan_picklist', withWorkContext({}));
    jenisPengadaanOptions.value = unwrapList(res.result).sort((a, b) =>
      compareJenisNama(a?.jenis_pengadaan_nama, b?.jenis_pengadaan_nama),
    );
  } catch {
    jenisPengadaanOptions.value = [];
  }
  syncJenisDariKategori();
  await searchMdItem('');
  try {
    const res = await module(MODULE_ID, 'request', 'metode_picklist', withWorkContext({}));
    metodeOptions.value = unwrapList(res.result).map((m) => ({
      metode_id: m.metode_id,
      label: m.metode_nama || m.metode_kode,
    }));
  } catch {
    metodeOptions.value = [];
  }
  await searchVendor('');
  applyDefaultUnitPemohon();
}

/** Muat preview nomor PR untuk mode create (indikatif). */
async function loadNomorPreview() {
  if (hasId.value) return;
  try {
    const res = await module(
      MODULE_ID,
      'request',
      'nomor_preview',
      withWorkContext({ request_tanggal: toYmd(form.request_tanggal) }),
    );
    const row = res.result?.result ?? res.result;
    nomorPreview.value = String(row?.request_nomor ?? '').trim();
  } catch {
    nomorPreview.value = '';
  }
}

/** Muat bundel request untuk form edit. */
async function loadDetail(requestId) {
  const res = await module(MODULE_ID, 'request', 'get', withWorkContext({ request_id: requestId }));
  applyDetail(res?.result ?? res);
  applyDefaultUnitPemohon();
}

/** Simpan ke server (insert atau update); true bila berhasil. */
async function persist() {
  if (!editable.value) {
    toast.error('Request terkunci dan tidak dapat diubah.');
    return false;
  }
  saving.value = true;
  pageError.value = '';
  try {
    if (!form.request_id) {
      const res = await module(MODULE_ID, 'request', 'insert', withWorkContext(headerPayload()));
      toast.success(res.message || 'Draf request dibuat.');
      const id = res.result?.request_id ?? res.result?.result?.request_id;
      if (id) {
        form.request_id = id;
        await loadDetail(id);
      }
    } else {
      await module(MODULE_ID, 'request', 'update', withWorkContext({ ...headerPayload(), request_id: form.request_id }));
      toast.success('Request diperbarui.');
      await loadDetail(form.request_id);
    }
    notifySaved();
    return true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return false;
  } finally {
    saving.value = false;
  }
}

/** Simpan dari footer: draf (tetap di form) atau lanjutkan (validasi, tutup form, buka detail). */
async function handleSave(mode) {
  const msg = validateForSave(ruleValues.value, mode);
  if (msg) {
    toast.error(msg);
    return;
  }
  const ok = await persist();
  if (!ok || mode === 'draft') return;
  const id = form.request_id;
  const judul = form.request_judul;
  closeWizard();
  if (id) openRequestView({ request_id: id, request_judul: judul });
}

/** Buka/tutup rincian isian kosong satu bagian checklist. */
function toggleSection(key) {
  openSection[key] = !openSection[key];
}

/** Buka pemilih berkas lampiran. */
function pilihLampiran() {
  if (!editable.value || uploadingDokumen.value) return;
  if (!hasId.value) {
    toast.info('Simpan draft terlebih dahulu untuk mengunggah lampiran.');
    return;
  }
  if (!can('request_dokumen_insert')) return;
  lampiranInputRef.value?.click();
}

/** Validasi awal lalu unggah berkas lampiran. */
async function onLampiranFile(file) {
  if (!file) return;
  if (!hasId.value) {
    toast.info('Simpan draft terlebih dahulu untuk mengunggah lampiran.');
    return;
  }
  if (!can('request_dokumen_insert') || !editable.value) return;
  const maxMb = 10;
  if (file.size > maxMb * 1024 * 1024) {
    dokumenError.value = `Ukuran berkas maksimal ${maxMb} MB.`;
    toast.error(dokumenError.value);
    return;
  }
  dokumenError.value = '';
  uploadingDokumen.value = true;
  try {
    const up = await moduleWithFiles(
      MODULE_ID,
      'request',
      'file_upload',
      withWorkContext({ request_id: form.request_id }),
      { file },
    );
    const out = up?.result?.result ?? up?.result ?? up;
    const url = String(out?.url ?? '').trim();
    if (!url) {
      throw new Error('Berkas gagal diunggah.');
    }
    await module(
      MODULE_ID,
      'request',
      'dokumen_insert',
      withWorkContext({
        request_id: form.request_id,
        request_dokumen_jenis: 'Lampiran',
        request_dokumen_nama: file.name || null,
        request_dokumen_url: url,
      }),
    );
    toast.success('Lampiran ditambahkan.');
    await loadDetail(form.request_id);
    notifySaved();
  } catch (e) {
    dokumenError.value = formatUserFacingError(e);
    toast.error(dokumenError.value);
  } finally {
    uploadingDokumen.value = false;
  }
}

/** Berkas dipilih lewat input file. */
function onLampiranChange(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  void onLampiranFile(file);
}

/** Berkas dilepas di zona lampiran. */
function onLampiranDrop(e) {
  lampiranDragging.value = false;
  if (!editable.value || uploadingDokumen.value) return;
  void onLampiranFile(e.dataTransfer?.files?.[0]);
}

/** Hapus lampiran. */
async function deleteDokumen(row) {
  const ok = await confirm('Hapus lampiran?', row.request_dokumen_nama || row.request_dokumen_jenis || '');
  if (!ok) return;
  try {
    await module(
      MODULE_ID,
      'request_dokumen',
      'delete',
      withWorkContext({
        request_id: form.request_id,
        request_dokumen_id: row.request_dokumen_id,
      }),
    );
    toast.success('Lampiran dihapus.');
    await loadDetail(form.request_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Boot wizard: flag + picklist + muat edit bila ada id. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    // Unit Pemohon = jalur hierarki jabatan actor → Dirut (bukan hanya penempatan login).
    await loadJabatanOptions({ flag: 'hierarchy' });
    const meta = await module(MODULE_ID, 'data', 'list', withWorkContext({}));
    summary.value = meta?.result ?? meta;
    await loadPicklists();
    const id = String(props.payload?.request_id ?? '').trim();
    if (id) {
      await loadDetail(id);
    } else {
      await loadNomorPreview();
      lingkup.value = [emptyLingkup([emptyItem()])];
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.payload?.request_id,
  (id) => {
    if (id) boot();
  },
);

watch(
  () => form.request_kategori,
  () => {
    syncJenisDariKategori();
    if (itemDlg.visible) void searchMdItem(lastItemKeyword.value);
    if (itemBaru.visible) void muatKelompokItem();
  },
);

watch(
  () => form.request_tanggal,
  () => {
    if (!hasId.value) loadNomorPreview();
  },
);

onMounted(() => {
  boot();
});
</script>

<template>
  <div class="module-request-edit">
    <!-- ── Header form ── -->
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-file-plus" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">Lengkapi informasi request pengadaan. Dokumen pendukung dapat ditambahkan setelah draft tersimpan.</p>
      </div>
      <RefStatusTag :status="headerStatus" class="re-head-status" />
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <Message v-if="summary && !standaloneActive" severity="warn" :closable="false">
        Bentuk surat tertanam belum aktif. Form ini hanya mendukung request mandiri.
      </Message>
      <Message v-if="!editable" severity="info" :closable="false">
        Request sedang diproses atau sudah diputuskan sehingga tidak dapat diubah.
      </Message>

      <div class="pld-grid">
        <!-- ── Kolom kiri: bagian form ── -->
        <div class="pld-main">
          <!-- Informasi Request -->
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Request</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ue-nomor">Nomor Request</label>
                <InputText id="ue-nomor" :model-value="displayRequestNomor" size="small" class="w-full" placeholder="—" disabled />
              </div>
              <div class="pld-field">
                <label for="ue-tanggal">Tanggal Pengajuan</label>
                <DatePicker id="ue-tanggal" v-model="form.request_tanggal" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-unit">Unit Pemohon <span class="pld-req">*</span></label>
                <Select
                  id="ue-unit"
                  v-model="unitPemohonModel"
                  :options="unitPemohonOptions"
                  option-label="label"
                  option-value="organisasi_id"
                  placeholder="Pilih unit kerja"
                  size="small"
                  filter
                  show-clear
                  class="w-full"
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ue-judul">Nama Kegiatan <span class="pld-req">*</span></label>
                <InputText id="ue-judul" v-model="form.request_judul" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ue-deskripsi">Deskripsi</label>
                <Textarea id="ue-deskripsi" v-model="form.request_deskripsi" rows="3" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-kategori">Kategori Kebutuhan <span class="pld-req">*</span></label>
                <Select
                  id="ue-kategori"
                  v-model="form.request_kategori"
                  :options="kategoriOptions"
                  show-clear
                  editable
                  placeholder="Pilih / ketik kategori"
                  size="small"
                  class="w-full"
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field">
                <label for="ue-tgl-dibutuhkan">Tanggal Dibutuhkan <span class="pld-req">*</span></label>
                <DatePicker
                  id="ue-tgl-dibutuhkan"
                  v-model="form.request_tanggal_dibutuhkan"
                  date-format="dd/mm/yy"
                  show-icon
                  size="small"
                  class="w-full"
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field">
                <label for="ue-prioritas">Prioritas</label>
                <Select
                  id="ue-prioritas"
                  v-model="form.request_prioritas"
                  :options="prioritasOptions"
                  option-label="label"
                  option-value="value"
                  placeholder="Pilih prioritas"
                  size="small"
                  class="w-full"
                  show-clear
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field">
                <label for="ue-lokasi">Lokasi Penggunaan</label>
                <InputText
                  id="ue-lokasi"
                  v-model="form.request_lokasi"
                  size="small"
                  class="w-full"
                  placeholder="mis. Jakarta"
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ue-justifikasi">Justifikasi / Alasan Permintaan <span class="pld-req">*</span></label>
                <Textarea
                  id="ue-justifikasi"
                  v-model="form.request_justifikasi"
                  rows="3"
                  size="small"
                  class="w-full"
                  :disabled="!editable"
                />
              </div>
            </div>
          </section>

          <!-- Anggaran -->
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Anggaran</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ue-sumber">Sumber Anggaran</label>
                <InputText
                  id="ue-sumber"
                  v-model="form.request_sumber_anggaran"
                  maxlength="255"
                  placeholder="Mis. RKAP 2026"
                  size="small"
                  class="w-full"
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field">
                <label for="ue-pagu">Pagu Anggaran</label>
                <InputGroup>
                  <InputGroupAddon>Rp</InputGroupAddon>
                  <InputNumber id="ue-pagu" v-model="form.request_pagu" locale="id-ID" :min="0" size="small" class="w-full" :disabled="!editable" />
                </InputGroup>
              </div>
            </div>
          </section>

          <!-- Daftar Kebutuhan (tampil saja; tambah/ubah lewat dialog) -->
          <section class="pld-card ue-kebutuhan">
            <div class="ue-kebutuhan-head">
              <div>
                <h2 class="pld-card-title m-0">Daftar Kebutuhan</h2>
                <p class="ue-kebutuhan-sub">Rincian barang/jasa beserta estimasi biaya. Tambah atau ubah lewat dialog.</p>
              </div>
              <div v-if="editable" class="ue-kebutuhan-actions">
                <Button
                  label="Tambah Item"
                  icon="pi pi-plus"
                  size="small"
                  severity="secondary"
                  outlined
                  @click="bukaItemDialog(null)"
                />
              </div>
            </div>
            <div class="ue-table-scroll">
              <DataTable :value="kebutuhanItems" data-key="_key" size="small" class="ue-kebutuhan-table">
                <template #empty>
                  <div class="ue-kebutuhan-empty">
                    <i class="pi pi-inbox" aria-hidden="true"></i>
                    <strong>Belum ada data kebutuhan</strong>
                    <span v-if="editable">Klik <em>Tambah Item</em> untuk menambahkan barang atau jasa yang dibutuhkan.</span>
                    <span v-else>Tidak ada rincian barang/jasa pada permintaan ini.</span>
                  </div>
                </template>
                <Column header="Nama Barang / Jasa" style="min-width: 14rem">
                  <template #body="{ data }">
                    <div class="ue-kebutuhan-nama">
                      <strong>{{ data.request_lingkup_item_nama || '—' }}</strong>
                      <span v-if="data.request_lingkup_item_spesifikasi" class="ue-kebutuhan-spec">{{ data.request_lingkup_item_spesifikasi }}</span>
                    </div>
                  </template>
                </Column>
                <Column header="Qty" style="width: 6rem">
                  <template #body="{ data }">
                    {{ data.request_lingkup_item_qty != null ? data.request_lingkup_item_qty : '—' }}
                  </template>
                </Column>
                <Column header="Satuan" style="width: 7rem">
                  <template #body="{ data }">
                    {{ data.request_lingkup_item_satuan || '—' }}
                  </template>
                </Column>
                <Column header="Estimasi harga" style="width: 10rem">
                  <template #body="{ data }">
                    <span class="ue-money">{{ money(data.request_lingkup_item_harga_satuan) }}</span>
                  </template>
                </Column>
                <Column header="Subtotal" style="width: 10rem">
                  <template #body="{ data }">
                    <span class="ue-money">{{ money(itemSubtotal(data)) }}</span>
                  </template>
                </Column>
                <Column v-if="editable" header="Aksi" style="width: 6.5rem">
                  <template #body="{ index }">
                    <div class="ue-kebutuhan-row-actions">
                      <Button
                        icon="pi pi-pencil"
                        severity="secondary"
                        text
                        rounded
                        size="small"
                        aria-label="Ubah item"
                        @click="bukaItemDialog(index)"
                      />
                      <Button
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        rounded
                        size="small"
                        aria-label="Hapus item"
                        @click="hapusKebutuhanItem(index)"
                      />
                    </div>
                  </template>
                </Column>
              </DataTable>
            </div>
            <div class="ue-kebutuhan-total">
              <span class="ue-kebutuhan-total__label">Total Estimasi Anggaran</span>
              <strong class="ue-kebutuhan-total__value">{{ money(totalEstimasiAnggaran) }}</strong>
            </div>
          </section>

          <!-- Preferensi Pengadaan (opsional) -->
          <section class="pld-card ue-preferensi">
            <div class="ue-preferensi-head">
              <h2 class="pld-card-title m-0">Preferensi Pengadaan</h2>
              <span class="ue-preferensi-badge">Opsional</span>
            </div>
            <p class="ue-preferensi-sub">
              Unit dapat mengusulkan metode dan calon vendor, tanpa mengikat keputusan tim pengadaan.
            </p>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ue-metode-usulan">Usulan Metode Pengadaan</label>
                <Select
                  id="ue-metode-usulan"
                  v-model="form.metode_id"
                  :options="metodeUsulanOptions"
                  option-label="label"
                  option-value="metode_id"
                  placeholder="Diserahkan kepada tim pengadaan"
                  size="small"
                  class="w-full"
                  show-clear
                  :disabled="!editable"
                />
              </div>
              <div class="pld-field">
                <label for="ue-punya-vendor">Sudah memiliki calon vendor?</label>
                <Select
                  id="ue-punya-vendor"
                  :model-value="punyaCalonVendor"
                  :options="punyaCalonVendorOptions"
                  option-label="label"
                  option-value="value"
                  placeholder="Pilih"
                  size="small"
                  class="w-full"
                  show-clear
                  :disabled="!editable"
                  @update:model-value="onPunyaCalonVendorChange"
                />
              </div>
            </div>

            <div v-if="punyaCalonVendor === 'ya'" class="ue-calon">
              <div class="ue-calon-head">
                <h3 class="ue-calon-title">Daftar Calon Vendor yang Diusulkan</h3>
                <Button
                  v-if="editable"
                  label="Tambah Calon Vendor"
                  icon="pi pi-plus"
                  size="small"
                  severity="secondary"
                  outlined
                  @click="bukaCalonVendorDialog(null)"
                />
              </div>
              <div class="ue-table-scroll">
                <DataTable :value="calonVendors" data-key="_key" size="small" class="ue-calon-table">
                  <template #empty>
                    <div class="ue-kebutuhan-empty">
                      <i class="pi pi-users" aria-hidden="true"></i>
                      <strong>Belum ada calon vendor</strong>
                      <span v-if="editable">Klik <em>Tambah Calon Vendor</em> untuk mengusulkan.</span>
                      <span v-else>Tidak ada usulan vendor pada permintaan ini.</span>
                    </div>
                  </template>
                  <Column header="Nama Vendor" style="min-width: 12rem">
                    <template #body="{ data }">
                      <strong>{{ data.request_vendor_nama || '—' }}</strong>
                    </template>
                  </Column>
                  <Column header="Status" style="width: 8rem">
                    <template #body="{ data }">
                      {{ labelStatusCalon(data.request_vendor_status) }}
                    </template>
                  </Column>
                  <Column header="Estimasi" style="width: 10rem">
                    <template #body="{ data }">
                      <span class="ue-money">{{ money(data.request_vendor_estimasi_harga) }}</span>
                    </template>
                  </Column>
                  <Column header="Quotation" style="width: 8rem">
                    <template #body="{ data }">
                      <a
                        v-if="data.request_vendor_quotation_url"
                        :href="data.request_vendor_quotation_url"
                        target="_blank"
                        rel="noopener noreferrer"
                      >{{ data.request_vendor_quotation_nama || 'Berkas' }}</a>
                      <span v-else>—</span>
                    </template>
                  </Column>
                  <Column v-if="editable" header="Aksi" style="width: 6.5rem">
                    <template #body="{ index }">
                      <div class="ue-kebutuhan-row-actions">
                        <Button
                          icon="pi pi-pencil"
                          severity="secondary"
                          text
                          rounded
                          size="small"
                          aria-label="Ubah calon vendor"
                          @click="bukaCalonVendorDialog(index)"
                        />
                        <Button
                          icon="pi pi-trash"
                          severity="danger"
                          text
                          rounded
                          size="small"
                          aria-label="Hapus calon vendor"
                          @click="hapusCalonVendor(index)"
                        />
                      </div>
                    </template>
                  </Column>
                </DataTable>
              </div>
            </div>

            <Message severity="info" size="small" :closable="false" class="ue-preferensi-note">
              <strong>Catatan:</strong>
              Metode dan vendor di sini merupakan <strong>usulan unit</strong>.
              Tim pengadaan tetap melakukan penilaian, dapat meminta penawaran pembanding,
              dan menentukan metode serta vendor terpilih sesuai kebijakan organisasi.
            </Message>
          </section>

          <!-- Lampiran Pendukung -->
          <section class="pld-card ue-lampiran">
            <h2 class="pld-card-title">Lampiran Pendukung</h2>
            <input
              ref="lampiranInputRef"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              class="ue-lampiran__input"
              tabindex="-1"
              aria-hidden="true"
              @change="onLampiranChange"
            />
            <div
              class="ue-lampiran-drop"
              :class="{
                'ue-lampiran-drop--on': lampiranDragging,
                'ue-lampiran-drop--off': !editable || uploadingDokumen,
              }"
              role="button"
              tabindex="0"
              aria-label="Unggah lampiran pendukung"
              @dragover.prevent="lampiranDragging = true"
              @dragleave.prevent="lampiranDragging = false"
              @drop.prevent="onLampiranDrop"
              @click="pilihLampiran"
              @keydown.enter.prevent="pilihLampiran"
              @keydown.space.prevent="pilihLampiran"
            >
              <i class="pi pi-cloud-upload ue-lampiran-drop__icon" aria-hidden="true"></i>
              <p class="ue-lampiran-drop__prompt">
                <button type="button" class="ue-lampiran-drop__link" :disabled="!editable || uploadingDokumen" @click.stop="pilihLampiran">
                  Klik untuk unggah dokumen
                </button>
                <span> atau seret file ke sini</span>
              </p>
              <p class="ue-lampiran-drop__hint">
                Surat kebutuhan, referensi barang, atau rincian spesifikasi (PDF, JPG, PNG)
              </p>
              <p v-if="uploadingDokumen" class="ue-lampiran-drop__status">Mengunggah…</p>
              <p v-else-if="!hasId" class="ue-lampiran-drop__status">Simpan draft terlebih dahulu untuk mengunggah.</p>
            </div>
            <Message v-if="dokumenError" severity="error" :closable="false" class="mt-2">{{ dokumenError }}</Message>
            <ul v-if="(detail?.dokumen || []).length" class="ue-lampiran-list">
              <li v-for="row in detail.dokumen" :key="row.request_dokumen_id" class="ue-lampiran-item">
                <span class="ue-lampiran-item__type">{{ fileExtLabel(row.request_dokumen_nama || row.request_dokumen_url) }}</span>
                <div class="ue-lampiran-item__main">
                  <strong :title="row.request_dokumen_nama || row.request_dokumen_jenis">{{ row.request_dokumen_nama || row.request_dokumen_jenis || 'Berkas' }}</strong>
                  <span v-if="row.request_dokumen_jenis && row.request_dokumen_jenis !== 'Lampiran'">{{ row.request_dokumen_jenis }}</span>
                </div>
                <a
                  v-if="row.request_dokumen_url"
                  :href="row.request_dokumen_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="ue-lampiran-item__btn"
                  aria-label="Lihat berkas"
                  @click.stop
                ><i class="pi pi-eye" aria-hidden="true"></i></a>
                <button
                  v-if="can('request_dokumen_delete') && editable"
                  type="button"
                  class="ue-lampiran-item__btn ue-lampiran-item__btn--danger"
                  aria-label="Hapus lampiran"
                  @click.stop="deleteDokumen(row)"
                ><i class="pi pi-trash" aria-hidden="true"></i></button>
              </li>
            </ul>
            <p class="ue-lampiran-note">Wajib diisi sebelum pengajuan</p>
          </section>
        </div>

        <!-- ── Kolom kanan: ringkasan + kelengkapan ── -->
        <aside class="pld-side">
          <section class="pld-card pld-summary">
            <div class="pld-summary-head">
              <span class="pld-tile"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
              <div>
                <h3 class="pld-summary-title">Ringkasan Request</h3>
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
            <div v-if="!(detail?.dokumen || []).length" class="pld-doc-warn">
              <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
              <div>
                <strong>Lampiran pendukung belum ditambahkan.</strong>
                <span>Wajib diisi sebelum pengajuan.</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <!-- ── Footer aksi ── -->
    <footer class="re-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeWizard" />
      <Button v-if="editable && standaloneActive" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable && standaloneActive" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
    </footer>

    <!-- ── Dialog tambah / ubah item daftar kebutuhan ── -->
    <ItemRincianDialog
      ref="itemDialogRef"
      v-model:visible="itemDlg.visible"
      :mode="itemDlg.mode"
      :item="itemDlg.item"
      :md-item-options="mdItemOptions"
      :can-tambah-master="can('data_item_insert')"
      @save="simpanItemRincian"
      @cari-master="searchMdItem"
      @master-baru="bukaItemBaru"
    />

    <!-- ── Dialog tambah / ubah calon vendor ── -->
    <CalonVendorDialog
      v-model:visible="calonDlg.visible"
      :mode="calonDlg.mode"
      :item="calonDlg.item"
      :vendor-options="vendorOptions"
      :can-upload="hasId && editable"
      :uploading="calonUploading"
      @save="simpanCalonVendor"
      @cari-vendor="searchVendor"
      @upload-quotation="onCalonQuotationUpload"
    />

    <!-- ── Dialog tambah item baru ke master item ── -->
    <ItemBaruDialog
      v-model:visible="itemBaru.visible"
      :nama-awal="itemBaru.namaAwal"
      :saving="itemBaru.saving"
      :error="itemBaru.error"
      :kelompok-options="kelompokOptions"
      :jenis-options="jenisPengadaanOptions"
      :jenis-id="jenisIdUntukItem() || ''"
      @save="simpanItemBaru"
    />

  </div>
</template>
