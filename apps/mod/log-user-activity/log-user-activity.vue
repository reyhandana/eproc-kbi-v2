<script setup>
/**
 * Log Aktivitas User — shell header/body/footer, KPI, DataTable, filter drawer, detail modal.
 */
import { computed, defineAsyncComponent, onMounted, ref } from 'vue';
import AppHighlightText from '@/components/ui/AppHighlightText.vue';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import FwModuleAccessGate from '@/components/ui/FwModuleAccessGate.vue';
import { useApi } from '@/composables/useApi';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useThemeStore } from '@/stores/theme';
import emptyTableImg from '@/assets/fw-empty-table.png';

import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import Drawer from 'primevue/drawer';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import Skeleton from 'primevue/skeleton';

import './log-user-activity.css';

/** Viewer JSON payload — lazy load agar CodeMirror tidak masuk first paint. */
const AppJsonCodeMirror = defineAsyncComponent(() => import('@/components/ui/AppJsonCodeMirror.vue'));

const MODULE_ID = 'log-user-activity';

// Dispatcher API + RBAC + notifikasi + formatter + tema
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatDate, formatNumber, formatUserFacingError } = useUtils();
/** Tema aplikasi untuk mode gelap CodeMirror. */
const theme = useThemeStore();
/** Style tabel dari Konfigurasi Tampilan (font size, dll.). */
const { tableStyle } = useFwTableStyle();

/** Kelas wrapper tabel (font + opsi tampilan). */
const tableWrapperClass = computed(() => [
    'lua-table-scroll',
    'app-table-wrapper',
    !tableStyle.value.verticalBorder ? 'app-table--no-vertical' : '',
    !tableStyle.value.rowHover ? 'app-table--no-row-hover' : '',
    tableStyle.value.fontSize ? 'app-table--custom-font' : '',
]);

