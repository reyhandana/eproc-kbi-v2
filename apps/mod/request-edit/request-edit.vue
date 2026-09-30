<script setup>
/**
 * Wizard buat/ubah request — dibuka sebagai panel/tab (`payload.request_id`).
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUserInstansi } from '@/composables/useUserInstansi';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { planAutofillPatch } from '../_shared/eprocRequestHelpers.ts';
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
/** Konteks instansi/unit dari boot. */
const { activeOrganisasi } = useUserInstansi();

/** Langkah wizard: 0 identitas … 3 tinjau. */
const STEPS = [
  { key: 'identitas', label: 'Identitas & anggaran' },
  { key: 'lingkup', label: 'Lingkup' },
  { key: 'lampiran', label: 'Lampiran' },
  { key: 'review', label: 'Tinjau' },
];

/** Opsi jenis kontrak dari master (value = kode). */
const jenisKontrakOptions = ref([]);

/** Indeks langkah aktif. */
const step = ref(0);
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
/** Opsi item plan. */
const planItemOptions = ref([]);
/** Opsi jenis pengadaan. */
const jenisPengadaanOptions = ref([]);
/** Opsi unit kerja (organisasi). */
const organisasiOptions = ref([]);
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
/** Boleh ajukan dari langkah tinjau. */
const canSubmit = computed(
  () =>
    standaloneActive.value &&
    can('request_submit') &&
    hasId.value &&
    editable.value,
);
/** Judul wizard. */
const wizardTitle = computed(() =>
  hasId.value ? 'Ubah request' : 'Buat request',
);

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
    request_lingkup_item_nama: '',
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
    items: (row.items || []).map((it) => ({
      _key: it._key || newRowKey(),
      request_lingkup_item_id: it.request_lingkup_item_id ?? null,
      request_lingkup_item_nama: it.request_lingkup_item_nama || '',
      request_lingkup_item_qty: it.request_lingkup_item_qty,
      request_lingkup_item_satuan: it.request_lingkup_item_satuan || '',
      request_lingkup_item_harga_satuan: it.request_lingkup_item_harga_satuan,
    })),
  };
}

