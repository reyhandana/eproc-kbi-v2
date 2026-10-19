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
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import DokumenProcDialog from './components/DokumenProcDialog.vue';
import ItemBaruDialog from './components/ItemBaruDialog.vue';
import ItemPrDialog from './components/ItemPrDialog.vue';
import PersyaratanDialog from './components/PersyaratanDialog.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import { POLA_DESC, POLA_LABEL, polaLabel } from './components/procReqStatus.js';
import { evaluateForm, validateForSave } from './form-rules.ts';
import './procurement-request-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule (buat: pola; ubah: proc_req_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-request-edit';

// Dispatcher API + toast + konfirmasi + formatter + store tab
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// KONSTANTA
// ============================================================
/** Tab form berurutan. */
const TABS = [
  { id: 'informasi', label: 'Informasi & Sumber', icon: 'pi pi-file' },
  { id: 'klasifikasi', label: 'Klasifikasi & Anggaran', icon: 'pi pi-tag' },
  { id: 'jadwal', label: 'Jadwal Tahapan', icon: 'pi pi-calendar' },
  { id: 'persyaratan', label: 'Persyaratan & Dokumen', icon: 'pi pi-check-square' },
];
/** Opsi statis. */
const KATEGORI_OPTIONS = ['Barang', 'Jasa Lainnya', 'Pekerjaan Konstruksi', 'Jasa Konsultansi'];
const KLASIFIKASI_OPTIONS = ['Usaha Mikro', 'Usaha Kecil', 'Usaha Menengah', 'Usaha Besar'];
/** Opsi tetap sumber anggaran CAPEX/OPEX (selaras request-edit). */
const sumberAnggaranOptions = [
  { label: 'CAPEX', value: 'CAPEX' },
  { label: 'OPEX', value: 'OPEX' },
];

// ============================================================
// STATE
// ============================================================
/** Id ProcReq tersimpan (null = belum disimpan sebagai draft). */
const procReqId = ref(null);
/** Bundel proc_req_get terakhir (untuk status/nomor). */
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

/** Isian header ProcReq. */
const form = reactive({
  proc_req_pola: 'pr_langsung',
  proc_req_judul: '',
  proc_req_deskripsi: '',
  organisasi_id: null,
  tahun_anggaran: new Date().getFullYear(),
  proc_req_catatan: '',
  kategori: '',
  metode_id: null,
  jenis_pengadaan_id: null,
  jenis_kontrak: null,
  lokasi: '',
  kbli: [],
  tkdn: null,
  klasifikasi_usaha: [],
  pagu: null,
  sumber_anggaran: '',
  kode_anggaran: '',
  hps_keterangan: '',
  tgl_mulai: null,
  tgl_selesai: null,
  tgl_publish: null,
  aanwijzing_batas: null,
});

/** Item ProcReq (tiap item membawa sumber alokasi + metadata tampilan). */
const items = ref([]);
/** Jadwal tahapan, persyaratan, dokumen. */
const tahap = ref([]);
const persyaratan = ref([]);
const dokumen = ref([]);
/** Tim (user_id per peran) dan penyedia diundang. */
const timPengadaan = ref([]);
const timUser = ref([]);
const vendorIds = ref([]);

/** Picklist master. */
const organisasiOptions = ref([]);
const metodeOptions = ref([]);
const jenisOptions = ref([]);
const kontrakOptions = ref([]);
const userOptions = ref([]);
const vendorOptions = ref([]);
const kbliOptions = ref([]);
const prOptions = ref([]);
/** PR terpilih pada pola pr_langsung (sinkron dengan item). */
const selectedPrId = ref(null);
/** Opsi master item (picklist modul ini). */
const mdItemOptions = ref([]);
/** Dialog "Tambah item baru" ke master item: terbuka, baris item tujuan, nama awal, simpan, galat. */
const itemBaru = reactive({ visible: false, namaAwal: '', saving: false, error: '' });
/** Dialog ubah item: terbuka, indeks baris, baris awal. */
const itemDlg = reactive({ visible: false, index: null, item: null });
/** Ref dialog ubah item (untuk memilihkan master item yang baru dibuat). */
const itemDialogRef = ref(null);
/** Kata kunci terakhir di pencarian master item (jadi nama awal item baru). */
const lastItemKeyword = ref('');

/** Dialog "Tambah dari PR": PR terpilih, item PR + alokasi yang dicentang. */
const prDialog = reactive({ visible: false, requestId: null, rows: [], loading: false });
/** Dialog persyaratan: indeks baris (null = tambah). */
const syaratDlg = reactive({ visible: false, index: null });
/** Dialog dokumen pengadaan: indeks baris (null = tambah). */
const dokDlg = reactive({ visible: false, index: null });
const dokumenSaving = ref(false);
const dokumenError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Sudah tersimpan sebagai draft. */
const hasId = computed(() => Boolean(procReqId.value));
/** Status untuk badge (draft bila baru). */
const headerStatus = computed(() => bundle.value?.proc_req_status || 'draft');
/** Sumber legacy paket RUP (hanya baca, tidak boleh diubah lewat form baru). */
const hasLegacyRupSource = computed(() => items.value.some((it) => (it.sources ?? []).some((s) => s.plan_item_id)));
/** Boleh diubah (baru = boleh; selain itu draft/dikembalikan; legacy RUP = tidak). */
const editable = computed(
  () =>
    !hasLegacyRupSource.value && (!hasId.value || ['draft', 'dikembalikan'].includes(String(bundle.value?.proc_req_status))),
);
/** PR disetujui yang masih punya sisa alokasi (pola pr_langsung). */
const prOptionsAvailable = computed(() => prOptions.value.filter((p) => Number(p.sisa_qty) > 0));
/** Opsi sumber anggaran + nilai historis di luar CAPEX/OPEX. */
const sumberAnggaranSelectOptions = computed(() => {
  const cur = String(form.sumber_anggaran || '').trim();
  if (cur && !sumberAnggaranOptions.some((o) => o.value === cur)) {
    return [...sumberAnggaranOptions, { label: cur, value: cur }];
  }
  return sumberAnggaranOptions;
});
/** Judul form. */
const formTitle = computed(() => (hasId.value ? 'Ubah Procurement Request' : 'Buat Procurement Request'));
/** Total HPS = Σ subtotal item. */
const totalHps = computed(() => Math.round(items.value.reduce((a, it) => a + itemSubtotal(it), 0) * 100) / 100);
/** Semua sumber punya qty alokasi > 0 dan ≤ sisa. */
const alokasiValid = computed(
  () =>
    items.value.length > 0 &&
    items.value.every((it) => it.sources.length > 0 && it.sources.every((s) => Number(s.qty_alokasi) > 0 && Number(s.qty_alokasi) <= Number(s.sisa_qty) + 1e-9)),
);