/** CSS vars tabel dari Konfigurasi Tampilan. */
const tableWrapperStyle = computed(() => {
    const style = {
        '--fw-table-header-bg': tableStyle.value.headerBg,
        '--fw-table-row-height': tableStyle.value.rowHeight,
    };
    if (tableStyle.value.headerBgDark) {
        style['--fw-table-header-bg-dark'] = tableStyle.value.headerBgDark;
    }
    if (tableStyle.value.fontSize) {
        style['--fw-table-font-size'] = tableStyle.value.fontSize;
    }
    return style;
});

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Awal bulan berjalan untuk filter tanggal default. */
function startOfMonth(d = new Date()) {
    return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Akhir bulan berjalan untuk filter tanggal default. */
function endOfMonth(d = new Date()) {
    return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}

/** Format tanggal untuk parameter API (YYYY-MM-DD). */
function formatDateParam(d) {
    if (!d) return undefined;
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return undefined;
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/** Loading daftar log. */
const loading = ref(false);
/** Loading ringkasan KPI. */
const summaryLoading = ref(false);
/** Loading export CSV. */
const exportLoading = ref(false);
/** Pesan error muat halaman. */
const pageError = ref('');
/** Payload ringkasan KPI dari API. */
const summary = ref(null);
/** Baris log halaman ini. */
const rows = ref([]);
/** Total record server. */
const total = ref(0);
/** Halaman 1-based. */
const page = ref(1);
/** Ukuran halaman. */
const limit = ref(10);
/** Offset baris pertama untuk paginator. */
const first = ref(0);

/** Keyword di input search. */
const keyword = ref('');
/** Keyword yang diterapkan ke API + highlight. */
const appliedKeyword = ref('');

/** Filter diterapkan — modul. */
const filterModuleId = ref(null);
/** Filter diterapkan — jenis aktivitas. */
const filterActivityType = ref(null);
/** Filter diterapkan — user. */
const filterUserId = ref(null);
/** Filter diterapkan — aksi spesifik. */
const filterActionId = ref(null);
/** Filter diterapkan — status. */
const filterStatus = ref(null);
/** Filter diterapkan — tanggal dari. */
const filterTglFrom = ref(startOfMonth());
/** Filter diterapkan — tanggal sampai. */
const filterTglTo = ref(endOfMonth());

/** Visibilitas drawer filter. */
const filterDrawerVisible = ref(false);
/** Draft filter — modul. */
const draftModuleId = ref(null);
/** Draft filter — jenis aktivitas. */
const draftActivityType = ref(null);
/** Draft filter — user. */
const draftUserId = ref(null);
/** Draft filter — aksi. */
const draftActionId = ref(null);
/** Draft filter — status. */
const draftStatus = ref(null);
/** Draft filter — tanggal dari. */
const draftTglFrom = ref(startOfMonth());
/** Draft filter — tanggal sampai. */
const draftTglTo = ref(endOfMonth());

/** Opsi picklist modul. */
const moduleOptions = ref([]);
/** Opsi picklist aksi. */
const actionOptions = ref([]);
/** Opsi picklist user. */
const userOptions = ref([]);

/** Visibilitas dialog detail. */
const showDetail = ref(false);
/** Baris log yang sedang ditampilkan di dialog detail. */
const detailRow = ref(null);
/** Key remount dialog agar state maximize reset saat tutup. */
const detailDialogKey = ref(0);
/** Ref popup menu baris. */
const rowMenuRef = ref(null);
/** Item menu baris aktif. */
const rowMenuItems = ref([]);

/** Opsi jenis aktivitas filter. */
const activityTypeOptions = [
    { label: 'Semua Aktivitas', value: null },
    { label: 'Login Berhasil', value: 'login_ok' },
    { label: 'Login Gagal', value: 'login_fail' },
    { label: 'Buat Data', value: 'create' },
    { label: 'Ubah Data', value: 'update' },
    { label: 'Hapus Data', value: 'delete' },
    { label: 'Approval', value: 'approval' },
    { label: 'Aktivitas Berisiko', value: 'risky' },
];

/** Opsi status filter. */
const statusOptions = [
    { label: 'Semua Status', value: null },
    { label: 'Berhasil', value: 'ok' },
    { label: 'Gagal', value: 'fail' },
];

/** Payload filter aktif dikirim ke API list/summary/export. */
function buildFilterPayload() {
    return {
        keyword: appliedKeyword.value,
        module_id: filterModuleId.value ?? '',
        action_id: filterActionId.value ?? '',
        user_id: filterUserId.value ?? '',
        activity_type: filterActivityType.value ?? '',
        status: filterStatus.value ?? '',
        tgl_from: formatDateParam(filterTglFrom.value),
        tgl_to: formatDateParam(filterTglTo.value),
    };
}

/** Jumlah filter non-tanggal yang aktif (untuk label tombol Filter). */
const activeFilterCount = computed(() => {
    let n = 0;
    if (filterModuleId.value) n += 1;
    if (filterActivityType.value) n += 1;
    if (filterUserId.value) n += 1;
    if (filterActionId.value) n += 1;
    if (filterStatus.value) n += 1;
    return n;
});

/** Ada pencarian atau filter yang membatasi hasil. */
const hasSearchOrFilter = computed(
    () => !!appliedKeyword.value || activeFilterCount.value > 0,
);

/** Judul state kosong tabel. */
const emptyTitle = computed(() =>
    hasSearchOrFilter.value ? 'Tidak ada log yang cocok' : 'Belum ada log aktivitas',
);

/** Deskripsi state kosong. */
const emptyDescription = computed(() => {
    if (appliedKeyword.value && activeFilterCount.value > 0) {
        return 'Tidak ditemukan log untuk kata kunci dan filter yang dipilih. Coba ubah pencarian atau reset filter.';
    }
    if (appliedKeyword.value) {
        return `Tidak ada hasil untuk “${appliedKeyword.value}”. Coba kata kunci lain atau hapus pencarian.`;
    }
    if (activeFilterCount.value > 0) {
        return 'Filter yang aktif tidak menemukan log. Ubah kriteria di panel Filter, atau reset untuk menampilkan semua data.';
    }
    return 'Belum ada aktivitas pengguna yang tercatat pada rentang tanggal ini.';
});

/** Format payload log menjadi JSON pretty-print untuk CodeMirror. */
function formatPayloadJson(raw) {
    if (raw == null || raw === '') return '';
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return JSON.stringify(parsed, null, 2);
    } catch {
        return String(raw);
    }
}

/** Teks JSON payload di dialog detail (pretty-print bila valid). */
const detailPayloadJson = computed(() => formatPayloadJson(detailRow.value?.data_raw));

/** Bangun objek trend persentase untuk hint KPI. */
function buildTrend(pct) {
    if (pct == null) return null;
    const positive = pct >= 0;
    return {
        positive,
        text: `${Math.abs(pct)}% dari kemarin`,
    };
}

/** Kartu KPI dari respons summary API. */
const kpiCards = computed(() => {
    const s = summary.value ?? {};
    return [
        {
            key: 'total',
            tone: 'primary',
            label: 'Total Aktivitas',
            value: formatNumber(s.total_aktivitas ?? 0),
            icon: 'pi-chart-line',
            hint: 'Semua aktivitas tercatat',
        },
        {
            key: 'users',
            tone: 'success',
            label: 'User Aktif Hari Ini',
            value: formatNumber(s.user_aktif_hari_ini ?? 0),
            icon: 'pi-users',
            trend: buildTrend(s.user_aktif_pct),
        },
        {
            key: 'today',
            tone: 'warn',
            label: 'Aktivitas Hari Ini',
            value: formatNumber(s.aktivitas_hari_ini ?? 0),
            icon: 'pi-calendar',
            trend: buildTrend(s.aktivitas_hari_ini_pct),
        },
        {
            key: 'risky',
            tone: 'danger',
            label: 'Aktivitas Berisiko',
            value: formatNumber(s.aktivitas_berisiko ?? 0),
            icon: 'pi-exclamation-triangle',
            hint: 'Perlu perhatian',
            hintAlert: true,
        },
        {
            key: 'avg',
            tone: 'info',
            label: 'Rata-rata Harian',
            value: formatNumber(s.rata_rata_harian ?? 0),
            icon: 'pi-clock',
            hint: 'Aktivitas per hari',
        },
    ];
});

/** Normalisasi payload summary (objek KPI, bukan array). */
function unwrapSummary(data) {
    if (data == null) return null;
    if (typeof data === 'object' && !Array.isArray(data) && data.result != null && typeof data.result === 'object' && !Array.isArray(data.result)) {
        // Legacy: { result: { total_aktivitas: … } }
        if (data.total_aktivitas == null && data.result.total_aktivitas != null) {
            return data.result;
        }
    }
    return data;
}

/** Muat ringkasan KPI. */
async function loadSummary() {
    if (!can('data_summary')) return;
    summaryLoading.value = true;
    try {
        const res = await module(MODULE_ID, 'data', 'summary', buildFilterPayload());
        summary.value = unwrapSummary(res.result ?? res);
    } catch (e) {
        if (!pageError.value) pageError.value = formatUserFacingError(e);
    } finally {
        summaryLoading.value = false;
    }
}

/** Muat daftar log paginasi. */
async function loadList() {
    if (!can('data_list')) return;
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'data', 'list', {
            ...buildFilterPayload(),
            page: page.value,
            limit: limit.value,
        });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? res.result?.total ?? 0);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loading.value = false;
    }
}

