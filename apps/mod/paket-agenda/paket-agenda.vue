<script setup>
/**
 * Agenda paket pengadaan — kalender tahap paket (baca) + kegiatan manual (CRUD).
 */
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useProcReqView } from '@/composables/useProcReqView';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import AgendaCalendar from './components/AgendaCalendar.vue';
import AgendaEventDialog from './components/AgendaEventDialog.vue';
import '../_shared/eprocMasterPage.css';
import './paket-agenda.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-agenda';
/** Satu hari dalam milidetik (konversi ujung eksklusif kegiatan sepanjang hari). */
const DAY_MS = 86400000;

// Dispatcher, izin, formatter, sesi menu, toast/konfirmasi.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const toast = useToast();
const { confirmDelete } = useSwal();
const { openProcReqView } = useProcReqView(MODULE_ID);
/** Konteks jabatan aktif untuk scope tenant. */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextReady,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);

/** Cari modul di pohon menu boot. */
function findAuthModuleById(nodes, moduleId) {
  for (const n of nodes ?? []) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === moduleId) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Parse tanggal FullCalendar; string 'YYYY-MM-DD' dibaca sebagai tanggal lokal. */
function parseFcDate(str) {
  const s = String(str ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(s);
}

/** Metadata fw_modules untuk judul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari fw_modules.name. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Agenda Pengadaan');
/** Subjudul dari description; kosong = sembunyikan. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Segmen nama menu untuk breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const m = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : pageTitle.value;
});

/** Hak menambah kegiatan manual. */
const canInsert = computed(() => can('agenda_insert'));
/** Hak mengubah kegiatan manual (juga seret/ubah ukuran di kalender). */
const canUpdate = computed(() => can('agenda_update'));
/** Hak menghapus kegiatan manual. */
const canDelete = computed(() => can('agenda_delete'));
/** Opsi jabatan aktif. */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** Ganti jabatan → muat ulang agenda. */
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    void loadEvents();
  },
});

/** Kata kunci yang sedang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah diterapkan. */
const appliedKeyword = ref('');
/** Rentang tanggal yang sedang tampil di kalender. */
const range = ref({ start: '', end: '' });
/** Event kalender hasil data.list. */
const events = ref([]);
/** Sedang memuat event. */
const loading = ref(false);
/** Galat muat halaman. */
const pageError = ref('');
/** Penanda permintaan terakhir agar respons lama tidak menimpa yang baru. */
let loadSeq = 0;

