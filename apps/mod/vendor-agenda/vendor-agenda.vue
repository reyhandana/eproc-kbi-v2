<script setup>
/**
 * Agenda penyedia — kalender baca-saja untuk tahap & kegiatan paket yang mengundang penyedia.
 */
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { usePaketPekerjaanView } from '@/composables/usePaketPekerjaanView';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import AgendaCalendar from './components/AgendaCalendar.vue';
import AgendaEventDialog from './components/AgendaEventDialog.vue';
import './vendor-agenda.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-agenda';
/** Satu hari dalam milidetik (ujung eksklusif kegiatan sepanjang hari). */
const DAY_MS = 86400000;

// Dispatcher, izin, formatter, sesi menu, navigasi ke detail paket.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openPaketPekerjaanView } = usePaketPekerjaanView(MODULE_ID);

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

/** Metadata fw_modules untuk judul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Agenda Penyedia');
/** Subjudul dari description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Segmen nama menu untuk breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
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
    pageError.value = 'Anda tidak memiliki izin untuk melihat agenda.';
    events.value = [];
    return;
  }
  if (!range.value.start || !range.value.end) return;
  const seq = ++loadSeq;
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'data', 'list', {
      range_start: range.value.start,
      range_end: range.value.end,
      keyword: appliedKeyword.value,
    });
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

// ── Dialog detail (baca saja) ─────────────────────────────────────

/** Dialog terbuka. */
const dialogVisible = ref(false);
/** Detail event yang sedang dibuka. */
const dialogDetail = ref({});

/** Klik event → dialog detail baca-saja. */
function onEventClick(ev) {
  const x = ev.extendedProps ?? {};
  const end = ev.end ?? ev.start;
  dialogDetail.value = {
    source: x.source,
    judul: ev.title,
    uraian: x.uraian ?? '',
    paket_id: x.paket_id,
    paket_kode: x.paket_kode,
    paket_judul: x.paket_judul,
    mulai: ev.start,
    // Ujung FullCalendar eksklusif untuk allDay → tampilkan inklusif.
    selesai: ev.allDay && ev.end ? new Date(end.getTime() - DAY_MS) : end,
    all_day: ev.allDay,
    warna: ev.backgroundColor,
  };
  dialogVisible.value = true;
}

/** Buka detail pengumuman paket dari dialog. */
function onOpenPaket() {
  const d = dialogDetail.value;
  if (!d?.paket_id) return;
  dialogVisible.value = false;
  openPaketPekerjaanView({ paket_id: d.paket_id, paket_judul: d.paket_judul });
}
</script>

<template>
  <div class="module-vendor-agenda">
    <div class="va-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <nav class="va-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="va-crumbs-sep">/</span>
        <strong>{{ moduleTitle }}</strong>
      </nav>

      <header class="va-head">
        <div>
          <h1 class="va-title">{{ moduleTitle }}</h1>
          <p v-if="moduleSubtitle" class="va-subtitle">{{ moduleSubtitle }}</p>
        </div>
      </header>

      <div class="va-card va-filters">
        <label class="va-field va-field-grow">
          <span>Cari</span>
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              v-model="keyword"
              size="small"
              placeholder="Judul atau kode paket, judul kegiatan"
              @keyup.enter="applySearch"
            />
          </IconField>
        </label>
        <Button v-if="appliedKeyword" label="Hapus" severity="secondary" text size="small" @click="clearSearch" />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" :loading="loading" @click="loadEvents" />
      </div>

      <div class="va-card va-cal-card">
        <AgendaCalendar :events="events" @dates-set="onDatesSet" @event-click="onEventClick" />
      </div>
    </div>

    <AgendaEventDialog v-model:visible="dialogVisible" :detail="dialogDetail" @open-paket="onOpenPaket" />
  </div>
</template>