/** Muat ulang summary + list. */
function refreshAll() {
    loadSummary();
    loadList();
}

/** Muat opsi aksi (tergantung modul terpilih). */
async function loadActionOptions(moduleId = null) {
    try {
        const res = await module(MODULE_ID, 'picklist', 'actions', {
            module_id: moduleId ?? '',
        });
        const actRows = unwrapList(res.result);
        actionOptions.value = [
            { label: 'Semua Aksi', value: null },
            ...actRows.map((a) => ({ label: a.label, value: a.action_id })),
        ];
    } catch {
        actionOptions.value = [{ label: 'Semua Aksi', value: null }];
    }
}

/** Muat opsi filter modul/aksi/user. */
async function loadPicklists() {
    try {
        const [mods, users] = await Promise.all([
            module(MODULE_ID, 'picklist', 'modules', {}),
            module(MODULE_ID, 'picklist', 'users', {}),
        ]);
        const modRows = unwrapList(mods.result);
        const userRows = unwrapList(users.result);
        moduleOptions.value = [
            { label: 'Semua Modul', value: null },
            ...modRows.map((m) => ({ label: m.label, value: m.module_id })),
        ];
        userOptions.value = [
            { label: 'Semua User', value: null },
            ...userRows.map((u) => ({ label: u.label, value: u.user_id })),
        ];
        await loadActionOptions(null);
    } catch {
        // picklist opsional — filter tetap bisa keyword
    }
}

/** Terapkan keyword & muat ulang data. */
function onApplySearch() {
    appliedKeyword.value = keyword.value.trim();
    page.value = 1;
    first.value = 0;
    refreshAll();
}

/** Hapus keyword pencarian. */
function clearKeyword() {
    keyword.value = '';
    appliedKeyword.value = '';
    page.value = 1;
    first.value = 0;
    refreshAll();
}

/** Buka drawer filter (salin draft dari filter aktif). */
async function openFilterDrawer() {
    draftModuleId.value = filterModuleId.value;
    draftActivityType.value = filterActivityType.value;
    draftUserId.value = filterUserId.value;
    draftActionId.value = filterActionId.value;
    draftStatus.value = filterStatus.value;
    draftTglFrom.value = filterTglFrom.value;
    draftTglTo.value = filterTglTo.value;
    await loadActionOptions(filterModuleId.value ?? null);
    filterDrawerVisible.value = true;
}

/** Saat user ganti modul di drawer: reset aksi & muat ulang picklist. */
async function onDraftModuleChange(moduleId) {
    draftModuleId.value = moduleId ?? null;
    draftActionId.value = null;
    await loadActionOptions(moduleId ?? null);
}

/** Terapkan draft filter ke filter aktif. */
function applyDraftFilters() {
    filterModuleId.value = draftModuleId.value;
    filterActivityType.value = draftActivityType.value;
    filterUserId.value = draftUserId.value;
    filterActionId.value = draftActionId.value;
    filterStatus.value = draftStatus.value;
    filterTglFrom.value = draftTglFrom.value;
    filterTglTo.value = draftTglTo.value;
    filterDrawerVisible.value = false;
    page.value = 1;
    first.value = 0;
    refreshAll();
}