/** Muat event untuk rentang kalender aktif. */
async function loadEvents() {
  pageError.value = '';
  if (!can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat agenda paket.';
    events.value = [];
    return;
  }
  if (!workContextReady.value) {
    events.value = [];
    if (workContextError.value) pageError.value = workContextError.value;
    return;
  }
  if (!range.value.start || !range.value.end) return;
  const seq = ++loadSeq;
  loading.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'data',
      'list',
      withWorkContext({
        range_start: range.value.start,
        range_end: range.value.end,
        keyword: appliedKeyword.value,
      }),
    );
    if (seq !== loadSeq) return;
    events.value = unwrapList(res.result);
  } catch (e) {
    if (seq !== loadSeq) return;
    events.value = [];
    pageError.value = formatUserFacingError(e);
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

/** Kalender berganti rentang (bulan/minggu/hari/daftar) → muat ulang. */
function onDatesSet(r) {
  range.value = r;
  void loadEvents();
}

/** Terapkan kata kunci lalu muat. */
function applySearch() {
  appliedKeyword.value = keyword.value.trim();
  void loadEvents();
}

/** Kosongkan kata kunci dan muat ulang. */
function clearSearch() {
  keyword.value = '';
  appliedKeyword.value = '';
  void loadEvents();
}

// ── Picklist paket ────────────────────────────────────────────────

/** Opsi paket untuk form kegiatan. */
const paketOptions = ref([]);

/** Muat picklist paket (maks. 50, filter kata kunci di server). */
async function loadPaketOptions(kw = '') {
  if (!can('paket_picklist')) return;
  try {
    const res = await module(MODULE_ID, 'paket', 'picklist', withWorkContext({ keyword: kw }));
    let list = unwrapList(res.result);
    const pin = pinnedPaketOption.value;
    if (pin?.paket_id && !list.some((p) => p.paket_id === pin.paket_id)) {
      list = [pin, ...list];
    }
    paketOptions.value = list;
  } catch {
    paketOptions.value = [];
  }
}

/** Paket yang dipaksa tetap di picklist saat filter server (edit/detail). */
const pinnedPaketOption = ref(null);

/** Pastikan paket kegiatan yang sedang diubah ada di opsi walau di luar 50 teratas. */
function ensurePaketOption(item) {
  if (!item?.paket_id) return;
  pinnedPaketOption.value = item;
  if (paketOptions.value.some((p) => p.paket_id === item.paket_id)) return;
  paketOptions.value = [item, ...paketOptions.value];
}

// ── Dialog kegiatan manual ────────────────────────────────────────

/** Dialog terbuka. */
const dialogVisible = ref(false);
/** Mode dialog: create | edit | view. */
const dialogMode = ref('create');
/** Nilai awal form dialog. */
const dialogInitial = ref({});
/** id paket_agenda yang sedang dibuka (tanpa prefiks manual:). */
const editingId = ref('');
/** Sedang menyimpan/menghapus. */
const saving = ref(false);
/** Galat server di dalam dialog. */
const dialogError = ref('');

/** Buka dialog tambah dengan rentang terpilih (ujung kegiatan sepanjang hari dibuat inklusif). */
async function onDateSelect({ start, end, allDay }) {
  if (!canInsert.value) return;
  const mulai = parseFcDate(start);
  let selesai = parseFcDate(end);
  if (allDay) selesai = new Date(selesai.getTime() - DAY_MS);
  editingId.value = '';
  pinnedPaketOption.value = null;
  dialogError.value = '';
  dialogMode.value = 'create';
  dialogInitial.value = { paket_id: '', judul: '', uraian: '', mulai, selesai, all_day: allDay, warna: '' };
  dialogVisible.value = true;
  await loadPaketOptions('');
}

/** Klik event: tahap → buka detail paket; manual → dialog detail. */
async function onEventClick(ev) {
  const x = ev.extendedProps ?? {};
  if (x.source === 'tahap') {
    openProcReqView({
      proc_req_id: x.paket_id,
      proc_req_judul: x.paket_judul,
      proc_req_nomor: x.paket_kode,
    });
    return;
  }
  const start = ev.start;
  const end = ev.end ?? ev.start;
  editingId.value = String(ev.id).replace(/^manual:/, '');
  dialogError.value = '';
  dialogMode.value = 'view';
  dialogInitial.value = {
    paket_id: x.paket_id,
    judul: ev.title,
    uraian: x.uraian ?? '',
    mulai: start,
    // Ujung FullCalendar eksklusif untuk allDay → tampilkan inklusif di form.
    selesai: ev.allDay && ev.end ? new Date(end.getTime() - DAY_MS) : end,
    all_day: ev.allDay,
    warna: ev.backgroundColor,
  };
  await loadPaketOptions('');
  ensurePaketOption({ paket_id: x.paket_id, paket_kode: x.paket_kode, paket_judul: x.paket_judul });
  dialogVisible.value = true;
}

/** Dari mode detail ke mode ubah. */
function switchToEdit() {
  dialogError.value = '';
  dialogMode.value = 'edit';
}

/** Simpan (tambah/ubah) kegiatan dari dialog. */
async function onSave(payload) {
  const isEdit = dialogMode.value === 'edit';
  if (isEdit ? !canUpdate.value : !canInsert.value) return;
  dialogError.value = '';
  saving.value = true;
  try {
    const data = { ...payload };
    // Kegiatan sepanjang hari disimpan dengan ujung eksklusif (selaras FullCalendar).
    if (data.all_day) data.selesai = new Date(new Date(data.selesai).getTime() + DAY_MS).toISOString();
    if (isEdit) data.paket_agenda_id = editingId.value;
    const res = await module(MODULE_ID, 'agenda', isEdit ? 'update' : 'insert', withWorkContext(data));
    dialogVisible.value = false;
    toast.success(res.message || 'Kegiatan tersimpan.');
    await loadEvents();
  } catch (e) {
    dialogError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Hapus kegiatan setelah konfirmasi. */
async function onDelete() {
  if (!canDelete.value || !editingId.value) return;
  const ok = await confirmDelete('Hapus kegiatan?', 'Kegiatan akan dihapus permanen dari agenda.');
  if (!ok) return;
  saving.value = true;
  dialogError.value = '';
  try {
    const res = await module(
      MODULE_ID,
      'agenda',
      'delete',
      withWorkContext({ paket_agenda_id: editingId.value }),
    );
    dialogVisible.value = false;
    toast.success(res.message || 'Kegiatan dihapus.');
    await loadEvents();
  } catch (e) {
    dialogError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Simpan perubahan waktu hasil seret / ubah ukuran; batalkan tampilan bila gagal. */
async function onEventChange(ev, revert) {
  if (!canUpdate.value || ev.extendedProps?.source !== 'manual') {
    revert?.();
    return;
  }
  const x = ev.extendedProps ?? {};
  const start = ev.start;
  // Tanpa ujung: sepanjang hari = 1 hari penuh, berwaktu = durasi nol.
  const end = ev.end ?? (ev.allDay ? new Date(start.getTime() + DAY_MS) : start);
  try {
    await module(
      MODULE_ID,
      'agenda',
      'update',
      withWorkContext({
        paket_agenda_id: String(ev.id).replace(/^manual:/, ''),
        paket_id: x.paket_id,
        paket_tahap_id: x.paket_tahap_id ?? null,
        judul: ev.title,
        uraian: x.uraian ?? '',
        mulai: start.toISOString(),
        selesai: end.toISOString(),
        all_day: ev.allDay,
        warna: ev.backgroundColor || null,
      }),
    );
    toast.success('Jadwal kegiatan diperbarui.');
    await loadEvents();
  } catch (e) {
    revert?.();
    toast.error(formatUserFacingError(e));
  }
}

onMounted(() => {
  void loadJabatanOptions();
});
</script>

<template>
  <div class="module-paket-agenda">
    <div class="eproc-master-page">
      <div class="pl-page">
        <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
          <i class="pi pi-home" aria-hidden="true" />
          <template v-if="breadcrumbGroup">
            <i class="pi pi-angle-right" aria-hidden="true" />
            <span>{{ breadcrumbGroup }}</span>
          </template>
          <span class="pl-crumbs-sep">/</span>
          <strong>{{ breadcrumbCurrent }}</strong>
        </nav>

        <header class="pl-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ pageTitle }}</h1>
            <p v-if="pageSubtitle" class="pl-subtitle">{{ pageSubtitle }}</p>
          </div>
          <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              size="small"
              aria-label="Muat ulang"
              :loading="loading"
              @click="loadEvents"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <section class="pl-filters">
          <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
            <label for="pa-f-jabatan">Jabatan aktif</label>
            <Select
              id="pa-f-jabatan"
              v-model="jabatanFilter"
              :options="jabatanSelect"
              option-label="label"
              option-value="value"
              filter
              size="small"
              placeholder="Pilih jabatan aktif"
              class="w-full"
            />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true" />
            <input
              v-model="keyword"
              type="text"
              placeholder="Judul atau kode paket, judul kegiatan"
              aria-label="Cari agenda"
              @keydown.enter="applySearch"
            />
            <button
              v-if="keyword"
              type="button"
              class="pl-search-clear"
              aria-label="Hapus kata kunci"
              @click="clearSearch"
            >
              <i class="pi pi-times" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section class="pl-table-card pa-cal-card">
          <AgendaCalendar
            :events="events"
            :selectable="canInsert"
            :editable="canUpdate"
            @dates-set="onDatesSet"
            @event-click="onEventClick"
            @date-select="onDateSelect"
            @event-drop="onEventChange"
            @event-resize="onEventChange"
          />
        </section>
      </div>
    </div>

    <AgendaEventDialog
      v-model:visible="dialogVisible"
      :mode="dialogMode"
      :initial="dialogInitial"
      :paket-options="paketOptions"
      :saving="saving"
      :error-message="dialogError"
      :can-save="dialogMode === 'create' ? canInsert : canUpdate"
      :can-delete="canDelete"
      @save="onSave"
      @delete="onDelete"
      @switch-edit="switchToEdit"
      @search-paket="loadPaketOptions"
    />
  </div>
</template>
