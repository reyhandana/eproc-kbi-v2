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
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { formatPlanItemPicklistLabel, normalizeLingkupItemNumbers, planAutofillPatch } from '../_shared/eprocRequestHelpers.ts';
import { evaluateForm, validateForSave } from './form-rules.ts';
import ItemBaruDialog from './components/ItemBaruDialog.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import './request-edit.css';

/** Payload dari openModule (create tanpa id, edit dengan request_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-edit';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + tutup tab panel
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency, formatDateOnly } = useUtils();
const modulesStore = useModulesStore();
// Buka detail request setelah "Simpan & Lanjutkan"
const { openRequestView } = useRequestView(MODULE_ID);
/** Konteks instansi/unit dari boot. */
const { activeOrganisasi } = useUserInstansi();

/** Opsi jenis kontrak dari master (value = kode). */
const jenisKontrakOptions = ref([]);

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
/** Opsi metode. */
const metodeOptions = ref([]);
/** Opsi item plan (hanya status disetujui). */
const planItemOptions = ref([]);
/** Galat muat picklist RUP (jangan ditelan diam-diam). */
const planItemPicklistError = ref('');
/** Opsi jenis pengadaan. */
const jenisPengadaanOptions = ref([]);
/** Opsi unit kerja (organisasi). */
const organisasiOptions = ref([]);
/** Opsi master item (picklist modul ini). */
const mdItemOptions = ref([]);
/** Dialog "Tambah item baru" ke master item: terbuka, indeks baris rincian tujuan, nama awal, simpan, galat. */
const itemBaru = reactive({ visible: false, index: null, namaAwal: '', saving: false, error: '' });
/** Kata kunci terakhir di pencarian master item (jadi nama awal item baru). */
const lastItemKeyword = ref('');
/** Dialog tambah lampiran. */
const showDokumenForm = ref(false);