/** Cuplikan uraian untuk kolom daftar. */
function uraianPreview(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '—';
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

/** Buka dialog tambah ruang lingkup. */
function openLingkupCreate() {
  if (isLumpsum.value) return;
  lingkupEditIndex.value = null;
  lingkupDraft.value = emptyLingkup();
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
}

/** Hapus baris rincian di dialog. */
function removeDraftItem(index) {
  if (!lingkupDraft.value) return;
  lingkupDraft.value.items.splice(index, 1);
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
      request_lingkup_item_nama: it.request_lingkup_item_nama || '',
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
        request_lingkup_item_nama: it.request_lingkup_item_nama,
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

/** Validasi langkah sebelum lanjut (tanpa hit API). */
function validateStep(index) {
  if (index === 0 && !String(form.request_judul || '').trim()) {
    toast.error('Nama kegiatan wajib diisi.');
    return false;
  }
  if (index === 1 && isPenunjukan.value && !String(form.request_justifikasi || '').trim()) {
    toast.error('Justifikasi wajib diisi untuk metode penunjukan.');
    return false;
  }
  return true;
}

/** Apakah langkah boleh diklik (anak butuh PK). */
function canGoTo(index) {
  if (index <= 1) return true;
  return hasId.value;
}

/** Pindah langkah bila diizinkan. */
function goTo(index) {
  if (!canGoTo(index)) return;
  step.value = index;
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
  try {
    const res = await module(MODULE_ID, 'request', 'plan_item_picklist', {});
    planItemOptions.value = unwrapList(res.result).map((m) => {
      const tahun = m.plan_tahun ? ` · ${m.plan_tahun}` : '';
      const saldo = money(m.plan_item_saldo);
      return {
        ...m,
        label: `${m.plan_item_nama}${tahun} · saldo ${saldo}`,
        value: m.plan_item_id,
      };
    });
  } catch {
    planItemOptions.value = [];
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

/** Simpan draf (insert atau update). */
async function saveDraft() {
  if (!validateStep(0)) return false;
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

/** Lanjut ke langkah berikutnya; simpan draf saat meninggalkan lingkup. */
async function nextStep() {
  if (!validateStep(step.value)) return;
  if (step.value === 1) {
    const ok = await saveDraft();
    if (!ok) return;
  }
  if (step.value < STEPS.length - 1) {
    if (!canGoTo(step.value + 1)) {
      toast.error('Simpan draf terlebih dahulu untuk melanjutkan.');
      return;
    }
    step.value += 1;
  }
}

/** Kembali satu langkah. */
function prevStep() {
  if (step.value > 0) step.value -= 1;
}

/** Ajukan request dari tinjau. */
async function submitRequest() {
  if (!form.request_id) return;
  const saved = await saveDraft();
  if (!saved) return;
  const ok = await confirm(
    'Ajukan request?',
    'Setelah diajukan, request terkunci sampai dikembalikan atau diputuskan.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'request', 'submit', { request_id: form.request_id });
    toast.success(res.message || 'Request diajukan.');
    notifySaved();
    closeWizard();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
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
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <div class="ue-head">
      <div>
        <h2>{{ wizardTitle }}</h2>
        <p class="ue-muted">
          Lengkapi langkah demi langkah. Lampiran tersedia setelah draf tersimpan.
        </p>
      </div>
      <Tag
        v-if="detail"
        :value="detail.request_status || 'draft'"
        :severity="detail.request_status === 'dikembalikan' ? 'contrast' : 'secondary'"
      />
    </div>

    <Message v-if="summary && !standaloneActive" severity="warn" :closable="false">
      Bentuk surat tertanam belum aktif. Wizard hanya mendukung form mandiri.
    </Message>

    <ol class="ue-steps">
      <li v-for="(s, i) in STEPS" :key="s.key">
        <button
          type="button"
          class="ue-step-btn"
          :class="{ 'is-active': step === i, 'is-done': i < step }"
          :disabled="!canGoTo(i)"
          @click="goTo(i)"
        >
          <span class="ue-step-num">{{ i + 1 }}</span>
          {{ s.label }}
        </button>
      </li>
    </ol>

    <!-- ── 0 Identitas & anggaran ── -->
    <section v-if="step === 0" class="ue-panel">
      <h3>Identitas dan anggaran</h3>
      <p class="ue-muted">
        Lengkapi data pengajuan. Pilih Plan Umum Pengadaan untuk mengisi field yang cocok.
        HPS/OE dihitung dari rincian ruang lingkup. Mode ikatan pagu: {{ summary?.plan_binding || 'loose' }}.
      </p>
      <div class="ue-form-grid">
        <h4 class="ue-subhead">Plan Umum Pengadaan</h4>
        <div class="ue-field ue-span-2">
          <label for="ue-plan">Paket RUP (sudah disetujui)</label>
          <Select
            id="ue-plan"
            v-model="form.plan_item_id"
            :options="planItemOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih paket RUP"
            class="w-full"
            filter
            show-clear
            :disabled="!editable"
            @update:model-value="onPlanItemChange"
          />
          <p class="ue-muted">
            Mengisi nama kegiatan, uraian, jenis, metode, lokasi, anggaran, PIC, dan jenis kontrak bila data plan terisi.
          </p>
        </div>
        <h4 class="ue-subhead">Pengajuan</h4>
        <div class="ue-field">
          <label for="ue-nomor">Nomor pengajuan</label>
          <InputText
            id="ue-nomor"
            v-model="form.request_nomor"
            class="w-full"
            placeholder="PR-IT-2026-0047"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field">
          <label for="ue-tanggal">Tanggal pengajuan</label>
          <DatePicker
            id="ue-tanggal"
            v-model="form.request_tanggal"
            date-format="dd MM yy"
            show-icon
            class="w-full"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field">
          <label for="ue-unit">Unit/departemen pemohon</label>
          <Select
            id="ue-unit"
            v-model="form.organisasi_id"
            :options="organisasiOptions"
            option-label="label"
            option-value="organisasi_id"
            placeholder="Pilih unit kerja"
            filter
            show-clear
            class="w-full"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field">
          <label for="ue-pic">Pemohon / PIC</label>
          <InputText id="ue-pic" v-model="form.request_pic" class="w-full" :disabled="!editable" />
        </div>

        <h4 class="ue-subhead">Kegiatan</h4>
        <div class="ue-field ue-span-2">
          <label for="ue-judul">Nama kegiatan</label>
          <InputText id="ue-judul" v-model="form.request_judul" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-deskripsi">Deskripsi</label>
          <Textarea id="ue-deskripsi" v-model="form.request_deskripsi" rows="3" class="w-full" :disabled="!editable" />
        </div>

        <h4 class="ue-subhead">Pengadaan</h4>
        <div class="ue-field">
          <label for="ue-jenis">Jenis pengadaan</label>
          <Select
            id="ue-jenis"
            v-model="form.jenis_pengadaan_id"
            :options="jenisPengadaanOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih jenis"
            class="w-full"
            filter
            show-clear
            :disabled="!editable"
          />
        </div>
        <div class="ue-field">
          <label for="ue-kategori">Kategori pengadaan</label>
          <InputText id="ue-kategori" v-model="form.request_kategori" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-metode">Metode pengadaan (request)</label>
          <Select
            id="ue-metode"
            v-model="form.metode_id"
            :options="metodeOptions"
            option-label="label"
            option-value="value"
            placeholder="Opsional — dikunci Tim Pengadaan saat membentuk paket"
            class="w-full"
            filter
            show-clear
            :disabled="!editable"
          />
        </div>

        <h4 class="ue-subhead">Anggaran</h4>
        <div class="ue-field">
          <label for="ue-sumber">Sumber anggaran</label>
          <InputText id="ue-sumber" v-model="form.request_sumber_anggaran" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-kode">Kode anggaran</label>
          <InputText id="ue-kode" v-model="form.request_kode_anggaran" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-pagu">Pagu anggaran</label>
          <InputNumber
            id="ue-pagu"
            v-model="form.request_pagu"
            mode="currency"
            currency="IDR"
            locale="id-ID"
            class="w-full"
            :min="0"
            :disabled="!editable"
          />
        </div>
        <div class="ue-field">
          <label>HPS / OE</label>
          <p class="ue-hps-value">{{ money(totalHps) }}</p>
          <p class="ue-muted">Dihitung dari rincian ruang lingkup.</p>
        </div>

        <h4 class="ue-subhead">Pelaksanaan</h4>
        <div class="ue-field">
          <label for="ue-lokasi">Lokasi pekerjaan</label>
          <InputText id="ue-lokasi" v-model="form.request_lokasi" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-target">Target pelaksanaan</label>
          <InputText id="ue-target" v-model="form.request_target_pelaksanaan" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-jangka">Jangka waktu pelaksanaan</label>
          <InputText id="ue-jangka" v-model="form.request_jangka_waktu" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-kontrak">Jenis kontrak</label>
          <Select
            id="ue-kontrak"
            :model-value="form.request_jenis_kontrak"
            :options="jenisKontrakSelectOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih jenis kontrak"
            class="w-full"
            show-clear
            :disabled="!editable"
            @update:model-value="onJenisKontrakChange"
          />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-bayar">Cara pembayaran</label>
          <Textarea id="ue-bayar" v-model="form.request_cara_pembayaran" rows="2" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-tkdn">Kebutuhan TKDN (request)</label>
          <Textarea id="ue-tkdn" v-model="form.request_tkdn" rows="2" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-pic-teknis">PIC teknis</label>
          <InputText id="ue-pic-teknis" v-model="form.request_pic_teknis" class="w-full" :disabled="!editable" />
        </div>
      </div>
    </section>

    <!-- ── 1 Lingkup ── -->
    <section v-else-if="step === 1" class="ue-panel">
      <h3>Lingkup dan justifikasi</h3>
      <p class="ue-muted">Menyimpan langkah ini akan membuat atau memperbarui draf.</p>
      <Message v-if="isPenunjukan" severity="info" :closable="false">
        Metode penunjukan: justifikasi wajib sebelum pengajuan.
      </Message>
      <Message v-if="isLumpsum" severity="info" :closable="false">
        Kontrak lumpsum: satu ruang lingkup dan satu baris kebutuhan. HPS = subtotal baris itu.
      </Message>
      <div class="ue-form-grid">
        <div class="ue-field ue-span-2">
          <label for="ue-justifikasi">Justifikasi</label>
          <Textarea id="ue-justifikasi" v-model="form.request_justifikasi" rows="3" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-penunjukan">Penunjukan ke</label>
          <InputText id="ue-penunjukan" v-model="form.request_penunjukan_ke" class="w-full" :disabled="!editable" />
        </div>
        <div class="ue-field">
          <label for="ue-kenaikan">Potensi kenaikan harga</label>
          <InputText id="ue-kenaikan" v-model="form.request_potensi_kenaikan_harga" class="w-full" :disabled="!editable" />
        </div>
      </div>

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

    <!-- ── 2 Lampiran ── -->
    <section v-else-if="step === 2" class="ue-panel">
      <div class="ue-toolbar">
        <h3>Lampiran</h3>
        <Button
          v-if="can('request_dokumen_insert') && editable"
          class="ml-auto"
          label="Tambah"
          icon="pi pi-plus"
          size="small"
          @click="showDokumenForm = true"
        />
      </div>
      <DataTable :value="detail?.dokumen || []" data-key="request_dokumen_id" size="small">
        <template #empty>
          <div class="ue-empty">Belum ada lampiran.</div>
        </template>
        <Column field="request_dokumen_jenis" header="Jenis" />
        <Column field="request_dokumen_nama" header="Nama">
          <template #body="{ data }">{{ data.request_dokumen_nama || '—' }}</template>
        </Column>
        <Column field="request_dokumen_url" header="Tautan" />
        <Column header="" style="width: 5rem">
          <template #body="{ data }">
            <Button
              v-if="can('request_dokumen_delete') && editable"
              icon="pi pi-trash"
              severity="danger"
              text
              size="small"
              aria-label="Hapus lampiran"
              @click="deleteDokumen(data)"
            />
          </template>
        </Column>
      </DataTable>
      <div v-if="showDokumenForm" class="ue-form-grid">
        <div class="ue-field">
          <label for="ue-dok-jenis">Jenis</label>
          <InputText id="ue-dok-jenis" v-model="dokumenForm.request_dokumen_jenis" class="w-full" />
        </div>
        <div class="ue-field">
          <label for="ue-dok-nama">Nama</label>
          <InputText id="ue-dok-nama" v-model="dokumenForm.request_dokumen_nama" class="w-full" />
        </div>
        <div class="ue-field ue-span-2">
          <label for="ue-dok-url">Tautan / path</label>
          <InputText id="ue-dok-url" v-model="dokumenForm.request_dokumen_url" class="w-full" />
        </div>
        <div class="ue-toolbar">
          <Button label="Batal" severity="secondary" outlined size="small" @click="showDokumenForm = false" />
          <Button label="Simpan lampiran" size="small" :loading="saving" @click="saveDokumen" />
        </div>
      </div>
    </section>

    <!-- ── 3 Tinjau ── -->
    <section v-else class="ue-panel">
      <h3>Tinjau sebelum diajukan</h3>
      <p class="ue-muted">Periksa ringkasan. Anda masih dapat kembali ke langkah sebelumnya.</p>
      <div class="ue-review">
        <article class="ue-review-card ue-span-2">
          <h4>Identitas & anggaran</h4>
          <dl class="ue-dl">
            <dt>Plan Umum Pengadaan</dt>
            <dd>{{ planLabel() }}</dd>
            <dt>Nomor pengajuan</dt>
            <dd>{{ form.request_nomor || '—' }}</dd>
            <dt>Tanggal pengajuan</dt>
            <dd>{{ tanggalLabel(form.request_tanggal) }}</dd>
            <dt>Unit/departemen pemohon</dt>
            <dd>{{ organisasiLabel() }}</dd>
            <dt>Pemohon / PIC</dt>
            <dd>{{ form.request_pic || '—' }}</dd>
            <dt>Nama kegiatan</dt>
            <dd>{{ form.request_judul || '—' }}</dd>
            <dt>Jenis pengadaan</dt>
            <dd>{{ jenisPengadaanLabel() }}</dd>
            <dt>Kategori pengadaan</dt>
            <dd>{{ form.request_kategori || '—' }}</dd>
            <dt>Metode pengadaan (request)</dt>
            <dd>{{ metodeLabel() }}</dd>
            <dt>Sumber anggaran</dt>
            <dd>{{ form.request_sumber_anggaran || '—' }}</dd>
            <dt>Kode anggaran</dt>
            <dd>{{ form.request_kode_anggaran || '—' }}</dd>
            <dt>Pagu anggaran</dt>
            <dd>{{ money(form.request_pagu) }}</dd>
            <dt>HPS / OE</dt>
            <dd>{{ money(totalHps) }}</dd>
            <dt>Lokasi pekerjaan</dt>
            <dd>{{ form.request_lokasi || '—' }}</dd>
            <dt>Target pelaksanaan</dt>
            <dd>{{ form.request_target_pelaksanaan || '—' }}</dd>
            <dt>Jangka waktu pelaksanaan</dt>
            <dd>{{ form.request_jangka_waktu || '—' }}</dd>
            <dt>Jenis kontrak</dt>
            <dd>{{ form.request_jenis_kontrak || '—' }}</dd>
            <dt>Cara pembayaran</dt>
            <dd>{{ form.request_cara_pembayaran || '—' }}</dd>
            <dt>Kebutuhan TKDN</dt>
            <dd>{{ form.request_tkdn || '—' }}</dd>
            <dt>PIC teknis</dt>
            <dd>{{ form.request_pic_teknis || '—' }}</dd>
          </dl>
        </article>
        <article class="ue-review-card ue-span-2">
          <h4>Lingkup</h4>
          <p v-if="lingkup.length === 0" class="ue-muted">Belum ada ruang lingkup.</p>
          <dl v-else class="ue-dl">
            <template v-for="(row, i) in lingkup" :key="row._key">
              <dt>{{ row.request_lingkup_nama || `Lingkup ${i + 1}` }}</dt>
              <dd>{{ (row.items || []).length }} baris · {{ money(lingkupSubtotal(row)) }}</dd>
            </template>
            <dt>Justifikasi</dt>
            <dd>{{ form.request_justifikasi || '—' }}</dd>
            <dt>Total HPS/OE</dt>
            <dd>{{ money(totalHps) }}</dd>
          </dl>
        </article>
        <article class="ue-review-card">
          <h4>Kelengkapan</h4>
          <dl class="ue-dl">
            <dt>Lampiran</dt>
            <dd>{{ (detail?.dokumen || []).length }} berkas</dd>
          </dl>
        </article>
      </div>
    </section>

    <div class="ue-footer">
      <Button label="Batal" severity="secondary" outlined @click="closeWizard" />
      <Button
        v-if="editable && standaloneActive"
        label="Simpan draf"
        severity="secondary"
        :loading="saving"
        :disabled="loading"
        @click="saveDraft"
      />
      <Button v-if="step > 0" label="Kembali" severity="secondary" outlined :disabled="saving" @click="prevStep" />
      <Button
        v-if="step < STEPS.length - 1"
        label="Lanjut"
        icon="pi pi-arrow-right"
        icon-pos="right"
        :loading="saving"
        @click="nextStep"
      />
      <Button
        v-if="step === STEPS.length - 1 && canSubmit"
        label="Ajukan"
        icon="pi pi-send"
        :loading="saving"
        @click="submitRequest"
      />
    </div>

    <AppModalDialog
      :key="lingkupDialogKey"
      v-model:visible="showLingkupDialog"
      variant="primary"
      icon="pi pi-list"
      :title="lingkupDialogTitle"
      subtitle="Nama, uraian, dan rincian kebutuhan"
      size="form"
      maximizable
    >
      <div v-if="lingkupDraft" class="ue-form-grid">
        <div class="ue-field ue-span-2">
          <label for="ue-dlg-nama">Nama ruang lingkup</label>
          <InputText
            id="ue-dlg-nama"
            v-model="lingkupDraft.request_lingkup_nama"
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
          <DataTable :value="lingkupDraft.items" data-key="_key" size="small" class="ue-item-table">
            <template #empty>
              <div class="ue-empty">Belum ada rincian.</div>
            </template>
            <Column header="No" style="width: 3rem">
              <template #body="{ index }">{{ index + 1 }}</template>
            </Column>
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
            <Column v-if="editable" header="" style="width: 3.5rem">
              <template #body="{ index }">
                <Button
                  icon="pi pi-times"
                  severity="danger"
                  text
                  rounded
                  aria-label="Hapus baris"
                  @click="removeDraftItem(index)"
                />
              </template>
            </Column>
          </DataTable>
          <p class="ue-total-hps">
            <strong>Subtotal lingkup:</strong> {{ money(lingkupSubtotal(lingkupDraft)) }}
          </p>
        </div>
      </div>
      <template #footer>
        <Button
          :label="editable ? 'Batal' : 'Tutup'"
          severity="secondary"
          outlined
          @click="closeLingkupDialog"
        />
        <Button v-if="editable" label="Simpan" icon="pi pi-check" @click="applyLingkupDialog" />
      </template>
    </AppModalDialog>
  </div>
</template>
