<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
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
import ToggleSwitch from 'primevue/toggleswitch';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import {
  clearPendingProcReqCreateSeed,
  peekPendingProcReqCreateSeed,
  peekSessionProcReqCreateSeed,
} from '@/composables/useProcReqEdit';
import { useRbac } from '@/composables/useRbac';
import { useRequestView } from '@/composables/useRequestView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import { unwrapList } from '../_shared/eprocMdHelpers.ts';
import { compareJenisNama } from '../_shared/eprocMdItemTree.ts';
import DokumenProcDialog from './components/DokumenProcDialog.vue';
import ItemBaruDialog from './components/ItemBaruDialog.vue';
import ItemPrDialog from './components/ItemPrDialog.vue';
import PersyaratanDialog from './components/PersyaratanDialog.vue';
import ProcReqDokumenPreview from './components/ProcReqDokumenPreview.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import TimPengadaanDialog from './components/TimPengadaanDialog.vue';
import VendorPilihDialog from './components/VendorPilihDialog.vue';
import { dokumenAksesLabel, normalizeDokumenAkses } from './components/dokumenAkses.js';
import { canEditPublishedStatus, canEditStatus, POLA_LABEL, polaLabel } from './components/procReqStatus.js';
import {
  validateForSave,
  validateStepInformasi,
  validateStepKonsolidasi,
} from './form-rules.ts';
import {
  indexSisipKualifikasi,
  inferJenisKualifikasi,
  isKualKode,
  isKualRow,
} from './kualifikasiJadwal.ts';
import {
  assignItemKeysExclusive,
  emptyLingkup,
  mayUseMultiLingkup,
  toLingkupPayload,
  usedItemKeysExcept,
  validateMultiLingkup,
} from './lingkupHelpers.ts';
import {
  clampVendorIds,
  resolveVendorInviteMode,
  vendorInviteHint,
} from './vendorMetodeRules.js';
import './procurement-paket-edit.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule (buat: pola/request_ids; ubah: proc_req_id). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-paket-edit';

// Dispatcher API + toast + konfirmasi + formatter + store tab + buka detail PR
const { module, moduleWithFiles } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const modulesStore = useModulesStore();
const auth = useAuthStore();
const { openRequestView } = useRequestView(MODULE_ID);

// ============================================================
// KONSTANTA
// ============================================================
/** Langkah wizard Buat Paket. */
const STEPS = [
  { id: 'konsolidasi', label: 'Konsolidasi Item PR', icon: 'pi pi-objects-column' },
  { id: 'informasi', label: 'Informasi Paket', icon: 'pi pi-file' },
  { id: 'jadwal', label: 'Jadwal & Persyaratan', icon: 'pi pi-calendar' },
  { id: 'pic', label: 'Tim Pengadaan', icon: 'pi pi-users' },
  { id: 'vendor', label: 'Vendor', icon: 'pi pi-building' },
  { id: 'review', label: 'Dokumen & Simpan', icon: 'pi pi-verified' },
];
/** Prioritas paket (kolom proc_req_prioritas). */
const PRIORITAS_OPTIONS = ['Rendah', 'Sedang', 'Tinggi'];
/** Opsi struktur ruang lingkup di Informasi Paket. */
const STRUKTUR_LINGKUP_OPTIONS = [
  { value: 'satu', label: 'Satu Ruang Lingkup', icon: 'pi pi-file' },
  { value: 'multi', label: 'Multi Ruang Lingkup', icon: 'pi pi-objects-column' },
];
/** Skema pengikatan per ruang lingkup. */
const SKEMA_PENGIKATAN_OPTIONS = [
  { label: 'PO', value: 'po' },
  { label: 'SPK', value: 'spk' },
];

// ============================================================
// STATE
// ============================================================
/** Id Paket tersimpan (null = belum disimpan sebagai draft). */
const procReqId = ref(null);
/** Bundel proc_req_get terakhir (untuk status/nomor). */
const bundle = ref(null);
/** Langkah wizard aktif (mulai dari konsolidasi item PR). */
const activeStep = ref('konsolidasi');
/** Status muat halaman. */
const loading = ref(false);
/** Status simpan ke server. */
const saving = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Galat validasi/simpan di atas form. */
const formError = ref('');

/** Isian header Paket (ProcReq). */
const form = reactive({
  proc_req_pola: 'pr_langsung',
  proc_req_judul: '',
  proc_req_deskripsi: '',
  organisasi_id: null,
  tahun_anggaran: new Date().getFullYear(),
  proc_req_catatan: '',
  kategori: '',
  proc_req_prioritas: 'Sedang',
  /** satu | multi — struktur ruang lingkup pengadaan. */
  struktur_lingkup: 'satu',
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
  /** Saklar publikasi. Tender selalu true. */
  pakai_publikasi: false,
});

/** Tanggal pembuatan (UI; draft baru = hari ini). */
const tanggalPembuatan = ref(new Date());
/** Item Paket (tiap item membawa sumber alokasi + metadata tampilan). */
const items = ref([]);
/** Kartu ruang lingkup (hanya mode multi). */
const lingkupRows = ref([]);
/** Hindari watch struktur saat applyBundle / reset. */
const skipStrukturWatch = ref(false);
/** Jadwal tahapan, persyaratan, dokumen. */
const tahap = ref([]);
/** Centang: pengadaan ini memakai tahap kualifikasi. */
const pakaiKualifikasi = ref(false);
/** pra = setelah pengumuman; pasca = setelah evaluasi. */
const jenisKualifikasi = ref('pra');
/** Katalog kualifikasi dari pemetaan metode, agar baris bisa disisipkan lagi. */
const kualifikasiTemplate = ref(null);
/** Tahan watch saat flag diisi dari data tersimpan atau dari metode. */
const suppressKualWatch = ref(false);
/** Pilihan jenis kualifikasi di jadwal. */
const JENIS_KUAL_OPTIONS = [
  { label: 'Pra', value: 'pra' },
  { label: 'Pasca', value: 'pasca' },
];
/** Metode memasang kualifikasi sebagai tahap default. */
const kualifikasiTersedia = computed(() => Boolean(kualifikasiTemplate.value?.tahap_id));
/** Petunjuk posisi kualifikasi untuk pengguna. */
const kualifikasiHint = computed(() => {
  if (!kualifikasiTersedia.value && !pakaiKualifikasi.value) {
    return 'Metode ini tidak memasang tahap kualifikasi.';
  }
  if (!pakaiKualifikasi.value) return 'Centang bila pengadaan ini memakai kualifikasi.';
  if (jenisKualifikasi.value === 'pasca') return 'Kualifikasi diletakkan setelah evaluasi.';
  return 'Kualifikasi diletakkan setelah pengumuman, sebelum penawaran.';
});
const persyaratan = ref([]);
const dokumen = ref([]);
/** Anggota tim pengadaan (jabatan Ketua / Anggota). */
const timRows = ref([]);
/** Tim peran user (legacy / load); disimpan bersama payload. */
const timUser = ref([]);
/** Penyedia diundang. */
const vendorIds = ref([]);
/** Dialog tambah anggota tim. */
const timDlg = reactive({ visible: false });
/** Pembuat paket (untuk opsi "Dari Pembuat") — diisi saat boot/applyBundle. */
const pembuatPaket = ref(null);

/** Picklist master. */
const organisasiOptions = ref([]);
const metodeOptions = ref([]);
const jenisOptions = ref([]);
const kontrakOptions = ref([]);
const userOptions = ref([]);
const vendorOptions = ref([]);
const kbliOptions = ref([]);
/** Dialog pilih vendor. */
const vendorDlg = reactive({ visible: false });
/** Opsi master item (picklist modul ini). */
const mdItemOptions = ref([]);
/** Kelompok induk untuk dialog tambah item. Dialog menyaring menurut jenis yang dipilih. */
const kelompokOptions = ref([]);
/** Jenis pengadaan untuk dialog item, bentuknya sama dengan master jenis. */
const jenisUntukItemBaru = computed(() =>
  [...jenisOptions.value]
    .map((row) => ({ jenis_pengadaan_id: row.value, jenis_pengadaan_nama: row.label }))
    .sort((a, b) => compareJenisNama(a.jenis_pengadaan_nama, b.jenis_pengadaan_nama)),
);
/** Dialog "Tambah item baru" ke master item. */
const itemBaru = reactive({ visible: false, namaAwal: '', saving: false, error: '' });
/** Dialog tambah/ubah item: terbuka, indeks baris (-1 = tambah), baris awal, mode. */
const itemDlg = reactive({ visible: false, index: null, item: null, mode: 'ubah' });
/** Ref dialog ubah item (untuk memilihkan master item yang baru dibuat). */
const itemDialogRef = ref(null);
/** Kata kunci terakhir di pencarian master item. */
const lastItemKeyword = ref('');

/** Mode sumber: satu PR atau konsolidasi beberapa PR. */
const sumberMode = ref('satu');
/** PR terpilih (mode satu). */
const selectedPrId = ref(null);
/** PR terpilih (mode konsolidasi). */
const selectedPrIds = ref([]);
/** Picklist PR disetujui (ada sisa qty). */
const prOptions = ref([]);
/** Daftar gabungan item dari PR terpilih (centang untuk masuk paket). */
const poolRows = ref([]);
/** Sedang memuat daftar item PR. */
const poolLoading = ref(false);
/** True saat pra-pilih PR dari payload — cegah Select mengosongkan model saat mount. */
const seedingPr = ref(false);
/** Key remount Select/MultiSelect setelah seed agar label tampil. */
const prSelectRenderKey = ref(0);
/** Seed `request_ids` tertunda karena boot masih loading. */
const queuedSeedKey = ref('');

/** Dialog persyaratan: indeks baris (null = tambah). */
const syaratDlg = reactive({ visible: false, index: null });
/** Dialog dokumen pengadaan: indeks baris (null = tambah). */
const dokDlg = reactive({ visible: false, index: null });
/** Status unggah dokumen di dialog. */
const dokumenSaving = ref(false);
/** Galat dialog dokumen. */
const dokumenError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Sudah tersimpan sebagai draft. */
const hasId = computed(() => Boolean(procReqId.value));
/** Status untuk badge (draft bila baru). */
const headerStatus = computed(() => bundle.value?.proc_req_status || 'draft');
/** Sumber legacy paket RUP (hanya baca). */
const hasLegacyRupSource = computed(() => items.value.some((it) => (it.sources ?? []).some((s) => s.plan_item_id)));
/** Boleh diubah: baru; user (draft/revisi/disetujui); superadmin pasca-publish; bukan sumber RUP legacy. */
const editable = computed(() => {
  if (hasLegacyRupSource.value) return false;
  if (!hasId.value) return true;
  const st = String(bundle.value?.proc_req_status ?? '');
  if (canEditStatus(st)) return true;
  if (canEditPublishedStatus(st) && can('proc_req_update_published')) return true;
  return false;
});
/** Judul halaman. */
const formTitle = computed(() => (hasId.value ? 'Ubah Paket Pengadaan' : 'Buat Paket Pengadaan'));
/** Nomor paket (readonly). */
const nomorPaket = computed(() => bundle.value?.proc_req_nomor || 'Otomatis saat disimpan');
/** Indeks langkah aktif (0-based). */
const stepIndex = computed(() => STEPS.findIndex((s) => s.id === activeStep.value));
/** Kode metode terpilih (dari picklist). */
const metodeKodeAktif = computed(() => {
  const m = metodeOptions.value.find((o) => String(o.value) === String(form.metode_id ?? ''));
  return m?.kode != null ? String(m.kode) : '';
});
/** Mode undangan vendor menurut metode. */
const vendorInviteMode = computed(() => resolveVendorInviteMode(metodeKodeAktif.value));
/** Petunjuk undangan vendor. */
const vendorInviteHintText = computed(() => vendorInviteHint(vendorInviteMode.value));

/** Label tombol lanjut di header. */
const lanjutLabel = computed(() => {
  if (activeStep.value === 'konsolidasi') return 'Informasi Paket';
  if (activeStep.value === 'informasi') return 'Jadwal & Persyaratan';
  if (activeStep.value === 'jadwal') return 'Tim Pengadaan';
  if (activeStep.value === 'pic') return 'Vendor';
  if (activeStep.value === 'vendor') return 'Dokumen Paket';
  return 'Simpan & Lanjutkan';
});
/** User_id Ketua dari tabel tim. */
const ketuaId = computed(() => timRows.value.find((r) => r.jabatan === 'ketua')?.user_id || null);
/** Label Ketua untuk ringkasan / dokumen. */
const ketuaLabel = computed(() => {
  const row = timRows.value.find((r) => r.jabatan === 'ketua');
  return row?.nama || '—';
});
/** Id anggota yang sudah di tim (cegah duplikat di dialog). */
const timExistingIds = computed(() => timRows.value.map((r) => r.user_id));
/** Total HPS = Σ subtotal item. */
const totalHps = computed(() => Math.round(items.value.reduce((a, it) => a + itemSubtotal(it), 0) * 100) / 100);
/** Qty tiap item > 0 (sumber PR atau qty item tambahan). */
const alokasiValid = computed(
  () =>
    items.value.length > 0 &&
    items.value.every((it) => {
      if (isManualItem(it)) return Number(it.qty) > 0;
      return (it.sources ?? []).length > 0 && (it.sources ?? []).every((s) => Number(s.qty_alokasi) > 0);
    }),
);
/** Jumlah PR unik sebagai sumber. */
const sumberPrList = computed(() => {
  const map = new Map();
  for (const it of items.value) {
    for (const s of it.sources ?? []) {
      if (!s.request_id) continue;
      const id = String(s.request_id);
      if (!map.has(id)) map.set(id, { request_id: id, label: s.label || 'PR' });
    }
  }
  return [...map.values()];
});
/** Jumlah item yang dicentang di pool. */
const poolDipilihCount = computed(() => poolRows.value.filter((r) => r.dipilih).length);
/**
 * Jenis pengadaan per item terpilih (master item → PR → header form).
 * Multi lingkup hanya bila ada ≥ 2 jenis berbeda (mis. Barang + Jasa).
 */
const itemJenisIds = computed(() =>
  items.value.map((it) => {
    const fromItem = it.jenis_pengadaan_id != null ? String(it.jenis_pengadaan_id).trim() : '';
    if (fromItem) return fromItem;
    const md = it.item_id
      ? mdItemOptions.value.find((o) => String(o.item_id) === String(it.item_id))
      : null;
    const fromMd = md?.jenis_pengadaan_id != null ? String(md.jenis_pengadaan_id).trim() : '';
    if (fromMd) return fromMd;
    const reqId = it.sources?.find((s) => s.request_id)?.request_id;
    const pr = reqId ? prOptions.value.find((p) => String(p.value) === String(reqId)) : null;
    const fromPr = pr?.jenis_pengadaan_id != null ? String(pr.jenis_pengadaan_id).trim() : '';
    if (fromPr) return fromPr;
    return form.jenis_pengadaan_id != null ? String(form.jenis_pengadaan_id).trim() : '';
  }),
);
/** Tampilkan pilihan struktur hanya bila item terpilih punya ≥ 2 jenis. */
const showStrukturPengadaan = computed(() => mayUseMultiLingkup(itemJenisIds.value));
/** PR tersedia yang masih punya sisa. */
const prOptionsAvailable = computed(() => prOptions.value.filter((p) => Number(p.sisa_qty) > 0));
/**
 * Opsi Select/MultiSelect: PR tersedia + yang sudah dipilih
 * (agar seed dari inbox tetap tampil meski di luar top-100 picklist / sisa 0).
 */
const prSelectOptions = computed(() => {
  const byId = new Map(prOptionsAvailable.value.map((p) => [String(p.value), p]));
  for (const id of currentPrIds()) {
    if (byId.has(id)) continue;
    const hit = prOptions.value.find((p) => String(p.value) === id);
    if (hit) {
      byId.set(id, hit);
      continue;
    }
    byId.set(id, {
      label: id,
      value: id,
      sisa_qty: 0,
      total_qty: 0,
      alokasi_qty: 0,
      request_nomor: id,
      request_judul: '—',
      request_hps: null,
      request_pagu: null,
      request_tanggal: null,
      unit_id: null,
      organisasi_id: null,
      unit_label: '—',
    });
  }
  return [...byId.values()];
});
/** Baris tabel PR yang sedang dipilih (satu / multi). */
const selectedPrRows = computed(() => {
  const byId = new Map(prOptions.value.map((p) => [String(p.value), p]));
  return currentPrIds().map((id) => {
    const hit = byId.get(id);
    if (hit) return hit;
    return {
      value: id,
      request_nomor: id,
      request_judul: '—',
      unit_label: '—',
      request_tanggal: null,
      request_hps: null,
      sisa_qty: 0,
    };
  });
});
/** Baris tabel penyedia yang diundang (detail dari picklist). */
const selectedVendorRows = computed(() => {
  const byId = new Map(vendorOptions.value.map((v) => [String(v.value), v]));
  return (vendorIds.value ?? []).map((id) => {
    const key = String(id);
    const hit = byId.get(key);
    if (hit) return hit;
    return {
      value: key,
      vendor_nama: key,
      vendor_npwp: '—',
      vendor_email: '',
      vendor_telp: '',
      vendor_alamat: '',
      vendor_lokasi: '—',
      vendor_kategori: '—',
      vendor_jenis: '',
      vendor_klasifikasi: '',
      vendor_kode: '',
      vendor_status: 'active',
    };
  });
});

