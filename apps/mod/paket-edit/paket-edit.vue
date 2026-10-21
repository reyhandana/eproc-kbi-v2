<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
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
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { EPROC_KATEGORI_OPTIONS } from '../_shared/eprocKategoriOptions.ts';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import RefStatusTag from './components/RefStatusTag.vue';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './paket-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule (buat: proc_req_ids; ubah: paket_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-edit';

// Dispatcher API + toast + konfirmasi + formatter + store tab
const { module } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// KONSTANTA
// ============================================================
/** Tab form berurutan; `needsSaved` = baru terbuka setelah draft pertama tersimpan. */
const TABS = [
  { id: 'informasi', label: 'Informasi', icon: 'pi pi-file' },
  { id: 'sumber', label: 'Sumber & Item', icon: 'pi pi-list' },
  { id: 'klasifikasi', label: 'Klasifikasi', icon: 'pi pi-tag', needsSaved: true },
  { id: 'anggaran', label: 'Anggaran', icon: 'pi pi-wallet', needsSaved: true },
  { id: 'jadwal', label: 'Jadwal', icon: 'pi pi-calendar', needsSaved: true },
  { id: 'persyaratan', label: 'Persyaratan & Dokumen', icon: 'pi pi-check-square', needsSaved: true },
  { id: 'tim', label: 'Tim & Penyedia', icon: 'pi pi-users', needsSaved: true },
];
/** Opsi statis. */
/** Opsi kategori — SSOT `_shared/eprocKategoriOptions`. */
const KATEGORI_OPTIONS = [...EPROC_KATEGORI_OPTIONS];

// ============================================================
// STATE
// ============================================================
/** Id paket tersimpan (null = belum disimpan sebagai draft). */
const paketId = ref(null);
/** Bundel paket_get terakhir (untuk status/kode/metode). */
const bundle = ref(null);
/** Tab aktif, status muat, status simpan. */
const activeTab = ref('informasi');
const loading = ref(false);
const saving = ref(false);
/** Error muat halaman + galat simpan di atas form. */
const pageError = ref('');
const formError = ref('');
/** Bagian kelengkapan yang dibuka. */
const openSection = ref({});

/** Isian header paket. */
const form = reactive({
  paket_judul: '',
  paket_deskripsi: '',
  paket_pic_user_id: null,
  jenis_pengadaan_id: null,
  evaluasi_metode_id: null,
  kategori: '',
  jenis_kontrak: null,
  lokasi: '',
  kbli: [],
  paket_tkdn: null,
  paket_pagu: null,
  sumber_anggaran: '',
  kode_anggaran: '',
  tgl_mulai: null,
  tgl_selesai: null,
});

/** Item paket (harga & spesifikasi dapat diubah; jumlah mengikuti sumber). */
const items = ref([]);
/** ProcReq sumber terpilih (buat: dari daftar; ubah: dari bundel). */
const selectedProcReqIds = ref([]);
/** Jadwal tahapan tersimpan, persyaratan, dokumen. */
const tahap = ref([]);
const persyaratan = ref([]);
const dokumen = ref([]);
/** Tim (user_id per peran) dan penyedia diundang. */
const timPengadaan = ref([]);
const timUser = ref([]);
const vendorIds = ref([]);

/** Picklist master. */
const procReqRows = ref([]);
const metodeRows = ref([]);
const jenisOptions = ref([]);
const kontrakOptions = ref([]);
const evaluasiOptions = ref([]);
const userOptions = ref([]);
const vendorOptions = ref([]);
const kbliOptions = ref([]);