/** Nilai untuk aturan kelengkapan/validasi (form-rules.ts). */
const ruleValues = computed(() => ({
  ...form,
  item_count: items.value.length,
  alokasi_valid: alokasiValid.value,
  hps: totalHps.value,
  tahap_count: tahap.value.length,
  persyaratan_count: persyaratan.value.length,
  tim_count: timPengadaan.value.length + timUser.value.length,
  vendor_count: vendorIds.value.length,
}));
/** Kelengkapan per tab + persen. */
const completeness = computed(() => evaluateForm(ruleValues.value));

/** Label pilihan terpilih dari daftar opsi. */
function labelOf(options, value, key = 'value') {
  return options.find((o) => o[key] === value)?.label ?? '';
}

/** Baris Ringkasan live. */
const summaryRows = computed(() => [
  { icon: 'pi pi-share-alt', label: 'Pola', value: polaLabel(form.proc_req_pola) },
  { icon: 'pi pi-file', label: 'Judul', value: form.proc_req_judul },
  { icon: 'pi pi-cog', label: 'Metode', value: labelOf(metodeOptions.value, form.metode_id) },
  { icon: 'pi pi-list', label: 'Item', value: items.value.length ? `${items.value.length} item` : '' },
  { icon: 'pi pi-calculator', label: 'HPS', value: totalHps.value > 0 ? formatRupiah(totalHps.value) : '' },
  { icon: 'pi pi-calendar', label: 'Tahapan', value: tahap.value.length ? `${tahap.value.length} tahap` : '' },
  { icon: 'pi pi-building', label: 'Penyedia diundang', value: vendorIds.value.length ? `${vendorIds.value.length} penyedia` : '' },
]);

/** Tahun anggaran: tahun ini −1 … +2 beserta tahun tersimpan. */
const tahunOptions = computed(() => {
  const base = new Date().getFullYear();
  const set = new Set([base - 1, base, base + 1, base + 2]);
  if (form.tahun_anggaran) set.add(Number(form.tahun_anggaran));
  return [...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }));
});

// ============================================================
// HELPERS
// ============================================================
/** Subtotal item = qty (Σ alokasi) × harga satuan. */
function itemQty(it) {
  return it.sources.reduce((a, s) => a + Number(s.qty_alokasi || 0), 0);
}
function itemSubtotal(it) {
  return Math.round(itemQty(it) * Number(it.harga_satuan || 0) * 100) / 100;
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
  window.dispatchEvent(new CustomEvent('fw:proc-req-saved', { detail: { proc_req_id: procReqId.value, open_detail: openDetail } }));
}

/** Buka/tutup rincian isian kosong satu bagian kelengkapan. */
function toggleSection(key) {
  openSection.value = { ...openSection.value, [key]: !openSection.value[key] };
}

/** Pindah tab maju/mundur. */
function stepTab(dir) {
  const i = TABS.findIndex((t) => t.id === activeTab.value);
  const next = TABS[i + dir];
  if (next) activeTab.value = next.id;
}

/** Panggil picklist; kegagalan → daftar kosong. */
async function pick(action, params = {}) {
  try {
    const res = await module(MODULE_ID, 'proc_req', action, params);
    return unwrapList(res.result);
  } catch {
    return [];
  }
}

/** Muat item PR + header untuk sinkron isian ProcReq. */
async function fetchRequestItems(requestId) {
  if (!requestId) return { header: null, items: [], dokumen: [] };
  try {
    const res = await module(MODULE_ID, 'proc_req', 'request_items', {
      request_id: requestId,
      exclude_proc_req_id: procReqId.value || undefined,
    });
    const raw = res?.result?.result ?? res?.result ?? res;
    if (Array.isArray(raw)) return { header: null, items: raw, dokumen: [] };
    const rows = Array.isArray(raw.items) ? raw.items : unwrapList(raw.items);
    const docs = Array.isArray(raw.dokumen) ? raw.dokumen : [];
    return { header: raw.header ?? null, items: rows, dokumen: docs };
  } catch {
    return { header: null, items: [], dokumen: [] };
  }
}

/** UUID organisasi dari header PR (organisasi_id atau kode unit_id). */
function resolveOrganisasiIdFromHeader(header) {
  if (!header) return null;
  if (header.organisasi_id) return header.organisasi_id;
  const kode = String(header.unit_id ?? '').trim();
  if (!kode) return null;
  const hit = organisasiOptions.value.find((o) => o.kode === kode || o.value === kode);
  return hit?.value ?? null;
}

/** Salin field header PR ke form ProcReq (field yang sama di request-edit). */
function applyFromPrHeader(header) {
  if (!header) return;
  const judul = String(header.proc_req_judul ?? '').trim();
  if (judul) form.proc_req_judul = judul;
  form.proc_req_deskripsi = header.proc_req_deskripsi ?? '';
  const orgId = resolveOrganisasiIdFromHeader(header);
  if (orgId) {
    form.organisasi_id = orgId;
    if (!organisasiOptions.value.some((o) => o.value === orgId)) {
      const kode = String(header.unit_id ?? '').trim();
      organisasiOptions.value.push({ label: kode ? `Unit (${kode})` : 'Unit kerja PR', value: orgId, kode });
    }
  }
  if (header.tahun_anggaran) form.tahun_anggaran = Number(header.tahun_anggaran);
  if (header.metode_id) form.metode_id = header.metode_id;
  if (header.jenis_pengadaan_id) form.jenis_pengadaan_id = header.jenis_pengadaan_id;
  if (header.kategori != null && String(header.kategori).trim() !== '') form.kategori = String(header.kategori);
  if (header.lokasi != null) form.lokasi = String(header.lokasi);
  if (header.jenis_kontrak) form.jenis_kontrak = header.jenis_kontrak;
  const sumber = String(header.sumber_anggaran ?? '').trim();
  if (sumber) form.sumber_anggaran = sumber;
  if (header.pagu != null && Number.isFinite(Number(header.pagu))) form.pagu = Number(header.pagu);
  if (header.tkdn != null && Number.isFinite(Number(header.tkdn))) form.tkdn = Number(header.tkdn);
  if (header.tgl_mulai) form.tgl_mulai = fromIso(header.tgl_mulai);
  if (header.tgl_selesai) form.tgl_selesai = fromIso(header.tgl_selesai);
}