/** Pesan error multi-lingkup (null = OK / mode satu). */
const lingkupError = computed(() => {
  if (form.struktur_lingkup !== 'multi') return null;
  return validateMultiLingkup(
    lingkupRows.value,
    items.value.map((it) => String(it._key)),
  );
});

/** Nilai untuk aturan validasi (form-rules.ts). */
const ruleValues = computed(() => ({
  ...form,
  pic_user_id: ketuaId.value,
  item_count: items.value.length,
  alokasi_valid: alokasiValid.value,
  hps: totalHps.value,
  tahap_count: tahap.value.length,
  persyaratan_count: persyaratan.value.length,
  tim_count: timRows.value.length + timUser.value.length,
  vendor_count: vendorIds.value.length,
  struktur_lingkup: form.struktur_lingkup,
  lingkup_ok: lingkupError.value == null,
  lingkup_error: lingkupError.value,
}));

/** Tahun anggaran: tahun ini −1 … +2 beserta tahun tersimpan. */
const tahunOptions = computed(() => {
  const base = new Date().getFullYear();
  const set = new Set([base - 1, base, base + 1, base + 2]);
  if (form.tahun_anggaran) set.add(Number(form.tahun_anggaran));
  return [...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }));
});

// ============================================================
// WATCHERS
// ============================================================
/** Pola mengikuti mode sumber yang dipilih di langkah 1. */
watch(sumberMode, (mode) => {
  if (!editable.value) return;
  form.proc_req_pola = mode === 'banyak' ? 'konsolidasi' : 'pr_langsung';
});

/** Prune assignment lingkup bila item tab 1 berubah. */
watch(
  items,
  () => {
    if (form.struktur_lingkup !== 'multi' || !lingkupRows.value.length) return;
    const alive = new Set(items.value.map((it) => String(it._key)));
    lingkupRows.value = lingkupRows.value.map((r) => ({
      ...r,
      item_keys: (r.item_keys ?? []).filter((k) => alive.has(String(k))),
    }));
  },
  { deep: true },
);

/** Sinkron header jenis dari lingkup pertama (mode multi). */
watch(
  lingkupRows,
  () => {
    if (form.struktur_lingkup !== 'multi') return;
    const first = lingkupRows.value[0];
    if (!first) return;
    form.jenis_pengadaan_id = first.jenis_pengadaan_id || null;
    form.jenis_kontrak = first.jenis_kontrak || null;
    syncKategoriDariJenis();
  },
  { deep: true },
);

/** Beralih satu ↔ multi: seed / fold kartu lingkup. */
watch(
  () => form.struktur_lingkup,
  async (next, prev) => {
    if (skipStrukturWatch.value || !editable.value) return;
    if (next === prev) return;
    if (next === 'multi') {
      if (!lingkupRows.value.length) {
        const keys = items.value.map((it) => String(it._key));
        lingkupRows.value = [
          emptyLingkup(newKey(), {
            nama: String(form.proc_req_judul ?? '').trim() || 'Ruang lingkup 1',
            jenis_pengadaan_id: form.jenis_pengadaan_id || null,
            jenis_kontrak: form.jenis_kontrak || null,
            skema_pengikatan: 'po',
            item_keys: keys,
          }),
        ];
      }
      return;
    }
    // → satu
    if (lingkupRows.value.length > 1) {
      const ok = await confirm(
        'Ubah ke satu ruang lingkup?',
        'Hanya data ruang lingkup pertama yang dipertahankan di header paket.',
        'Ya, ubah',
      );
      if (!ok) {
        skipStrukturWatch.value = true;
        form.struktur_lingkup = 'multi';
        await nextTick();
        skipStrukturWatch.value = false;
        return;
      }
    }
    const first = lingkupRows.value[0];
    if (first) {
      form.jenis_pengadaan_id = first.jenis_pengadaan_id || form.jenis_pengadaan_id;
      form.jenis_kontrak = first.jenis_kontrak || form.jenis_kontrak;
      syncKategoriDariJenis();
    }
    lingkupRows.value = [];
  },
);

/**
 * Bila tab sudah mounted lalu payload `request_ids` datang/berganti
 * (reuse tab / merge payload), terapkan ulang pilihan PR.
 */
watch(
  () => normalizeSeedIds(props.payload).join(','),
  async (key, prev) => {
    if (!key || key === prev || procReqId.value) return;
    if (loading.value) {
      queuedSeedKey.value = key;
      return;
    }
    const want = key.split(',').filter(Boolean);
    const have = [...currentPrIds()].sort();
    const wantSorted = [...want].sort();
    if (wantSorted.length === have.length && wantSorted.every((id, i) => id === have[i])) return;
    try {
      await applySeedRequestIds(want);
    } catch (e) {
      formError.value = formatUserFacingError(e);
    }
  },
);

watch(
  () => form.jenis_pengadaan_id,
  () => {
    if (itemDlg.visible) void searchMdItem(lastItemKeyword.value);
    if (itemBaru.visible) void muatKelompokItem();
  },
);

/** Satu jenis item saja → paksa satu ruang lingkup (sembunyikan pilihan struktur). */
watch(
  showStrukturPengadaan,
  (bolehMulti) => {
    if (bolehMulti || form.struktur_lingkup !== 'multi') return;
    skipStrukturWatch.value = true;
    form.struktur_lingkup = 'satu';
    const first = lingkupRows.value[0];
    if (first) {
      form.jenis_pengadaan_id = first.jenis_pengadaan_id || form.jenis_pengadaan_id;
      form.jenis_kontrak = first.jenis_kontrak || form.jenis_kontrak;
      syncKategoriDariJenis();
    }
    lingkupRows.value = [];
    nextTick(() => {
      skipStrukturWatch.value = false;
    });
  },
  { immediate: true },
);

// ============================================================
// HELPERS
// ============================================================
/** Label pilihan terpilih dari daftar opsi. */
/** Ikon kartu metode pengadaan (berdasarkan kode master). */
function iconForMetode(kode) {
  const k = String(kode ?? '').toLowerCase();
  if (k.includes('penunjukan')) return 'pi pi-user';
  if (k.includes('pengadaan-langsung') || k.includes('pembelian-langsung')) return 'pi pi-shopping-cart';
  if (k.includes('terbatas')) return 'pi pi-filter';
  if (k.includes('tender')) return 'pi pi-megaphone';
  return 'pi pi-briefcase';
}

/** Pilih metode dari kartu (Informasi Paket); muat persyaratan (+ jadwal bila kosong). */
async function pilihMetode(metodeId) {
  if (!editable.value) return;
  const prevKode = metodeOptions.value.find((o) => String(o.value) === String(form.metode_id ?? ''))?.kode;
  const next = metodeId || null;
  const changed = String(form.metode_id ?? '') !== String(next ?? '');
  form.metode_id = next;
  const kode = metodeOptions.value.find((o) => String(o.value) === String(next ?? ''))?.kode;
  if (kode === 'tender') form.pakai_publikasi = true;
  else if (prevKode === 'tender') form.pakai_publikasi = false;
  // Sesuaikan jumlah vendor undangan dengan aturan metode baru.
  const mode = resolveVendorInviteMode(kode);
  const before = (vendorIds.value ?? []).length;
  vendorIds.value = clampVendorIds(vendorIds.value, mode);
  if (before > vendorIds.value.length && mode === 'single') {
    toast.info('Metode penunjukan langsung hanya mengizinkan satu penyedia. Daftar undangan disesuaikan.');
  }
  if (!next || !changed) return;
  await loadSyaratDefault();
  if (!tahap.value.length) await loadTahapDefault();
  else await segarkanTemplateKualifikasi();
}

function labelOf(options, value, key = 'value') {
  return options.find((o) => o[key] === value)?.label ?? '';
}

/** Samakan kolom teks `kategori` dengan nama jenis pengadaan (Barang / Jasa / …). */
function syncKategoriDariJenis() {
  const nama = labelOf(jenisOptions.value, form.jenis_pengadaan_id);
  if (nama) form.kategori = nama;
}

/** Tambah kartu ruang lingkup kosong. */
function tambahLingkup() {
  if (!editable.value) return;
  const n = lingkupRows.value.length + 1;
  lingkupRows.value = [
    ...lingkupRows.value,
    emptyLingkup(newKey(), { nama: `Ruang lingkup ${n}`, skema_pengikatan: 'po' }),
  ];
}

/** Hapus kartu lingkup (minimal satu tetap ada). */
async function hapusLingkup(index) {
  if (!editable.value || lingkupRows.value.length <= 1) return;
  const row = lingkupRows.value[index];
  const ok = await confirm('Hapus ruang lingkup?', row?.nama || `Ruang lingkup ${index + 1}`);
  if (!ok) return;
  lingkupRows.value = lingkupRows.value.filter((_, i) => i !== index);
}

/** Set assignment kebutuhan (eksklusif antar kartu). */
function onLingkupItemsChange(lingkupKey, keys) {
  lingkupRows.value = assignItemKeysExclusive(lingkupRows.value, lingkupKey, keys ?? []);
}

/** Item sudah dipakai lingkup lain (tidak bisa dicentang di kartu ini). */
function isLingkupItemLocked(lingkupKey, itemKey) {
  return usedItemKeysExcept(lingkupRows.value, lingkupKey).has(String(itemKey));
}

/** Apakah item tercentang di kartu lingkup ini. */
function isLingkupItemDipilih(lingkupKey, itemKey) {
  const row = lingkupRows.value.find((r) => r._key === lingkupKey);
  return (row?.item_keys ?? []).map(String).includes(String(itemKey));
}

/** Jumlah item yang di-assign ke satu lingkup. */
function lingkupDipilihCount(lingkupKey) {
  const row = lingkupRows.value.find((r) => r._key === lingkupKey);
  return (row?.item_keys ?? []).length;
}

/** Lingkup yang saat ini memegang item (atau null). */
function findLingkupOwner(itemKey) {
  const key = String(itemKey);
  const idx = lingkupRows.value.findIndex((r) => (r.item_keys ?? []).map(String).includes(key));
  if (idx < 0) return null;
  const row = lingkupRows.value[idx];
  const nama = String(row.nama ?? '').trim();
  return {
    key: row._key,
    index: idx,
    nama,
    label: nama ? `Ruang lingkup ${idx + 1} · ${nama}` : `Ruang lingkup ${idx + 1}`,
  };
}

/** Info kunci item di lingkup lain (untuk keterangan + tautan pindah). */
function lingkupItemLockInfo(lingkupKey, itemKey) {
  if (!isLingkupItemLocked(lingkupKey, itemKey)) return null;
  return findLingkupOwner(itemKey);
}

/** Pindahkan item ke lingkup aktif (lepas dari lingkup lain). */
function switchLingkupItem(toLingkupKey, itemKey) {
  if (!editable.value) return;
  const row = lingkupRows.value.find((r) => r._key === toLingkupKey);
  const current = (row?.item_keys ?? []).map(String);
  const key = String(itemKey);
  onLingkupItemsChange(toLingkupKey, [...new Set([...current, key])]);
}