// ============================================================
// COMPUTED
// ============================================================
/** Sudah tersimpan sebagai draft. */
const hasId = computed(() => Boolean(paketId.value));
/** Status untuk badge (draft bila baru). */
const headerStatus = computed(() => bundle.value?.paket_status || 'draft');
/** Boleh diubah (baru = boleh; selain itu hanya draft). */
const editable = computed(() => !hasId.value || String(bundle.value?.paket_status) === 'draft');
/** Judul form. */
const formTitle = computed(() => (hasId.value ? 'Ubah Paket Pengadaan' : 'Bentuk Paket Pengadaan'));
/** Subjudul: kode paket bila sudah ada. */
const formSubtitle = computed(() =>
  bundle.value?.paket_kode ? `${bundle.value.paket_kode} — draft paket pengadaan` : 'Wadah Procurement Request yang sudah disetujui menjadi satu paket pengadaan.',
);
/** Total HPS = Σ subtotal item (tersimpan) atau Σ HPS ProcReq terpilih (belum disimpan). */
const totalHps = computed(() => {
  if (hasId.value) return Math.round(items.value.reduce((a, it) => a + itemSubtotal(it), 0) * 100) / 100;
  return Math.round(selectedRows.value.reduce((a, r) => a + Number(r.hps ?? 0), 0) * 100) / 100;
});
/** Baris ProcReq terpilih. */
const selectedRows = computed(() => procReqRows.value.filter((r) => selectedProcReqIds.value.includes(r.proc_req_id)));
/** Metode paket: dari paket tersimpan atau ProcReq pertama terpilih. */
const metodeId = computed(() => bundle.value?.metode_id ?? selectedRows.value[0]?.metode_id ?? null);
/** Nama metode untuk tampilan. */
const metodeNama = computed(() => bundle.value?.metode?.metode_nama ?? selectedRows.value[0]?.metode_nama ?? '');
/** Tab terbuka (tab lanjutan terkunci sebelum draft tersimpan). */
const tabLocked = (t) => Boolean(t.needsSaved) && !hasId.value;

/** Nilai untuk aturan kelengkapan/validasi (form-rules.ts). */
const ruleValues = computed(() => ({
  ...form,
  metode_id: metodeId.value,
  proc_req_count: selectedProcReqIds.value.length,
  item_count: hasId.value ? items.value.length : selectedRows.value.reduce((a, r) => a + Number(r.jumlah_item ?? 0), 0),
  hps: totalHps.value,
  tahap_count: tahap.value.length,
  persyaratan_count: persyaratan.value.length,
  tim_count: timPengadaan.value.length + timUser.value.length,
  vendor_count: vendorIds.value.length,
}));
/** Kelengkapan per tab + persen. */
const completeness = computed(() => evaluateForm(ruleValues.value));

/** Baris Ringkasan live. */
const summaryRows = computed(() => [
  { icon: 'pi pi-file', label: 'Judul', value: form.paket_judul },
  { icon: 'pi pi-cog', label: 'Metode', value: metodeNama.value },
  { icon: 'pi pi-clipboard', label: 'Procurement Request', value: selectedProcReqIds.value.length ? `${selectedProcReqIds.value.length} sumber` : '' },
  { icon: 'pi pi-calculator', label: 'HPS', value: totalHps.value > 0 ? formatRupiah(totalHps.value) : '' },
  { icon: 'pi pi-calendar', label: 'Tahapan', value: tahap.value.length ? `${tahap.value.length} tahap` : '' },
  { icon: 'pi pi-building', label: 'Penyedia diundang', value: vendorIds.value.length ? `${vendorIds.value.length} penyedia` : '' },
]);

// ============================================================
// HELPERS
// ============================================================
/** Subtotal item = qty × harga satuan. */
function itemSubtotal(it) {
  return Math.round(Number(it.qty || 0) * Number(it.harga_satuan || 0) * 100) / 100;
}

