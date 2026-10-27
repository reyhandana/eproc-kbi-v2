<script setup>
/**
 * Agenda penyedia — kalender baca-saja untuk tahap & kegiatan paket yang mengundang penyedia.
 */
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { usePaketPekerjaanView } from '@/composables/usePaketPekerjaanView';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import AgendaCalendar from './components/AgendaCalendar.vue';
import AgendaEventDialog from './components/AgendaEventDialog.vue';
import '../_shared/eprocMasterPage.css';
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
/** Judul halaman dari fw_modules.name. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Agenda Saya');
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

        <section class="pl-table-card va-cal-card">
          <AgendaCalendar :events="events" @dates-set="onDatesSet" @event-click="onEventClick" />
        </section>
      </div>
    </div>

    <AgendaEventDialog v-model:visible="dialogVisible" :detail="dialogDetail" @open-paket="onOpenPaket" />
  </div>
</template>