/** Form header, identitas, anggaran, dan justifikasi. */
const form = reactive({
  request_id: null,
  request_nomor: '',
  request_tanggal: new Date(),
  request_judul: '',
  request_deskripsi: '',
  metode_id: null,
  organisasi_id: null,
  unit_id: '',
  request_pic: '',
  jenis_pengadaan_id: null,
  request_kategori: '',
  plan_item_id: null,
  request_sumber_anggaran: '',
  request_kode_anggaran: '',
  request_pagu: null,
  request_lokasi: '',
  request_target_pelaksanaan: '',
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

/** Form lampiran sementara. */
const dokumenForm = reactive({
  request_dokumen_jenis: '',
  request_dokumen_url: '',
  request_dokumen_nama: '',
});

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
/** Metode terpilih tampak penunjukan (justifikasi wajib). */
const isPenunjukan = computed(() => {
  const opt = metodeOptions.value.find((m) => m.value === form.metode_id);
  const label = String(opt?.label ?? '').toLowerCase();
  return label.includes('penunjukan');
});
/** Kontrak lumsum: tepat 1 lingkup dan 1 baris. */
const isLumpsum = computed(() => isLumpsumValue(form.request_jenis_kontrak));
/** Judul form. */
const formTitle = computed(() => (hasId.value ? 'Ubah Request' : 'Buat Request'));
/** Status untuk badge header (draft bila belum tersimpan). */
const headerStatus = computed(() => detail.value?.request_status || 'draft');

/** True bila ada lingkup dan tiap lingkup + rincian terisi lengkap (nama, satuan, jumlah). */
const lingkupLengkap = computed(
  () =>
    lingkup.value.length > 0 &&
    lingkup.value.every(
      (L) =>
        String(L.request_lingkup_nama || '').trim() !== '' &&
        (L.items || []).length > 0 &&
        L.items.every(
          (it) =>
            String(it.request_lingkup_item_nama || '').trim() !== '' &&
            String(it.request_lingkup_item_satuan || '').trim() !== '' &&
            Number(it.request_lingkup_item_qty) > 0,
        ),
    ),
);

/** Nilai form untuk aturan kelengkapan/validasi (form-rules.ts). */
const ruleValues = computed(() => ({
  ...form,
  total_hps: totalHps.value,
  lingkup_lengkap: lingkupLengkap.value,
  justifikasi_wajib: isPenunjukan.value,
}));
/** Kelengkapan per bagian + persen (maks. 90 sampai lampiran ada). */
const completeness = computed(() => {
  const r = evaluateForm(ruleValues.value);
  const bonus = (detail.value?.dokumen || []).length > 0 ? 100 - r.percent : 0;
  return { ...r, percent: Math.min(100, r.percent + Math.min(bonus, 10)) };
});
/** Bagian checklist yang sedang dibuka (lihat isian kosong). */
const openSection = reactive({});

/** Baris Ringkasan Request (live). */
const summaryRows = computed(() => [
  { icon: 'pi pi-building', label: 'Unit Pemohon', value: form.organisasi_id ? organisasiLabel() : '' },
  { icon: 'pi pi-tag', label: 'Jenis Pengadaan', value: form.jenis_pengadaan_id ? jenisPengadaanLabel() : '' },
  { icon: 'pi pi-sliders-h', label: 'Metode', value: form.metode_id ? metodeLabel() : '' },
  { icon: 'pi pi-database', label: 'Pagu', value: form.request_pagu ? money(form.request_pagu) : '' },
  { icon: 'pi pi-calculator', label: 'HPS', value: totalHps.value > 0 ? money(totalHps.value) : '' },
  { icon: 'pi pi-list', label: 'Ruang Lingkup', value: lingkup.value.length ? `${lingkup.value.length} lingkup` : '' },
  { icon: 'pi pi-paperclip', label: 'Lampiran', value: hasId.value ? `${(detail.value?.dokumen || []).length} berkas` : '' },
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

/** Label metode terpilih. */
function metodeLabel() {
  const opt = metodeOptions.value.find((m) => m.value === form.metode_id);
  return opt?.label || form.metode_id || '—';
}

/** Label item plan terpilih. */
function planLabel() {
  const opt = planItemOptions.value.find((m) => m.value === form.plan_item_id);
  return opt?.label || form.plan_item_id || '—';
}

/** Label jenis pengadaan terpilih. */
function jenisPengadaanLabel() {
  const opt = jenisPengadaanOptions.value.find((m) => m.value === form.jenis_pengadaan_id);
  return opt?.label || form.jenis_pengadaan_id || '—';
}

/** Label unit kerja terpilih. */
function organisasiLabel() {
  const opt = organisasiOptions.value.find((m) => m.organisasi_id === form.organisasi_id);
  return opt?.label || form.unit_id || '—';
}

/** Pastikan opsi Select memuat unit yang sudah tersimpan. */
function ensureOrganisasiOption(row) {
  const id = row?.organisasi_id;
  if (!id) return;
  if (organisasiOptions.value.some((o) => o.organisasi_id === id)) return;
  const kode = row.unit_id || '';
  organisasiOptions.value = [
    {
      organisasi_id: id,
      organisasi_kode: kode,
      organisasi_nama: kode || 'Unit terpilih',
      label: kode ? `${kode}` : 'Unit terpilih',
    },
    ...organisasiOptions.value,
  ];
}

/** Default unit dari jabatan utama atau snapshot kode. */
function applyDefaultOrganisasi() {
  if (form.organisasi_id) {
    ensureOrganisasiOption({ organisasi_id: form.organisasi_id, unit_id: form.unit_id });
    return;
  }
  const fromCtx = activeOrganisasi.value?.organisasi_id;
  if (fromCtx && organisasiOptions.value.some((o) => o.organisasi_id === fromCtx)) {
    form.organisasi_id = fromCtx;
    return;
  }
  const kode = String(form.unit_id || '').trim();
  if (!kode) return;
  const hit = organisasiOptions.value.find((o) => o.organisasi_kode === kode);
  if (hit) form.organisasi_id = hit.organisasi_id;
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

/** Isi field request yang cocok saat paket RUP dipilih. */
function onPlanItemChange(id) {
  const opt = planItemOptions.value.find((m) => m.value === id);
  if (!opt) return;
  Object.assign(form, planAutofillPatch(opt));
  const unitKode = String(opt.plan_item_unit || opt.unit_id || '').trim();
  if (unitKode) {
    const hit = organisasiOptions.value.find((o) => o.organisasi_kode === unitKode);
    if (hit) form.organisasi_id = hit.organisasi_id;
    else if (!form.unit_id) form.unit_id = unitKode;
  }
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

/** Kartu ruang lingkup baru (satu baris rincian). */
function emptyLingkup() {
  return {
    _key: newRowKey(),
    request_lingkup_id: null,
    request_lingkup_nama: '',
    request_lingkup_uraian: '',
    items: [emptyItem()],
  };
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

/** Total HPS/OE dari semua rincian. */
const totalHps = computed(() => lingkup.value.reduce((sum, row) => sum + lingkupSubtotal(row), 0));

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

/** Muat / cari master item di server (filter Select). */
async function searchMdItem(keyword) {
  try {
    const kw = String(keyword ?? '').trim();
    lastItemKeyword.value = kw;
    const res = await module(MODULE_ID, 'data', 'item_picklist', { keyword: kw || undefined });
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

/** Buka dialog tambah item baru untuk baris rincian ke-`index`. */
function bukaItemBaru(index) {
  itemBaru.index = index;
  itemBaru.namaAwal = lastItemKeyword.value;
  itemBaru.error = '';
  itemBaru.visible = true;
}

/** Simpan item baru ke master item lalu langsung pilih pada baris rincian tujuan. */
async function simpanItemBaru(payload) {
  if (!can('data_item_insert')) return;
  itemBaru.saving = true;
  itemBaru.error = '';
  try {
    const res = await module(MODULE_ID, 'data', 'item_insert', payload);
    const dibuat = res.result?.result ?? res.result;
    mdItemOptions.value = [dibuat, ...mdItemOptions.value.filter((o) => String(o.item_id) !== String(dibuat.item_id))];
    onPickMdItem(itemBaru.index, dibuat.item_id);
    itemBaru.visible = false;
    toast.success('Item ditambahkan ke master item.');
  } catch (e) {
    itemBaru.error = formatUserFacingError(e);
  } finally {
    itemBaru.saving = false;
  }
}

/** Isi baris rincian dari master item (harga/nama tetap bisa diubah setelahnya). */
function onPickMdItem(index, itemId) {
  const row = lingkupDraft.value?.items?.[index];
  if (!row) return;
  if (!itemId) {
    row.item_id = null;
    draftCalcRev.value += 1;
    return;
  }
  const master = mdItemOptions.value.find((o) => String(o.item_id) === String(itemId));
  if (!master) return;
  row.item_id = master.item_id;
  row.request_lingkup_item_nama = master.item_nama || '';
  row.request_lingkup_item_spesifikasi = master.item_spesifikasi || '';
  row.request_lingkup_item_satuan = master.item_satuan || '';
  row.request_lingkup_item_harga_satuan =
    master.item_harga_satuan != null && master.item_harga_satuan !== ''
      ? Number(master.item_harga_satuan)
      : null;
  const nums = normalizeLingkupItemNumbers(row);
  row.request_lingkup_item_qty = nums.request_lingkup_item_qty;
  row.request_lingkup_item_harga_satuan = nums.request_lingkup_item_harga_satuan;
  draftCalcRev.value += 1;
}

/** Cuplikan uraian untuk kolom daftar. */
function uraianPreview(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '—';
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

/** Subtotal satu baris draf dialog (reaktif via draftCalcRev). */
function draftItemSubtotal(index) {
  void draftCalcRev.value;
  const it = lingkupDraft.value?.items?.[index];
  return it ? itemSubtotal(it) : 0;
}

/** Tulis qty / harga satuan ke array sumber lalu hitung ulang subtotal. */
function setDraftItemNumber(index, key, val) {
  const row = lingkupDraft.value?.items?.[index];
  if (!row) return;
  if (val === null || val === undefined || val === '') {
    row[key] = null;
  } else {
    const n = Number(val);
    row[key] = Number.isFinite(n) ? n : null;
  }
  draftCalcRev.value += 1;
}

/** Buka dialog tambah ruang lingkup. */
function openLingkupCreate() {
  if (isLumpsum.value) return;
  lingkupEditIndex.value = null;
  lingkupDraft.value = emptyLingkup();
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
  if (!draft.items.length) draft.items = [emptyItem()];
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

/** Tambah baris rincian di dialog. */
function addDraftItem() {
  if (!lingkupDraft.value) return;
  lingkupDraft.value.items.push(emptyItem());
  draftCalcRev.value += 1;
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
  form.organisasi_id = row.organisasi_id || null;
  form.unit_id = row.unit_id || '';
  form.request_pic = row.request_pic || '';
  form.jenis_pengadaan_id = row.jenis_pengadaan_id || null;
  form.request_kategori = row.request_kategori || '';
  form.plan_item_id = row.plan_item_id || null;
  form.request_sumber_anggaran = row.request_sumber_anggaran || '';
  form.request_kode_anggaran = row.request_kode_anggaran || '';
  form.request_pagu = row.request_pagu != null && row.request_pagu !== '' ? Number(row.request_pagu) : null;
  form.request_lokasi = row.request_lokasi || '';
  const d = row.detail || {};
  form.request_target_pelaksanaan = d.request_target_pelaksanaan || '';
  form.request_jangka_waktu = d.request_jangka_waktu || '';
  form.request_jenis_kontrak = d.request_jenis_kontrak || null;
  form.request_cara_pembayaran = d.request_cara_pembayaran || '';
  form.request_tkdn = d.request_tkdn || '';
  form.request_pic_teknis = d.request_pic_teknis || '';
  form.request_justifikasi = d.request_justifikasi || '';
  form.request_penunjukan_ke = d.request_penunjukan_ke || '';
  form.request_potensi_kenaikan_harga = d.request_potensi_kenaikan_harga || '';
  /** Pohon lingkup dari request_get. */
  const rows = Array.isArray(row.lingkup) ? row.lingkup : [];
  lingkup.value = rows.map((L) => ({
    _key: L.request_lingkup_id || newRowKey(),
    request_lingkup_id: L.request_lingkup_id || null,
    request_lingkup_nama: L.request_lingkup_nama || '',
    request_lingkup_uraian: L.request_lingkup_uraian || '',
    items: (Array.isArray(L.items) ? L.items : []).map((it) => ({
      _key: it.request_lingkup_item_id || newRowKey(),
      request_lingkup_item_id: it.request_lingkup_item_id || null,
      item_id: it.item_id || null,
      request_lingkup_item_nama: it.request_lingkup_item_nama || '',
      request_lingkup_item_spesifikasi: it.request_lingkup_item_spesifikasi || '',
      request_lingkup_item_qty: it.request_lingkup_item_qty != null ? Number(it.request_lingkup_item_qty) : null,
      request_lingkup_item_satuan: it.request_lingkup_item_satuan || '',
      request_lingkup_item_harga_satuan:
        it.request_lingkup_item_harga_satuan != null ? Number(it.request_lingkup_item_harga_satuan) : null,
    })),
  }));
  if (isLumpsumValue(form.request_jenis_kontrak)) {
    ensureLumpsumLingkupShape();
  }
}

/** Payload header + detail untuk insert/update. */
function headerPayload() {
  return {
    request_nomor: form.request_nomor,
    request_tanggal: toYmd(form.request_tanggal),
    request_judul: form.request_judul,
    request_deskripsi: form.request_deskripsi,
    metode_id: form.metode_id,
    organisasi_id: form.organisasi_id,
    unit_id:
      organisasiOptions.value.find((o) => o.organisasi_id === form.organisasi_id)?.organisasi_kode ||
      form.unit_id ||
      null,
    request_pic: form.request_pic,
    jenis_pengadaan_id: form.jenis_pengadaan_id,
    request_kategori: form.request_kategori,
    plan_item_id: form.plan_item_id,
    request_sumber_anggaran: form.request_sumber_anggaran,
    request_kode_anggaran: form.request_kode_anggaran,
    request_pagu: form.request_pagu,
    request_lokasi: form.request_lokasi,
    detail: {
      request_justifikasi: form.request_justifikasi,
      request_penunjukan_ke: form.request_penunjukan_ke,
      request_potensi_kenaikan_harga: form.request_potensi_kenaikan_harga,
      request_target_pelaksanaan: form.request_target_pelaksanaan,
      request_jangka_waktu: form.request_jangka_waktu,
      request_jenis_kontrak: form.request_jenis_kontrak,
      request_cara_pembayaran: form.request_cara_pembayaran,
      request_tkdn: form.request_tkdn,
      request_pic_teknis: form.request_pic_teknis,
    },
    lingkup: (isLumpsum.value ? lingkup.value.slice(0, 1) : lingkup.value).map((L) => ({
      request_lingkup_id: L.request_lingkup_id,
      request_lingkup_nama: L.request_lingkup_nama,
      request_lingkup_uraian: L.request_lingkup_uraian,
      items: (isLumpsum.value ? (L.items || []).slice(0, 1) : L.items || []).map((it) => ({
        request_lingkup_item_id: it.request_lingkup_item_id,
        item_id: it.item_id || null,
        request_lingkup_item_nama: it.request_lingkup_item_nama,
        request_lingkup_item_spesifikasi: it.request_lingkup_item_spesifikasi || null,
        request_lingkup_item_qty: it.request_lingkup_item_qty,
        request_lingkup_item_satuan: it.request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan: it.request_lingkup_item_harga_satuan,
      })),
    })),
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
    const res = await module(MODULE_ID, 'request', 'metode_picklist', {});
    metodeOptions.value = unwrapList(res.result).map((m) => ({
      label: `${m.metode_nama} (${m.metode_kode})`,
      value: m.metode_id,
    }));
  } catch {
    metodeOptions.value = [];
  }
  planItemPicklistError.value = '';
  try {
    const res = await module(MODULE_ID, 'request', 'plan_item_picklist', {});
    planItemOptions.value = unwrapList(res.result).map((m) => ({
      ...m,
      label: formatPlanItemPicklistLabel(m, money),
      value: m.plan_item_id,
    }));
  } catch (e) {
    planItemOptions.value = [];
    planItemPicklistError.value = formatUserFacingError(e);
  }
  try {
    const res = await module(MODULE_ID, 'request', 'jenis_pengadaan_picklist', {});
    jenisPengadaanOptions.value = unwrapList(res.result).map((m) => ({
      label: m.jenis_pengadaan_nama,
      value: m.jenis_pengadaan_id,
    }));
  } catch {
    jenisPengadaanOptions.value = [];
  }
  try {
    const res = await module(MODULE_ID, 'request', 'jenis_kontrak_picklist', {});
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
  await searchMdItem('');
  try {
    const res = await module(MODULE_ID, 'request', 'organisasi_picklist', {});
    organisasiOptions.value = unwrapList(res.result).map((m) => ({
      ...m,
      label: `${m.organisasi_nama} (${m.organisasi_kode})`,
    }));
  } catch {
    organisasiOptions.value = [];
  }
  applyDefaultOrganisasi();
}

/** Muat bundel request untuk form edit. */
async function loadDetail(requestId) {
  const res = await module(MODULE_ID, 'request', 'get', { request_id: requestId });
  applyDetail(res?.result ?? res);
  applyDefaultOrganisasi();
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
      const res = await module(MODULE_ID, 'request', 'insert', headerPayload());
      toast.success(res.message || 'Draf request dibuat.');
      const id = res.result?.request_id ?? res.result?.result?.request_id;
      if (id) {
        form.request_id = id;
        await loadDetail(id);
      }
    } else {
      await module(MODULE_ID, 'request', 'update', { ...headerPayload(), request_id: form.request_id });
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

/** Simpan lampiran. */
async function saveDokumen() {
  if (!form.request_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'request_dokumen', 'insert', {
      request_id: form.request_id,
      ...dokumenForm,
    });
    toast.success('Lampiran ditambahkan.');
    showDokumenForm.value = false;
    dokumenForm.request_dokumen_jenis = '';
    dokumenForm.request_dokumen_url = '';
    dokumenForm.request_dokumen_nama = '';
    await loadDetail(form.request_id);
    notifySaved();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus lampiran. */
async function deleteDokumen(row) {
  const ok = await confirm('Hapus lampiran?', row.request_dokumen_nama || row.request_dokumen_jenis || '');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'request_dokumen', 'delete', {
      request_id: form.request_id,
      request_dokumen_id: row.request_dokumen_id,
    });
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
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    await loadPicklists();
    const id = String(props.payload?.request_id ?? '').trim();
    if (id) {
      await loadDetail(id);
    } else {
      // Dibuka dari detail RUP: pilih paket RUP tersebut dan isi otomatis field yang cocok.
      const planItemId = String(props.payload?.plan_item_id ?? '').trim();
      if (planItemId && planItemOptions.value.some((o) => o.value === planItemId)) {
        form.plan_item_id = planItemId;
        onPlanItemChange(planItemId);
      }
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
        <p class="re-subtitle">Lengkapi informasi request pengadaan. Lampiran dapat ditambahkan setelah draft tersimpan.</p>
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
              <div class="pld-field pld-span-2">
                <label for="ue-plan">Paket RUP (sudah disetujui)</label>
                <Select id="ue-plan" v-model="form.plan_item_id" :options="planItemOptions" option-label="label" option-value="value" placeholder="Pilih paket RUP" size="small" class="w-full" filter show-clear :disabled="!editable" @update:model-value="onPlanItemChange" />
                <Message v-if="planItemPicklistError" severity="error" size="small" :closable="false" class="mt-2">{{ planItemPicklistError }}</Message>
                <small v-else-if="!planItemOptions.length" class="pld-hint">Belum ada paket RUP yang sudah disetujui.</small>
                <small v-else class="pld-hint">Memilih paket RUP mengisi otomatis nama kegiatan, jenis, metode, anggaran, dan isian lain yang cocok.</small>
              </div>
              <div class="pld-field">
                <label for="ue-nomor">Nomor Request</label>
                <InputText id="ue-nomor" v-model="form.request_nomor" size="small" class="w-full" placeholder="Otomatis" :disabled="!editable" />
                <small class="pld-hint">Kosongkan agar nomor dibuat otomatis (PR-tahun-urutan).</small>
              </div>
              <div class="pld-field">
                <label for="ue-tanggal">Tanggal Pengajuan</label>
                <DatePicker id="ue-tanggal" v-model="form.request_tanggal" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-unit">Unit Pemohon</label>
                <Select id="ue-unit" v-model="form.organisasi_id" :options="organisasiOptions" option-label="label" option-value="organisasi_id" placeholder="Pilih unit kerja" size="small" filter show-clear class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-pic">Pemohon / PIC</label>
                <InputText id="ue-pic" v-model="form.request_pic" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ue-judul">Nama Kegiatan <span class="pld-req">*</span></label>
                <InputText id="ue-judul" v-model="form.request_judul" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ue-deskripsi">Deskripsi</label>
                <Textarea id="ue-deskripsi" v-model="form.request_deskripsi" rows="3" size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <!-- Klasifikasi Pengadaan -->
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-tag" aria-hidden="true"></i>Klasifikasi Pengadaan</h2>
            <div class="pld-fields pld-fields--3">
              <div class="pld-field">
                <label for="ue-jenis">Jenis Pengadaan</label>
                <Select id="ue-jenis" v-model="form.jenis_pengadaan_id" :options="jenisPengadaanOptions" option-label="label" option-value="value" placeholder="Pilih jenis" size="small" class="w-full" filter show-clear :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-kategori">Kategori</label>
                <InputText id="ue-kategori" v-model="form.request_kategori" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-metode">Metode Pengadaan</label>
                <Select id="ue-metode" v-model="form.metode_id" :options="metodeOptions" option-label="label" option-value="value" placeholder="Pilih metode" size="small" class="w-full" filter show-clear :disabled="!editable" />
              </div>
            </div>
          </section>

          <!-- Anggaran -->
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Anggaran</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ue-sumber">Sumber Anggaran</label>
                <InputText id="ue-sumber" v-model="form.request_sumber_anggaran" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-kode">Kode Anggaran</label>
                <InputText id="ue-kode" v-model="form.request_kode_anggaran" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-pagu">Pagu Anggaran</label>
                <InputGroup>
                  <InputGroupAddon>Rp</InputGroupAddon>
                  <InputNumber id="ue-pagu" v-model="form.request_pagu" locale="id-ID" :min="0" size="small" class="w-full" :disabled="!editable" />
                </InputGroup>
              </div>
              <div class="pld-field">
                <label>HPS / OE</label>
                <p class="ue-hps-value">{{ money(totalHps) }}</p>
                <small class="pld-hint">Dihitung otomatis dari rincian ruang lingkup.</small>
              </div>
            </div>
          </section>

          <!-- Jadwal & Pelaksanaan -->
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal &amp; Pelaksanaan</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="ue-lokasi">Lokasi Pekerjaan</label>
                <InputText id="ue-lokasi" v-model="form.request_lokasi" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-target">Target Pelaksanaan</label>
                <InputText id="ue-target" v-model="form.request_target_pelaksanaan" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-jangka">Jangka Waktu Pelaksanaan</label>
                <InputText id="ue-jangka" v-model="form.request_jangka_waktu" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-kontrak">Jenis Kontrak</label>
                <Select id="ue-kontrak" :model-value="form.request_jenis_kontrak" :options="jenisKontrakSelectOptions" option-label="label" option-value="value" placeholder="Pilih jenis kontrak" size="small" class="w-full" show-clear :disabled="!editable" @update:model-value="onJenisKontrakChange" />
              </div>
              <div class="pld-field">
                <label for="ue-pic-teknis">PIC Teknis</label>
                <InputText id="ue-pic-teknis" v-model="form.request_pic_teknis" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-tkdn">Kebutuhan TKDN</label>
                <InputText id="ue-tkdn" v-model="form.request_tkdn" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="ue-bayar">Cara Pembayaran</label>
                <Textarea id="ue-bayar" v-model="form.request_cara_pembayaran" rows="2" size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <!-- Justifikasi Penunjukan (hanya metode penunjukan) -->
          <section v-if="isPenunjukan" class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-comment" aria-hidden="true"></i>Justifikasi Penunjukan</h2>
            <Message severity="info" :closable="false" class="mb-2">
              Metode penunjukan: justifikasi wajib diisi sebelum request diajukan.
            </Message>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field pld-span-2">
                <label for="ue-justifikasi">Justifikasi <span class="pld-req">*</span></label>
                <Textarea id="ue-justifikasi" v-model="form.request_justifikasi" rows="3" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-penunjukan">Penunjukan ke</label>
                <InputText id="ue-penunjukan" v-model="form.request_penunjukan_ke" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="ue-kenaikan">Potensi Kenaikan Harga</label>
                <InputText id="ue-kenaikan" v-model="form.request_potensi_kenaikan_harga" size="small" class="w-full" :disabled="!editable" />
              </div>
            </div>
          </section>

          <!-- Lingkup & Rincian -->
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-list" aria-hidden="true"></i>Lingkup &amp; Rincian</h2>
            <Message v-if="isLumpsum" severity="info" :closable="false" class="mb-2">
              Kontrak lumpsum: satu ruang lingkup dan satu baris kebutuhan. HPS = subtotal baris itu.
            </Message>
      <template v-if="isLumpsum && lingkup[0] && lingkup[0].items[0]">
        <h4 class="ue-subhead">Ruang lingkup</h4>
        <div class="ue-form-grid">
          <div class="ue-field ue-span-2">
            <label for="ue-ls-nama">Nama ruang lingkup</label>
            <InputText
              id="ue-ls-nama"
              v-model="lingkup[0].request_lingkup_nama"
              class="w-full"
              :disabled="!editable"
            />
          </div>
          <div class="ue-field ue-span-2">
            <label for="ue-ls-uraian">Uraian</label>
            <Textarea
              id="ue-ls-uraian"
              v-model="lingkup[0].request_lingkup_uraian"
              rows="3"
              class="w-full"
              :disabled="!editable"
            />
          </div>
        </div>
        <DataTable :value="lingkup[0].items" data-key="_key" size="small" class="ue-item-table">
          <Column header="Barang/Jasa">
            <template #body="{ data }">
              <InputText v-model="data.request_lingkup_item_nama" class="w-full" :disabled="!editable" />
            </template>
          </Column>
          <Column header="Qty" style="width: 7rem">
            <template #body="{ data }">
              <InputNumber
                v-model="data.request_lingkup_item_qty"
                :min="0"
                :min-fraction-digits="0"
                :max-fraction-digits="4"
                class="w-full"
                :disabled="!editable"
              />
            </template>
          </Column>
          <Column header="Satuan" style="width: 8rem">
            <template #body="{ data }">
              <InputText v-model="data.request_lingkup_item_satuan" class="w-full" :disabled="!editable" />
            </template>
          </Column>
          <Column header="Estimasi harga satuan" style="width: 11rem">
            <template #body="{ data }">
              <InputNumber
                v-model="data.request_lingkup_item_harga_satuan"
                mode="currency"
                currency="IDR"
                locale="id-ID"
                class="w-full"
                :disabled="!editable"
              />
            </template>
          </Column>
          <Column header="Subtotal" style="width: 9rem">
            <template #body="{ data }">
              <span class="ue-money">{{ money(itemSubtotal(data)) }}</span>
            </template>
          </Column>
        </DataTable>
        <p class="ue-total-hps"><strong>Total HPS/OE:</strong> {{ money(totalHps) }}</p>
      </template>

      <template v-else>
      <div class="ue-toolbar">
        <h4 class="ue-subhead">Ruang lingkup</h4>
        <Button
          v-if="editable"
          class="ml-auto"
          label="Tambah ruang lingkup"
          icon="pi pi-plus"
          severity="secondary"
          outlined
          @click="openLingkupCreate"
        />
      </div>
      <DataTable :value="lingkup" data-key="_key" size="small" class="ue-lingkup-table">
        <template #empty>
          <div class="ue-empty">Belum ada ruang lingkup. Tambahkan minimal satu sebelum mengajukan.</div>
        </template>
        <Column header="No" style="width: 3.5rem">
          <template #body="{ index }">{{ index + 1 }}</template>
        </Column>
        <Column header="Nama">
          <template #body="{ data }">{{ data.request_lingkup_nama || '—' }}</template>
        </Column>
        <Column header="Uraian">
          <template #body="{ data }">
            <span class="ue-uraian-preview">{{ uraianPreview(data.request_lingkup_uraian) }}</span>
          </template>
        </Column>
        <Column header="Rincian" style="width: 7rem">
          <template #body="{ data }">{{ (data.items || []).length }} baris</template>
        </Column>
        <Column header="Subtotal" style="width: 10rem">
          <template #body="{ data }">{{ money(lingkupSubtotal(data)) }}</template>
        </Column>
        <Column header="" style="width: 7.5rem">
          <template #body="{ index }">
            <Button
              :icon="editable ? 'pi pi-pencil' : 'pi pi-eye'"
              text
              rounded
              size="small"
              :aria-label="editable ? 'Ubah ruang lingkup' : 'Detail ruang lingkup'"
              @click="openLingkupEdit(index)"
            />
            <Button
              v-if="editable"
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              size="small"
              aria-label="Hapus ruang lingkup"
              @click="removeLingkup(index)"
            />
          </template>
        </Column>
      </DataTable>
      <p v-if="lingkup.length" class="ue-total-hps"><strong>Total HPS/OE:</strong> {{ money(totalHps) }}</p>
      </template>
          </section>

          <!-- Lampiran -->
          <section class="pld-card">
            <div class="ue-toolbar">
              <h2 class="pld-card-title m-0"><i class="pi pi-paperclip" aria-hidden="true"></i>Lampiran</h2>
              <Button v-if="hasId && can('request_dokumen_insert') && editable" class="ml-auto" label="Tambah" icon="pi pi-plus" size="small" severity="secondary" outlined @click="showDokumenForm = true" />
            </div>
            <p v-if="!hasId" class="ue-muted">Simpan draft terlebih dahulu untuk menambahkan lampiran.</p>
            <template v-else>
              <DataTable :value="detail?.dokumen || []" data-key="request_dokumen_id" size="small">
                <template #empty><div class="ue-empty">Belum ada lampiran.</div></template>
                <Column field="request_dokumen_jenis" header="Jenis" />
                <Column field="request_dokumen_nama" header="Nama"><template #body="{ data }">{{ data.request_dokumen_nama || '—' }}</template></Column>
                <Column field="request_dokumen_url" header="Tautan" />
                <Column header="" style="width: 5rem">
                  <template #body="{ data }">
                    <Button v-if="can('request_dokumen_delete') && editable" icon="pi pi-trash" severity="danger" text size="small" aria-label="Hapus lampiran" @click="deleteDokumen(data)" />
                  </template>
                </Column>
              </DataTable>
              <div v-if="showDokumenForm" class="ue-form-grid">
                <div class="ue-field">
                  <label for="ue-dok-jenis">Jenis</label>
                  <InputText id="ue-dok-jenis" v-model="dokumenForm.request_dokumen_jenis" size="small" class="w-full" />
                </div>
                <div class="ue-field">
                  <label for="ue-dok-nama">Nama</label>
                  <InputText id="ue-dok-nama" v-model="dokumenForm.request_dokumen_nama" size="small" class="w-full" />
                </div>
                <div class="ue-field ue-span-2">
                  <label for="ue-dok-url">Tautan / path</label>
                  <InputText id="ue-dok-url" v-model="dokumenForm.request_dokumen_url" size="small" class="w-full" />
                </div>
                <div class="ue-toolbar">
                  <Button label="Batal" severity="secondary" outlined size="small" @click="showDokumenForm = false" />
                  <Button label="Simpan lampiran" size="small" :loading="saving" @click="saveDokumen" />
                </div>
              </div>
            </template>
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
                <strong>Lampiran belum ditambahkan.</strong>
                <span>Tambahkan lampiran setelah draft tersimpan.</span>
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

    <AppModalDialog
      :key="lingkupDialogKey"
      v-model:visible="showLingkupDialog"
      variant="primary"
      icon="pi pi-list"
      :title="lingkupDialogTitle"
      subtitle="Nama, uraian, dan rincian kebutuhan"
      size="form"
      dialog-class="ue-dialog"
    >
      <div v-if="lingkupDraft" class="ue-form-grid">
        <div class="ue-field ue-span-2">
          <label for="ue-dlg-nama">Nama ruang lingkup <span class="pld-req">*</span></label>
          <InputText
            id="ue-dlg-nama"
            v-model="lingkupDraft.request_lingkup_nama"
            size="small"
            class="w-full"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-dlg-uraian">Uraian</label>
          <Textarea
            id="ue-dlg-uraian"
            v-model="lingkupDraft.request_lingkup_uraian"
            rows="3"
            size="small"
            class="w-full"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field ue-span-2">
          <div class="ue-toolbar">
            <span class="ue-subhead">Rincian kebutuhan</span>
            <Button
              v-if="editable"
              class="ml-auto"
              label="Tambah baris"
              icon="pi pi-plus"
              size="small"
              severity="secondary"
              outlined
              @click="addDraftItem"
            />
          </div>
          <p v-if="!(lingkupDraft.items || []).length" class="ue-empty">Belum ada rincian.</p>
          <div v-else class="ue-table-scroll">
            <table class="ue-edit-table">
              <thead>
                <tr>
                  <th scope="col">No</th>
                  <th scope="col">Barang/Jasa</th>
                  <th scope="col">Spesifikasi</th>
                  <th scope="col">Jumlah</th>
                  <th scope="col">Satuan</th>
                  <th scope="col">Harga satuan</th>
                  <th scope="col">Subtotal</th>
                  <th v-if="editable" scope="col"><span class="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, index) in lingkupDraft.items" :key="item._key">
                  <td class="ue-edit-no">{{ index + 1 }}</td>
                  <td>
                    <Select
                      :id="`ue-dlg-master-${index}`"
                      :model-value="lingkupDraft.items[index].item_id"
                      :options="mdItemOptions"
                      option-label="label"
                      option-value="item_id"
                      filter
                      show-clear
                      placeholder="Pilih master (opsional)"
                      size="small"
                      class="w-full mb-1"
                      :disabled="!editable"
                      :aria-label="`Master item baris ${index + 1}`"
                      @show="() => searchMdItem('')"
                      @filter="(e) => searchMdItem(e.value)"
                      @update:model-value="(v) => onPickMdItem(index, v)"
                    >
                      <template v-if="can('data_item_insert')" #footer>
                        <div class="ue-select-footer">
                          <Button label="Tambah item baru" icon="pi pi-plus" text size="small" class="w-full" @click="bukaItemBaru(index)" />
                        </div>
                      </template>
                    </Select>
                    <InputText
                      :id="`ue-dlg-nama-${index}`"
                      v-model="lingkupDraft.items[index].request_lingkup_item_nama"
                      size="small"
                      class="w-full"
                      placeholder="Nama barang/jasa"
                      :disabled="!editable"
                      :aria-label="`Barang atau jasa baris ${index + 1}`"
                    />
                  </td>
                  <td>
                    <InputText
                      :id="`ue-dlg-spes-${index}`"
                      v-model="lingkupDraft.items[index].request_lingkup_item_spesifikasi"
                      size="small"
                      class="w-full"
                      :disabled="!editable"
                      :aria-label="`Spesifikasi baris ${index + 1}`"
                    />
                  </td>
                  <td>
                    <InputNumber
                      :id="`ue-dlg-qty-${index}`"
                      :model-value="lingkupDraft.items[index].request_lingkup_item_qty"
                      locale="id-ID"
                      :min="0"
                      :min-fraction-digits="0"
                      :max-fraction-digits="4"
                      size="small"
                      class="w-full"
                      :disabled="!editable"
                      :aria-label="`Jumlah baris ${index + 1}`"
                      @update:model-value="(v) => setDraftItemNumber(index, 'request_lingkup_item_qty', v)"
                    />
                  </td>
                  <td>
                    <InputText
                      :id="`ue-dlg-satuan-${index}`"
                      v-model="lingkupDraft.items[index].request_lingkup_item_satuan"
                      size="small"
                      class="w-full"
                      :disabled="!editable"
                      :aria-label="`Satuan baris ${index + 1}`"
                    />
                  </td>
                  <td>
                    <InputGroup>
                      <InputGroupAddon>Rp</InputGroupAddon>
                      <InputNumber
                        :id="`ue-dlg-harga-${index}`"
                        :model-value="lingkupDraft.items[index].request_lingkup_item_harga_satuan"
                        locale="id-ID"
                        :min="0"
                        :min-fraction-digits="0"
                        :max-fraction-digits="2"
                        size="small"
                        fluid
                        :disabled="!editable"
                        :aria-label="`Harga satuan baris ${index + 1}`"
                        @update:model-value="(v) => setDraftItemNumber(index, 'request_lingkup_item_harga_satuan', v)"
                      />
                    </InputGroup>
                  </td>
                  <td class="ue-money ue-edit-sub">{{ money(draftItemSubtotal(index)) }}</td>
                  <td v-if="editable" class="ue-edit-act">
                    <Button
                      icon="pi pi-times"
                      severity="danger"
                      text
                      rounded
                      size="small"
                      aria-label="Hapus baris"
                      @click="removeDraftItem(index)"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="ue-total-hps">
            <strong>Subtotal lingkup:</strong> {{ money(draftLingkupSubtotal) }}
          </p>
        </div>
      </div>
      <template #footer>
        <Button
          :label="editable ? 'Batal' : 'Tutup'"
          severity="secondary"
          outlined
          size="small"
          @click="closeLingkupDialog"
        />
        <Button v-if="editable" label="Simpan" icon="pi pi-check" size="small" @click="applyLingkupDialog" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog tambah item baru ke master item ── -->
    <ItemBaruDialog
      v-model:visible="itemBaru.visible"
      :nama-awal="itemBaru.namaAwal"
      :saving="itemBaru.saving"
      :error="itemBaru.error"
      @save="simpanItemBaru"
    />
  </div>
</template>