/** Gulir ke kartu ruang lingkup pemilik item. */
function scrollToLingkup(lingkupKey) {
  const el = document.getElementById(`bp-lingkup-card-${lingkupKey}`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** True bila item ditambah dari pengadaan (bukan dari PR/RUP). */
function isManualItem(it) {
  if (it?.manual === true) return true;
  const src = it?.sources ?? [];
  return !src.some((s) => s.request_lingkup_item_id || s.plan_item_id);
}

/** Label PR / sumber dari baris item konsolidasi. */
function itemSumberLabel(it) {
  if (isManualItem(it)) return 'Tambahan';
  const src = it?.sources?.[0];
  if (!src) return '—';
  const lid = src.request_lingkup_item_id;
  if (lid) {
    const pool = poolRows.value.find((r) => String(r.request_lingkup_item_id) === String(lid));
    if (pool?.request_nomor) return pool.request_nomor;
  }
  return src.label || '—';
}

/** Label unit pengusul dari item / pool. */
function itemUnitLabel(it) {
  if (isManualItem(it)) return 'Pengadaan';
  const src = it?.sources?.[0];
  if (!src) return '—';
  const lid = src.request_lingkup_item_id;
  if (lid) {
    const pool = poolRows.value.find((r) => String(r.request_lingkup_item_id) === String(lid));
    if (pool?.unit_nama) return pool.unit_nama;
  }
  return src.unit_id || '—';
}

/** Centang / kosongkan satu item di kartu lingkup. */
function onLingkupItemToggle(lingkupKey, itemKey, checked) {
  if (!editable.value) return;
  if (isLingkupItemLocked(lingkupKey, itemKey)) return;
  const row = lingkupRows.value.find((r) => r._key === lingkupKey);
  const current = (row?.item_keys ?? []).map(String);
  const key = String(itemKey);
  const next = checked
    ? [...new Set([...current, key])]
    : current.filter((k) => k !== key);
  onLingkupItemsChange(lingkupKey, next);
}

/** Centang semua item yang masih bebas, atau kosongkan assignment kartu ini. */
function setLingkupItemsAll(lingkupKey, checked) {
  if (!editable.value) return;
  if (!checked) {
    onLingkupItemsChange(lingkupKey, []);
    return;
  }
  const used = usedItemKeysExcept(lingkupRows.value, lingkupKey);
  const keys = items.value.map((it) => String(it._key)).filter((k) => !used.has(k));
  onLingkupItemsChange(lingkupKey, keys);
}

/** Sinkron kategori dari jenis pengadaan di kartu lingkup. */
function onLingkupJenisChange(row) {
  const nama = labelOf(jenisOptions.value, row.jenis_pengadaan_id);
  if (nama && lingkupRows.value[0]?._key === row._key) {
    form.kategori = nama;
  }
}

/** Qty item: Σ alokasi sumber, atau qty langsung bila tambahan pengadaan. */
function itemQty(it) {
  if (isManualItem(it)) return Number(it.qty || 0);
  return (it.sources ?? []).reduce((a, s) => a + Number(s.qty_alokasi || 0), 0);
}
/** Subtotal uang satu baris item. */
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

/** Cetak pratinjau dokumen paket (siap diganti unduh PDF nanti). */
function printDokumenPaket() {
  window.print();
}

/** Beritahu modul daftar agar memuat ulang (dan membuka detail bila diminta). */
function notifySaved(openDetail) {
  window.dispatchEvent(new CustomEvent('fw:proc-req-saved', { detail: { proc_req_id: procReqId.value, open_detail: openDetail } }));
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

/** Muat item PR + header untuk sinkron isian Paket. */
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

/** Judul / nama kegiatan PR dari header API atau opsi Select. */
function judulDariPrHeader(header) {
  return String(
    header?.request_judul
      ?? header?.paket_judul
      ?? header?.proc_req_judul
      ?? '',
  ).trim();
}

/** Isi Nama Paket dari nama kegiatan PR pertama terpilih. */
function syncNamaPaketFromPrHeader(header) {
  let judul = judulDariPrHeader(header);
  // Fallback: label PR di Select (seed inbox) bila header API memakai kunci lain.
  if (!judul) {
    const firstId = currentPrIds()[0];
    const opt = firstId ? prOptions.value.find((p) => String(p.value) === String(firstId)) : null;
    judul = String(opt?.request_judul ?? '').trim();
    if (judul === '—') judul = '';
  }
  if (judul) form.proc_req_judul = judul;
}

/** Salin field header PR ke form Paket (selain judul — judul lewat syncNamaPaket). */
function applyFromPrHeader(header) {
  if (!header) return;
  if (!form.proc_req_deskripsi) {
    form.proc_req_deskripsi = String(
      header.paket_deskripsi ?? header.proc_req_deskripsi ?? header.request_deskripsi ?? '',
    );
  }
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
  metodeOptions.value = met.map((m) => {
    const kode = m.metode_kode != null ? String(m.metode_kode) : '';
    return {
      label: String(m.metode_nama || kode || 'Metode'),
      value: m.metode_id,
      kode,
      icon: iconForMetode(kode),
    };
  });
  jenisOptions.value = jen.map((j) => ({
    label: String(j.jenis_pengadaan_nama || '').trim(),
    value: j.jenis_pengadaan_id,
  }));
  // Bila header sudah punya jenis: sinkronkan teks kategori. Bila hanya kategori teks: cocokkan ke opsi jenis.
  if (form.jenis_pengadaan_id) {
    syncKategoriDariJenis();
  } else if (form.kategori) {
    const hit = jenisOptions.value.find(
      (o) => String(o.label).toLowerCase() === String(form.kategori).trim().toLowerCase(),
    );
    if (hit) {
      form.jenis_pengadaan_id = hit.value;
      form.kategori = hit.label;
    }
  }
  kontrakOptions.value = kon.map((k) => ({ label: k.jenis_kontrak, value: k.jenis_kontrak_kode }));
  userOptions.value = usr.map((u) => ({ label: u.nama || u.username, value: u.user_id }));
  vendorOptions.value = mapVendorOptions(ven);
  kbliOptions.value = kbl.map((k) => ({ label: `${k.kbli_kode} — ${k.kbli_nama}`, value: k.kbli_kode }));
  await searchMdItem('');
}

/** Petakan baris API vendor → opsi tabel/dialog. */
function mapVendorOptions(rows) {
  return (rows ?? []).map((v) => {
    const nama = String(v.vendor_nama || '').trim() || 'Penyedia';
    const npwp = String(v.vendor_npwp || '').trim();
    const lokasi = [v.vendor_kabupaten, v.vendor_provinsi].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
    const kategori = Array.isArray(v.vendor_kategori)
      ? v.vendor_kategori.filter(Boolean).join(', ')
      : String(v.vendor_kategori || '').trim();
    return {
      label: npwp ? `${nama} — ${npwp}` : nama,
      value: String(v.vendor_id),
      vendor_kode: v.vendor_kode != null ? String(v.vendor_kode) : '',
      vendor_nama: nama,
      vendor_npwp: npwp || '—',
      vendor_email: v.vendor_email != null ? String(v.vendor_email) : '',
      vendor_telp: v.vendor_telp != null ? String(v.vendor_telp) : (v.vendor_wa != null ? String(v.vendor_wa) : ''),
      vendor_alamat: v.vendor_alamat != null ? String(v.vendor_alamat) : '',
      vendor_lokasi: lokasi || '—',
      vendor_kategori: kategori || '—',
      vendor_jenis: v.vendor_jenis != null ? String(v.vendor_jenis) : '',
      vendor_klasifikasi: v.vendor_klasifikasi_usaha != null ? String(v.vendor_klasifikasi_usaha) : '',
      vendor_status: v.vendor_status != null ? String(v.vendor_status) : 'active',
    };
  });
}

/** Muat ulang picklist vendor (filter KBLI / kata kunci dari dialog). */
async function reloadVendorOptions(filter = {}) {
  try {
    const rows = await pick('vendor_picklist', {
      keyword: filter.keyword || undefined,
      kbli: filter.filter_mode === 'kbli' && Array.isArray(filter.kbli) && filter.kbli.length ? filter.kbli : undefined,
    });
    vendorOptions.value = mapVendorOptions(rows);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog pilih vendor. */
function bukaVendorDialog() {
  if (!editable.value) return;
  if (!form.metode_id) {
    toast.info('Pilih metode pengadaan di langkah Informasi Paket terlebih dahulu.');
    return;
  }
  vendorDlg.visible = true;
}

/** Terapkan id dari dialog pilih vendor. */
function terapkanVendorDialog(ids) {
  vendorIds.value = clampVendorIds(ids, vendorInviteMode.value);
  vendorDlg.visible = false;
}

/** Muat / cari master item di server (filter Select). */
async function searchMdItem(keyword) {
  try {
    const kw = String(keyword ?? '').trim();
    lastItemKeyword.value = kw;
    const res = await module(MODULE_ID, 'data', 'item_picklist', {
      keyword: kw || undefined,
      jenis_pengadaan_id: form.jenis_pengadaan_id || undefined,
    });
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
    if (!mdItemOptions.value.length) mdItemOptions.value = [];
  }
}

/** Bentuk opsi Select dari baris picklist / header / seed inbox. */
function mapPrOptionRow(r) {
  const orgId = r.organisasi_id != null ? String(r.organisasi_id) : '';
  const unitKode = r.unit_id != null ? String(r.unit_id) : '';
  const unitLabel =
    String(r.unit_label ?? r.unit_nama ?? '').trim() ||
    (orgId ? labelOf(organisasiOptions.value, orgId) : '') ||
    unitKode ||
    '—';
  const requestId = String(r.request_id ?? r.value ?? '');
  const nomor = r.request_nomor || 'PR';
  const judul = r.request_judul || '—';
  return {
    label: `${nomor}${judul && judul !== '—' ? ` — ${judul}` : ''}`,
    value: requestId,
    sisa_qty: Number(r.sisa_qty ?? 0),
    total_qty: Number(r.total_qty ?? 0),
    alokasi_qty: Number(r.alokasi_qty ?? 0),
    request_nomor: nomor,
    request_judul: judul,
    request_hps: r.request_hps != null ? Number(r.request_hps) : null,
    request_pagu: r.request_pagu != null ? Number(r.request_pagu) : null,
    request_tanggal: r.request_tanggal || null,
    unit_id: unitKode || null,
    organisasi_id: orgId || null,
    unit_label: unitLabel,
    jenis_pengadaan_id: r.jenis_pengadaan_id ?? null,
  };
}

/** Muat picklist PR disetujui (pertahankan opsi seed yang sudah ada). */
async function loadPrOptions() {
  const rows = await pick('request_picklist', { exclude_proc_req_id: procReqId.value || undefined });
  const fromApi = rows.map((r) => mapPrOptionRow(r));
  const byId = new Map(fromApi.map((p) => [String(p.value), p]));
  // Seed / pilihan saat ini tidak boleh hilang saat picklist menimpa daftar.
  for (const prev of prOptions.value) {
    const id = String(prev.value);
    if (!byId.has(id)) byId.set(id, prev);
    else byId.set(id, { ...byId.get(id), ...prev, label: prev.label || byId.get(id).label });
  }
  for (const id of currentPrIds()) {
    if (byId.has(id)) continue;
    byId.set(id, mapPrOptionRow({ request_id: id, request_nomor: id, sisa_qty: 1 }));
  }
  prOptions.value = [...byId.values()];
}

/**
 * Normalisasi `request_ids` / `request_id` dari payload openModule.
 * @param {Record<string, unknown>|null|undefined} payload
 * @returns {string[]}
 */
function normalizeSeedIds(payload) {
  if (!payload || typeof payload !== 'object') return [];
  let raw = payload.request_ids;
  if (raw == null && payload.request_id != null) raw = [payload.request_id];
  if (typeof raw === 'string') {
    raw = raw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  }
  let ids = Array.isArray(raw)
    ? raw.map((x) => String(x ?? '').trim()).filter(Boolean)
    : [];
  // Fallback: ambil id dari objek seed bila request_ids kosong.
  if (!ids.length && Array.isArray(payload.request_seed)) {
    ids = payload.request_seed
      .map((r) => String(r?.request_id ?? r?.value ?? '').trim())
      .filter(Boolean);
  }
  return [...new Set(ids)];
}

/**
 * Gabungkan pending memory + prop tab + session (pending/memory menang untuk seed).
 * Tidak menghapus cadangan — hapus lewat clearPending setelah seed sukses.
 * @returns {Record<string, unknown>}
 */
function resolveBootPayload() {
  const pending = peekPendingProcReqCreateSeed();
  const sessionSeed = peekSessionProcReqCreateSeed();
  const fromProps =
    props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const layers = [sessionSeed, pending, fromProps].filter((x) => x && typeof x === 'object');
  const merged = Object.assign({}, ...layers);
  const ids =
    normalizeSeedIds(fromProps).length
      ? normalizeSeedIds(fromProps)
      : normalizeSeedIds(pending).length
        ? normalizeSeedIds(pending)
        : normalizeSeedIds(sessionSeed);
  const seedRows = [fromProps, pending, sessionSeed]
    .map((p) => (Array.isArray(p?.request_seed) ? p.request_seed : []))
    .find((arr) => arr.length);
  return {
    ...merged,
    request_ids: ids,
    request_seed: seedRows || [],
  };
}

/**
 * Sisipkan / timpa opsi Select dari objek `request_seed` (inbox).
 * Objek penuh di depan daftar agar langsung tampil di Select.
 */
function injectSeedOptionsFromPayload(payload) {
  const seed = Array.isArray(payload?.request_seed) ? payload.request_seed : [];
  if (!seed.length) return;
  const byId = new Map(prOptions.value.map((p) => [String(p.value), p]));
  const seedIds = [];
  for (const row of seed) {
    const id = String(row?.request_id ?? row?.value ?? '').trim();
    if (!id) continue;
    seedIds.push(id);
    const sisa = Number(row?.sisa_qty ?? row?.qty_total ?? 1);
    const mapped = mapPrOptionRow({
      ...row,
      request_id: id,
      sisa_qty: sisa > 0 ? sisa : 1,
    });
    const prev = byId.get(id);
    byId.set(id, prev ? { ...prev, ...mapped, sisa_qty: Math.max(Number(prev.sisa_qty) || 0, mapped.sisa_qty) } : mapped);
  }
  const seeded = seedIds.map((id) => byId.get(id)).filter(Boolean);
  const rest = [...byId.values()].filter((p) => !seedIds.includes(String(p.value)));
  prOptions.value = [...seeded, ...rest];
}

/**
 * Pastikan ID seed ada di `prOptions` (fetch header bila belum ada objek seed).
 * @param {string[]} ids
 */
async function ensurePrOptionsForIds(ids) {
  const want = (ids ?? []).map((x) => String(x ?? '').trim()).filter(Boolean);
  for (const requestId of want) {
    if (prOptions.value.some((p) => String(p.value) === requestId)) continue;
    const { header, items: rows } = await fetchRequestItems(requestId);
    if (!header) {
      prOptions.value = [
        ...prOptions.value,
        mapPrOptionRow({
          request_id: requestId,
          request_nomor: requestId,
          request_judul: '—',
          sisa_qty: 1,
        }),
      ];
      continue;
    }
    const total = rows.reduce((a, r) => a + Number(r.qty ?? 0), 0);
    const dipakai = rows.reduce((a, r) => a + Number(r.alokasi_qty ?? 0), 0);
    const sisa = rows.reduce((a, r) => a + Number(r.sisa_qty ?? 0), 0);
    prOptions.value = [
      ...prOptions.value,
      mapPrOptionRow({
        ...header,
        request_id: requestId,
        total_qty: total,
        alokasi_qty: dipakai,
        sisa_qty: sisa > 0 ? sisa : Math.max(1, total - dipakai),
      }),
    ];
  }
}

/**
 * Terapkan pilihan PR ke Select dari objek/id payload (request-inbox).
 * @param {string[]} seedIds
 * @param {Record<string, unknown>|null} [payload]
 */
/**
 * Set mode + nilai Select dari id (sync, tanpa fetch).
 * @param {string[]} ids
 */
function applySeedSelectionSync(ids) {
  const list = (ids ?? []).map((x) => String(x ?? '').trim()).filter(Boolean);
  if (!list.length) return;
  if (list.length === 1) {
    sumberMode.value = 'satu';
    form.proc_req_pola = 'pr_langsung';
    selectedPrIds.value = [];
    selectedPrId.value = list[0];
  } else {
    sumberMode.value = 'banyak';
    form.proc_req_pola = 'konsolidasi';
    selectedPrId.value = null;
    selectedPrIds.value = [...list];
  }
}

async function applySeedRequestIds(seedIds, payload = props.payload) {
  const ids = (seedIds ?? []).map((x) => String(x ?? '').trim()).filter(Boolean);
  if (!ids.length) return;
  seedingPr.value = true;
  try {
    // Objek dari modul sebelumnya dulu — Select punya label sebelum nilai di-set.
    injectSeedOptionsFromPayload(payload);
    applySeedSelectionSync(ids);
    prSelectRenderKey.value += 1;
    await nextTick();
    await ensurePrOptionsForIds(ids);
    applySeedSelectionSync(ids);
    await loadPoolFromSelectedPrs({ keepSelection: false, syncNamaPaket: true, applyHeader: true });
    setPoolDipilihAll(true);
    await nextTick();
    clearPendingProcReqCreateSeed();
  } finally {
    seedingPr.value = false;
  }
}

/** Hapus satu PR dari pilihan; muat ulang pool + nama paket. */
async function hapusPrTerpilih(requestId) {
  if (!editable.value) return;
  const id = String(requestId ?? '');
  if (!id) return;
  if (sumberMode.value === 'satu') {
    selectedPrId.value = null;
  } else {
    selectedPrIds.value = (selectedPrIds.value ?? []).map(String).filter((x) => x !== id);
  }
  await loadPoolFromSelectedPrs({ keepSelection: false, syncNamaPaket: true, applyHeader: true });
}

/** Buka tab detail Purchase Request (request-view). */
function lihatDetailPr(row) {
  const id = String(row?.value ?? row?.request_id ?? '').trim();
  if (!id) return;
  openRequestView({
    request_id: id,
    request_judul: row?.request_judul || row?.request_nomor || 'Detail PR',
  });
}

/** Hapus penyedia dari daftar undangan. */
function hapusVendorTerpilih(vendorId) {
  if (!editable.value) return;
  const id = String(vendorId ?? '');
  if (!id) return;
  vendorIds.value = (vendorIds.value ?? []).map(String).filter((x) => x !== id);
}

/** Id PR yang sedang dipilih menurut mode. */
function currentPrIds() {
  if (sumberMode.value === 'satu') {
    return selectedPrId.value ? [String(selectedPrId.value)] : [];
  }
  return (selectedPrIds.value ?? []).map((id) => String(id)).filter(Boolean);
}

/** Bentuk baris pool dari item PR (sisa > 0). Default: semua item terpilih. */
/** Sisa qty baris pool (API atau qty − alokasi). */
function poolRowSisa(r) {
  const diminta = Number(r.qty ?? 0);
  const dialok = Number(r.alokasi_qty ?? 0);
  const fromApi = Number(r.sisa_qty);
  if (Number.isFinite(fromApi) && fromApi > 0) return fromApi;
  if (Number.isFinite(diminta) && diminta > dialok) return diminta - dialok;
  return Number.isFinite(fromApi) ? Math.max(0, fromApi) : 0;
}

function poolRowFromPrItem(r, prevMap, defaultDipilih = true) {
  const id = String(r.request_lingkup_item_id);
  const prev = prevMap?.get(id);
  const sisa = poolRowSisa(r);
  const bolehAlokasi = sisa > 0;
  // Boleh > sisa (pengadaan lebih); default = sisa agar PR tertutup.
  const qty = prev ? Math.max(0, Number(prev.qty_alokasi ?? sisa)) : sisa;
  return {
    _key: prev?._key || newKey(),
    request_lingkup_item_id: r.request_lingkup_item_id,
    request_id: r.request_id,
    request_nomor: r.request_nomor || 'PR',
    unit_id: r.unit_id || null,
    unit_nama: r.unit_nama || r.unit_id || '—',
    item_id: r.item_id || null,
    /** Jenis pengadaan item (dari master atau header PR). */
    jenis_pengadaan_id: r.jenis_pengadaan_id || null,
    nama: r.nama || 'Item',
    spesifikasi: r.spesifikasi || '',
    satuan: r.satuan || '',
    harga_satuan: Number(r.harga_satuan || 0),
    qty: Number(r.qty ?? 0),
    alokasi_qty: Number(r.alokasi_qty ?? 0),
    sisa_qty: sisa,
    qty_alokasi: bolehAlokasi ? (qty > 0 ? qty : sisa) : 0,
    dipilih: bolehAlokasi ? (prev ? Boolean(prev.dipilih) : defaultDipilih) : false,
    /** PR item sudah habis dialokasikan ke paket lain. */
    tidak_ada_sisa: !bolehAlokasi,
  };
}

/** Sinkron `items` dari baris pool yang dicentang; pertahankan item tambahan pengadaan. */
function syncItemsFromPool() {
  const manuals = items.value.filter((it) => isManualItem(it));
  // Jumlah di tab 1 tidak diisi manual — default sisa PR (boleh diubah di tab Informasi).
  const fromPool = poolRows.value
    .filter((r) => r.dipilih)
    .map((r) => {
      const qty = Number(r.qty_alokasi) > 0 ? Number(r.qty_alokasi) : poolRowSisa(r);
      if (Number(r.qty_alokasi) !== qty) r.qty_alokasi = qty;
      return {
        _key: r._key,
        item_id: r.item_id || null,
        jenis_pengadaan_id: r.jenis_pengadaan_id || null,
        nama: r.nama || 'Item',
        spesifikasi: r.spesifikasi || '',
        satuan: r.satuan || '',
        harga_satuan: Number(r.harga_satuan || 0),
        qty: null,
        manual: false,
        sources: [
          {
            request_lingkup_item_id: r.request_lingkup_item_id,
            plan_item_id: null,
            request_id: r.request_id,
            qty_alokasi: qty,
            label: r.request_nomor || 'PR',
            unit_id: r.unit_id || null,
            sisa_qty: Number(r.sisa_qty),
          },
        ],
      };
    })
    .filter((it) => Number(it.sources[0].qty_alokasi) > 0);
  items.value = [...fromPool, ...manuals];
}

/** Muat daftar gabungan item dari PR terpilih. */
async function loadPoolFromSelectedPrs(opts = {}) {
  const ids = currentPrIds();
  const keepSelection = opts.keepSelection !== false;
  /** true = isi/ganti Nama Paket dari PR pertama (pilih/ganti PR); false saat muat paket tersimpan. */
  const syncNamaPaket = opts.syncNamaPaket === true;
  /** true = salin field header lain (unit, metode, …) dari PR pertama bila kosong. */
  const applyHeader = opts.applyHeader === true;
  /**
   * Item baru tanpa jejak sebelumnya: default terpilih.
   * Saat pulihkan paket tersimpan (`preselectMap`), yang tidak ada di map tetap tidak tercentang.
   */
  const defaultDipilih = opts.preselectMap instanceof Map ? false : true;
  const prevMap = new Map();
  if (keepSelection) {
    for (const r of poolRows.value) {
      prevMap.set(String(r.request_lingkup_item_id), r);
    }
  }
  if (opts.preselectMap instanceof Map) {
    for (const [k, v] of opts.preselectMap) prevMap.set(k, v);
  }

  if (!ids.length) {
    poolRows.value = [];
    syncItemsFromPool();
    if (syncNamaPaket) form.proc_req_judul = '';
    return;
  }

  poolLoading.value = true;
  try {
    const next = [];
    const prTanpaItemAlokasi = [];
    let headerApplied = false;
    let namaSynced = false;
    for (const requestId of ids) {
      const { header, items: rows, dokumen: prDocs } = await fetchRequestItems(requestId);
      const sisaPr = rows.reduce((a, x) => a + Math.max(0, Number(x.sisa_qty ?? 0)), 0);
      const optPr = prOptions.value.find((p) => String(p.value) === String(requestId));
      if (optPr) optPr.sisa_qty = sisaPr;
      if (sisaPr <= 0) prTanpaItemAlokasi.push(header?.request_nomor || requestId);
      if (syncNamaPaket && !namaSynced && header) {
        syncNamaPaketFromPrHeader(header);
        namaSynced = true;
      }
      if (applyHeader && !headerApplied && header) {
        applyFromPrHeader(header);
        headerApplied = true;
        if (form.metode_id) {
          if (!tahap.value.length) await loadTahapDefault();
          if (!persyaratan.value.length) await loadSyaratDefault();
        }
      }
      if (ids.length === 1 && prDocs?.length && !dokumen.value.length) {
        dokumen.value = mapPrDokumenRows(prDocs);
      }
      const unitKode = header?.unit_id != null ? String(header.unit_id) : '';
      const orgId = header?.organisasi_id != null ? String(header.organisasi_id) : '';
      const unitNama =
        (orgId ? labelOf(organisasiOptions.value, orgId) : '') || unitKode || '—';
      const jenisPr = header?.jenis_pengadaan_id ?? null;
      // Pastikan opsi PR membawa jenis agar deteksi multi-lingkup akurat.
      if (jenisPr) {
        const opt = prOptions.value.find((p) => String(p.value) === String(requestId));
        if (opt) opt.jenis_pengadaan_id = jenisPr;
      }
      for (const r of rows) {
        next.push(
          poolRowFromPrItem(
            {
              ...r,
              request_nomor: r.request_nomor || header?.request_nomor || 'PR',
              unit_id: unitKode || null,
              unit_nama: unitNama,
              jenis_pengadaan_id: r.jenis_pengadaan_id || jenisPr || null,
            },
            prevMap,
            defaultDipilih,
          ),
        );
      }
    }
    poolRows.value = next;
    syncItemsFromPool();
    if (prTanpaItemAlokasi.length) {
      toast.info(
        `Beberapa PR tidak punya sisa item (sudah dipakai paket lain): ${prTanpaItemAlokasi.join(', ')}.`,
      );
    }
    if (!next.length) {
      toast.info('Purchase Request terpilih tidak memiliki item yang dapat ditampilkan.');
    }
  } catch (e) {
    poolRows.value = [];
    syncItemsFromPool();
    formError.value = formatUserFacingError(e);
  } finally {
    poolLoading.value = false;
  }
}

/** Ganti mode sumber (satu / banyak); kosongkan pilihan PR. */
async function setSumberMode(mode) {
  if (!editable.value || sumberMode.value === mode) return;
  sumberMode.value = mode;
  selectedPrId.value = null;
  selectedPrIds.value = [];
  poolRows.value = [];
  syncItemsFromPool();
  form.proc_req_judul = '';
  form.proc_req_pola = mode === 'banyak' ? 'konsolidasi' : 'pr_langsung';
}

/** Setelah pilih / ganti PR (satu). */
async function onSelectSatuPr(nextId) {
  if (seedingPr.value) return;
  selectedPrIds.value = [];
  if (nextId != null && String(nextId).trim() !== '') {
    selectedPrId.value = String(nextId);
  }
  await loadPoolFromSelectedPrs({ keepSelection: false, syncNamaPaket: true, applyHeader: true });
}

/** Setelah pilih / ganti PR (multi) — Nama Paket mengikuti PR pertama. */
async function onSelectBanyakPr(nextIds) {
  if (seedingPr.value) return;
  selectedPrId.value = null;
  if (Array.isArray(nextIds)) {
    selectedPrIds.value = nextIds.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  await loadPoolFromSelectedPrs({ keepSelection: false, syncNamaPaket: true, applyHeader: true });
}

/** Centang semua / kosongkan semua di pool. */
/** Centang / hapus centang satu baris pool. */
function setPoolRowDipilih(row, on) {
  if (!editable.value || !row) return;
  const sisa = poolRowSisa(row);
  if (on && sisa <= 0) {
    toast.info('Item ini tidak memiliki sisa jumlah yang bisa dialokasikan.');
    row.dipilih = false;
    return;
  }
  row.dipilih = Boolean(on);
  if (on && !(Number(row.qty_alokasi) > 0)) {
    row.qty_alokasi = sisa;
  }
  syncItemsFromPool();
}

function setPoolDipilihAll(on) {
  for (const r of poolRows.value) {
    if (poolRowSisa(r) <= 0) {
      r.dipilih = false;
      continue;
    }
    r.dipilih = on;
    if (on && !(Number(r.qty_alokasi) > 0)) r.qty_alokasi = poolRowSisa(r);
  }
  syncItemsFromPool();
}

/** Kelompok sejenis untuk induk item baru. */
async function muatKelompokItem() {
  try {
    const res = await module(MODULE_ID, 'data', 'item_picklist', {
      item_tipe: 'kelompok',
    });
    kelompokOptions.value = unwrapList(res.result);
  } catch {
    kelompokOptions.value = [];
  }
}

/** Buka dialog tambah master item baru. */
function bukaItemBaru(keyword) {
  itemBaru.namaAwal = String(keyword || lastItemKeyword.value || '');
  itemBaru.error = '';
  itemBaru.visible = true;
  void muatKelompokItem();
}

/** Simpan master item baru lalu dipilihkan pada dialog ubah item. */
async function simpanItemBaru(payload) {
  if (!can('data_item_insert')) return;
  const jenisId = payload?.jenis_pengadaan_id || form.jenis_pengadaan_id;
  if (!jenisId) {
    itemBaru.error = 'Pilih jenis pengadaan dulu.';
    return;
  }
  itemBaru.saving = true;
  itemBaru.error = '';
  try {
    const res = await module(MODULE_ID, 'data', 'item_insert', {
      ...payload,
      jenis_pengadaan_id: jenisId,
    });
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
  itemDlg.mode = isManualItem(row) ? 'tambah' : 'ubah';
  itemDlg.index = index;
  itemDlg.item = {
    ...row,
    qty: row.qty ?? itemQty(row),
    sources: (row.sources ?? []).map((src) => ({ ...src })),
  };
  itemDlg.visible = true;
  void searchMdItem('');
}

/** Buka dialog tambah item dari pengadaan (tanpa sumber PR). */
function bukaTambahItemManual() {
  if (!editable.value) return;
  itemDlg.mode = 'tambah';
  itemDlg.index = -1;
  itemDlg.item = {
    _key: newKey(),
    item_id: null,
    jenis_pengadaan_id: form.jenis_pengadaan_id || null,
    nama: '',
    spesifikasi: '',
    satuan: '',
    harga_satuan: 0,
    qty: 1,
    manual: true,
    sources: [],
  };
  itemDlg.visible = true;
  void searchMdItem('');
}

/** Simpan hasil dialog: ubah baris atau sisipkan item tambahan. */
function simpanItemPr(baris) {
  if (itemDlg.index === null) return;
  const next = {
    ...baris,
    _key: baris._key || itemDlg.item?._key || newKey(),
    manual: isManualItem(baris),
    qty: isManualItem(baris) ? Number(baris.qty || 0) : null,
    sources: Array.isArray(baris.sources) ? baris.sources : [],
  };
  if (itemDlg.index < 0) {
    items.value.push(next);
    if (form.struktur_lingkup === 'multi' && lingkupRows.value.length) {
      const first = lingkupRows.value[0];
      onLingkupItemsChange(first._key, [...(first.item_keys ?? []).map(String), String(next._key)]);
    }
  } else {
    items.value.splice(itemDlg.index, 1, next);
    // Sinkron qty ke pool agar tidak tertimpa saat sync dari tab 1.
    for (const s of next.sources ?? []) {
      if (!s.request_lingkup_item_id) continue;
      const pool = poolRows.value.find(
        (r) => String(r.request_lingkup_item_id) === String(s.request_lingkup_item_id),
      );
      if (pool) pool.qty_alokasi = Number(s.qty_alokasi);
    }
  }
  itemDlg.visible = false;
}

/** Hapus item dari daftar kebutuhan. */
async function hapusItemBaris(index) {
  const row = items.value[index];
  if (!row || !editable.value) return;
  const ok = await confirm('Hapus item?', row.nama || 'Item');
  if (!ok) return;
  const key = String(row._key);
  const lid = row.sources?.[0]?.request_lingkup_item_id;
  if (lid) {
    const pool = poolRows.value.find((r) => String(r.request_lingkup_item_id) === String(lid));
    if (pool) pool.dipilih = false;
  }
  items.value.splice(index, 1);
  if (form.struktur_lingkup === 'multi') {
    lingkupRows.value = lingkupRows.value.map((L) => ({
      ...L,
      item_keys: (L.item_keys ?? []).filter((k) => String(k) !== key),
    }));
  }
}

/** Cari ulang pengguna untuk dialog tim. */
async function searchUser(keyword) {
  const rows = await pick('user_picklist', { keyword: keyword || undefined });
  const keepIds = new Set([
    ...timRows.value.map((r) => String(r.user_id)),
    ...timUser.value.map(String),
  ]);
  const keep = userOptions.value.filter((o) => keepIds.has(String(o.value)));
  const found = rows.map((u) => ({ label: u.nama || u.username, value: u.user_id }));
  userOptions.value = [...keep, ...found.filter((f) => !keep.some((k) => k.value === f.value))];
}

/** Data pembuat dari sesi login (fallback bila created_by belum ada). */
function pembuatDariSesi() {
  const u = auth.user;
  if (!u?.user_id) return null;
  return {
    user_id: String(u.user_id),
    nama: u.nama || u.username || String(u.user_id),
    username: u.username || '',
  };
}

/** Buka dialog tambah anggota tim. */
function bukaTimDialog() {
  if (!pembuatPaket.value) pembuatPaket.value = pembuatDariSesi();
  timDlg.visible = true;
}

/** Simpan anggota baru dari dialog. */
function simpanTimAnggota(payload) {
  const uid = String(payload.user_id);
  if (timRows.value.some((r) => String(r.user_id) === uid)) {
    toast.info('Pengguna sudah ada di tim.');
    return;
  }
  // Ketua hanya satu: anggota pertama atau yang dipilih sebagai ketua.
  const jadiKetua = payload.jabatan === 'ketua' || timRows.value.length === 0;
  if (jadiKetua) {
    for (const r of timRows.value) r.jabatan = 'anggota';
  }
  timRows.value.push({
    _key: newKey(),
    user_id: uid,
    nama: payload.nama || uid,
    username: payload.username || '',
    sumber: payload.sumber === 'pembuat' ? 'pembuat' : 'user',
    jabatan: jadiKetua ? 'ketua' : 'anggota',
  });
  if (!userOptions.value.some((o) => String(o.value) === uid)) {
    userOptions.value.push({ label: payload.nama || uid, value: uid });
  }
  timDlg.visible = false;
  toast.success('Anggota tim ditambahkan.');
}

/** Jadikan baris sebagai Ketua (satu-satunya). */
function setKetua(index) {
  timRows.value.forEach((r, i) => {
    r.jabatan = i === index ? 'ketua' : 'anggota';
  });
}

/** Hapus anggota tim; jika Ketua dihapus, angkat anggota pertama. */
async function hapusTimAnggota(index) {
  const row = timRows.value[index];
  if (!row) return;
  const ok = await confirm('Hapus dari tim?', row.nama || row.user_id);
  if (!ok) return;
  const wasKetua = row.jabatan === 'ketua';
  timRows.value.splice(index, 1);
  if (wasKetua && timRows.value.length) {
    timRows.value[0].jabatan = 'ketua';
  }
}

/** Label sumber anggota untuk tabel. */
function labelSumberTim(sumber) {
  return sumber === 'pembuat' ? 'Pembuat' : 'User';
}

/** Isi form dari bundel proc_req_get. */
async function applyBundle(b) {
  skipStrukturWatch.value = true;
  bundle.value = b;
  procReqId.value = b.proc_req_id;
  for (const key of Object.keys(form)) {
    if (key in b && b[key] != null) form[key] = Array.isArray(form[key]) ? [...b[key]] : b[key];
  }
  if (form.proc_req_pola === 'rup_langsung') form.proc_req_pola = 'pr_langsung';
  if (!PRIORITAS_OPTIONS.includes(form.proc_req_prioritas)) form.proc_req_prioritas = 'Sedang';
  if (form.struktur_lingkup !== 'multi') form.struktur_lingkup = 'satu';
  const metodeKode = metodeOptions.value.find((o) => String(o.value) === String(form.metode_id ?? ''))?.kode;
  if (metodeKode === 'tender') form.pakai_publikasi = true;
  else form.pakai_publikasi = b.pakai_publikasi === true;
  form.pagu = b.pagu != null ? Number(b.pagu) : null;
  form.tkdn = b.tkdn != null ? Number(b.tkdn) : null;
  form.tgl_mulai = fromIso(b.tgl_mulai);
  form.tgl_selesai = fromIso(b.tgl_selesai);
  form.tgl_publish = fromIso(b.tgl_publish);
  form.aanwijzing_batas = fromIso(b.aanwijzing_batas);
  tanggalPembuatan.value = fromIso(b.created_at) || new Date();

  const sisaPr = new Map();
  const requestIds = [...new Set((b.items ?? []).flatMap((it) => (it.sources ?? []).map((s) => s.request_id).filter(Boolean)))];
  for (const rid of requestIds) {
    const { items: rows } = await fetchRequestItems(rid);
    for (const r of rows) sisaPr.set(String(r.request_lingkup_item_id), Number(r.sisa_qty));
  }
  const rupRows = (b.items ?? []).some((it) => (it.sources ?? []).some((s) => s.plan_item_id))
    ? await pick('plan_item_picklist', { exclude_proc_req_id: b.proc_req_id })
    : [];
  items.value = (b.items ?? []).map((it) => {
    const sources = (it.sources ?? []).map((s) => {
      const rup = s.plan_item_id ? rupRows.find((r) => String(r.plan_item_id) === String(s.plan_item_id)) : null;
      return {
        request_lingkup_item_id: s.request_lingkup_item_id || null,
        plan_item_id: s.plan_item_id || null,
        request_id: s.request_id || null,
        qty_alokasi: Number(s.qty_alokasi),
        label: s.request_nomor || s.plan_item_kode || s.plan_item_nama || 'Sumber',
        unit_id: s.unit_id || null,
        sisa_qty: s.request_lingkup_item_id
          ? (sisaPr.get(String(s.request_lingkup_item_id)) ?? Number(s.qty_alokasi))
          : Number(rup?.sisa_qty ?? s.qty_alokasi),
      };
    });
    const manual = !sources.some((s) => s.request_lingkup_item_id || s.plan_item_id);
    return {
      _key: it.proc_req_item_id,
      item_id: it.item_id || null,
      jenis_pengadaan_id: it.jenis_pengadaan_id || null,
      nama: it.nama,
      spesifikasi: it.spesifikasi || '',
      satuan: it.satuan || '',
      harga_satuan: Number(it.harga_satuan),
      qty: manual ? Number(it.qty ?? 0) : null,
      manual,
      sources,
    };
  });
  // Mode multi: kartu lingkup + assignment item (item_keys = paket_item_id = _key).
  if (form.struktur_lingkup === 'multi') {
    const loaded = Array.isArray(b.lingkup) ? b.lingkup : [];
    lingkupRows.value = loaded.length
      ? loaded.map((L) =>
          emptyLingkup(String(L.paket_lingkup_id || newKey()), {
            paket_lingkup_id: L.paket_lingkup_id || null,
            nama: String(L.nama ?? ''),
            jenis_pengadaan_id: L.jenis_pengadaan_id || null,
            jenis_kontrak: L.jenis_kontrak || null,
            skema_pengikatan: L.skema_pengikatan === 'spk' ? 'spk' : 'po',
            item_keys: Array.isArray(L.item_keys) ? L.item_keys.map(String) : [],
          }),
        )
      : [
          emptyLingkup(newKey(), {
            nama: String(form.proc_req_judul ?? '').trim() || 'Ruang lingkup 1',
            jenis_pengadaan_id: form.jenis_pengadaan_id || null,
            jenis_kontrak: form.jenis_kontrak || null,
            item_keys: items.value.map((it) => String(it._key)),
          }),
        ];
  } else {
    lingkupRows.value = [];
  }
  // Isi jenis item dari kartu lingkup (mode multi) atau header paket.
  for (const it of items.value) {
    if (it.jenis_pengadaan_id) continue;
    const key = String(it._key);
    const fromLingkup = lingkupRows.value.find((L) => (L.item_keys ?? []).map(String).includes(key));
    it.jenis_pengadaan_id =
      fromLingkup?.jenis_pengadaan_id || form.jenis_pengadaan_id || null;
  }
  tahap.value = (b.tahap ?? []).map((t) => ({
    _key: t.proc_req_tahap_id,
    tahap_id: t.tahap_id,
    tahap_kode: t.tahap_kode || '',
    tahap_nama: t.tahap_nama,
    mulai: fromIso(t.mulai),
    selesai: fromIso(t.selesai),
    keterangan: t.keterangan || '',
    wajib: Boolean(t.wajib),
  }));
  await segarkanTemplateKualifikasi({ dariJadwal: true });
  persyaratan.value = (b.persyaratan ?? []).map((s) => ({
    _key: s.proc_req_persyaratan_id,
    nama: s.nama,
    wajib: Boolean(s.wajib),
    dipilih: s.dipilih !== false,
    keterangan: s.keterangan || '',
  }));
  dokumen.value = mapDokumenRows(b.dokumen);
  const timPengadaanLoaded = (b.tim ?? []).filter((t) => t.peran === 'pengadaan');
  timUser.value = (b.tim ?? []).filter((t) => t.peran === 'user').map((t) => t.user_id);
  timRows.value = timPengadaanLoaded.map((t, idx) => ({
    _key: t.proc_req_tim_id || newKey(),
    user_id: String(t.user_id),
    nama: t.nama || t.username || t.user_id,
    username: t.username || '',
    sumber: 'user',
    jabatan: idx === 0 ? 'ketua' : 'anggota',
  }));
  vendorIds.value = (b.vendors ?? []).map((v) => v.vendor_id);
  // Pembuat = created_by bila ada di opsi user / bundel.
  const createdBy = b.created_by != null ? String(b.created_by) : '';
  if (createdBy) {
    const fromTim = (b.tim ?? []).find((t) => String(t.user_id) === createdBy);
    pembuatPaket.value = {
      user_id: createdBy,
      nama: fromTim?.nama || fromTim?.username || createdBy,
      username: fromTim?.username || '',
    };
  } else {
    pembuatPaket.value = pembuatDariSesi();
  }

  for (const t of b.tim ?? []) {
    if (!userOptions.value.some((o) => o.value === t.user_id)) {
      userOptions.value.push({ label: t.nama || t.username || t.user_id, value: t.user_id });
    }
  }
  for (const v of b.vendors ?? []) {
    const vid = String(v.vendor_id ?? '');
    if (!vid || vendorOptions.value.some((o) => String(o.value) === vid)) continue;
    const nama = String(v.vendor_nama || vid);
    const npwp = String(v.vendor_npwp || '').trim();
    vendorOptions.value.push({
      label: npwp ? `${nama} — ${npwp}` : nama,
      value: vid,
      vendor_kode: '',
      vendor_nama: nama,
      vendor_npwp: npwp || '—',
      vendor_email: '',
      vendor_telp: '',
      vendor_alamat: '',
      vendor_lokasi: '—',
      vendor_kategori: '—',
      vendor_jenis: '',
      vendor_klasifikasi: '',
      vendor_status: 'active',
    });
  }
  for (const k of form.kbli) {
    if (!kbliOptions.value.some((o) => o.value === k)) kbliOptions.value.push({ label: k, value: k });
  }

  // Pulihkan pilihan PR + pool (item tersimpan = dicentang).
  const prIds = [...new Set(
    (items.value ?? []).flatMap((it) => (it.sources ?? []).map((s) => s.request_id).filter(Boolean).map(String)),
  )];
  sumberMode.value = prIds.length > 1 || form.proc_req_pola === 'konsolidasi' ? 'banyak' : 'satu';
  if (sumberMode.value === 'satu') {
    selectedPrId.value = prIds[0] || null;
    selectedPrIds.value = [];
  } else {
    selectedPrId.value = null;
    selectedPrIds.value = prIds;
  }
  const preselectMap = new Map();
  for (const it of items.value ?? []) {
    const s = (it.sources ?? [])[0];
    if (!s?.request_lingkup_item_id) continue;
    preselectMap.set(String(s.request_lingkup_item_id), {
      _key: it._key,
      dipilih: true,
      qty_alokasi: Number(s.qty_alokasi),
    });
  }
  await loadPoolFromSelectedPrs({ keepSelection: false, preselectMap });
  await nextTick();
  skipStrukturWatch.value = false;
}

/** Muat ulang bundel dari server. */
async function reload() {
  if (!procReqId.value) return;
  const res = await module(MODULE_ID, 'proc_req', 'get', { proc_req_id: procReqId.value });
  await applyBundle(res?.result?.result ?? res?.result ?? res);
}

/** Boot: picklist + muat Paket (ubah) atau siapkan pola (buat). */
async function boot() {
  const bootPayload = resolveBootPayload();
  const seedIdsAtStart = normalizeSeedIds(bootPayload);
  // Sync SEBELUM await: isi opsi + nilai Select dari objek inbox.
  if (seedIdsAtStart.length && !bootPayload.proc_req_id) {
    injectSeedOptionsFromPayload(bootPayload);
    applySeedSelectionSync(seedIdsAtStart);
  }
  loading.value = true;
  pageError.value = '';
  try {
    await loadPicklists();
    await loadPrOptions();
    const id = String(bootPayload.proc_req_id ?? '').trim();
    if (id) {
      procReqId.value = id;
      await reload();
    } else {
      let pola = String(bootPayload.pola ?? 'pr_langsung');
      if (pola === 'rup_langsung') pola = 'pr_langsung';
      if (seedIdsAtStart.length > 1) pola = 'konsolidasi';
      else if (seedIdsAtStart.length === 1) pola = 'pr_langsung';
      form.proc_req_pola = POLA_LABEL[pola] ? pola : 'pr_langsung';
      form.proc_req_prioritas = 'Sedang';
      tanggalPembuatan.value = new Date();
      pembuatPaket.value = pembuatDariSesi();
      sumberMode.value = form.proc_req_pola === 'konsolidasi' ? 'banyak' : 'satu';
      if (seedIdsAtStart.length) {
        await applySeedRequestIds(seedIdsAtStart, bootPayload);
      }
      activeStep.value = 'konsolidasi';
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
  // Select baru mount setelah spinner — re-assert nilai + label.
  if (!procReqId.value && seedIdsAtStart.length) {
    await nextTick();
    injectSeedOptionsFromPayload(bootPayload);
    applySeedSelectionSync(seedIdsAtStart);
    seedingPr.value = true;
    prSelectRenderKey.value += 1;
    await nextTick();
    applySeedSelectionSync(seedIdsAtStart);
    seedingPr.value = false;
    if (!currentPrIds().length) {
      await applySeedRequestIds(seedIdsAtStart, bootPayload);
    } else {
      clearPendingProcReqCreateSeed();
    }
  }
}

/** Hapus centang satu baris pool (= keluarkan dari paket). */
function removeItem(index) {
  const it = items.value[index];
  const lid = it?.sources?.[0]?.request_lingkup_item_id;
  if (!lid) {
    items.value.splice(index, 1);
    return;
  }
  const row = poolRows.value.find((r) => String(r.request_lingkup_item_id) === String(lid));
  if (row) {
    row.dipilih = false;
    syncItemsFromPool();
  } else items.value.splice(index, 1);
}

/** Reset isian form (buat baru) atau muat ulang (ubah). */
async function resetForm() {
  if (!editable.value) return;
  const ok = await confirm('Reset formulir?', 'Isian yang belum disimpan akan dihapus.', 'Ya, reset');
  if (!ok) return;
  if (hasId.value) {
    await reload();
    await loadPrOptions();
    activeStep.value = 'konsolidasi';
    formError.value = '';
    toast.info('Formulir dikembalikan ke data tersimpan.');
    return;
  }
  skipStrukturWatch.value = true;
  Object.assign(form, {
    proc_req_pola: 'pr_langsung',
    proc_req_judul: '',
    proc_req_deskripsi: '',
    organisasi_id: null,
    tahun_anggaran: new Date().getFullYear(),
    proc_req_catatan: '',
    kategori: '',
    proc_req_prioritas: 'Sedang',
    struktur_lingkup: 'satu',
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
  tanggalPembuatan.value = new Date();
  items.value = [];
  lingkupRows.value = [];
  tahap.value = [];
  aturFlagKualifikasi([], false);
  kualifikasiTemplate.value = null;
  persyaratan.value = [];
  dokumen.value = [];
  timRows.value = [];
  timUser.value = [];
  vendorIds.value = [];
  pembuatPaket.value = pembuatDariSesi();
  sumberMode.value = 'satu';
  selectedPrId.value = null;
  selectedPrIds.value = [];
  poolRows.value = [];
  activeStep.value = 'konsolidasi';
  formError.value = '';
  await loadPrOptions();
  await nextTick();
  skipStrukturWatch.value = false;
}

/** Buka modul PR Masuk (request-inbox). */
async function goPrMasuk() {
  await modulesStore.openModule('request-inbox');
}

/** Lanjut langkah / simpan dari tombol header. */
async function goLanjut() {
  formError.value = '';
  if (activeStep.value === 'konsolidasi') {
    if (sumberMode.value === 'satu' && currentPrIds().length < 1) {
      formError.value = 'Pilih satu Purchase Request terlebih dahulu.';
      return;
    }
    if (sumberMode.value === 'banyak' && currentPrIds().length < 2) {
      formError.value = 'Konsolidasi membutuhkan minimal dua Purchase Request.';
      return;
    }
    syncItemsFromPool();
    const err = validateStepKonsolidasi(ruleValues.value);
    if (err) {
      formError.value = err;
      return;
    }
    activeStep.value = 'informasi';
    return;
  }
  if (activeStep.value === 'informasi') {
    const err = validateStepInformasi(ruleValues.value);
    if (err) {
      formError.value = err;
      return;
    }
    activeStep.value = 'jadwal';
    return;
  }
  if (activeStep.value === 'jadwal') {
    activeStep.value = 'pic';
    return;
  }
  if (activeStep.value === 'pic') {
    activeStep.value = 'vendor';
    return;
  }
  if (activeStep.value === 'vendor') {
    activeStep.value = 'review';
    return;
  }
  await handleSave('lanjut');
}

/** Pindah ke langkah lewat klik stepper (bebas; validasi tetap di tombol Lanjut / Simpan). */
function goStep(id) {
  if (!STEPS.some((s) => s.id === id)) return;
  // Pastikan item dari pool tersinkron sebelum meninggalkan / membuka langkah lain.
  syncItemsFromPool();
  activeStep.value = id;
  formError.value = '';
}

// ============================================================
// JADWAL, PERSYARATAN, DOKUMEN
// ============================================================
/** Set flag tanpa memicu penataan ulang jadwal. */
function aturFlagKualifikasi(rows, pakaiBilaTemplate) {
  suppressKualWatch.value = true;
  const ada = rows.some((row) => isKualRow(row));
  pakaiKualifikasi.value = ada || (pakaiBilaTemplate && kualifikasiTersedia.value);
  jenisKualifikasi.value = ada ? inferJenisKualifikasi(rows) : 'pra';
  nextTick(() => {
    suppressKualWatch.value = false;
  });
}

/** Ambil baris kualifikasi dari pemetaan metode (hanya tahap ber-default). */
async function muatTemplateKualifikasi() {
  if (!form.metode_id) {
    kualifikasiTemplate.value = null;
    return [];
  }
  const rows = await pick('tahap_default', { metode_id: form.metode_id });
  const kual = (rows ?? []).find((row) => isKualKode(row.tahap_kode));
  kualifikasiTemplate.value = kual
    ? {
        tahap_id: kual.tahap_id,
        tahap_nama: kual.tahap_nama || 'Kualifikasi',
        default_day: kual.default_day,
      }
    : null;
  return rows ?? [];
}

/** Samakan template dengan metode. Opsi dariJadwal menjaga jadwal yang sudah tersimpan. */
async function segarkanTemplateKualifikasi(opts = {}) {
  await muatTemplateKualifikasi();
  const adaDiJadwal = tahap.value.find((row) => isKualRow(row));
  if (opts.dariJadwal) {
    if (!kualifikasiTemplate.value && adaDiJadwal) {
      kualifikasiTemplate.value = {
        tahap_id: adaDiJadwal.tahap_id,
        tahap_nama: adaDiJadwal.tahap_nama || 'Kualifikasi',
        default_day: 5,
      };
    }
    aturFlagKualifikasi(tahap.value, false);
    return;
  }
  if (!kualifikasiTersedia.value && tahap.value.some((row) => isKualRow(row))) {
    suppressKualWatch.value = true;
    pakaiKualifikasi.value = false;
    tahap.value = tahap.value.filter((row) => !isKualRow(row));
    nextTick(() => {
      suppressKualWatch.value = false;
    });
  }
}

/** Susun ulang baris kualifikasi menurut centang dan jenis pra/pasca. */
function terapkanPosisiKualifikasi() {
  const template = kualifikasiTemplate.value;
  const sisa = tahap.value.filter((row) => !isKualRow(row));
  if (!pakaiKualifikasi.value || !template?.tahap_id) {
    tahap.value = sisa;
    return;
  }
  const existing = tahap.value.find((row) => isKualRow(row));
  let row = existing;
  if (!row) {
    const mulai = new Date();
    mulai.setHours(8, 0, 0, 0);
    const selesai = new Date(mulai);
    selesai.setDate(selesai.getDate() + Math.max(1, Number(template.default_day) || 5));
    row = {
      _key: newKey(),
      tahap_id: template.tahap_id,
      tahap_kode: 'kualifikasi',
      tahap_nama: template.tahap_nama || 'Kualifikasi',
      mulai,
      selesai,
      keterangan: '',
      wajib: false,
    };
  }
  const idx = indexSisipKualifikasi(sisa, jenisKualifikasi.value === 'pasca' ? 'pasca' : 'pra');
  sisa.splice(Math.min(idx, sisa.length), 0, row);
  tahap.value = sisa;
}

/** Centang atau pindah pra/pasca menata jadwal. */
watch([pakaiKualifikasi, jenisKualifikasi], () => {
  if (suppressKualWatch.value) return;
  terapkanPosisiKualifikasi();
});

/** Muat tahapan default dari metode, termasuk kualifikasi bila dipetakan. */
async function loadTahapDefault() {
  if (!form.metode_id) {
    toast.info('Pilih metode pengadaan terlebih dahulu.');
    return;
  }
  const rows = await muatTemplateKualifikasi();
  let cursor = new Date();
  cursor.setHours(8, 0, 0, 0);
  const mapped = rows.map((r) => {
    const mulai = new Date(cursor);
    const selesai = new Date(cursor);
    selesai.setDate(selesai.getDate() + Math.max(1, Number(r.default_day) || 1));
    cursor = new Date(selesai);
    return {
      _key: newKey(),
      tahap_id: r.tahap_id,
      tahap_kode: r.tahap_kode || '',
      tahap_nama: r.tahap_nama,
      mulai,
      selesai,
      keterangan: '',
      wajib: isKualKode(r.tahap_kode) ? false : Boolean(r.wajib),
    };
  });
  aturFlagKualifikasi(mapped, false);
  tahap.value = mapped;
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

/** Map baris dokumen Paket (proc_req_get) ke tabel form. */
function mapDokumenRows(rows) {
  return (rows ?? []).map((d) => {
    const akses = normalizeDokumenAkses(d.akses, d.publik);
    return {
      _key: d.proc_req_dokumen_id || newKey(),
      proc_req_dokumen_id: d.proc_req_dokumen_id,
      request_dokumen_id: null,
      jenis: d.jenis,
      nomor: d.nomor || '',
      nama: d.nama || '',
      tanggal: fromIso(d.tanggal),
      url: d.url || '',
      akses,
      publik: akses === 'vendor' || akses === 'publish',
    };
  });
}

/** Salin dokumen dari Purchase Request ke daftar lokal. */
function mapPrDokumenRows(rows) {
  return (rows ?? [])
    .filter((d) => String(d.url ?? '').trim())
    .map((d) => {
      const akses = normalizeDokumenAkses(d.akses, d.publik);
      return {
        _key: newKey(),
        request_dokumen_id: d.request_dokumen_id || null,
        jenis: d.jenis || '',
        nomor: d.nomor || '',
        nama: d.nama || '',
        tanggal: fromIso(d.tanggal),
        url: String(d.url).trim(),
        akses,
        publik: akses === 'vendor' || akses === 'publish',
      };
    });
}

/** Unggah satu berkas ke storage Paket (butuh draft tersimpan). */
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
    const akses = normalizeDokumenAkses(payload.akses, payload.publik);
    const baris = {
      jenis: payload.jenis,
      nomor: payload.nomor,
      nama: payload.nama,
      tanggal: payload.tanggal,
      akses,
      publik: akses === 'vendor' || akses === 'publish',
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
    struktur_lingkup: form.struktur_lingkup === 'multi' ? 'multi' : 'satu',
    tgl_mulai: toIso(form.tgl_mulai)?.slice(0, 10) ?? null,
    tgl_selesai: toIso(form.tgl_selesai)?.slice(0, 10) ?? null,
    tgl_publish: toIso(form.tgl_publish)?.slice(0, 10) ?? null,
    aanwijzing_batas: null,
    items: items.value.map((it) => ({
      _key: it._key,
      item_id: it.item_id || null,
      nama: it.nama,
      spesifikasi: it.spesifikasi,
      satuan: it.satuan,
      harga_satuan: it.harga_satuan,
      qty: isManualItem(it) ? Number(it.qty || itemQty(it) || 0) : null,
      sources: (it.sources ?? [])
        .filter((s) => s.request_lingkup_item_id || s.plan_item_id)
        .map((s) => ({
          request_lingkup_item_id: s.request_lingkup_item_id,
          plan_item_id: s.plan_item_id,
          qty_alokasi: s.qty_alokasi,
        })),
    })),
    lingkup: form.struktur_lingkup === 'multi' ? toLingkupPayload(lingkupRows.value) : [],
    tahap: tahap.value.map((t) => ({
      tahap_id: t.tahap_id,
      mulai: toIso(t.mulai),
      selesai: toIso(t.selesai),
      keterangan: t.keterangan,
      wajib: t.wajib,
    })),
    persyaratan: persyaratan.value
      .filter((s) => String(s.nama).trim() !== '')
      .map((s) => ({ nama: s.nama, wajib: s.wajib, dipilih: s.dipilih, keterangan: s.keterangan })),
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
    // Ketua dikirim lebih dulu agar urutan load kembali menandainya.
    tim: [
      ...[...timRows.value]
        .sort((a, b) => Number(b.jabatan === 'ketua') - Number(a.jabatan === 'ketua'))
        .map((r) => ({ user_id: r.user_id, peran: 'pengadaan' })),
      ...timUser.value.map((u) => ({ user_id: u, peran: 'user' })),
    ],
    vendor_ids: vendorIds.value,
  };
}

/** Simpan ke server (insert/update); true bila berhasil. */
async function persist() {
  if (!editable.value) {
    formError.value = 'Paket sedang diproses atau sudah diputuskan sehingga tidak dapat diubah.';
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

/** Simpan dari footer/sidebar: draf (tetap di form) atau lanjutkan (tutup form, buka detail). */
async function handleSave(mode) {
  formError.value = '';
  const err = validateForSave(ruleValues.value, mode);
  if (err) {
    formError.value = err;
    return;
  }
  if (mode === 'lanjut' && !(await confirm('Simpan dan lanjutkan?', 'Paket disimpan lalu halaman detail dibuka untuk pengajuan.', 'Ya, lanjutkan'))) {
    return;
  }
  if (!(await persist())) return;
  toast.success('Paket disimpan.');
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
  <div class="module-procurement-paket-edit">
    <!-- ── Header ── -->
    <header class="bp-head">
      <div class="bp-head-main">
        <nav class="bp-crumb" aria-label="Breadcrumb">
          <span>Pengadaan</span>
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <span>Paket Pengadaan</span>
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <strong>{{ hasId ? 'Ubah' : 'Buat Baru' }}</strong>
        </nav>
        <div class="bp-head-title-row">
          <div class="min-w-0">
            <h1 class="bp-title">{{ formTitle }}</h1>
            <p class="bp-subtitle">
              Konsolidasi kebutuhan lintas unit dan rencanakan paket tanpa menghilangkan referensi PR asal.
            </p>
          </div>
          <div class="bp-head-actions">
            <Button
              label="Reset Form"
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              size="small"
              :disabled="!editable || loading || saving"
              @click="resetForm"
            />
            <Button label="PR Masuk" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="goPrMasuk" />
            <Button
              :label="lanjutLabel"
              icon="pi pi-arrow-right"
              icon-pos="right"
              size="small"
              :loading="saving"
              :disabled="loading || !editable"
              @click="goLanjut"
            />
          </div>
        </div>
      </div>
    </header>

    <div class="bp-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="bp-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <Message v-if="formError" severity="error" :closable="false">{{ formError }}</Message>
      <Message v-if="hasLegacyRupSource" severity="warn" :closable="false">
        Paket ini bersumber dari RUP lama dan hanya dapat dilihat, tidak diubah lewat form ini.
      </Message>
      <Message v-else-if="!editable && canEditPublishedStatus(headerStatus)" severity="warn" :closable="false">
        Paket sudah diumumkan. Hanya superadmin dengan izin khusus yang dapat mengubah data.
      </Message>
      <Message v-else-if="!editable" severity="info" :closable="false">
        Paket sedang diproses atau sudah diputuskan sehingga tidak dapat diubah.
      </Message>

      <!-- ── Stepper horizontal ── -->
      <nav v-if="!loading" class="bp-steps" aria-label="Langkah buat paket">
        <button
          v-for="(s, i) in STEPS"
          :key="s.id"
          type="button"
          class="bp-step"
          :class="{
            'bp-step--on': activeStep === s.id,
            'bp-step--done': i < stepIndex,
          }"
          :aria-current="activeStep === s.id ? 'step' : undefined"
          @click="goStep(s.id)"
        >
          <span class="bp-step-num">{{ i + 1 }}</span>
          <span class="bp-step-label">{{ s.label }}</span>
        </button>
      </nav>

      <div v-if="!loading" class="bp-grid">
        <!-- ── Kolom kiri ── -->
        <div class="bp-main">
          <!-- Step 2: Informasi Paket -->
          <template v-if="activeStep === 'informasi'">
            <section class="bp-card">
              <div class="bp-card-head">
                <div>
                  <h2 class="bp-card-title">02 · Informasi Paket</h2>
                  <p class="bp-card-sub">Tentukan identitas, ruang lingkup, dan rencana pengadaan.</p>
                </div>
                <RefStatusTag :status="headerStatus" />
              </div>
              <div class="bp-field bp-metode-field">
                <label>Metode Pengadaan <span class="bp-req">*</span></label>
                <div class="bp-mode-grid bp-metode-grid" role="radiogroup" aria-label="Metode pengadaan">
                  <button
                    v-for="m in metodeOptions"
                    :key="m.value"
                    type="button"
                    class="bp-mode-card"
                    role="radio"
                    :aria-checked="form.metode_id === m.value"
                    :class="{ 'bp-mode-card--on': form.metode_id === m.value }"
                    :disabled="!editable"
                    @click="pilihMetode(m.value)"
                  >
                    <span class="bp-mode-icon" aria-hidden="true"><i :class="m.icon || 'pi pi-briefcase'"></i></span>
                    <span class="bp-mode-body">
                      <strong>{{ m.label }}</strong>
                    </span>
                    <span class="bp-mode-radio" aria-hidden="true"></span>
                  </button>
                </div>
                <div v-if="metodeKodeAktif && metodeKodeAktif !== 'tender'" class="bp-publikasi-switch">
                  <ToggleSwitch v-model="form.pakai_publikasi" :disabled="!editable" input-id="pakai-publikasi" />
                  <label for="pakai-publikasi">Gunakan publikasi pengumuman</label>
                  <p>Undangan tetap dikirim. Publikasikan juga bila penyedia di luar undangan perlu melihat pengumuman.</p>
                </div>
              </div>
              <div v-if="showStrukturPengadaan" class="bp-field bp-struktur-field">
                <label>Struktur Pengadaan <span class="bp-req">*</span></label>
                <div class="bp-mode-grid bp-struktur-grid" role="radiogroup" aria-label="Struktur pengadaan">
                  <button
                    v-for="opt in STRUKTUR_LINGKUP_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="bp-mode-card bp-struktur-card"
                    role="radio"
                    :aria-checked="form.struktur_lingkup === opt.value"
                    :class="{ 'bp-mode-card--on': form.struktur_lingkup === opt.value }"
                    :disabled="!editable"
                    @click="form.struktur_lingkup = opt.value"
                  >
                    <span class="bp-mode-icon" aria-hidden="true"><i :class="opt.icon"></i></span>
                    <span class="bp-mode-body">
                      <strong>{{ opt.label }}</strong>
                    </span>
                    <span class="bp-mode-radio" aria-hidden="true"></span>
                  </button>
                </div>
                <Message v-if="form.struktur_lingkup === 'multi'" severity="info" :closable="false" class="mt-2">
                  Isi kartu ruang lingkup di bawah. Jenis pengadaan, jenis kontrak, dan skema (PO/SPK) diatur per lingkup; tiap item kebutuhan hanya masuk ke satu lingkup.
                </Message>
              </div>
              <div class="bp-fields bp-fields--2">
                <div class="bp-field">
                  <label for="bp-nomor">Nomor Paket</label>
                  <InputText id="bp-nomor" :model-value="nomorPaket" size="small" class="w-full" readonly disabled />
                </div>
                <div class="bp-field">
                  <label for="bp-tgl-buat">Tanggal Pembuatan</label>
                  <DatePicker
                    id="bp-tgl-buat"
                    v-model="tanggalPembuatan"
                    date-format="dd/mm/yy"
                    show-icon
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
                <div class="bp-field bp-span-2">
                  <label for="bp-nama">Nama Kegiatan <span class="bp-req">*</span></label>
                  <InputText
                    id="bp-nama"
                    v-model="form.proc_req_judul"
                    maxlength="255"
                    size="small"
                    class="w-full"
                    placeholder="Otomatis dari PR pertama — bisa diubah"
                    :disabled="!editable"
                  />
                </div>
                <div v-if="form.struktur_lingkup !== 'multi'" class="bp-field">
                  <label for="bp-jenis">Jenis Pengadaan <span class="bp-req">*</span></label>
                  <Select
                    id="bp-jenis"
                    v-model="form.jenis_pengadaan_id"
                    :options="jenisOptions"
                    option-label="label"
                    option-value="value"
                    filter
                    show-clear
                    placeholder="Barang, Jasa Lainnya, Jasa Konsultansi, …"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                    @change="syncKategoriDariJenis"
                    @update:model-value="syncKategoriDariJenis"
                  />
                </div>
                <div class="bp-field">
                  <label for="bp-prioritas">Prioritas <span class="bp-req">*</span></label>
                  <Select
                    id="bp-prioritas"
                    v-model="form.proc_req_prioritas"
                    :options="PRIORITAS_OPTIONS"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
                <div class="bp-field">
                  <label for="bp-sumber">Sumber Dana / RKAT <span class="bp-req">*</span></label>
                  <InputText
                    id="bp-sumber"
                    v-model="form.sumber_anggaran"
                    maxlength="255"
                    placeholder="Mis. RKAT 2026 - Operasional"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
                <div class="bp-field">
                  <label for="bp-unit">Unit Kerja</label>
                  <Select
                    id="bp-unit"
                    v-model="form.organisasi_id"
                    :options="organisasiOptions"
                    option-label="label"
                    option-value="value"
                    filter
                    show-clear
                    placeholder="Pilih unit kerja"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
                <div class="bp-field">
                  <label for="bp-tahun">Tahun Anggaran</label>
                  <Select
                    id="bp-tahun"
                    v-model="form.tahun_anggaran"
                    :options="tahunOptions"
                    option-label="label"
                    option-value="value"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
                <div v-if="form.struktur_lingkup !== 'multi'" class="bp-field">
                  <label for="bp-kontrak">Jenis Kontrak</label>
                  <Select
                    id="bp-kontrak"
                    v-model="form.jenis_kontrak"
                    :options="kontrakOptions"
                    option-label="label"
                    option-value="value"
                    show-clear
                    placeholder="Pilih jenis kontrak"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
                <div class="bp-field">
                  <label for="bp-lokasi">Lokasi Pekerjaan</label>
                  <InputText id="bp-lokasi" v-model="form.lokasi" size="small" class="w-full" :disabled="!editable" />
                </div>
                <div class="bp-field">
                  <label for="bp-pagu">Pagu Anggaran</label>
                  <InputNumber
                    id="bp-pagu"
                    v-model="form.pagu"
                    :min="0"
                    mode="currency"
                    currency="IDR"
                    locale="id-ID"
                    size="small"
                    class="w-full"
                    :disabled="!editable"
                  />
                </div>
              </div>

              <!-- Satu ruang lingkup: item dari PR + tambahan pengadaan -->
              <div v-if="form.struktur_lingkup !== 'multi'" class="bp-lingkup-section bp-satu-items">
                <div class="bp-lingkup-head">
                  <div>
                    <h3 class="bp-lingkup-title">Item Kebutuhan</h3>
                    <p class="bp-lingkup-sub">Item dari konsolidasi PR; bisa ditambah item sendiri dari pengadaan.</p>
                  </div>
                  <div class="bp-lingkup-head-actions">
                    <span class="bp-pill bp-pill--ok">{{ items.length }} item</span>
                    <Button
                      v-if="editable"
                      label="Tambah item"
                      icon="pi pi-plus"
                      size="small"
                      outlined
                      @click="bukaTambahItemManual"
                    />
                  </div>
                </div>
                <div class="bp-table-scroll">
                  <DataTable :value="items" data-key="_key" size="small" class="w-full">
                    <template #empty>
                      <div class="bp-empty">Belum ada item. Centang item PR di langkah 1 atau klik Tambah item.</div>
                    </template>
                    <Column header="No" style="width: 3rem">
                      <template #body="{ index }">{{ index + 1 }}</template>
                    </Column>
                    <Column header="PR / Unit" style="min-width: 9rem">
                      <template #body="{ data }">
                        <strong>{{ itemSumberLabel(data) }}</strong>
                        <span class="bp-sub">{{ itemUnitLabel(data) }}</span>
                      </template>
                    </Column>
                    <Column header="Nama Item &amp; Spesifikasi" style="min-width: 14rem">
                      <template #body="{ data }">
                        <strong>{{ data.nama || '—' }}</strong>
                        <span v-if="data.spesifikasi" class="bp-sub">{{ data.spesifikasi }}</span>
                      </template>
                    </Column>
                    <Column header="Jumlah" style="width: 6rem">
                      <template #body="{ data }">{{ itemQty(data) }}{{ data.satuan ? ` ${data.satuan}` : '' }}</template>
                    </Column>
                    <Column header="Harga Est." style="width: 9rem">
                      <template #body="{ data }">{{ formatRupiah(Number(data.harga_satuan || 0)) }}</template>
                    </Column>
                    <Column header="Subtotal" style="width: 9rem">
                      <template #body="{ data }">{{ formatRupiah(itemSubtotal(data)) }}</template>
                    </Column>
                    <Column v-if="editable" header="Aksi" style="width: 7rem">
                      <template #body="{ index }">
                        <Button
                          icon="pi pi-pencil"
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
                          @click="hapusItemBaris(index)"
                        />
                      </template>
                    </Column>
                  </DataTable>
                </div>
                <p class="bp-total">Total HPS: <strong>{{ formatRupiah(totalHps) }}</strong></p>
              </div>

              <div v-if="form.struktur_lingkup === 'multi'" class="bp-lingkup-section">
                <div class="bp-lingkup-head">
                  <div>
                    <h3 class="bp-lingkup-title">Ruang Lingkup</h3>
                    <p class="bp-lingkup-sub">Setiap lingkup punya jenis pengadaan, kontrak, skema, dan item kebutuhan sendiri.</p>
                  </div>
                  <div class="bp-lingkup-head-actions">
                    <Button
                      v-if="editable"
                      label="Tambah item"
                      icon="pi pi-plus"
                      size="small"
                      outlined
                      @click="bukaTambahItemManual"
                    />
                    <Button
                      v-if="editable"
                      label="Tambah ruang lingkup"
                      icon="pi pi-plus"
                      size="small"
                      outlined
                      @click="tambahLingkup"
                    />
                  </div>
                </div>
                <div
                  v-for="(L, li) in lingkupRows"
                  :id="`bp-lingkup-card-${L._key}`"
                  :key="L._key"
                  class="bp-lingkup-card"
                >
                  <div class="bp-lingkup-card-head">
                    <span class="bp-lingkup-badge">{{ li + 1 }}</span>
                    <strong class="bp-lingkup-card-label">Ruang lingkup {{ li + 1 }}</strong>
                    <Button
                      v-if="editable && lingkupRows.length > 1"
                      icon="pi pi-trash"
                      severity="danger"
                      text
                      rounded
                      size="small"
                      aria-label="Hapus ruang lingkup"
                      @click="hapusLingkup(li)"
                    />
                  </div>
                  <div class="bp-fields bp-fields--2">
                    <div class="bp-field bp-span-2">
                      <label :for="`bp-lingkup-nama-${L._key}`">Nama lingkup <span class="bp-req">*</span></label>
                      <InputText
                        :id="`bp-lingkup-nama-${L._key}`"
                        v-model="L.nama"
                        maxlength="255"
                        size="small"
                        class="w-full"
                        placeholder="Mis. Pengadaan perangkat keras"
                        :disabled="!editable"
                      />
                    </div>
                    <div class="bp-field">
                      <label :for="`bp-lingkup-jenis-${L._key}`">Jenis pengadaan <span class="bp-req">*</span></label>
                      <Select
                        :id="`bp-lingkup-jenis-${L._key}`"
                        v-model="L.jenis_pengadaan_id"
                        :options="jenisOptions"
                        option-label="label"
                        option-value="value"
                        filter
                        show-clear
                        placeholder="Pilih jenis"
                        size="small"
                        class="w-full"
                        :disabled="!editable"
                        @change="onLingkupJenisChange(L)"
                        @update:model-value="onLingkupJenisChange(L)"
                      />
                    </div>
                    <div class="bp-field">
                      <label :for="`bp-lingkup-kontrak-${L._key}`">Jenis kontrak</label>
                      <Select
                        :id="`bp-lingkup-kontrak-${L._key}`"
                        v-model="L.jenis_kontrak"
                        :options="kontrakOptions"
                        option-label="label"
                        option-value="value"
                        show-clear
                        placeholder="Pilih jenis kontrak"
                        size="small"
                        class="w-full"
                        :disabled="!editable"
                      />
                    </div>
                    <div class="bp-field">
                      <label :for="`bp-lingkup-skema-${L._key}`">Skema pengikatan <span class="bp-req">*</span></label>
                      <Select
                        :id="`bp-lingkup-skema-${L._key}`"
                        v-model="L.skema_pengikatan"
                        :options="SKEMA_PENGIKATAN_OPTIONS"
                        option-label="label"
                        option-value="value"
                        size="small"
                        class="w-full"
                        :disabled="!editable"
                      />
                    </div>
                    <div class="bp-field bp-span-2 bp-lingkup-items">
                      <div class="bp-lingkup-items-head">
                        <label :id="`bp-lingkup-items-${L._key}`">Item kebutuhan</label>
                        <span class="bp-pill bp-pill--ok">{{ lingkupDipilihCount(L._key) }}/{{ items.length }} dipilih</span>
                      </div>
                      <p class="bp-hint">
                        Centang item dari konsolidasi. Item yang sudah dipilih di ruang lingkup lain tidak bisa dicentang di sini —
                        gunakan tautan <em>Pindahkan ke sini</em> untuk memindahkannya.
                      </p>
                      <div v-if="editable && items.length" class="bp-toolbar bp-lingkup-items-toolbar">
                        <Button
                          label="Centang semua"
                          icon="pi pi-check-square"
                          severity="secondary"
                          outlined
                          size="small"
                          @click="setLingkupItemsAll(L._key, true)"
                        />
                        <Button
                          label="Kosongkan"
                          icon="pi pi-times"
                          severity="secondary"
                          text
                          size="small"
                          @click="setLingkupItemsAll(L._key, false)"
                        />
                      </div>
                      <div class="bp-table-scroll">
                        <DataTable
                          :value="items"
                          data-key="_key"
                          size="small"
                          class="w-full"
                          :aria-labelledby="`bp-lingkup-items-${L._key}`"
                        >
                          <template #empty>
                            <div class="bp-empty">Belum ada item dari langkah konsolidasi. Kembali ke langkah 1 dan centang item PR.</div>
                          </template>
                          <Column header="Pilih" style="width: 4rem">
                            <template #body="{ data }">
                              <Checkbox
                                :model-value="isLingkupItemDipilih(L._key, data._key)"
                                binary
                                :input-id="`lingkup-${L._key}-${data._key}`"
                                :disabled="!editable || isLingkupItemLocked(L._key, data._key)"
                                @update:model-value="(v) => onLingkupItemToggle(L._key, data._key, v)"
                              />
                            </template>
                          </Column>
                          <Column header="PR / Unit" style="min-width: 9rem">
                            <template #body="{ data }">
                              <strong>{{ itemSumberLabel(data) }}</strong>
                              <span class="bp-sub">{{ itemUnitLabel(data) }}</span>
                            </template>
                          </Column>
                          <Column header="Nama Item &amp; Spesifikasi" style="min-width: 14rem">
                            <template #body="{ data }">
                              <strong>{{ data.nama || '—' }}</strong>
                              <span v-if="data.spesifikasi" class="bp-sub">{{ data.spesifikasi }}</span>
                              <div
                                v-for="lock in [lingkupItemLockInfo(L._key, data._key)].filter(Boolean)"
                                :key="`lock-${data._key}`"
                                class="bp-lingkup-item-note"
                              >
                                <span>Sudah di {{ lock.label }}.</span>
                                <button
                                  type="button"
                                  class="bp-lingkup-switch-link"
                                  @click="scrollToLingkup(lock.key)"
                                >
                                  Lihat
                                </button>
                                <template v-if="editable">
                                  <span aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    class="bp-lingkup-switch-link"
                                    @click="switchLingkupItem(L._key, data._key)"
                                  >
                                    Pindahkan ke sini
                                  </button>
                                </template>
                              </div>
                            </template>
                          </Column>
                          <Column header="Jumlah" style="width: 6rem">
                            <template #body="{ data }">{{ itemQty(data) }}{{ data.satuan ? ` ${data.satuan}` : '' }}</template>
                          </Column>
                          <Column header="Harga Est." style="width: 9rem">
                            <template #body="{ data }">{{ formatRupiah(Number(data.harga_satuan || 0)) }}</template>
                          </Column>
                          <Column header="Subtotal" style="width: 9rem">
                            <template #body="{ data }">{{ formatRupiah(itemSubtotal(data)) }}</template>
                          </Column>
                        </DataTable>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </template>

          <!-- Step 3: Jadwal & Persyaratan Dokumen -->
          <template v-else-if="activeStep === 'jadwal'">
            <section class="bp-card">
              <div class="bp-card-head">
                <div>
                  <h2 class="bp-card-title">03 · Jadwal &amp; Persyaratan Dokumen</h2>
                  <p class="bp-card-sub">Atur jadwal tahapan, persyaratan, dan dokumen pengadaan.</p>
                </div>
              </div>
            </section>

            <section class="bp-card">
              <div class="bp-toolbar">
                <h2 class="bp-card-title m-0"><i class="pi pi-clock" aria-hidden="true"></i>Jadwal Tahapan</h2>
                <Button v-if="editable" class="ml-auto" label="Muat dari metode" icon="pi pi-refresh" size="small" severity="secondary" outlined @click="loadTahapDefault" />
              </div>
              <div class="bp-kual-bar">
                <div class="bp-kual-check">
                  <Checkbox
                    v-model="pakaiKualifikasi"
                    binary
                    input-id="bp-pakai-kual"
                    :disabled="!editable || !kualifikasiTersedia"
                  />
                  <label for="bp-pakai-kual">Pakai kualifikasi</label>
                </div>
                <SelectButton
                  v-if="pakaiKualifikasi"
                  v-model="jenisKualifikasi"
                  :options="JENIS_KUAL_OPTIONS"
                  option-label="label"
                  option-value="value"
                  :disabled="!editable"
                  size="small"
                  aria-label="Jenis kualifikasi"
                />
                <span class="bp-hint bp-kual-hint">{{ kualifikasiHint }}</span>
              </div>
              <div class="bp-table-scroll">
                <DataTable :value="tahap" data-key="_key" size="small">
                  <template #empty><div class="bp-empty">Belum ada tahapan. Pilih metode lalu klik "Muat dari metode".</div></template>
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

            <section class="bp-card">
              <div class="bp-toolbar">
                <h2 class="bp-card-title m-0"><i class="pi pi-check-square" aria-hidden="true"></i>Persyaratan</h2>
                <Button v-if="editable" class="ml-auto" label="Muat dari metode" icon="pi pi-refresh" size="small" severity="secondary" outlined @click="loadSyaratDefault" />
                <Button v-if="editable" label="Tambah" icon="pi pi-plus" size="small" @click="bukaSyaratDialog()" />
              </div>
              <div class="bp-table-scroll">
                <DataTable :value="persyaratan" data-key="_key" size="small">
                  <template #empty><div class="bp-empty">Belum ada persyaratan.</div></template>
                  <Column header="Dipakai" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.dipilih) }}</template></Column>
                  <Column header="Persyaratan" style="min-width: 14rem"><template #body="{ data }">{{ data.nama || '—' }}</template></Column>
                  <Column header="Wajib" style="width: 5rem"><template #body="{ data }">{{ ynFlag(data.wajib) }}</template></Column>
                  <Column header="Keterangan" style="min-width: 12rem"><template #body="{ data }">{{ data.keterangan || '—' }}</template></Column>
                  <Column v-if="editable" header="Aksi" style="width: 6.5rem">
                    <template #body="{ data, index }">
                      <Button icon="pi pi-pencil" text rounded size="small" aria-label="Ubah persyaratan" @click="bukaSyaratDialog(index)" />
                      <Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus persyaratan" @click="persyaratan.splice(index, 1)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>

            <section class="bp-card">
              <div class="bp-toolbar">
                <h2 class="bp-card-title m-0"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pengadaan</h2>
                <Button v-if="editable" class="ml-auto" label="Tambah" icon="pi pi-plus" size="small" @click="bukaDokumenDialog()" />
              </div>
              <p v-if="!hasId" class="bp-hint m-0">Berkas baru diunggah saat simpan draft.</p>
              <div class="bp-table-scroll">
                <DataTable :value="dokumen" data-key="_key" size="small">
                  <template #empty><div class="bp-empty">Belum ada dokumen pengadaan.</div></template>
                  <Column header="Jenis" style="min-width: 10rem"><template #body="{ data }">{{ data.jenis || '—' }}</template></Column>
                  <Column header="Nomor" style="min-width: 8rem"><template #body="{ data }">{{ data.nomor || '—' }}</template></Column>
                  <Column header="Nama" style="min-width: 10rem"><template #body="{ data }">{{ data.nama || '—' }}</template></Column>
                  <Column header="Tanggal" style="width: 8rem"><template #body="{ data }">{{ data.tanggal ? formatDate(data.tanggal, 'DM3Y') : '—' }}</template></Column>
                  <Column header="Hak akses" style="min-width: 10rem">
                    <template #body="{ data }">{{ dokumenAksesLabel(data.akses ?? (data.publik ? 'publish' : 'internal')) }}</template>
                  </Column>
                  <Column v-if="editable" header="Aksi" style="width: 7.5rem">
                    <template #body="{ data, index }">
                      <a v-if="data.url" :href="data.url" target="_blank" rel="noopener noreferrer" class="bp-icon-btn" aria-label="Buka dokumen"><i class="pi pi-external-link" aria-hidden="true"></i></a>
                      <span v-else-if="data._pendingFile" class="bp-hint" title="Akan diunggah saat simpan draft"><i class="pi pi-clock" aria-hidden="true"></i></span>
                      <Button icon="pi pi-pencil" text rounded size="small" aria-label="Ubah dokumen" @click="bukaDokumenDialog(index)" />
                      <Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus dokumen" @click="deleteDokumen(data)" />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- Step 1: Konsolidasi Item PR -->
          <template v-else-if="activeStep === 'konsolidasi'">
            <section class="bp-card bp-card--sumber">
              <div class="bp-sumber-layout">
                <!-- Kolom kiri: mini-stepper + judul -->
                <aside class="bp-sumber-side">
                  <div class="bp-sumber-mini" aria-hidden="true">
                    <span class="bp-sumber-mini-num">01</span>
                    <span class="bp-sumber-mini-track">
                      <i class="bp-sumber-mini-dot bp-sumber-mini-dot--on"></i>
                      <i class="bp-sumber-mini-dot"></i>
                      <i class="bp-sumber-mini-dot"></i>
                      <i class="bp-sumber-mini-dot"></i>
                      <i class="bp-sumber-mini-dot"></i>
                      <i class="bp-sumber-mini-dot"></i>
                    </span>
                  </div>
                  <h2 class="bp-sumber-title">01 · Pilih Sumber PR</h2>
                  <p class="bp-sumber-desc">Tentukan dulu: satu Purchase Request, atau gabungan beberapa PR.</p>
                </aside>

                <!-- Kolom tengah: mode + pilih PR -->
                <div class="bp-sumber-main">
                  <p class="bp-sumber-label">Pilih sumber Purchase Request</p>
                  <div class="bp-mode-grid" role="radiogroup" aria-label="Mode sumber Purchase Request">
                    <button
                      type="button"
                      class="bp-mode-card"
                      role="radio"
                      :aria-checked="sumberMode === 'satu'"
                      :class="{ 'bp-mode-card--on': sumberMode === 'satu' }"
                      :disabled="!editable"
                      @click="setSumberMode('satu')"
                    >
                      <span class="bp-mode-icon" aria-hidden="true"><i class="pi pi-file"></i></span>
                      <span class="bp-mode-body">
                        <strong>Satu Purchase Request</strong>
                      </span>
                      <span class="bp-mode-radio" aria-hidden="true"></span>
                    </button>
                    <button
                      type="button"
                      class="bp-mode-card"
                      role="radio"
                      :aria-checked="sumberMode === 'banyak'"
                      :class="{ 'bp-mode-card--on': sumberMode === 'banyak' }"
                      :disabled="!editable"
                      @click="setSumberMode('banyak')"
                    >
                      <span class="bp-mode-icon" aria-hidden="true"><i class="pi pi-th-large"></i></span>
                      <span class="bp-mode-body">
                        <strong>Konsolidasi beberapa PR</strong>
                      </span>
                      <span class="bp-mode-radio" aria-hidden="true"></span>
                    </button>
                  </div>
                  <div class="bp-field bp-sumber-pr">
                    <label v-if="sumberMode === 'satu'" for="bp-pr-satu">Purchase Request <span class="bp-req">*</span></label>
                    <label v-else for="bp-pr-banyak">Purchase Request <span class="bp-req">*</span></label>
                    <Select
                      v-if="sumberMode === 'satu'"
                      :key="`pr-satu-${prSelectRenderKey}`"
                      id="bp-pr-satu"
                      v-model="selectedPrId"
                      :options="prSelectOptions"
                      option-label="label"
                      option-value="value"
                      filter
                      show-clear
                      placeholder="Pilih PR disetujui yang masih ada sisa"
                      size="small"
                      class="w-full"
                      :disabled="!editable"
                      @update:model-value="onSelectSatuPr"
                    />
                    <MultiSelect
                      v-else
                      :key="`pr-banyak-${prSelectRenderKey}`"
                      id="bp-pr-banyak"
                      v-model="selectedPrIds"
                      :options="prSelectOptions"
                      option-label="label"
                      option-value="value"
                      filter
                      :max-selected-labels="0"
                      selected-items-label="{0} PR dipilih"
                      placeholder="Pilih dua atau lebih PR"
                      size="small"
                      class="w-full"
                      :disabled="!editable"
                      @update:model-value="onSelectBanyakPr"
                    />
                  </div>
                </div>

                <!-- Kolom kanan: tip konsolidasi -->
                <aside class="bp-sumber-tip" aria-label="Petunjuk konsolidasi">
                  <i class="pi pi-lightbulb" aria-hidden="true"></i>
                  <strong>Tentang konsolidasi PR</strong>
                  <p>
                    Pilih dua atau lebih Purchase Request untuk digabungkan menjadi satu procurement.
                    Semua item dari PR yang dipilih akan diproses dalam satu dokumen.
                  </p>
                </aside>
              </div>

              <div class="bp-sumber-pr-table bp-table-scroll">
                <DataTable :value="selectedPrRows" data-key="value" size="small">
                  <template #empty>
                    <div class="bp-empty">Belum ada PR dipilih. Pilih di atas untuk menambahkan.</div>
                  </template>
                  <Column header="No" style="width: 3rem">
                    <template #body="{ index }">{{ index + 1 }}</template>
                  </Column>
                  <Column header="Nomor PR" style="min-width: 8.5rem">
                    <template #body="{ data }">
                      <strong>{{ data.request_nomor || '—' }}</strong>
                    </template>
                  </Column>
                  <Column header="Judul" style="min-width: 14rem">
                    <template #body="{ data }">{{ data.request_judul || '—' }}</template>
                  </Column>
                  <Column header="Unit" style="min-width: 8rem">
                    <template #body="{ data }">{{ data.unit_label || data.unit_id || '—' }}</template>
                  </Column>
                  <Column header="Tanggal" style="width: 7.5rem">
                    <template #body="{ data }">
                      {{ data.request_tanggal ? formatDate(data.request_tanggal, 'DM3Y') : '—' }}
                    </template>
                  </Column>
                  <Column header="HPS" style="min-width: 8rem">
                    <template #body="{ data }">
                      {{ data.request_hps != null ? formatRupiah(data.request_hps) : '—' }}
                    </template>
                  </Column>
                  <Column header="Sisa Qty" style="width: 6rem">
                    <template #body="{ data }">
                      <span class="bp-sisa">{{ Number(data.sisa_qty || 0) }}</span>
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 6.5rem">
                    <template #body="{ data }">
                      <Button
                        icon="pi pi-eye"
                        text
                        rounded
                        size="small"
                        aria-label="Lihat detail PR"
                        title="Lihat detail PR"
                        @click="lihatDetailPr(data)"
                      />
                      <Button
                        v-if="editable"
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        rounded
                        size="small"
                        aria-label="Hapus PR dari pilihan"
                        @click="hapusPrTerpilih(data.value)"
                      />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- Step 4: Tim Pengadaan -->
          <template v-else-if="activeStep === 'pic'">
            <section class="bp-card">
              <div class="bp-card-head">
                <div>
                  <h2 class="bp-card-title">04 · Tim Pengadaan</h2>
                  <p class="bp-card-sub">Tambahkan anggota tim dengan jabatan Ketua (hanya satu) atau Anggota.</p>
                </div>
                <Button
                  v-if="editable"
                  label="Tambah Anggota"
                  icon="pi pi-plus"
                  size="small"
                  @click="bukaTimDialog"
                />
              </div>
              <div class="bp-table-scroll">
                <DataTable :value="timRows" data-key="_key" size="small">
                  <template #empty>
                    <div class="bp-empty">Belum ada anggota. Klik Tambah Anggota (dari user atau pembuat paket).</div>
                  </template>
                  <Column header="No" style="width: 3rem">
                    <template #body="{ index }">{{ index + 1 }}</template>
                  </Column>
                  <Column header="Nama" style="min-width: 12rem">
                    <template #body="{ data }">
                      <strong>{{ data.nama || data.user_id }}</strong>
                      <span v-if="data.username" class="bp-sub">{{ data.username }}</span>
                    </template>
                  </Column>
                  <Column header="Sumber" style="width: 8rem">
                    <template #body="{ data }">
                      <Tag
                        :value="labelSumberTim(data.sumber)"
                        :severity="data.sumber === 'pembuat' ? 'info' : 'secondary'"
                        rounded
                      />
                    </template>
                  </Column>
                  <Column header="Jabatan" style="width: 9rem">
                    <template #body="{ data }">
                      <Tag v-if="data.jabatan === 'ketua'" value="Ketua" severity="success" rounded />
                      <span v-else class="bp-hint">Anggota</span>
                    </template>
                  </Column>
                  <Column v-if="editable" header="Aksi" style="width: 9rem">
                    <template #body="{ data, index }">
                      <Button
                        v-if="data.jabatan !== 'ketua'"
                        icon="pi pi-star"
                        text
                        rounded
                        size="small"
                        aria-label="Jadikan Ketua"
                        title="Jadikan Ketua"
                        @click="setKetua(index)"
                      />
                      <Button
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        rounded
                        size="small"
                        aria-label="Hapus dari tim"
                        @click="hapusTimAnggota(index)"
                      />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- Step 5: Vendor -->
          <template v-else-if="activeStep === 'vendor'">
            <section class="bp-card">
              <div class="bp-card-head">
                <div>
                  <h2 class="bp-card-title">05 · Vendor</h2>
                  <p class="bp-card-sub">{{ vendorInviteHintText }}</p>
                </div>
                <Button
                  v-if="editable"
                  :label="vendorInviteMode === 'single' ? 'Pilih Vendor' : 'Pilih Vendor…'"
                  icon="pi pi-building"
                  size="small"
                  @click="bukaVendorDialog"
                />
              </div>
              <Message severity="info" :closable="false" class="mb-3">
                Informasi detail penyedia ditampilkan saat memilih di dialog.
                <span v-if="vendorInviteMode === 'single'"> Maksimal satu penyedia (penunjukan langsung).</span>
                <span v-else-if="vendorInviteMode === 'tender'"> Untuk tender, Anda dapat memfilter menurut KBLI atau syarat lain.</span>
                <span v-else> Undangan multi-penyedia (tender terbatas / pengadaan langsung).</span>
              </Message>
              <div class="bp-table-scroll" style="margin-top: 0.75rem">
                <DataTable :value="selectedVendorRows" data-key="value" size="small">
                  <template #empty>
                    <div class="bp-empty">Belum ada vendor. Klik Pilih Vendor untuk menambah.</div>
                  </template>
                  <Column header="No" style="width: 3rem">
                    <template #body="{ index }">{{ index + 1 }}</template>
                  </Column>
                  <Column header="Penyedia" style="min-width: 12rem">
                    <template #body="{ data }">
                      <strong>{{ data.vendor_nama || '—' }}</strong>
                      <span v-if="data.vendor_kode" class="bp-sub">{{ data.vendor_kode }}</span>
                    </template>
                  </Column>
                  <Column header="NPWP" style="min-width: 9rem">
                    <template #body="{ data }">{{ data.vendor_npwp || '—' }}</template>
                  </Column>
                  <Column header="Kontak" style="min-width: 11rem">
                    <template #body="{ data }">
                      <span>{{ data.vendor_email || '—' }}</span>
                      <span v-if="data.vendor_telp" class="bp-sub">{{ data.vendor_telp }}</span>
                    </template>
                  </Column>
                  <Column header="Lokasi" style="min-width: 9rem">
                    <template #body="{ data }">{{ data.vendor_lokasi || '—' }}</template>
                  </Column>
                  <Column header="Kategori / Jenis" style="min-width: 10rem">
                    <template #body="{ data }">
                      <span>{{ data.vendor_kategori || '—' }}</span>
                      <span v-if="data.vendor_jenis || data.vendor_klasifikasi" class="bp-sub">
                        {{ [data.vendor_jenis, data.vendor_klasifikasi].filter(Boolean).join(' · ') }}
                      </span>
                    </template>
                  </Column>
                  <Column header="Alamat" style="min-width: 12rem">
                    <template #body="{ data }">{{ data.vendor_alamat || '—' }}</template>
                  </Column>
                  <Column v-if="editable" header="Aksi" style="width: 4.5rem">
                    <template #body="{ data }">
                      <Button
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        rounded
                        size="small"
                        aria-label="Hapus penyedia dari undangan"
                        @click="hapusVendorTerpilih(data.value)"
                      />
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </template>

          <!-- Step 6: Dokumen paket (model cetak / PDF) -->
          <template v-else-if="activeStep === 'review'">
            <ProcReqDokumenPreview
              :nomor="nomorPaket"
              :status="headerStatus"
              :tanggal="tanggalPembuatan"
              :judul="form.proc_req_judul"
              :deskripsi="form.proc_req_deskripsi"
              :pola="form.proc_req_pola"
              :kategori="form.kategori"
              :prioritas="form.proc_req_prioritas"
              :metode-label="labelOf(metodeOptions, form.metode_id)"
              :jenis-label="labelOf(jenisOptions, form.jenis_pengadaan_id)"
              :kontrak-label="labelOf(kontrakOptions, form.jenis_kontrak)"
              :sumber-anggaran="form.sumber_anggaran"
              :kode-anggaran="form.kode_anggaran"
              :unit-label="labelOf(organisasiOptions, form.organisasi_id)"
              :tahun="form.tahun_anggaran"
              :lokasi="form.lokasi"
              :pic-label="ketuaLabel"
              :total-hps="totalHps"
              :format-date="formatDate"
              :format-rupiah="formatRupiah"
              :items="items"
              :sumber-pr="sumberPrList"
              :tahap="tahap"
              :persyaratan="persyaratan"
              :dokumen="dokumen"
              :vendors="selectedVendorRows"
              :tim="timRows"
              @print="printDokumenPaket"
            />
          </template>
        </div>

        <!-- Kartu item PR full-width -->
        <section v-if="!loading && activeStep === 'konsolidasi'" class="bp-card bp-card--full">
          <div class="bp-card-head">
            <div>
              <h2 class="bp-card-title">Item dari PR Terpilih</h2>
              <p class="bp-card-sub">Centang item yang masuk paket. Jumlah diatur di langkah Informasi Paket (default = sisa agar PR tertutup).</p>
            </div>
            <span class="bp-pill bp-pill--ok">{{ poolDipilihCount }}/{{ poolRows.length }} dipilih</span>
          </div>
          <div v-if="editable && poolRows.length" class="bp-toolbar" style="margin-bottom: 0.5rem">
            <Button label="Centang semua" icon="pi pi-check-square" severity="secondary" outlined size="small" @click="setPoolDipilihAll(true)" />
            <Button label="Kosongkan" icon="pi pi-times" severity="secondary" text size="small" @click="setPoolDipilihAll(false)" />
          </div>
          <div class="bp-table-scroll">
            <DataTable :value="poolRows" data-key="request_lingkup_item_id" size="small" class="w-full" :loading="poolLoading">
              <template #empty>
                <div class="bp-empty">
                  {{ currentPrIds().length ? 'Tidak ada sisa item pada PR terpilih.' : 'Pilih Purchase Request di atas terlebih dahulu.' }}
                </div>
              </template>
              <Column v-if="editable" header="Pilih" style="width: 4rem">
                <template #body="{ data }">
                  <Checkbox
                    :model-value="Boolean(data.dipilih)"
                    binary
                    :input-id="`pool-${data.request_lingkup_item_id}`"
                    @update:model-value="(v) => setPoolRowDipilih(data, v)"
                  />
                </template>
              </Column>
              <Column header="PR / Unit" style="min-width: 9rem">
                <template #body="{ data }">
                  <strong>{{ data.request_nomor || '—' }}</strong>
                  <span class="bp-sub">{{ data.unit_nama || data.unit_id || '—' }}</span>
                </template>
              </Column>
              <Column header="Nama Item &amp; Spesifikasi" style="min-width: 14rem">
                <template #body="{ data }">
                  <strong>{{ data.nama || '—' }}</strong>
                  <span v-if="data.spesifikasi" class="bp-sub">{{ data.spesifikasi }}</span>
                </template>
              </Column>
              <Column header="Diminta" style="width: 5.5rem">
                <template #body="{ data }">{{ Number(data.qty || 0) }}</template>
              </Column>
              <Column header="Dialokasikan" style="width: 6.5rem">
                <template #body="{ data }">{{ Number(data.alokasi_qty || 0) }}</template>
              </Column>
              <Column header="Sisa" style="width: 5rem">
                <template #body="{ data }">
                  <span class="bp-sisa">{{ Number(data.sisa_qty || 0) }}</span>
                </template>
              </Column>
              <Column header="Harga Est." style="width: 9rem">
                <template #body="{ data }">{{ formatRupiah(Number(data.harga_satuan || 0)) }}</template>
              </Column>
            </DataTable>
          </div>
          <p class="bp-total">Total HPS (item dicentang): <strong>{{ formatRupiah(totalHps) }}</strong></p>
        </section>
      </div>
    </div>

    <!-- ── Footer ── -->
    <footer class="bp-footer">
      <Button label="Batal" severity="secondary" outlined size="small" @click="closeForm" />
      <Button
        v-if="stepIndex > 0"
        label="Sebelumnya"
        icon="pi pi-arrow-left"
        severity="secondary"
        text
        size="small"
        @click="goStep(STEPS[stepIndex - 1].id)"
      />
      <span class="bp-footer-spacer"></span>
      <Button v-if="editable" label="Simpan Draft" icon="pi pi-file" outlined size="small" :loading="saving" :disabled="loading" @click="handleSave('draft')" />
      <Button v-if="editable && activeStep === 'review'" label="Simpan &amp; Lanjutkan" icon="pi pi-arrow-right" size="small" :loading="saving" :disabled="loading" @click="handleSave('lanjut')" />
      <Button v-else-if="editable" :label="lanjutLabel" icon="pi pi-arrow-right" icon-pos="right" size="small" :disabled="loading" @click="goLanjut" />
    </footer>

    <!-- ── Dialogs ── -->
    <TimPengadaanDialog
      v-model:visible="timDlg.visible"
      :user-options="userOptions"
      :pembuat="pembuatPaket"
      :existing-ids="timExistingIds"
      :perlu-ketua="!ketuaId"
      @cari-user="searchUser"
      @save="simpanTimAnggota"
    />
    <ItemPrDialog
      ref="itemDialogRef"
      v-model:visible="itemDlg.visible"
      :item="itemDlg.item"
      :mode="itemDlg.mode"
      :md-item-options="mdItemOptions"
      :can-tambah-master="can('data_item_insert')"
      @cari-master="searchMdItem"
      @master-baru="bukaItemBaru"
      @save="simpanItemPr"
    />
    <ItemBaruDialog
      v-model:visible="itemBaru.visible"
      :nama-awal="itemBaru.namaAwal"
      :saving="itemBaru.saving"
      :error="itemBaru.error"
      :kelompok-options="kelompokOptions"
      :jenis-options="jenisUntukItemBaru"
      :jenis-id="form.jenis_pengadaan_id || ''"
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
    <VendorPilihDialog
      v-model:visible="vendorDlg.visible"
      :options="vendorOptions"
      :selected-ids="vendorIds"
      :mode="vendorInviteMode"
      :kbli-options="kbliOptions"
      :paket-kbli="form.kbli"
      :editable="editable"
      @filter-change="reloadVendorOptions"
      @confirm="terapkanVendorDialog"
    />
  </div>
</template>