/** Reset semua filter ke default. */
async function resetFilters() {
    keyword.value = '';
    appliedKeyword.value = '';
    filterModuleId.value = null;
    filterActivityType.value = null;
    filterUserId.value = null;
    filterActionId.value = null;
    filterStatus.value = null;
    filterTglFrom.value = startOfMonth();
    filterTglTo.value = endOfMonth();
    draftModuleId.value = null;
    draftActivityType.value = null;
    draftUserId.value = null;
    draftActionId.value = null;
    draftStatus.value = null;
    draftTglFrom.value = startOfMonth();
    draftTglTo.value = endOfMonth();
    filterDrawerVisible.value = false;
    page.value = 1;
    first.value = 0;
    await loadActionOptions(null);
    refreshAll();
}

/** Paginator server-side. */
function onPage(event) {
    page.value = event.page + 1;
    limit.value = event.rows;
    first.value = event.first;
    loadList();
}

/** Buka menu aksi baris. */
function openRowMenu(event, row) {
    rowMenuItems.value = [
        {
            label: 'Lihat Detail',
            icon: 'pi pi-eye',
            command: () => openDetail(row),
        },
    ];
    rowMenuRef.value?.toggle(event);
}

/** Buka dialog detail (fetch lengkap bila perlu). */
async function openDetail(row) {
    showDetail.value = true;
    detailRow.value = row;
    if (!can('data_detail')) return;
    try {
        const res = await module(MODULE_ID, 'data', 'detail', { id: row.id });
        const payload = res.result?.result ?? res.result ?? res;
        if (payload && typeof payload === 'object') {
            detailRow.value = payload;
        }
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Remount dialog setelah tutup agar state maximize kembali ke ukuran awal. */
function onDetailDialogHide() {
    detailDialogKey.value += 1;
    detailRow.value = null;
}

/** Unduh CSV dari hasil export API. */
async function onExport() {
    if (!can('data_export')) return;
    exportLoading.value = true;
    try {
        const res = await module(MODULE_ID, 'data', 'export', buildFilterPayload());
        const payload = res.result ?? res;
        const exportRows = Array.isArray(payload.rows) ? payload.rows : [];
        if (exportRows.length === 0) {
            toast.info('Tidak ada data untuk diekspor.');
            return;
        }
        const header = ['Waktu', 'User', 'Aktivitas', 'Modul', 'Detail', 'IP', 'Perangkat', 'Status'];
        const lines = [header.join(';')];
        for (const r of exportRows) {
            const cols = [
                r.date ?? '',
                r.nama ?? r.username ?? '',
                r.activity_label ?? '',
                r.module_name ?? '',
                (r.detail ?? '').replace(/;/g, ','),
                r.remote_addr ?? '',
                r.device_label ?? '',
                r.status_label ?? '',
            ];
            lines.push(cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'));
        }
        const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `log-aktivitas-user-${formatDateParam(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Berhasil mengekspor ${exportRows.length} baris.`);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        exportLoading.value = false;
    }
}

/** Inisial avatar dari nama user. */
function userInitials(nama) {
    const parts = String(nama ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Kelas dot warna aktivitas. */
function activityDotClass(type) {
    const map = {
        login_ok: 'lua-activity-dot--login-ok',
        login_fail: 'lua-activity-dot--login-fail',
        create: 'lua-activity-dot--create',
        update: 'lua-activity-dot--update',
        delete: 'lua-activity-dot--delete',
        approval: 'lua-activity-dot--approval',
    };
    return map[type] ?? 'lua-activity-dot--other';
}

/** Ikon browser (Tabler brand) untuk kolom perangkat. */
function browserIconClass(browser) {
    const b = String(browser ?? '').toLowerCase();
    if (b.includes('chrome')) return 'ti ti-brand-chrome';
    if (b.includes('edge')) return 'ti ti-brand-edge';
    if (b.includes('firefox')) return 'ti ti-brand-firefox';
    if (b.includes('safari')) return 'ti ti-brand-safari';
    return 'pi pi-desktop';
}

/** Label baris pertama kolom perangkat (browser + versi). */
function deviceBrowserLine(data) {
    const browser = String(data.device_browser ?? '—');
    const ver = String(data.device_browser_version ?? '').trim();
    if (browser === '—' || browser === 'Lainnya') return browser;
    return ver !== '' ? `${browser} ${ver}` : browser;
}

/** Apakah status log dianggap gagal. */
function isFailStatus(data) {
    const raw = String(data?.status ?? data?.status_label ?? '').trim().toLowerCase();
    return raw === 'fail' || raw === 'gagal' || raw === 'error';
}

onMounted(async () => {
    await loadPicklists();
    refreshAll();
});
</script>

<template>
    <FwModuleAccessGate :module-id="MODULE_ID" :actions="['data_list', 'data_summary']">
        <div class="module-log-user-activity">
            <AppPageAlert v-if="pageError" class="mb-2 shrink-0">{{ pageError }}</AppPageAlert>

            <div class="lua-shell">
                <header class="lua-shell-header">
                    <div class="lua-shell-header-text">
                        <h1 class="lua-page-title">
                            <i class="pi pi-history" aria-hidden="true" />
                            <span>Log Aktivitas User</span>
                        </h1>
                        <p class="lua-page-subtitle">Pantau aktivitas pengguna, login, dan aksi modul</p>
                    </div>
                    <div class="lua-shell-header-actions flex flex-wrap align-items-center gap-2">
                        <Button
                            v-if="can('data_export')"
                            label="Export"
                            icon="pi pi-download"
                            size="small"
                            severity="secondary"
                            outlined
                            :loading="exportLoading"
                            @click="onExport"
                        />
                    </div>
                </header>

                <div class="lua-shell-body">
                    <div class="lua-kpi-grid">
                        <div
                            v-for="kpi in kpiCards"
                            :key="kpi.key"
                            class="lua-kpi-card"
                        >
                            <span
                                class="lua-kpi-icon"
                                :class="`lua-kpi-icon--${kpi.tone}`"
                                aria-hidden="true"
                            >
                                <i :class="['pi', kpi.icon]" />
                            </span>
                            <div class="min-w-0">
                                <p class="lua-kpi-label">{{ kpi.label }}</p>
                                <Skeleton
                                    v-if="summaryLoading && !summary"
                                    height="1.1rem"
                                    width="3.5rem"
                                    border-radius="0.25rem"
                                    class="mt-1"
                                />
                                <p v-else class="lua-kpi-value">{{ kpi.value }}</p>
                                <span
                                    v-if="kpi.trend"
                                    class="lua-kpi-meta"
                                    :class="kpi.trend.positive ? 'lua-kpi-meta--up' : 'lua-kpi-meta--down'"
                                >
                                    <i
                                        :class="['pi', kpi.trend.positive ? 'pi-arrow-up' : 'pi-arrow-down']"
                                        aria-hidden="true"
                                    />
                                    {{ kpi.trend.text }}
                                </span>
                                <span
                                    v-else-if="kpi.hint"
                                    class="lua-kpi-meta"
                                    :class="{ 'lua-kpi-meta--alert': kpi.hintAlert }"
                                >{{ kpi.hint }}</span>
                            </div>
                        </div>
                    </div>

                    <div class="lua-card lua-table-panel">
                        <div class="lua-toolbar px-3 py-2">
                            <div class="flex flex-wrap align-items-center justify-content-between gap-2 w-full">
                                <div class="flex flex-wrap align-items-center gap-2 flex-1 min-w-0">
                                    <IconField icon-position="left" class="w-full max-w-24rem">
                                        <InputIcon><i class="pi pi-search" /></InputIcon>
                                        <InputText
                                            id="lua-keyword"
                                            v-model="keyword"
                                            size="small"
                                            fluid
                                            placeholder="Cari nama user, aktivitas, modul, atau IP…"
                                            @keyup.enter="onApplySearch"
                                        />
                                    </IconField>
                                    <Button
                                        v-if="keyword"
                                        icon="pi pi-times"
                                        size="small"
                                        severity="secondary"
                                        text
                                        rounded
                                        aria-label="Hapus kata kunci"
                                        @click="clearKeyword"
                                    />
                                    <Button
                                        type="button"
                                        icon="pi pi-filter"
                                        :label="activeFilterCount > 0 ? `Filter (${activeFilterCount})` : 'Filter'"
                                        size="small"
                                        :severity="activeFilterCount > 0 ? 'primary' : 'secondary'"
                                        :outlined="activeFilterCount === 0"
                                        aria-label="Buka filter log"
                                        @click="openFilterDrawer"
                                    />
                                    <Button
                                        icon="pi pi-refresh"
                                        size="small"
                                        severity="secondary"
                                        outlined
                                        rounded
                                        aria-label="Muat ulang"
                                        :loading="loading || summaryLoading"
                                        @click="refreshAll"
                                    />
                                </div>
                            </div>
                        </div>

                        <div :class="tableWrapperClass" :style="tableWrapperStyle">
                            <DataTable
                                :value="rows"
                                :loading="loading"
                                data-key="id"
                                lazy
                                scrollable
                                scroll-height="flex"
                                class="p-datatable-sm lua-datatable"
                                :striped-rows="tableStyle.striped !== false"
                                :row-hover="tableStyle.rowHover !== false"
                                :show-gridlines="!!tableStyle.verticalBorder"
                                @row-dblclick="(e) => openDetail(e.data)"
                            >
                                <Column
                                    header="No."
                                    header-class="lua-col-no"
                                    body-class="lua-col-no"
                                    style="width: 3.5rem"
                                >
                                    <template #body="{ index }">{{ first + index + 1 }}</template>
                                </Column>
                                <Column field="date" header="Waktu" style="min-width: 8.5rem">
                                    <template #body="{ data }">
                                        <div class="flex flex-column gap-0">
                                            <span class="lua-cell lua-cell--strong">{{ formatDate(data.date, 'DM3Y') }}</span>
                                            <span class="lua-cell-sub">{{ formatDate(data.date, 'JAM3') }}</span>
                                        </div>
                                    </template>
                                </Column>
                                <Column header="User" style="min-width: 12rem">
                                    <template #body="{ data }">
                                        <div class="flex align-items-center gap-2 min-w-0">
                                            <Avatar
                                                v-if="data.avatar"
                                                :image="data.avatar"
                                                shape="circle"
                                                size="normal"
                                            />
                                            <Avatar
                                                v-else
                                                :label="userInitials(data.nama)"
                                                shape="circle"
                                                size="normal"
                                                class="lua-avatar-fallback"
                                            />
                                            <div class="flex flex-column min-w-0">
                                                <AppHighlightText
                                                    :text="data.nama || data.username"
                                                    :keyword="appliedKeyword"
                                                    class="lua-cell lua-cell--strong"
                                                />
                                                <span
                                                    v-if="data.role_label"
                                                    class="lua-cell-sub text-overflow-ellipsis overflow-hidden white-space-nowrap"
                                                >{{ data.role_label }}</span>
                                            </div>
                                        </div>
                                    </template>
                                </Column>
                                <Column header="Aktivitas" style="min-width: 9rem">
                                    <template #body="{ data }">
                                        <span class="inline-flex align-items-center gap-2">
                                            <span
                                                class="lua-activity-dot"
                                                :class="activityDotClass(data.activity_type)"
                                                aria-hidden="true"
                                            />
                                            <AppHighlightText
                                                :text="data.activity_label"
                                                :keyword="appliedKeyword"
                                                class="lua-cell"
                                            />
                                        </span>
                                    </template>
                                </Column>
                                <Column header="Modul" style="min-width: 9rem">
                                    <template #body="{ data }">
                                        <span class="inline-flex align-items-center gap-2 min-w-0">
                                            <span class="lua-module-icon-wrap shrink-0" aria-hidden="true">
                                                <AppMenuIcon
                                                    v-if="data.module_icon"
                                                    :icon="data.module_icon"
                                                />
                                                <i v-else class="pi pi-box" />
                                            </span>
                                            <AppHighlightText
                                                :text="data.module_name"
                                                :keyword="appliedKeyword"
                                                class="lua-cell"
                                            />
                                        </span>
                                    </template>
                                </Column>
                                <Column header="Detail" style="min-width: 12rem">
                                    <template #body="{ data }">
                                        <span
                                            class="lua-cell lua-cell--muted lua-detail-clamp"
                                            :title="data.detail"
                                        >{{ data.detail || '—' }}</span>
                                    </template>
                                </Column>
                                <Column header="IP Address" style="min-width: 8rem">
                                    <template #body="{ data }">
                                        <AppHighlightText
                                            :text="data.remote_addr || '—'"
                                            :keyword="appliedKeyword"
                                            class="lua-cell"
                                        />
                                    </template>
                                </Column>
                                <Column header="Perangkat" style="min-width: 9rem">
                                    <template #body="{ data }">
                                        <div class="flex flex-column gap-0">
                                            <span class="lua-cell inline-flex align-items-center gap-1">
                                                <i :class="browserIconClass(data.device_browser)" aria-hidden="true" />
                                                {{ deviceBrowserLine(data) }}
                                            </span>
                                            <span class="lua-cell-sub">{{ data.device_os || '—' }}</span>
                                        </div>
                                    </template>
                                </Column>
                                <Column header="Status" style="min-width: 7rem">
                                    <template #body="{ data }">
                                        <span
                                            class="lua-status-tag"
                                            :class="isFailStatus(data) ? 'lua-status-tag--fail' : 'lua-status-tag--ok'"
                                        >
                                            {{ data.status_label || (isFailStatus(data) ? 'Gagal' : 'Berhasil') }}
                                        </span>
                                    </template>
                                </Column>
                                <Column header="" style="width: 3rem">
                                    <template #body="{ data }">
                                        <Button
                                            icon="pi pi-ellipsis-v"
                                            text
                                            rounded
                                            size="small"
                                            severity="secondary"
                                            aria-label="Menu aksi"
                                            @click="openRowMenu($event, data)"
                                        />
                                    </template>
                                </Column>
                                <template #empty>
                                    <div class="lua-empty">
                                        <img :src="emptyTableImg" alt="" class="lua-empty-illust" />
                                        <p class="lua-empty-title">{{ emptyTitle }}</p>
                                        <p class="lua-empty-desc">{{ emptyDescription }}</p>
                                    </div>
                                </template>
                            </DataTable>
                        </div>
                    </div>
                </div>

                <footer class="lua-shell-footer">
                    <AppPaginatorBar
                        :first="first"
                        :rows="limit"
                        :total-records="total"
                        record-label="log"
                        @page="onPage"
                    />
                </footer>
            </div>

            <Menu ref="rowMenuRef" :model="rowMenuItems" popup />

            <AppModalDialog
                :key="detailDialogKey"
                v-model:visible="showDetail"
                variant="info"
                icon="pi pi-history"
                title="Detail Log Aktivitas"
                :subtitle="detailRow?.activity_label || 'Informasi lengkap aktivitas pengguna'"
                size="form"
                maximizable
                @hide="onDetailDialogHide"
            >
                <div
                    v-if="detailRow"
                    class="module-log-user-activity fw-dialog-host lua-detail flex flex-column gap-3 w-full min-w-0"
                >
                    <!-- Ringkasan atas -->
                    <div class="lua-detail-hero">
                        <div class="lua-detail-hero__user flex align-items-center gap-3 min-w-0">
                            <Avatar
                                v-if="detailRow.avatar"
                                :image="detailRow.avatar"
                                shape="circle"
                                size="large"
                            />
                            <Avatar
                                v-else
                                :label="userInitials(detailRow.nama)"
                                shape="circle"
                                size="large"
                                class="lua-avatar-fallback"
                            />
                            <div class="min-w-0 flex-1">
                                <div class="lua-detail-hero__name">{{ detailRow.nama || detailRow.username || '—' }}</div>
                                <div class="lua-detail-hero__meta text-color-secondary">
                                    <span v-if="detailRow.username">@{{ detailRow.username }}</span>
                                    <span v-if="detailRow.role_label" class="lua-detail-hero__sep">·</span>
                                    <span v-if="detailRow.role_label">{{ detailRow.role_label }}</span>
                                </div>
                            </div>
                        </div>
                        <div class="lua-detail-hero__tags flex flex-wrap align-items-center gap-2">
                            <span
                                class="lua-activity-chip inline-flex align-items-center gap-2"
                            >
                                <span
                                    class="lua-activity-dot"
                                    :class="activityDotClass(detailRow.activity_type)"
                                    aria-hidden="true"
                                />
                                {{ detailRow.activity_label || '—' }}
                            </span>
                            <span
                                class="lua-status-tag"
                                :class="isFailStatus(detailRow) ? 'lua-status-tag--fail' : 'lua-status-tag--ok'"
                            >
                                {{ detailRow.status_label || (isFailStatus(detailRow) ? 'Gagal' : 'Berhasil') }}
                            </span>
                        </div>
                    </div>

                    <!-- Grid info -->
                    <div class="lua-detail-sections">
                        <section class="lua-detail-section">
                            <h3 class="lua-detail-section__title">
                                <i class="pi pi-clock" aria-hidden="true" />
                                Waktu
                            </h3>
                            <div class="lua-detail-section__body">
                                {{ formatDate(detailRow.date, 'HARI_DMY_JAM') || '—' }}
                            </div>
                        </section>
                        <section class="lua-detail-section">
                            <h3 class="lua-detail-section__title">
                                <i class="pi pi-box" aria-hidden="true" />
                                Modul
                            </h3>
                            <div class="lua-detail-section__body lua-detail-module">
                                <span class="lua-module-icon-wrap shrink-0" aria-hidden="true">
                                    <AppMenuIcon
                                        v-if="detailRow.module_icon"
                                        :icon="detailRow.module_icon"
                                    />
                                    <i v-else class="pi pi-box text-sm" />
                                </span>
                                <span class="min-w-0">
                                    <span class="font-medium">{{ detailRow.module_name || '—' }}</span>
                                    <span class="block text-xs text-color-secondary">{{ detailRow.module_id || '' }}</span>
                                </span>
                            </div>
                        </section>
                        <section class="lua-detail-section">
                            <h3 class="lua-detail-section__title">
                                <i class="pi pi-bolt" aria-hidden="true" />
                                Aksi
                            </h3>
                            <div class="lua-detail-section__body">
                                <code class="lua-detail-code">{{ detailRow.action_id || '—' }}</code>
                                <span
                                    v-if="detailRow.action_desc"
                                    class="block text-sm text-color-secondary mt-1"
                                >{{ detailRow.action_desc }}</span>
                            </div>
                        </section>
                        <section class="lua-detail-section">
                            <h3 class="lua-detail-section__title">
                                <i class="pi pi-globe" aria-hidden="true" />
                                Jaringan &amp; perangkat
                            </h3>
                            <div class="lua-detail-section__body">
                                <div class="lua-detail-kv">
                                    <span class="lua-detail-kv__k">IP</span>
                                    <span class="lua-detail-kv__v">{{ detailRow.remote_addr || '—' }}</span>
                                </div>
                                <div class="lua-detail-kv">
                                    <span class="lua-detail-kv__k">Perangkat</span>
                                    <span class="lua-detail-kv__v inline-flex align-items-center gap-1">
                                        <i :class="browserIconClass(detailRow.device_browser)" aria-hidden="true" />
                                        {{ detailRow.device_label || deviceBrowserLine(detailRow) }}
                                    </span>
                                </div>
                                <div v-if="detailRow.session_id" class="lua-detail-kv">
                                    <span class="lua-detail-kv__k">Sesi</span>
                                    <span class="lua-detail-kv__v lua-detail-mono">{{ detailRow.session_id }}</span>
                                </div>
                            </div>
                        </section>
                    </div>

                    <section class="lua-detail-block">
                        <h3 class="lua-detail-section__title">
                            <i class="pi pi-align-left" aria-hidden="true" />
                            Ringkasan
                        </h3>
                        <p class="lua-detail-block__text m-0">{{ detailRow.detail || '—' }}</p>
                    </section>

                    <section v-if="detailPayloadJson" class="lua-detail-block">
                        <h3 class="lua-detail-section__title">
                            <i class="pi pi-code" aria-hidden="true" />
                            Payload
                        </h3>
                        <div class="lua-detail-payload">
                            <AppJsonCodeMirror
                                :model-value="detailPayloadJson"
                                readonly
                                wrap
                                :dark="theme.mode === 'dark'"
                                placeholder="{}"
                            />
                        </div>
                    </section>
                </div>
                <template #footer>
                    <Button
                        label="Tutup"
                        severity="secondary"
                        outlined
                        size="small"
                        @click="showDetail = false"
                    />
                </template>
            </AppModalDialog>

            <Drawer
                v-model:visible="filterDrawerVisible"
                position="right"
                class="lua-filter-drawer"
                :style="{ width: 'min(var(--fw-filter-panel-width, 22rem), 92vw)' }"
                :pt="{
                    root: { class: 'lua-filter-drawer' },
                    header: { class: 'lua-filter-drawer__header' },
                    content: { class: 'lua-filter-drawer__content' },
                    closeButton: { class: 'lua-filter-drawer__close' },
                }"
            >
                <template #header>
                    <div class="fw-modal__heading">
                        <span class="fw-modal__icon" aria-hidden="true"><i class="pi pi-filter" /></span>
                        <div class="fw-modal__titles min-w-0">
                            <div class="fw-modal__title">Filter Log Aktivitas</div>
                            <div class="fw-modal__subtitle">Saring daftar sesuai kriteria</div>
                        </div>
                    </div>
                </template>
                <div class="lua-filter-form flex flex-column gap-3">
                    <div class="lua-field">
                        <label for="lua-f-module">Modul</label>
                        <Select
                            id="lua-f-module"
                            :model-value="draftModuleId"
                            :options="moduleOptions"
                            option-label="label"
                            option-value="value"
                            placeholder="Semua modul"
                            fluid
                            size="small"
                            show-clear
                            @update:model-value="onDraftModuleChange"
                        />
                    </div>
                    <div class="lua-field">
                        <label for="lua-f-activity">Jenis aktivitas</label>
                        <Select
                            id="lua-f-activity"
                            v-model="draftActivityType"
                            :options="activityTypeOptions"
                            option-label="label"
                            option-value="value"
                            placeholder="Semua aktivitas"
                            fluid
                            size="small"
                            show-clear
                        />
                    </div>
                    <div class="lua-field">
                        <label for="lua-f-user">User</label>
                        <Select
                            id="lua-f-user"
                            v-model="draftUserId"
                            :options="userOptions"
                            option-label="label"
                            option-value="value"
                            placeholder="Semua user"
                            fluid
                            size="small"
                            show-clear
                            filter
                            filter-placeholder="Cari user…"
                        />
                    </div>
                    <div class="lua-field">
                        <label for="lua-f-action">Aksi spesifik</label>
                        <Select
                            id="lua-f-action"
                            v-model="draftActionId"
                            :options="actionOptions"
                            option-label="label"
                            option-value="value"
                            placeholder="Semua aksi"
                            fluid
                            size="small"
                            show-clear
                            filter
                            filter-placeholder="Cari aksi…"
                        />
                    </div>
                    <div class="lua-field">
                        <label for="lua-f-tgl-from">Tanggal dari</label>
                        <DatePicker
                            id="lua-f-tgl-from"
                            v-model="draftTglFrom"
                            date-format="dd/mm/yy"
                            size="small"
                            show-clear
                            fluid
                        />
                    </div>
                    <div class="lua-field">
                        <label for="lua-f-tgl-to">Tanggal s/d</label>
                        <DatePicker
                            id="lua-f-tgl-to"
                            v-model="draftTglTo"
                            date-format="dd/mm/yy"
                            size="small"
                            show-clear
                            fluid
                        />
                    </div>
                    <div class="lua-field">
                        <label for="lua-f-status">Status</label>
                        <Select
                            id="lua-f-status"
                            v-model="draftStatus"
                            :options="statusOptions"
                            option-label="label"
                            option-value="value"
                            placeholder="Semua status"
                            fluid
                            size="small"
                            show-clear
                        />
                    </div>
                    <div class="lua-filter-actions">
                        <Button
                            label="Reset"
                            severity="secondary"
                            outlined
                            icon="pi pi-refresh"
                            size="small"
                            @click="resetFilters"
                        />
                        <Button
                            label="Terapkan"
                            icon="pi pi-check"
                            size="small"
                            @click="applyDraftFilters"
                        />
                    </div>
                </div>
            </Drawer>
        </div>
    </FwModuleAccessGate>
</template>