/** Kunci baris lokal untuk v-for. */
function newKey() {
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Tanggal/waktu → string ISO untuk server (null bila kosong). */
function toIso(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString();
  return String(val);
}

/** String ISO/date → Date lokal (null bila kosong). */
function fromIso(val) {
  if (!val) return null;
  const d = new Date(String(val).length === 10 ? `${val}T00:00:00` : val);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Tutup tab form ini. */
function closeForm() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Beritahu modul daftar agar memuat ulang (dan membuka detail bila diminta). */
function notifySaved(openDetail) {
  window.dispatchEvent(new CustomEvent('fw:paket-saved', { detail: { paket_id: paketId.value, open_detail: openDetail } }));
}

/** Buka/tutup rincian isian kosong satu bagian kelengkapan. */
function toggleSection(key) {
  openSection.value = { ...openSection.value, [key]: !openSection.value[key] };
}

/** Pindah tab maju/mundur (melewati tab terkunci). */
function stepTab(dir) {
  const i = TABS.findIndex((t) => t.id === activeTab.value);
  const next = TABS[i + dir];
  if (next && !tabLocked(next)) activeTab.value = next.id;
}

/** Pilih tab bila tidak terkunci. */
function selectTab(t) {
  if (tabLocked(t)) {
    toast.info('Simpan draft terlebih dahulu. Isian lain terisi otomatis dari Procurement Request.');
    return;
  }
  activeTab.value = t.id;
}

/** ProcReq tidak bisa dipilih bila metodenya berbeda dari pilihan pertama. */
function procReqDisabled(r) {
  const first = selectedRows.value[0];
  return Boolean(first) && r.metode_id !== first.metode_id && !selectedProcReqIds.value.includes(r.proc_req_id);
}

/** Panggil picklist; kegagalan → daftar kosong. */
async function pick(action, params = {}) {
  try {
    const res = await module(MODULE_ID, 'paket', action, params);
    return unwrapList(res.result);
  } catch {
    return [];
  }
}

// ============================================================
// MUAT DATA
// ============================================================
/** Muat picklist master sekali di awal. */
async function loadPicklists() {
  const [jen, kon, eva, usr, ven, kbl] = await Promise.all([
    pick('jenis_pengadaan_picklist'),
    pick('jenis_kontrak_picklist'),
    pick('evaluasi_metode_picklist'),
    pick('user_picklist'),
    pick('vendor_picklist'),
    pick('kbli_picklist'),
  ]);
  jenisOptions.value = jen.map((j) => ({ label: j.jenis_pengadaan_nama, value: j.jenis_pengadaan_id }));
  kontrakOptions.value = kon.map((k) => ({ label: k.jenis_kontrak, value: k.jenis_kontrak_kode }));
  evaluasiOptions.value = eva.map((e) => ({ label: e.evaluasi_metode_nama, value: e.evaluasi_metode_id }));
  userOptions.value = usr.map((u) => ({ label: u.nama || u.username, value: u.user_id }));
  vendorOptions.value = ven.map((v) => ({ label: `${v.vendor_nama}${v.vendor_npwp ? ` — ${v.vendor_npwp}` : ''}`, value: v.vendor_id }));
  kbliOptions.value = kbl.map((k) => ({ label: `${k.kbli_kode} — ${k.kbli_nama}`, value: k.kbli_kode }));
}

/** Cari ulang KBLI di server menurut kata kunci filter. */
async function searchKbli(keyword) {
  const rows = await pick('kbli_picklist', { keyword: keyword || undefined });
  const keep = kbliOptions.value.filter((o) => form.kbli.includes(o.value));
  const found = rows.map((k) => ({ label: `${k.kbli_kode} — ${k.kbli_nama}`, value: k.kbli_kode }));
  kbliOptions.value = [...keep, ...found.filter((f) => !keep.some((k) => k.value === f.value))];
}

/** Cari ulang pengguna untuk anggota tim. */
async function searchUser(keyword) {
  const rows = await pick('user_picklist', { keyword: keyword || undefined });
  const keep = userOptions.value.filter((o) => timPengadaan.value.includes(o.value) || timUser.value.includes(o.value) || o.value === form.paket_pic_user_id);
  const found = rows.map((u) => ({ label: u.nama || u.username, value: u.user_id }));
  userOptions.value = [...keep, ...found.filter((f) => !keep.some((k) => k.value === f.value))];
}

/** Isi form dari bundel paket_get. */
function applyBundle(b) {
  bundle.value = b;
  paketId.value = b.paket_id;
  for (const key of Object.keys(form)) {
    if (key in b && b[key] != null) form[key] = Array.isArray(form[key]) ? [...b[key]] : b[key];
  }
  form.paket_pagu = b.paket_pagu != null ? Number(b.paket_pagu) : null;
  form.paket_tkdn = b.paket_tkdn != null ? Number(b.paket_tkdn) : null;
  form.kbli = Array.isArray(b.detail?.paket_kbli) ? [...b.detail.paket_kbli] : [];
  form.tgl_mulai = fromIso(b.detail?.paket_tanggal_mulai);
  form.tgl_selesai = fromIso(b.detail?.paket_tanggal_selesai);
  items.value = (b.items ?? []).map((it) => ({
    _key: it.paket_item_id,
    paket_item_id: it.paket_item_id,
    nama: it.nama,
    spesifikasi: it.spesifikasi || '',
    qty: Number(it.qty),
    satuan: it.satuan || '',
    harga_satuan: Number(it.harga_satuan),
  }));
  selectedProcReqIds.value = (b.proc_reqs ?? []).filter((p) => p.aktif).map((p) => p.proc_req_id);
  tahap.value = (b.tahapan ?? []).map((t) => ({
    _key: t.paket_tahap_id,
    paket_tahap_id: t.paket_tahap_id,
    tahap_nama: t.tahap_nama,
    mulai: fromIso(t.paket_tahap_mulai),
    selesai: fromIso(t.paket_tahap_selesai),
    keterangan: t.paket_tahap_keterangan || '',
  }));
  persyaratan.value = (b.persyaratan ?? []).map((s) => ({ _key: s.paket_persyaratan_id, nama: s.nama, wajib: Boolean(s.wajib), dipilih: s.dipilih !== false, keterangan: s.keterangan || '' }));
  // Hanya dokumen bebas ("lainnya") yang diedit dari form; dokumen proses dikelola di ruang kerja tahap.
  dokumen.value = (b.dokumen ?? [])
    .filter((d) => d.paket_dokumen_jenis === 'lainnya')
    .map((d) => ({ _key: d.paket_dokumen_id, jenis: d.paket_dokumen_label || '', nomor: d.paket_dokumen_nomor || '', nama: d.paket_dokumen_nama || '', tanggal: fromIso(d.paket_dokumen_tanggal), url: d.paket_dokumen_url || '', publik: Boolean(d.paket_dokumen_publik) }));
  timPengadaan.value = (b.tim ?? []).filter((t) => t.peran === 'pengadaan').map((t) => t.user_id);
  timUser.value = (b.tim ?? []).filter((t) => t.peran === 'user').map((t) => t.user_id);
  vendorIds.value = (b.vendors ?? []).map((v) => v.vendor_id);
  // Pastikan pilihan tersimpan muncul di Select/MultiSelect walau di luar hasil picklist.
  for (const t of b.tim ?? []) {
    if (!userOptions.value.some((o) => o.value === t.user_id)) userOptions.value.push({ label: t.nama || t.username || t.user_id, value: t.user_id });
  }
  if (form.paket_pic_user_id && !userOptions.value.some((o) => o.value === form.paket_pic_user_id)) {
    userOptions.value.push({ label: form.paket_pic_user_id, value: form.paket_pic_user_id });
  }
  for (const v of b.vendors ?? []) {
    if (!vendorOptions.value.some((o) => o.value === v.vendor_id)) vendorOptions.value.push({ label: v.vendor_nama || v.vendor_id, value: v.vendor_id });
  }
  for (const k of form.kbli) {
    if (!kbliOptions.value.some((o) => o.value === k)) kbliOptions.value.push({ label: k, value: k });
  }
}

/** Muat ulang bundel dari server. */
async function reload() {
  if (!paketId.value) return;
  const res = await module(MODULE_ID, 'paket', 'get', { paket_id: paketId.value });
  applyBundle(res?.result?.result ?? res?.result ?? res);
}

/** Boot: picklist + muat paket (ubah) atau ProcReq terpilih (buat). */
async function boot() {
  loading.value = true;
  pageError.value = '';
  try {
    await loadPicklists();
    const id = String(props.payload?.paket_id ?? '').trim();
    if (id) {
      paketId.value = id;
      procReqRows.value = await pick('proc_req_picklist', { exclude_paket_id: id });
      await reload();
    } else {
      procReqRows.value = await pick('proc_req_picklist');
      const ids = Array.isArray(props.payload?.proc_req_ids) ? props.payload.proc_req_ids : [];
      selectedProcReqIds.value = ids.filter((x) => procReqRows.value.some((r) => r.proc_req_id === x));
      const first = procReqRows.value.find((r) => r.proc_req_id === selectedProcReqIds.value[0]);
      if (first && !form.paket_judul) form.paket_judul = first.proc_req_judul;
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Isi judul otomatis dari ProcReq pertama bila masih kosong. */
function onProcReqChange() {
  if (!form.paket_judul && selectedRows.value[0]) form.paket_judul = selectedRows.value[0].proc_req_judul;
}

// ============================================================
// PERSYARATAN, DOKUMEN
// ============================================================
/** Tambah baris persyaratan / dokumen kosong. */
function addSyarat() {
  persyaratan.value.push({ _key: newKey(), nama: '', wajib: false, dipilih: true, keterangan: '' });
}
function addDokumen() {
  dokumen.value.push({ _key: newKey(), jenis: '', nomor: '', nama: '', tanggal: null, url: '', publik: false });
}

// ============================================================
// SIMPAN
// ============================================================
/** Payload untuk paket_update (draft tersimpan). */
function buildUpdatePayload() {
  return {
    paket_id: paketId.value,
    paket_judul: String(form.paket_judul ?? '').trim(),
    paket_deskripsi: form.paket_deskripsi,
    paket_pic_user_id: form.paket_pic_user_id,
    jenis_pengadaan_id: form.jenis_pengadaan_id,
    evaluasi_metode_id: form.evaluasi_metode_id,
    kategori: form.kategori,
    jenis_kontrak: form.jenis_kontrak,
    lokasi: form.lokasi,
    sumber_anggaran: form.sumber_anggaran,
    kode_anggaran: form.kode_anggaran,
    paket_pagu: form.paket_pagu,
    paket_tkdn: form.paket_tkdn,
    kbli: form.kbli,
    tgl_mulai: toIso(form.tgl_mulai)?.slice(0, 10) ?? null,
    tgl_selesai: toIso(form.tgl_selesai)?.slice(0, 10) ?? null,
    items: items.value.map((it) => ({ paket_item_id: it.paket_item_id, spesifikasi: it.spesifikasi, harga_satuan: it.harga_satuan })),
    tahap: tahap.value.map((t) => ({ paket_tahap_id: t.paket_tahap_id, mulai: toIso(t.mulai), selesai: toIso(t.selesai), keterangan: t.keterangan })),
    persyaratan: persyaratan.value.filter((s) => String(s.nama).trim() !== '').map((s) => ({ nama: s.nama, wajib: s.wajib, dipilih: s.dipilih, keterangan: s.keterangan })),
    dokumen: dokumen.value.filter((d) => String(d.jenis).trim() !== '').map((d) => ({ ...d, tanggal: toIso(d.tanggal)?.slice(0, 10) ?? null })),
    tim: [...timPengadaan.value.map((u) => ({ user_id: u, peran: 'pengadaan' })), ...timUser.value.map((u) => ({ user_id: u, peran: 'user' }))],
    vendor_ids: vendorIds.value,
  };
}

/** Simpan ke server (bentuk paket atau ubah draft); true bila berhasil. */
async function persist() {
  if (!editable.value) {
    formError.value = 'Paket sudah diumumkan atau diproses sehingga datanya tidak dapat diubah.';
    return false;
  }
  saving.value = true;
  try {
    if (!paketId.value) {
      const res = await module(MODULE_ID, 'paket', 'insert', {
        proc_req_ids: selectedProcReqIds.value,
        paket_judul: String(form.paket_judul ?? '').trim(),
        paket_deskripsi: form.paket_deskripsi,
        paket_pic_user_id: form.paket_pic_user_id,
        jenis_pengadaan_id: form.jenis_pengadaan_id,
        evaluasi_metode_id: form.evaluasi_metode_id,
      });
      paketId.value = res?.result?.paket_id ?? res?.result?.result?.paket_id ?? null;
    } else {
      await module(MODULE_ID, 'paket', 'update', buildUpdatePayload());
    }
    await reload();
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
  // Paket baru belum punya tahapan (terbentuk saat draft disimpan), jadi diperiksa sebagai draf.
  const err = validateForSave(ruleValues.value, hasId.value ? mode : 'draft');
  if (err) {
    formError.value = err;
    return;
  }
  if (mode === 'lanjut' && !(await confirm('Simpan dan lanjutkan?', 'Paket disimpan lalu halaman detail dibuka untuk diumumkan.', 'Ya, lanjutkan'))) {
    return;
  }
  const wasNew = !paketId.value;
  if (!(await persist())) return;
  toast.success(wasNew ? 'Paket dibentuk sebagai draft.' : 'Paket disimpan.');
  if (mode === 'lanjut') {
    closeForm();
    notifySaved(true);
    await modulesStore.openModule('paket');
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(boot);
</script>

<template>
  <div class="module-paket-edit">
    <!-- ── Header form ── -->
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-box" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">{{ formSubtitle }}</p>
      </div>
      <RefStatusTag :status="headerStatus" class="re-head-status" />
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="re-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
      <Message v-if="!editable" severity="info" :closable="false">
        Paket sudah diumumkan atau diproses sehingga datanya tidak dapat diubah.
      </Message>

      <!-- ── Strip tab bernomor ── -->
      <nav v-if="!loading" class="pe-tabs" aria-label="Tab paket pengadaan">
        <button
          v-for="(t, i) in TABS"
          :key="t.id"
          type="button"
          class="pe-tab"
          :class="{ 'pe-tab--on': activeTab === t.id, 'pe-tab--lock': tabLocked(t) }"
          :aria-current="activeTab === t.id ? 'step' : undefined"
          @click="selectTab(t)"
        >
          <span class="pe-tab-num">{{ i + 1 }}</span>
          <i :class="t.icon" aria-hidden="true"></i>
          <span>{{ t.label }}</span>
        </button>
      </nav>

      <div v-if="!loading" class="pld-grid">
        <!-- ── Kolom kiri: isi tab aktif ── -->
        <div class="pld-main">
          <!-- 1 Informasi -->
          <section v-if="activeTab === 'informasi'" class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Paket</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field pld-span-2">
                <label for="pe-judul">Judul Paket <span class="pld-req">*</span></label>
                <InputText id="pe-judul" v-model="form.paket_judul" maxlength="255" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="pe-deskripsi">Deskripsi</label>
                <Textarea id="pe-deskripsi" v-model="form.paket_deskripsi" rows="3" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label for="pe-pic">Penanggung Jawab</label>
                <Select id="pe-pic" v-model="form.paket_pic_user_id" :options="userOptions" option-label="label" option-value="value" filter show-clear placeholder="Pilih penanggung jawab" size="small" class="w-full" :disabled="!editable" @filter="(e) => searchUser(e.value)" />
              </div>
              <div class="pld-field">
                <label>Unit</label>
                <p class="pe-hps">{{ bundle?.unit_nama || selectedRows[0]?.unit_nama || '—' }}</p>
                <small class="pld-hint">Mengikuti unit pada Procurement Request sumber.</small>
              </div>
            </div>
          </section>

          <!-- 2 Sumber & Item -->
          <template v-else-if="activeTab === 'sumber'">
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-clipboard" aria-hidden="true"></i>Procurement Request Sumber</h2>
              <div v-if="!hasId" class="pld-field">
                <label for="pe-pr">Procurement Request disetujui <span class="pld-req">*</span></label>
                <MultiSelect
                  id="pe-pr"
                  v-model="selectedProcReqIds"
                  :options="procReqRows"
                  :option-label="(o) => `${o.proc_req_nomor || 'PR'} — ${o.proc_req_judul}`"
                  option-value="proc_req_id"
                  :option-disabled="procReqDisabled"
                  filter
                  display="chip"
                  placeholder="Pilih Procurement Request"
                  size="small"
                  class="w-full"
                  @change="onProcReqChange"
                />
                <small class="pld-hint">Beberapa Procurement Request dapat digabung dalam satu paket bila metode pengadaannya sama.</small>
              </div>
              <ul v-if="selectedRows.length || hasId" class="pe-chips mt-2">
                <li v-for="r in hasId ? (bundle?.proc_reqs ?? []) : selectedRows" :key="r.proc_req_id" class="pe-chip">
                  <span>{{ r.proc_req_nomor }} — {{ r.proc_req_judul }}</span>
                </li>
              </ul>
              <p v-if="hasId" class="pld-hint mt-2">Sumber paket tidak dapat diganti. Batalkan atau tender ulang paket bila sumber perlu berubah.</p>
            </section>
            <section v-if="hasId" class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-list" aria-hidden="true"></i>Item Pengadaan</h2>
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="items" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada item.</div></template>
                  <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                  <Column header="Item" style="min-width: 14rem">
                    <template #body="{ data }">
                      <strong>{{ data.nama }}</strong>
                      <InputText v-model="data.spesifikasi" size="small" class="w-full mt-1" placeholder="Spesifikasi" :disabled="!editable" />
                    </template>
                  </Column>
                  <Column header="Jumlah" style="width: 8rem"><template #body="{ data }">{{ data.qty }} {{ data.satuan }}</template></Column>
                  <Column header="Harga Satuan" style="width: 11rem">
                    <template #body="{ data }"><InputNumber v-model="data.harga_satuan" :min="0" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" :disabled="!editable" /></template>
                  </Column>
                  <Column header="Subtotal" style="width: 9rem"><template #body="{ data }"><strong>{{ formatRupiah(itemSubtotal(data)) }}</strong></template></Column>
                </DataTable>
              </div>
              <p class="pe-total">Total HPS: <strong>{{ formatRupiah(totalHps) }}</strong></p>
            </section>
            <section v-else class="pld-card">
              <p class="pe-empty">Item, jadwal, dan persyaratan akan disalin dari Procurement Request sumber saat draft disimpan. Total HPS sementara: <strong>{{ formatRupiah(totalHps) }}</strong></p>
            </section>
          </template>

          <!-- 3 Klasifikasi & Kualifikasi -->
          <template v-else-if="activeTab === 'klasifikasi'">
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-tag" aria-hidden="true"></i>Klasifikasi Pengadaan</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label>Metode Pengadaan</label>
                  <p class="pe-hps">{{ metodeNama || '—' }}</p>
                  <small class="pld-hint">Metode dikunci mengikuti Procurement Request sumber.</small>
                </div>
                <div class="pld-field">
                  <label for="pe-jenis">Jenis Pengadaan</label>
                  <Select id="pe-jenis" v-model="form.jenis_pengadaan_id" :options="jenisOptions" option-label="label" option-value="value" filter show-clear placeholder="Pilih jenis" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-kategori">Kategori</label>
                  <Select id="pe-kategori" v-model="form.kategori" :options="KATEGORI_OPTIONS" show-clear editable placeholder="Pilih / ketik kategori" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-kontrak">Jenis Kontrak</label>
                  <Select id="pe-kontrak" v-model="form.jenis_kontrak" :options="kontrakOptions" option-label="label" option-value="value" show-clear placeholder="Pilih jenis kontrak" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-eval">Profil Evaluasi</label>
                  <Select id="pe-eval" v-model="form.evaluasi_metode_id" :options="evaluasiOptions" option-label="label" option-value="value" filter show-clear placeholder="Ikuti default metode" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-lokasi">Lokasi Pekerjaan</label>
                  <InputText id="pe-lokasi" v-model="form.lokasi" size="small" class="w-full" :disabled="!editable" />
                </div>
              </div>
            </section>
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-verified" aria-hidden="true"></i>Kualifikasi Penyedia</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field pld-span-2">
                  <label for="pe-kbli">KBLI</label>
                  <MultiSelect id="pe-kbli" v-model="form.kbli" :options="kbliOptions" option-label="label" option-value="value" filter display="chip" placeholder="Cari kode atau nama KBLI" size="small" class="w-full" :disabled="!editable" @filter="(e) => searchKbli(e.value)" />
                </div>
                <div class="pld-field">
                  <label for="pe-tkdn">TKDN (%)</label>
                  <InputNumber id="pe-tkdn" v-model="form.paket_tkdn" :min="0" :max="100" :max-fraction-digits="2" size="small" class="w-full" :disabled="!editable" />
                </div>
              </div>
            </section>
          </template>

          <!-- 4 Anggaran -->
          <section v-else-if="activeTab === 'anggaran'" class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Anggaran</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="pe-pagu">Pagu Anggaran</label>
                <InputNumber id="pe-pagu" v-model="form.paket_pagu" :min="0" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" :disabled="!editable" />
              </div>
              <div class="pld-field">
                <label>HPS / OE</label>
                <p class="pe-hps">{{ formatRupiah(totalHps) }}</p>
                <small class="pld-hint">Dihitung otomatis dari item pada tab Sumber &amp; Item.</small>
              </div>
              <div class="pld-field"><label for="pe-sumber">Sumber Anggaran</label><InputText id="pe-sumber" v-model="form.sumber_anggaran" size="small" class="w-full" :disabled="!editable" /></div>
              <div class="pld-field"><label for="pe-kode">Kode Anggaran</label><InputText id="pe-kode" v-model="form.kode_anggaran" size="small" class="w-full" :disabled="!editable" /></div>
            </div>
          </section>

          <!-- 5 Jadwal -->
          <template v-else-if="activeTab === 'jadwal'">
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Rentang Pengadaan</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field"><label for="pe-mulai">Tanggal Mulai</label><DatePicker id="pe-mulai" v-model="form.tgl_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="pe-selesai">Tanggal Selesai</label><DatePicker id="pe-selesai" v-model="form.tgl_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></div>
              </div>
            </section>
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-clock" aria-hidden="true"></i>Jadwal Tahapan</h2>
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="tahap" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada tahapan.</div></template>
                  <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                  <Column field="tahap_nama" header="Tahap" style="min-width: 10rem" />
                  <Column header="Mulai" style="min-width: 12rem"><template #body="{ data }"><DatePicker v-model="data.mulai" date-format="dd M yy" show-time hour-format="24" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Selesai" style="min-width: 12rem"><template #body="{ data }"><DatePicker v-model="data.selesai" date-format="dd M yy" show-time hour-format="24" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Keterangan" style="min-width: 10rem"><template #body="{ data }"><InputText v-model="data.keterangan" size="small" class="w-full" :disabled="!editable" /></template></Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- 6 Persyaratan & Dokumen -->
          <template v-else-if="activeTab === 'persyaratan'">
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-check-square" aria-hidden="true"></i>Persyaratan</h2>
                <Button v-if="editable" class="ml-auto" label="Tambah" icon="pi pi-plus" size="small" @click="addSyarat" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="persyaratan" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada persyaratan.</div></template>
                  <Column header="Pilih" style="width: 4rem"><template #body="{ data }"><Checkbox v-model="data.dipilih" binary :disabled="!editable" /></template></Column>
                  <Column header="Persyaratan" style="min-width: 14rem"><template #body="{ data }"><InputText v-model="data.nama" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Wajib" style="width: 5rem"><template #body="{ data }"><Checkbox v-model="data.wajib" binary :disabled="!editable" /></template></Column>
                  <Column header="Keterangan tambahan" style="min-width: 12rem"><template #body="{ data }"><InputText v-model="data.keterangan" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column v-if="editable" header="" style="width: 3.5rem"><template #body="{ index }"><Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus persyaratan" @click="persyaratan.splice(index, 1)" /></template></Column>
                </DataTable>
              </div>
            </section>
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pengadaan</h2>
                <Button v-if="editable" class="ml-auto" label="Tambah" icon="pi pi-plus" size="small" @click="addDokumen" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="dokumen" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada dokumen. Berkas dilampirkan sebagai tautan/path.</div></template>
                  <Column header="Jenis" style="min-width: 10rem"><template #body="{ data }"><InputText v-model="data.jenis" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Nomor" style="min-width: 8rem"><template #body="{ data }"><InputText v-model="data.nomor" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Nama" style="min-width: 10rem"><template #body="{ data }"><InputText v-model="data.nama" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Tautan / path" style="min-width: 12rem"><template #body="{ data }"><InputText v-model="data.url" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Publik" style="width: 5rem"><template #body="{ data }"><Checkbox v-model="data.publik" binary :disabled="!editable" /></template></Column>
                  <Column v-if="editable" header="" style="width: 3.5rem"><template #body="{ index }"><Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus dokumen" @click="dokumen.splice(index, 1)" /></template></Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- 7 Tim & Penyedia -->
          <section v-else-if="activeTab === 'tim'" class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-users" aria-hidden="true"></i>Tim &amp; Penyedia</h2>
            <div class="pld-fields pld-fields--2">
              <div class="pld-field">
                <label for="pe-tim-p">Tim Pengadaan</label>
                <MultiSelect id="pe-tim-p" v-model="timPengadaan" :options="userOptions" option-label="label" option-value="value" filter display="chip" placeholder="Pilih anggota tim pengadaan" size="small" class="w-full" :disabled="!editable" @filter="(e) => searchUser(e.value)" />
              </div>
              <div class="pld-field">
                <label for="pe-tim-u">Tim User</label>
                <MultiSelect id="pe-tim-u" v-model="timUser" :options="userOptions" option-label="label" option-value="value" filter display="chip" placeholder="Pilih anggota tim user" size="small" class="w-full" :disabled="!editable" @filter="(e) => searchUser(e.value)" />
              </div>
              <div class="pld-field pld-span-2">
                <label for="pe-vendor">Penyedia Diundang</label>
                <MultiSelect id="pe-vendor" v-model="vendorIds" :options="vendorOptions" option-label="label" option-value="value" filter display="chip" placeholder="Pilih penyedia aktif" size="small" class="w-full" :disabled="!editable" />
                <small class="pld-hint">Hanya penyedia berstatus aktif yang dapat diundang.</small>
              </div>
            </div>
          </section>
        </div>

        <!-- ── Kolom kanan: ringkasan + kelengkapan ── -->
        <aside class="pld-side">
          <section class="pld-card pld-summary">
            <div class="pld-summary-head">
              <span class="pld-tile"><i class="pi pi-box" aria-hidden="true"></i></span>
              <div>
                <h3 class="pld-summary-title">Ringkasan</h3>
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
                <span>Pilih Procurement Request lalu simpan draft; isian lain terisi otomatis.</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>

    <!-- ── Footer aksi ── -->
    <footer class="re-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
      <Button v-if="TABS.findIndex((t) => t.id === activeTab) > 0" label="Sebelumnya" icon="pi pi-arrow-left" severity="secondary" text size="small" @click="stepTab(-1)" />
      <Button v-if="TABS.findIndex((t) => t.id === activeTab) < TABS.length - 1" label="Berikutnya" icon="pi pi-arrow-right" icon-pos="right" severity="secondary" text size="small" @click="stepTab(1)" />
      <span class="re-footer-spacer"></span>
      <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable" label="Simpan & Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
    </footer>
  </div>
</template>