// ============================================================
// MUAT DATA
// ============================================================
/** Muat picklist master sekali di awal. */
async function loadPicklists() {
  const [org, met, jen, kon, usr, ven, kbl] = await Promise.all([
    pick('organisasi_picklist'),
    pick('metode_picklist'),
    pick('jenis_pengadaan_picklist'),
    pick('jenis_kontrak_picklist'),
    pick('user_picklist'),
    pick('vendor_picklist'),
    pick('kbli_picklist'),
  ]);
  organisasiOptions.value = org.map((o) => ({
    label: `${o.organisasi_nama} (${o.organisasi_kode})`,
    value: o.organisasi_id,
    kode: o.organisasi_kode != null ? String(o.organisasi_kode) : '',
  }));
  metodeOptions.value = met.map((m) => ({ label: `${m.metode_nama} (${m.metode_kode})`, value: m.metode_id }));
  jenisOptions.value = jen.map((j) => ({ label: j.jenis_pengadaan_nama, value: j.jenis_pengadaan_id }));
  kontrakOptions.value = kon.map((k) => ({ label: k.jenis_kontrak, value: k.jenis_kontrak_kode }));
  userOptions.value = usr.map((u) => ({ label: u.nama || u.username, value: u.user_id }));
  vendorOptions.value = ven.map((v) => ({ label: `${v.vendor_nama}${v.vendor_npwp ? ` — ${v.vendor_npwp}` : ''}`, value: v.vendor_id }));
  kbliOptions.value = kbl.map((k) => ({ label: `${k.kbli_kode} — ${k.kbli_nama}`, value: k.kbli_kode }));
  await searchMdItem('');
}

/** Muat / cari master item di server (filter Select). */
async function searchMdItem(keyword) {
  try {
    const kw = String(keyword ?? '').trim();
    lastItemKeyword.value = kw;
    const res = await module(MODULE_ID, 'data', 'item_picklist', { keyword: kw || undefined });
    const found = unwrapList(res.result);
    const selectedIds = new Set(
      (items.value ?? [])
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

/** Buka dialog tambah master item baru (dari pilihan master di dialog ubah item). */
function bukaItemBaru(keyword) {
  itemBaru.namaAwal = String(keyword || lastItemKeyword.value || '');
  itemBaru.error = '';
  itemBaru.visible = true;
}

/** Simpan master item baru lalu langsung dipilihkan pada dialog ubah item. */
async function simpanItemBaru(payload) {
  if (!can('data_item_insert')) return;
  itemBaru.saving = true;
  itemBaru.error = '';
  try {
    const res = await module(MODULE_ID, 'data', 'item_insert', payload);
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

/** Buka dialog ubah item untuk satu baris tabel. */
function bukaItemDialog(index) {
  const row = items.value[index];
  if (!row) return;
  itemDlg.index = index;
  itemDlg.item = { ...row, sources: (row.sources ?? []).map((src) => ({ ...src })) };
  itemDlg.visible = true;
}

/** Ganti baris tabel dengan hasil dialog ubah item. */
function simpanItemPr(baris) {
  if (itemDlg.index === null) return;
  items.value.splice(itemDlg.index, 1, baris);
  itemDlg.visible = false;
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
  const keep = userOptions.value.filter((o) => timPengadaan.value.includes(o.value) || timUser.value.includes(o.value));
  const found = rows.map((u) => ({ label: u.nama || u.username, value: u.user_id }));
  userOptions.value = [...keep, ...found.filter((f) => !keep.some((k) => k.value === f.value))];
}

/** Isi form dari bundel proc_req_get. */
async function applyBundle(b) {
  bundle.value = b;
  procReqId.value = b.proc_req_id;
  for (const key of Object.keys(form)) {
    if (key in b && b[key] != null) form[key] = Array.isArray(form[key]) ? [...b[key]] : b[key];
  }
  if (form.proc_req_pola === 'rup_langsung') {
    form.proc_req_pola = 'pr_langsung';
  }
  form.pagu = b.pagu != null ? Number(b.pagu) : null;
  form.tkdn = b.tkdn != null ? Number(b.tkdn) : null;
  form.tgl_mulai = fromIso(b.tgl_mulai);
  form.tgl_selesai = fromIso(b.tgl_selesai);
  form.tgl_publish = fromIso(b.tgl_publish);
  form.aanwijzing_batas = fromIso(b.aanwijzing_batas);
  // Item + sumber; sisa qty sumber diambil dari server (mengecualikan ProcReq ini).
  const sisaPr = new Map();
  const requestIds = [...new Set((b.items ?? []).flatMap((it) => (it.sources ?? []).map((s) => s.request_id).filter(Boolean)))];
  for (const rid of requestIds) {
    const { items: rows } = await fetchRequestItems(rid);
    for (const r of rows) sisaPr.set(String(r.request_lingkup_item_id), Number(r.sisa_qty));
  }
  const rupRows = (b.items ?? []).some((it) => (it.sources ?? []).some((s) => s.plan_item_id))
    ? await pick('plan_item_picklist', { exclude_proc_req_id: b.proc_req_id })
    : [];
  items.value = (b.items ?? []).map((it) => ({
    _key: it.proc_req_item_id,
    item_id: it.item_id || null,
    nama: it.nama,
    spesifikasi: it.spesifikasi || '',
    satuan: it.satuan || '',
    harga_satuan: Number(it.harga_satuan),
    sources: (it.sources ?? []).map((s) => {
      const rup = s.plan_item_id ? rupRows.find((r) => String(r.plan_item_id) === String(s.plan_item_id)) : null;
      return {
        request_lingkup_item_id: s.request_lingkup_item_id || null,
        plan_item_id: s.plan_item_id || null,
        request_id: s.request_id || null,
        qty_alokasi: Number(s.qty_alokasi),
        label: s.request_nomor || s.plan_item_kode || s.plan_item_nama || 'Sumber',
        sisa_qty: s.request_lingkup_item_id
          ? (sisaPr.get(String(s.request_lingkup_item_id)) ?? Number(s.qty_alokasi))
          : Number(rup?.sisa_qty ?? s.qty_alokasi),
      };
    }),
  }));
  tahap.value = (b.tahap ?? []).map((t) => ({ _key: t.proc_req_tahap_id, tahap_id: t.tahap_id, tahap_nama: t.tahap_nama, mulai: fromIso(t.mulai), selesai: fromIso(t.selesai), keterangan: t.keterangan || '', wajib: Boolean(t.wajib) }));
  persyaratan.value = (b.persyaratan ?? []).map((s) => ({ _key: s.proc_req_persyaratan_id, nama: s.nama, wajib: Boolean(s.wajib), dipilih: s.dipilih !== false, keterangan: s.keterangan || '' }));
  dokumen.value = mapDokumenRows(b.dokumen);
  timPengadaan.value = (b.tim ?? []).filter((t) => t.peran === 'pengadaan').map((t) => t.user_id);
  timUser.value = (b.tim ?? []).filter((t) => t.peran === 'user').map((t) => t.user_id);
  vendorIds.value = (b.vendors ?? []).map((v) => v.vendor_id);
  const firstPr = items.value[0]?.sources?.find((s) => s.request_id)?.request_id;
  selectedPrId.value = firstPr ? String(firstPr) : null;
  if (!dokumen.value.length && selectedPrId.value && form.proc_req_pola === 'pr_langsung') {
    const { dokumen: prDocs } = await fetchRequestItems(selectedPrId.value);
    dokumen.value = mapPrDokumenRows(prDocs);
  }
  // Pastikan pilihan tersimpan muncul di Select/MultiSelect walau di luar hasil picklist.
  for (const t of b.tim ?? []) {
    if (!userOptions.value.some((o) => o.value === t.user_id)) userOptions.value.push({ label: t.nama || t.username || t.user_id, value: t.user_id });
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
  if (!procReqId.value) return;
  const res = await module(MODULE_ID, 'proc_req', 'get', { proc_req_id: procReqId.value });
  await applyBundle(res?.result?.result ?? res?.result ?? res);
}

/** Boot: picklist + muat ProcReq (ubah) atau siapkan pola (buat). */
async function boot() {
  loading.value = true;
  pageError.value = '';
  try {
    await loadPicklists();
    const id = String(props.payload?.proc_req_id ?? '').trim();
    if (id) {
      procReqId.value = id;
      await reload();
    } else {
      let pola = String(props.payload?.pola ?? 'pr_langsung');
      if (pola === 'rup_langsung') pola = 'pr_langsung';
      form.proc_req_pola = POLA_LABEL[pola] ? pola : 'pr_langsung';
    }
    prOptions.value = await pick('request_picklist');
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

// ============================================================
// SUMBER & ITEM
// ============================================================
/** Pola PR langsung: pilih satu PR → muat semua item (sisa qty penuh) + isian header. */
async function pickPr(requestId) {
  selectedPrId.value = requestId ? String(requestId) : null;
  if (!requestId) {
    items.value = [];
    return;
  }
  const { header, items: rows, dokumen: prDocs } = await fetchRequestItems(requestId);
  applyFromPrHeader(header);
  dokumen.value = mapPrDokumenRows(prDocs);
  const usable = rows.filter((r) => Number(r.sisa_qty) > 0);
  if (!usable.length) {
    toast.error('Purchase Request ini tidak memiliki sisa jumlah yang dapat dialokasikan.');
    items.value = [];
    return;
  }
  items.value = usable.map((r) => ({
    _key: newKey(),
    item_id: r.item_id || null,
    nama: r.nama || 'Item',
    spesifikasi: r.spesifikasi || '',
    satuan: r.satuan || '',
    harga_satuan: Number(r.harga_satuan || 0),
    sources: [
      {
        request_lingkup_item_id: r.request_lingkup_item_id,
        plan_item_id: null,
        request_id: r.request_id,
        qty_alokasi: Number(r.sisa_qty),
        label: r.request_nomor || 'PR',
        sisa_qty: Number(r.sisa_qty),
      },
    ],
  }));
}

/** Buka dialog tambah dari PR (pemecahan: terkunci ke satu PR). */
function openPrDialog() {
  prDialog.requestId = form.proc_req_pola === 'pemecahan' ? (items.value[0]?.sources[0]?.request_id ?? null) : null;
  prDialog.rows = [];
  prDialog.visible = true;
  if (prDialog.requestId) void loadPrItems(prDialog.requestId);
}

/** Muat item satu PR + sisa qty (mengecualikan ProcReq ini). */
async function loadPrItems(requestId) {
  prDialog.loading = true;
  prDialog.requestId = requestId;
  try {
    const { header, items: rows } = await fetchRequestItems(requestId);
    applyFromPrHeader(header);
    prDialog.rows = rows.map((r) => ({
      ...r,
      sisa_qty: Number(r.sisa_qty),
      pilih: false,
      qty_alokasi: Number(r.sisa_qty),
      sudah: items.value.some((it) => it.sources.some((s) => s.request_lingkup_item_id === r.request_lingkup_item_id)),
    }));
  } finally {
    prDialog.loading = false;
  }
}

/** Tambahkan item PR yang dicentang ke daftar item ProcReq. */
function addPrItems() {
  const chosen = prDialog.rows.filter((r) => r.pilih && !r.sudah && Number(r.qty_alokasi) > 0);
  for (const r of chosen) {
    if (Number(r.qty_alokasi) > Number(r.sisa_qty) + 1e-9) {
      toast.error(`Jumlah untuk "${r.nama}" melebihi sisa (${r.sisa_qty}).`);
      return;
    }
  }
  for (const r of chosen) {
    items.value.push({
      _key: newKey(),
      item_id: r.item_id || null,
      nama: r.nama || 'Item',
      spesifikasi: r.spesifikasi || '',
      satuan: r.satuan || '',
      harga_satuan: Number(r.harga_satuan || 0),
      sources: [
        {
          request_lingkup_item_id: r.request_lingkup_item_id,
          plan_item_id: null,
          request_id: r.request_id,
          qty_alokasi: Number(r.qty_alokasi),
          label: r.request_nomor || 'PR',
          sisa_qty: Number(r.sisa_qty),
        },
      ],
    });
  }
  prDialog.visible = false;
}

/** Hapus satu item. */
function removeItem(index) {
  items.value.splice(index, 1);
}

// ============================================================
// JADWAL, PERSYARATAN, DOKUMEN
// ============================================================
/** Muat tahapan default dari metode; tanggal berurutan dari hari ini memakai default_day (hari kalender). */
async function loadTahapDefault() {
  if (!form.metode_id) {
    toast.info('Pilih metode pengadaan terlebih dahulu.');
    return;
  }
  const rows = await pick('tahap_default', { metode_id: form.metode_id });
  let cursor = new Date();
  cursor.setHours(8, 0, 0, 0);
  tahap.value = rows.map((r) => {
    const mulai = new Date(cursor);
    const selesai = new Date(cursor);
    selesai.setDate(selesai.getDate() + Math.max(1, Number(r.default_day) || 1));
    cursor = new Date(selesai);
    return { _key: newKey(), tahap_id: r.tahap_id, tahap_nama: r.tahap_nama, mulai, selesai, keterangan: '', wajib: Boolean(r.wajib) };
  });
  if (!rows.length) toast.info('Metode ini belum punya tahapan default.');
}

/** Pindahkan tahap ke atas/bawah. */
function moveTahap(index, dir) {
  const j = index + dir;
  if (j < 0 || j >= tahap.value.length) return;
  const arr = [...tahap.value];
  [arr[index], arr[j]] = [arr[j], arr[index]];
  tahap.value = arr;
}

/** Hapus tahap non-wajib. */
function removeTahap(index) {
  tahap.value.splice(index, 1);
}

/** Muat persyaratan default dari metode. */
async function loadSyaratDefault() {
  if (!form.metode_id) {
    toast.info('Pilih metode pengadaan terlebih dahulu.');
    return;
  }
  const rows = await pick('persyaratan_default', { metode_id: form.metode_id });
  persyaratan.value = rows.map((r) => ({ _key: newKey(), nama: r.nama, wajib: Boolean(r.wajib), dipilih: true, keterangan: '' }));
  if (!rows.length) toast.info('Metode ini belum punya persyaratan default. Tambahkan secara manual.');
}

/** Label Ya/Tidak untuk tabel view. */
function ynFlag(v) {
  return v ? 'Ya' : 'Tidak';
}

/** Buka dialog persyaratan (tambah atau ubah). */
function bukaSyaratDialog(index = null) {
  syaratDlg.index = index;
  syaratDlg.visible = true;
}

/** Simpan baris persyaratan dari dialog ke tabel. */
function simpanSyarat(row) {
  if (syaratDlg.index === null) {
    persyaratan.value.push({ _key: newKey(), ...row });
  } else {
    const prev = persyaratan.value[syaratDlg.index];
    persyaratan.value.splice(syaratDlg.index, 1, { ...prev, ...row });
  }
  syaratDlg.visible = false;
}

/** Map baris dokumen ProcReq (proc_req_get) ke tabel form. */
function mapDokumenRows(rows) {
  return (rows ?? []).map((d) => ({
    _key: d.proc_req_dokumen_id || newKey(),
    proc_req_dokumen_id: d.proc_req_dokumen_id,
    request_dokumen_id: null,
    jenis: d.jenis,
    nomor: d.nomor || '',
    nama: d.nama || '',
    tanggal: fromIso(d.tanggal),
    url: d.url || '',
    publik: Boolean(d.publik),
  }));
}

/** Salin dokumen dari Purchase Request ke daftar lokal. */
function mapPrDokumenRows(rows) {
  return (rows ?? [])
    .filter((d) => String(d.url ?? '').trim())
    .map((d) => ({
      _key: newKey(),
      request_dokumen_id: d.request_dokumen_id || null,
      jenis: d.jenis || '',
      nomor: d.nomor || '',
      nama: d.nama || '',
      tanggal: fromIso(d.tanggal),
      url: String(d.url).trim(),
      publik: Boolean(d.publik),
    }));
}

/** Unggah satu berkas ke storage ProcReq (butuh draft tersimpan). */
async function uploadDokumenFile(procId, file) {
  const up = await moduleWithFiles(MODULE_ID, 'proc_req', 'file_upload', { proc_req_id: procId }, { file });
  const out = up?.result?.result ?? up?.result ?? up;
  const url = String(out?.url ?? '').trim();
  if (!url) throw new Error('Berkas gagal diunggah.');
  return url;
}

/** Unggah berkas tertunda sebelum simpan draft. */
async function uploadPendingDokumen() {
  if (!procReqId.value) return;
  for (const row of dokumen.value) {
    if (!row._pendingFile) continue;
    row.url = await uploadDokumenFile(procReqId.value, row._pendingFile);
    delete row._pendingFile;
  }
}

/** Buka dialog dokumen (tambah atau ubah). */
function bukaDokumenDialog(index = null) {
  dokDlg.index = index;
  dokDlg.visible = true;
  dokumenError.value = '';
}

/** Simpan baris dokumen dari dialog (client-side; persist lewat Simpan Draft). */
async function simpanDokumen(payload) {
  dokumenError.value = '';
  dokumenSaving.value = true;
  try {
    let url = String(payload.url ?? '').trim();
    let pendingFile = null;
    if (payload.file) {
      if (procReqId.value) {
        url = await uploadDokumenFile(procReqId.value, payload.file);
      } else {
        pendingFile = payload.file;
        url = '';
      }
    }
    if (!url && !pendingFile) {
      dokumenError.value = 'Berkas wajib diunggah.';
      return;
    }
    const baris = {
      jenis: payload.jenis,
      nomor: payload.nomor,
      nama: payload.nama,
      tanggal: payload.tanggal,
      publik: payload.publik,
      url,
      ...(pendingFile ? { _pendingFile: pendingFile } : {}),
    };
    if (dokDlg.index === null) {
      dokumen.value.push({ _key: newKey(), request_dokumen_id: null, ...baris });
    } else {
      const prev = dokumen.value[dokDlg.index];
      dokumen.value.splice(dokDlg.index, 1, { ...prev, ...baris });
    }
    dokDlg.visible = false;
  } catch (e) {
    dokumenError.value = formatUserFacingError(e);
  } finally {
    dokumenSaving.value = false;
  }
}

/** Hapus baris dokumen dari daftar lokal. */
async function deleteDokumen(row) {
  const ok = await confirm('Hapus dokumen?', row.nama || row.jenis || '');
  if (!ok) return;
  const idx = dokumen.value.findIndex((d) => d._key === row._key);
  if (idx >= 0) dokumen.value.splice(idx, 1);
}

// ============================================================
// SIMPAN
// ============================================================
/** Payload lengkap untuk proc_req_insert/update. */
function buildPayload() {
  return {
    ...form,
    kode_anggaran: null,
    proc_req_judul: String(form.proc_req_judul ?? '').trim(),
    tgl_mulai: toIso(form.tgl_mulai)?.slice(0, 10) ?? null,
    tgl_selesai: toIso(form.tgl_selesai)?.slice(0, 10) ?? null,
    tgl_publish: toIso(form.tgl_publish)?.slice(0, 10) ?? null,
    aanwijzing_batas: null,
    items: items.value.map((it) => ({
      item_id: it.item_id || null,
      nama: it.nama,
      spesifikasi: it.spesifikasi,
      satuan: it.satuan,
      harga_satuan: it.harga_satuan,
      sources: it.sources.map((s) => ({ request_lingkup_item_id: s.request_lingkup_item_id, plan_item_id: s.plan_item_id, qty_alokasi: s.qty_alokasi })),
    })),
    tahap: tahap.value.map((t) => ({ tahap_id: t.tahap_id, mulai: toIso(t.mulai), selesai: toIso(t.selesai), keterangan: t.keterangan, wajib: t.wajib })),
    persyaratan: persyaratan.value.filter((s) => String(s.nama).trim() !== '').map((s) => ({ nama: s.nama, wajib: s.wajib, dipilih: s.dipilih, keterangan: s.keterangan })),
    dokumen: dokumen.value
      .filter((d) => String(d.jenis).trim() !== '' && String(d.url).trim() !== '')
      .map((d) => ({
        jenis: d.jenis,
        nomor: d.nomor,
        nama: d.nama,
        tanggal: toIso(d.tanggal)?.slice(0, 10) ?? null,
        url: d.url,
        publik: d.publik,
      })),
    tim: [...timPengadaan.value.map((u) => ({ user_id: u, peran: 'pengadaan' })), ...timUser.value.map((u) => ({ user_id: u, peran: 'user' }))],
    vendor_ids: vendorIds.value,
  };
}

/** Simpan ke server (insert/update); true bila berhasil. */
async function persist() {
  if (!editable.value) {
    formError.value = 'Procurement Request sedang diproses atau sudah diputuskan sehingga tidak dapat diubah.';
    return false;
  }
  saving.value = true;
  try {
    if (!procReqId.value) {
      const res = await module(MODULE_ID, 'proc_req', 'insert', buildPayload());
      procReqId.value = res?.result?.proc_req_id ?? res?.result?.result?.proc_req_id ?? null;
    }
    await uploadPendingDokumen();
    if (procReqId.value) {
      await module(MODULE_ID, 'proc_req', 'update', { ...buildPayload(), proc_req_id: procReqId.value });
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
  const err = validateForSave(ruleValues.value, mode);
  if (err) {
    formError.value = err;
    return;
  }
  if (mode === 'lanjut' && !(await confirm('Simpan dan lanjutkan?', 'Procurement Request disimpan lalu halaman detail dibuka untuk pengajuan.', 'Ya, lanjutkan'))) {
    return;
  }
  if (!(await persist())) return;
  toast.success('Procurement Request disimpan.');
  if (mode === 'lanjut') {
    closeForm();
    notifySaved(true);
    await modulesStore.openModule('procurement-request');
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(boot);
</script>

<template>
  <div class="module-procurement-request-edit">
    <!-- ── Header form ── -->
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ formTitle }}</h1>
        <p class="re-subtitle">{{ POLA_LABEL[form.proc_req_pola] }} — {{ POLA_DESC[form.proc_req_pola] }}</p>
      </div>
      <RefStatusTag :status="headerStatus" class="re-head-status" />
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="re-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
      <Message v-if="hasLegacyRupSource" severity="warn" :closable="false">
        Procurement Request ini bersumber dari paket RUP lama dan hanya dapat dilihat, tidak diubah lewat form ini.
      </Message>
      <Message v-else-if="!editable" severity="info" :closable="false">
        Procurement Request sedang diproses atau sudah diputuskan sehingga tidak dapat diubah.
      </Message>

      <!-- ── Strip tab bernomor ── -->
      <nav v-if="!loading" class="pe-tabs" aria-label="Tab Procurement Request">
        <button
          v-for="(t, i) in TABS"
          :key="t.id"
          type="button"
          class="pe-tab"
          :class="{ 'pe-tab--on': activeTab === t.id }"
          :aria-current="activeTab === t.id ? 'step' : undefined"
          @click="activeTab = t.id"
        >
          <span class="pe-tab-num">{{ i + 1 }}</span>
          <i :class="t.icon" aria-hidden="true"></i>
          <span>{{ t.label }}</span>
        </button>
      </nav>

      <div v-if="!loading" class="pld-grid">
        <!-- ── Kolom kiri: isi tab aktif ── -->
        <div class="pld-main">
          <!-- 1 Informasi & Sumber -->
          <template v-if="activeTab === 'informasi'">
            <section v-if="form.proc_req_pola === 'pr_langsung' && editable" class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-bolt" aria-hidden="true"></i>Pilih Purchase Request</h2>
              <div class="pld-field">
                <label for="pe-pr-langsung">Purchase Request (disetujui, masih ada sisa)</label>
                <Select
                  id="pe-pr-langsung"
                  :model-value="selectedPrId"
                  :options="prOptionsAvailable"
                  :option-label="(o) => `${o.request_nomor || 'PR'} — ${o.request_judul} (sisa ${o.sisa_qty})`"
                  option-value="request_id"
                  filter
                  show-clear
                  placeholder="Pilih Purchase Request"
                  size="small"
                  class="w-full"
                  @update:model-value="pickPr"
                />
                <small class="pld-hint">Memilih Purchase Request memuat semua item dengan sisa jumlah dan mengisi data yang cocok.</small>
              </div>
            </section>
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Procurement Request</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field pld-span-2">
                  <label for="pe-judul">Judul <span class="pld-req">*</span></label>
                  <InputText id="pe-judul" v-model="form.proc_req_judul" maxlength="255" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field pld-span-2">
                  <label for="pe-deskripsi">Deskripsi</label>
                  <Textarea id="pe-deskripsi" v-model="form.proc_req_deskripsi" rows="3" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-unit">Unit</label>
                  <Select id="pe-unit" v-model="form.organisasi_id" :options="organisasiOptions" option-label="label" option-value="value" filter show-clear placeholder="Pilih unit kerja" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-tahun">Tahun Anggaran</label>
                  <Select id="pe-tahun" v-model="form.tahun_anggaran" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field pld-span-2">
                  <label for="pe-catatan">Catatan</label>
                  <Textarea id="pe-catatan" v-model="form.proc_req_catatan" rows="2" size="small" class="w-full" :disabled="!editable" />
                </div>
              </div>
            </section>
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-list" aria-hidden="true"></i>Item Pengadaan</h2>
                <Button v-if="form.proc_req_pola !== 'pr_langsung' && editable" class="ml-auto" label="Tambah dari Purchase Request" icon="pi pi-plus" size="small" @click="openPrDialog" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="items" data-key="_key" size="small">
                  <template #empty>
                    <div class="pe-empty">{{ form.proc_req_pola === 'pr_langsung' ? 'Pilih Purchase Request untuk memuat item.' : 'Belum ada item. Tambahkan item dari Purchase Request yang sudah disetujui.' }}</div>
                  </template>
                  <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                  <Column header="Item" style="min-width: 14rem">
                    <template #body="{ data }">
                      <strong>{{ data.nama || '—' }}</strong>
                      <span v-if="data.spesifikasi" class="pl-sub">{{ data.spesifikasi }}</span>
                    </template>
                  </Column>
                  <Column header="Sumber & Jumlah" style="min-width: 13rem">
                    <template #body="{ data }">
                      <div v-for="(s, si) in data.sources" :key="si" class="pe-source">
                        <span class="pl-sub">{{ s.label }} • sisa {{ s.sisa_qty }}</span>
                        <span :class="{ 'pe-invalid': Number(s.qty_alokasi) > Number(s.sisa_qty) + 1e-9 }">{{ s.qty_alokasi }}</span>
                      </div>
                    </template>
                  </Column>
                  <Column header="Satuan" style="width: 7rem"><template #body="{ data }">{{ data.satuan || '—' }}</template></Column>
                  <Column header="Harga Satuan" style="width: 11rem"><template #body="{ data }">{{ formatRupiah(Number(data.harga_satuan || 0)) }}</template></Column>
                  <Column header="Subtotal" style="width: 9rem"><template #body="{ data }"><strong>{{ formatRupiah(itemSubtotal(data)) }}</strong></template></Column>
                  <Column v-if="editable" header="" style="width: 6.5rem">
                    <template #body="{ index }">
                      <Button icon="pi pi-pencil" text rounded size="small" aria-label="Ubah item" @click="bukaItemDialog(index)" />
                      <Button icon="pi pi-times" severity="danger" text rounded size="small" aria-label="Hapus item" @click="removeItem(index)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
              <p class="pe-total">Total HPS: <strong>{{ formatRupiah(totalHps) }}</strong></p>
            </section>
          </template>

          <!-- 2 Klasifikasi, Anggaran & Tim -->
          <template v-else-if="activeTab === 'klasifikasi'">
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-tag" aria-hidden="true"></i>Klasifikasi Pengadaan</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="pe-metode">Metode Pengadaan <span class="pld-req">*</span></label>
                  <Select id="pe-metode" v-model="form.metode_id" :options="metodeOptions" option-label="label" option-value="value" filter show-clear placeholder="Pilih metode" size="small" class="w-full" :disabled="!editable" />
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
                <div class="pld-field pld-span-2">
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
                  <label for="pe-klas">Klasifikasi Usaha</label>
                  <MultiSelect id="pe-klas" v-model="form.klasifikasi_usaha" :options="KLASIFIKASI_OPTIONS" display="chip" placeholder="Pilih klasifikasi" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label for="pe-tkdn">TKDN (%)</label>
                  <InputNumber id="pe-tkdn" v-model="form.tkdn" :min="0" :max="100" :max-fraction-digits="2" size="small" class="w-full" :disabled="!editable" />
                </div>
              </div>
            </section>
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Anggaran</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field">
                  <label for="pe-sumber">Sumber Anggaran</label>
                  <Select
                    id="pe-sumber"
                    v-model="form.sumber_anggaran"
                    :options="sumberAnggaranSelectOptions"
                    option-label="label"
                    option-value="value"
                    placeholder="Pilih sumber"
                    size="small"
                    class="w-full"
                    show-clear
                    :disabled="!editable"
                  />
                </div>
                <div class="pld-field">
                  <label for="pe-pagu">Pagu Anggaran</label>
                  <InputNumber id="pe-pagu" v-model="form.pagu" :min="0" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="pld-field">
                  <label>HPS / OE</label>
                  <p class="pe-hps">{{ formatRupiah(totalHps) }}</p>
                  <small class="pld-hint">Dihitung otomatis dari item pada tab Informasi &amp; Sumber.</small>
                </div>
                <div class="pld-field pld-span-2"><label for="pe-hpsk">Keterangan HPS</label><Textarea id="pe-hpsk" v-model="form.hps_keterangan" rows="2" size="small" class="w-full" :disabled="!editable" /></div>
              </div>
            </section>
            <section class="pld-card">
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
          </template>

          <!-- 3 Jadwal -->
          <template v-else-if="activeTab === 'jadwal'">
            <section class="pld-card">
              <h2 class="pld-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Rentang Pengadaan</h2>
              <div class="pld-fields pld-fields--2">
                <div class="pld-field"><label for="pe-mulai">Tanggal Mulai</label><DatePicker id="pe-mulai" v-model="form.tgl_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="pe-selesai">Tanggal Selesai</label><DatePicker id="pe-selesai" v-model="form.tgl_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></div>
                <div class="pld-field"><label for="pe-publish">Tanggal Pengumuman</label><DatePicker id="pe-publish" v-model="form.tgl_publish" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></div>
              </div>
            </section>
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-clock" aria-hidden="true"></i>Jadwal Tahapan</h2>
                <Button v-if="editable" class="ml-auto" label="Muat dari metode" icon="pi pi-refresh" size="small" severity="secondary" outlined @click="loadTahapDefault" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="tahap" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada tahapan. Pilih metode lalu klik "Muat dari metode".</div></template>
                  <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                  <Column field="tahap_nama" header="Tahap" style="min-width: 10rem" />
                  <Column header="Mulai" style="min-width: 12rem"><template #body="{ data }"><DatePicker v-model="data.mulai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Selesai" style="min-width: 12rem"><template #body="{ data }"><DatePicker v-model="data.selesai" date-format="dd MM yy" show-icon size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column header="Keterangan" style="min-width: 10rem"><template #body="{ data }"><InputText v-model="data.keterangan" size="small" class="w-full" :disabled="!editable" /></template></Column>
                  <Column v-if="editable" header="Aksi" style="width: 9rem">
                    <template #body="{ data, index }">
                      <Button icon="pi pi-arrow-up" text rounded size="small" aria-label="Naikkan tahap" @click="moveTahap(index, -1)" />
                      <Button icon="pi pi-arrow-down" text rounded size="small" aria-label="Turunkan tahap" @click="moveTahap(index, 1)" />
                      <Button v-if="!data.wajib" icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus tahap" @click="removeTahap(index)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- 4 Persyaratan & Dokumen -->
          <template v-else-if="activeTab === 'persyaratan'">
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-check-square" aria-hidden="true"></i>Persyaratan</h2>
                <Button v-if="editable" class="ml-auto" label="Muat dari metode" icon="pi pi-refresh" size="small" severity="secondary" outlined @click="loadSyaratDefault" />
                <Button v-if="editable" label="Tambah" icon="pi pi-plus" size="small" @click="bukaSyaratDialog()" />
              </div>
              <div class="pl-table-scroll">
                <DataTable :value="persyaratan" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada persyaratan.</div></template>
                  <Column header="Dipakai" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.dipilih) }}</template></Column>
                  <Column header="Persyaratan" style="min-width: 14rem"><template #body="{ data }">{{ data.nama || '—' }}</template></Column>
                  <Column header="Wajib" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.wajib) }}</template></Column>
                  <Column header="Keterangan tambahan" style="min-width: 12rem"><template #body="{ data }">{{ data.keterangan || '—' }}</template></Column>
                  <Column v-if="editable" header="Aksi" style="width: 6.5rem">
                    <template #body="{ data, index }">
                      <Button icon="pi pi-pencil" text rounded size="small" aria-label="Ubah persyaratan" @click="bukaSyaratDialog(index)" />
                      <Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus persyaratan" @click="persyaratan.splice(index, 1)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
            <section class="pld-card">
              <div class="pe-toolbar">
                <h2 class="pld-card-title m-0"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pengadaan</h2>
                <Button v-if="editable" class="ml-auto" label="Tambah" icon="pi pi-plus" size="small" @click="bukaDokumenDialog()" />
              </div>
              <p v-if="!hasId" class="pld-hint m-0">Dokumen dari Purchase Request terisi otomatis. Berkas baru diunggah saat simpan draft.</p>
              <div class="pl-table-scroll">
                <DataTable :value="dokumen" data-key="_key" size="small">
                  <template #empty><div class="pe-empty">Belum ada dokumen pengadaan.</div></template>
                  <Column header="Jenis" style="min-width: 10rem"><template #body="{ data }">{{ data.jenis || '—' }}</template></Column>
                  <Column header="Nomor" style="min-width: 8rem"><template #body="{ data }">{{ data.nomor || '—' }}</template></Column>
                  <Column header="Nama" style="min-width: 10rem"><template #body="{ data }">{{ data.nama || '—' }}</template></Column>
                  <Column header="Tanggal" style="width: 8rem"><template #body="{ data }">{{ data.tanggal ? formatDate(data.tanggal, 'DM3Y') : '—' }}</template></Column>
                  <Column header="Publik" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.publik) }}</template></Column>
                  <Column v-if="editable" header="Aksi" style="width: 7.5rem">
                    <template #body="{ data, index }">
                      <a
                        v-if="data.url"
                        :href="data.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="pl-icon-btn"
                        aria-label="Buka dokumen"
                      ><i class="pi pi-external-link" aria-hidden="true"></i></a>
                      <span v-else-if="data._pendingFile" class="pld-hint" title="Akan diunggah saat simpan draft"><i class="pi pi-clock" aria-hidden="true"></i></span>
                      <Button icon="pi pi-pencil" text rounded size="small" aria-label="Ubah dokumen" @click="bukaDokumenDialog(index)" />
                      <Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus dokumen" @click="deleteDokumen(data)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>
        </div>

        <!-- ── Kolom kanan: ringkasan + kelengkapan ── -->
        <aside class="pld-side">
          <section class="pld-card pld-summary">
            <div class="pld-summary-head">
              <span class="pld-tile"><i class="pi pi-clipboard" aria-hidden="true"></i></span>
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
                <span>Tambahkan item dari sumber lalu simpan draft.</span>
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

    <!-- ── Dialog tambah dari Purchase Request ── -->
    <AppModalDialog v-model:visible="prDialog.visible" variant="primary" icon="pi pi-list" title="Tambah dari Purchase Request" subtitle="Pilih Purchase Request disetujui, lalu centang item dan jumlah yang dialokasikan" size="form" dialog-class="pe-dialog" maximizable>
      <div class="pe-dlg-body">
        <label for="pe-pr">Purchase Request</label>
        <Select
          id="pe-pr"
          :model-value="prDialog.requestId"
          :options="prOptions"
          :option-label="(o) => `${o.request_nomor || 'PR'} — ${o.request_judul} (sisa ${o.sisa_qty})`"
          option-value="request_id"
          filter
          placeholder="Pilih Purchase Request"
          class="w-full"
          :disabled="form.proc_req_pola === 'pemecahan' && Boolean(items.length)"
          @update:model-value="loadPrItems"
        />
        <DataTable :value="prDialog.rows" data-key="request_lingkup_item_id" size="small" :loading="prDialog.loading" class="mt-2">
          <template #empty><div class="pe-empty">Pilih Purchase Request untuk melihat itemnya.</div></template>
          <Column header="Pilih" style="width: 4rem"><template #body="{ data }"><Checkbox v-model="data.pilih" binary :disabled="data.sudah || data.sisa_qty <= 0" /></template></Column>
          <Column field="nama" header="Item" />
          <Column header="Total"><template #body="{ data }">{{ Number(data.qty) }} {{ data.satuan || '' }}</template></Column>
          <Column header="Sisa"><template #body="{ data }">{{ data.sisa_qty }}</template></Column>
          <Column header="Alokasi" style="width: 9rem"><template #body="{ data }"><InputNumber v-model="data.qty_alokasi" :min="0" :max="data.sisa_qty" :max-fraction-digits="4" size="small" class="w-full" :disabled="!data.pilih" /></template></Column>
        </DataTable>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="prDialog.visible = false" />
        <Button label="Tambahkan" icon="pi pi-check" :disabled="!prDialog.rows.some((r) => r.pilih)" @click="addPrItems" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog ubah item ── -->
    <ItemPrDialog
      ref="itemDialogRef"
      v-model:visible="itemDlg.visible"
      :item="itemDlg.item"
      :md-item-options="mdItemOptions"
      :can-tambah-master="can('data_item_insert')"
      @cari-master="searchMdItem"
      @master-baru="bukaItemBaru"
      @save="simpanItemPr"
    />

    <!-- ── Dialog tambah item baru ke master item ── -->
    <ItemBaruDialog
      v-model:visible="itemBaru.visible"
      :nama-awal="itemBaru.namaAwal"
      :saving="itemBaru.saving"
      :error="itemBaru.error"
      @save="simpanItemBaru"
    />

    <PersyaratanDialog
      v-model:visible="syaratDlg.visible"
      :item="syaratDlg.index === null ? null : persyaratan[syaratDlg.index]"
      @save="simpanSyarat"
    />

    <DokumenProcDialog
      v-model:visible="dokDlg.visible"
      :item="dokDlg.index === null ? null : dokumen[dokDlg.index]"
      :saving="dokumenSaving"
      :error="dokumenError"
      @save="simpanDokumen"
    />
  </div>
</template>
