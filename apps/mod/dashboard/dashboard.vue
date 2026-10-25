<script setup>
/**
 * Halaman awal aplikasi — personal welcome, kalender, rekap bisnis, dan informasi publik.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath.js';
import { Chart as ChartJS, registerables } from 'chart.js';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Chart from 'primevue/chart';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import SelectButton from 'primevue/selectbutton';
import Skeleton from 'primevue/skeleton';
import Tag from 'primevue/tag';
import CustomerHeatmap from './components/CustomerHeatmap.vue';
import ContentFeedThumb from './components/ContentFeedThumb.vue';
import { formatIsiHtml } from './dashboardContent.js';
import './dashboard.css';

ChartJS.register(...registerables);

/** ID runtime modul dashboard. */
const MODULE_ID = 'dashboard';

// Dispatcher, RBAC, formatter, navigasi modul, dan sumber data halaman
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatCurrency, formatDate, formatNumber, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
    useFwDashboardSource(MODULE_ID, { defaultSource: 'live', forceInDev: true });

/** Status pemuatan payload dashboard. */
const loading = ref(false);
/** Pesan kegagalan muat halaman. */
const pageError = ref('');
/** Payload final dari action data.list. */
const summary = ref(null);
/** Tanggal yang disorot pada kalender inline. */
const calendarDate = ref(new Date());
/** Waktu saat ini untuk panel welcome. */
const currentTime = ref(new Date());
/** Konten berita/pengumuman yang dibuka. */
const detailItem = ref(null);
/** Jenis konten pada modal detail. */
const detailKind = ref('berita');
/** Status modal detail konten. */
const detailVisible = ref(false);
/** Timer pembaruan jam setiap menit. */
let clockTimer = null;

/** Profil user yang dikembalikan backend. */
const profile = computed(() => summary.value?.profile ?? {});
/** URL avatar yang aman untuk path storage lokal maupun URL penuh. */
const avatarUrl = computed(() => resolveStorageUrlForBrowser(profile.value.avatar));
/** Inisial fallback avatar dari nama tampilan. */
const avatarInitials = computed(() =>
    String(profile.value.display_name || profile.value.username || 'P')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join(''),
);
/** Sapaan mengikuti rentang waktu lokal pengguna. */
const greeting = computed(() => {
    const hour = currentTime.value.getHours();
    if (hour < 11) return 'Selamat pagi';
    if (hour < 15) return 'Selamat siang';
    if (hour < 18) return 'Selamat sore';
    return 'Selamat malam';
});
/** Tanggal saat ini dalam format Indonesia. */
const currentDateLabel = computed(() => formatDate(currentTime.value, 'HARI_DMY'));
/** Jam saat ini dalam format singkat. */
const currentTimeLabel = computed(() => formatDate(currentTime.value, 'JAM'));
/** Tiga berita terbaru sebagai batas eksplisit UI. */
const latestNews = computed(() => (Array.isArray(summary.value?.news) ? summary.value.news.slice(0, 3) : []));
/** Pengumuman yang sudah difilter masa tayangnya oleh backend. */
const activeAnnouncements = computed(() =>
    Array.isArray(summary.value?.announcements) ? summary.value.announcements : [],
);
/** URL gambar detail konten yang siap ditampilkan di browser. */
const detailImageUrl = computed(() =>
    detailItem.value?.gambar_url ? resolveStorageUrlForBrowser(detailItem.value.gambar_url) : '',
);
/** HTML isi artikel yang sudah diformat untuk pratinjau modal. */
const detailBodyHtml = computed(() => (detailItem.value ? formatIsiHtml(detailItem.value.isi) : ''));
/** Subjudul modal detail: tanggal publikasi singkat agar header tetap ringkas. */
const detailSubtitle = computed(() => (detailItem.value ? contentDate(detailItem.value) : ''));
/** Label badge jenis konten pada modal detail. */
const detailKindLabel = computed(() => (detailKind.value === 'pengumuman' ? 'Pengumuman' : 'Berita'));
/** Total order pada donut status. */
const orderStatusTotal = computed(() =>
    (summary.value?.order_status ?? []).reduce((total, row) => total + Number(row.count ?? 0), 0),
);
/** Opsi pemilih live/demo dengan ikon kontekstual. */
const sourceSwitcherOptions = computed(() =>
    sourceOptions.value.map((option) => ({
        ...option,
        icon: option.value === 'dummy' ? 'pi pi-sparkles' : 'pi pi-database',
    })),
);

/** Definisi empat KPI utama halaman awal. */
const kpiCards = computed(() => {
    const kpi = summary.value?.kpi;
    if (!kpi) return [];

    return [
        {
            key: 'customers',
            label: 'Total customer',
            value: formatNumber(kpi.total_customers ?? 0),
            hint: 'Seluruh customer terdaftar',
            icon: 'pi pi-users',
            tone: 'ocean',
        },
        {
            key: 'active',
            label: 'Customer aktif',
            value: formatNumber(kpi.active_customers ?? 0),
            hint: 'Siap dilayani saat ini',
            icon: 'pi pi-user',
            tone: 'mint',
        },
        {
            key: 'orders',
            label: 'Order bulan ini',
            value: formatNumber(kpi.orders_this_month ?? 0),
            hint: summary.value?.period?.label ?? 'Bulan berjalan',
            icon: 'pi pi-shopping-bag',
            tone: 'amber',
        },
        {
            key: 'value',
            label: 'Nilai order',
            value: formatCurrency(kpi.order_value_this_month ?? 0),
            hint: 'Akumulasi bulan berjalan',
            icon: 'pi pi-wallet',
            tone: 'violet',
        },
    ];
});

/** Dataset chart garis customer baru dan order enam bulan. */
const trendChartData = computed(() => ({
    labels: summary.value?.trend?.labels ?? [],
    datasets: [
        {
            label: 'Order',
            data: summary.value?.trend?.orders ?? [],
            borderColor: '#2563eb',
            backgroundColor: 'rgba(37, 99, 235, 0.12)',
            fill: true,
            tension: 0.42,
            borderWidth: 2.25,
            pointRadius: 2,
            pointHoverRadius: 4,
        },
        {
            label: 'Customer baru',
            data: summary.value?.trend?.customers ?? [],
            borderColor: '#0f9f8f',
            backgroundColor: 'rgba(15, 159, 143, 0.08)',
            fill: true,
            tension: 0.42,
            borderWidth: 2,
            pointRadius: 2,
            pointHoverRadius: 4,
        },
    ],
}));

/** Opsi chart tren yang ringkas dan responsif. */
const trendChartOptions = {
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
        legend: {
            position: 'bottom',
            labels: { usePointStyle: true, boxWidth: 6, boxHeight: 6, padding: 18 },
        },
    },
    scales: {
        x: {
            grid: { display: false },
            border: { display: false },
            ticks: { color: '#8290a3' },
        },
        y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: 'rgba(130, 144, 163, 0.14)' },
            ticks: { color: '#8290a3', maxTicksLimit: 5 },
        },
    },
};

/** Dataset donut status order. */
const statusChartData = computed(() => ({
    labels: (summary.value?.order_status ?? []).map((row) => row.label),
    datasets: [
        {
            data: (summary.value?.order_status ?? []).map((row) => row.count),
            backgroundColor: (summary.value?.order_status ?? []).map((row) => row.color),
            borderWidth: 0,
            hoverOffset: 5,
        },
    ],
}));

/** Opsi donut tanpa legenda bawaan karena legenda kustom lebih informatif. */
const statusChartOptions = {
    cutout: '72%',
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
};

/** Muat seluruh data halaman awal melalui dispatcher modul sendiri. */
async function loadDashboard() {
    if (!can('data_list')) {
        pageError.value = 'Anda tidak memiliki izin untuk melihat halaman awal.';
        summary.value = null;
        return;
    }

    loading.value = true;
    pageError.value = '';
    try {
        const response = await module(MODULE_ID, 'data', 'list', apiPayload());
        summary.value = response.result?.result ?? response.result ?? null;
    } catch (error) {
        pageError.value = formatUserFacingError(error);
        summary.value = null;
    } finally {
        loading.value = false;
    }
}

/** Pindahkan pengguna ke modul pengelolaan berita. */
function openNewsModule() {
    modulesStore.openModule('fw-berita');
}

/** Tampilkan detail berita atau pengumuman pada modal. */
function openContentDetail(item, kind) {
    detailItem.value = item;
    detailKind.value = kind;
    detailVisible.value = true;
}

/** Tutup modal detail (konten dibersihkan setelah animasi hide). */
function closeContentDetail() {
    detailVisible.value = false;
}

/** Kosongkan state konten setelah dialog selesai ditutup. */
function onDetailHide() {
    detailItem.value = null;
}

/** Buka modul berita setelah menutup modal detail. */
function openNewsFromDetail() {
    detailVisible.value = false;
    openNewsModule();
}

/** Severity visual status pesanan. */
function orderStatusSeverity(status) {
    const key = String(status ?? '').toUpperCase();
    if (key === 'DELIVERED') return 'success';
    if (key === 'SHIPPED') return 'info';
    if (key === 'PENDING' || key === 'PROCESSING') return 'warn';
    if (key === 'CANCELLED') return 'danger';
    return 'secondary';
}

/** Label status pesanan yang mudah dipahami. */
function orderStatusLabel(status) {
    const row = summary.value?.order_status?.find((item) => item.key === status);
    return row?.label ?? String(status ?? '—');
}

/** Format tanggal/jam konten dengan fallback. */
function contentDate(item) {
    const value = item?.published_at || item?.publish_start;
    return value ? formatDate(value, 'DM3Y') : 'Tanggal belum tersedia';
}

/** Format login terakhir untuk panel identitas. */
function lastLoginLabel(value) {
    return value ? formatDate(value, 'HARI_DMY_JAM') : 'Ini adalah login pertama Anda';
}

/** Pilih sumber data dari switcher development. */
function onSourceChange(value) {
    dataSource.value = value;
}

watch(dataSource, () => {
    void loadDashboard();
});

onMounted(() => {
    void loadDashboard();
    clockTimer = window.setInterval(() => {
        currentTime.value = new Date();
    }, 60_000);
});

onBeforeUnmount(() => {
    if (clockTimer !== null) {
        window.clearInterval(clockTimer);
        clockTimer = null;
    }
});
</script>

<template>
    <div class="module-dashboard">
        <div class="dash-scroll">
            <AppPageAlert v-if="pageError" class="dash-page-alert">
                {{ pageError }}
            </AppPageAlert>

            <!-- Initial loading -->
            <div v-if="loading && !summary" class="dash-loading-grid" aria-label="Memuat dashboard">
                <div class="dash-hero-main">
                    <Skeleton height="6.5rem" border-radius="1.25rem" />
                    <div class="dash-kpi-grid">
                        <Skeleton v-for="index in 4" :key="index" height="4.75rem" border-radius="1rem" />
                    </div>
                </div>
                <Skeleton height="18rem" border-radius="1.25rem" />
            </div>

            <template v-else-if="summary">
                <!-- Welcome + KPI (kiri) dan kalender (kanan) -->
                <section class="dash-hero-grid">
                    <div class="dash-hero-main">
                        <article class="dash-welcome-panel">
                            <div class="dash-welcome-atmosphere" aria-hidden="true" />
                            <div class="dash-hero-actions">
                                <SelectButton
                                    v-if="dummySelectable"
                                    :model-value="dataSource"
                                    :options="sourceSwitcherOptions"
                                    option-label="label"
                                    option-value="value"
                                    :allow-empty="false"
                                    aria-label="Pilih sumber data dashboard"
                                    @update:model-value="onSourceChange"
                                >
                                    <template #option="{ option }">
                                        <span class="dash-source-option">
                                            <i :class="option.icon" aria-hidden="true" />
                                            {{ option.label }}
                                        </span>
                                    </template>
                                </SelectButton>
                                <Tag
                                    v-if="isDummyActive || summary.is_dummy"
                                    value="Mode demo"
                                    severity="info"
                                    icon="pi pi-sparkles"
                                    rounded
                                />
                                <Button
                                    icon="pi pi-refresh"
                                    rounded
                                    text
                                    severity="secondary"
                                    :loading="loading"
                                    aria-label="Muat ulang dashboard"
                                    @click="loadDashboard"
                                />
                            </div>

                            <div class="dash-welcome-content">
                                <div class="dash-profile-row">
                                    <Avatar
                                        :image="avatarUrl || undefined"
                                        :label="avatarUrl ? undefined : avatarInitials"
                                        shape="circle"
                                        class="dash-profile-avatar"
                                    />
                                    <div class="dash-profile-copy">
                                        <p class="dash-eyebrow">{{ greeting }}</p>
                                        <h1>{{ profile.display_name || 'Pengguna' }}</h1>
                                    </div>
                                </div>

                                <div class="dash-welcome-meta">
                                    <div class="dash-now">
                                        <span class="dash-now-time">{{ currentTimeLabel }}</span>
                                        <span class="dash-now-date">{{ currentDateLabel }}</span>
                                    </div>
                                    <div class="dash-last-login">
                                        <i class="pi pi-history" aria-hidden="true" />
                                        <span>
                                            <small>Login terakhir</small>
                                            {{ lastLoginLabel(profile.last_login) }}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </article>

                        <section class="dash-kpi-grid" aria-label="Ringkasan customer dan order">
                            <article v-for="card in kpiCards" :key="card.key" class="dash-kpi-card">
                                <span class="dash-kpi-icon" :class="`is-${card.tone}`" aria-hidden="true">
                                    <i :class="card.icon" />
                                </span>
                                <div>
                                    <p>{{ card.label }}</p>
                                    <strong>{{ card.value }}</strong>
                                    <small>{{ card.hint }}</small>
                                </div>
                            </article>
                        </section>
                    </div>

                    <aside class="dash-calendar-panel">
                        <div class="dash-section-heading">
                            <div>
                                <p class="dash-eyebrow">Kalender</p>
                                <h2>{{ summary.period?.label }}</h2>
                            </div>
                            <span class="dash-calendar-today">{{ currentDateLabel }}</span>
                        </div>
                        <DatePicker v-model="calendarDate" inline class="dash-calendar" />
                    </aside>
                </section>

                <!-- Analytics -->
                <section class="dash-analytics-grid">
                    <article class="dash-surface dash-trend-panel">
                        <div class="dash-section-heading">
                            <div>
                                <p class="dash-eyebrow">Enam bulan terakhir</p>
                                <h2>Tren customer & order</h2>
                            </div>
                            <span class="dash-live-pill"><i aria-hidden="true" />Data terkini</span>
                        </div>
                        <div class="dash-trend-chart">
                            <Chart type="line" :data="trendChartData" :options="trendChartOptions" />
                        </div>
                    </article>

                    <article class="dash-surface dash-status-panel">
                        <div class="dash-section-heading">
                            <div>
                                <p class="dash-eyebrow">Komposisi</p>
                                <h2>Status order</h2>
                            </div>
                        </div>
                        <div class="dash-status-content">
                            <div class="dash-status-chart">
                                <Chart type="doughnut" :data="statusChartData" :options="statusChartOptions" />
                                <div class="dash-donut-center">
                                    <strong>{{ formatNumber(orderStatusTotal) }}</strong>
                                    <span>Total</span>
                                </div>
                            </div>
                            <div class="dash-status-legend">
                                <div v-for="row in summary.order_status" :key="row.key" class="dash-status-row">
                                    <span><i :style="{ background: row.color }" />{{ row.label }}</span>
                                    <strong>{{ formatNumber(row.count) }} <small>{{ row.pct }}%</small></strong>
                                </div>
                            </div>
                        </div>
                    </article>
                </section>

                <!-- Indonesia heatmap -->
                <section class="dash-surface dash-map-panel">
                    <div class="dash-section-heading">
                        <div>
                            <p class="dash-eyebrow">Persebaran nasional</p>
                            <h2>Heatmap customer Indonesia</h2>
                            <span>{{ formatNumber(summary.heatmap?.located_customers ?? 0) }} customer memiliki koordinat</span>
                        </div>
                        <span class="dash-map-legend">
                            <i aria-hidden="true" />
                            Rendah
                            <i aria-hidden="true" />
                            Tinggi
                        </span>
                    </div>
                    <CustomerHeatmap
                        v-if="summary.heatmap?.available"
                        :points="summary.heatmap.points"
                    />
                    <div v-else class="dash-empty-state">
                        <i class="pi pi-map" aria-hidden="true" />
                        <strong>Data peta belum tersedia</strong>
                        <span>{{ summary.heatmap?.message }}</span>
                    </div>
                </section>

                <!-- Orders + public content -->
                <section class="dash-bottom-grid">
                    <article class="dash-surface dash-orders-panel">
                        <div class="dash-section-heading">
                            <div>
                                <p class="dash-eyebrow">Aktivitas terbaru</p>
                                <h2>Order terakhir</h2>
                            </div>
                        </div>
                        <DataTable
                            :value="summary.recent_orders"
                            data-key="order_number"
                            size="small"
                            striped-rows
                            class="dash-orders-table"
                        >
                            <Column field="order_number" header="Nomor order" />
                            <Column field="customer_name" header="Customer" />
                            <Column field="order_date" header="Tanggal">
                                <template #body="{ data }">{{ formatDate(data.order_date, 'DM3Y') }}</template>
                            </Column>
                            <Column field="total_amount" header="Nilai">
                                <template #body="{ data }">
                                    <span class="dash-order-amount">{{ formatCurrency(data.total_amount) }}</span>
                                </template>
                            </Column>
                            <Column field="status" header="Status">
                                <template #body="{ data }">
                                    <Tag
                                        :value="orderStatusLabel(data.status)"
                                        :severity="orderStatusSeverity(data.status)"
                                        rounded
                                    />
                                </template>
                            </Column>
                            <template #empty>
                                <div class="dash-table-empty">Belum ada order untuk ditampilkan.</div>
                            </template>
                        </DataTable>
                    </article>

                    <article class="dash-surface dash-news-panel">
                        <div class="dash-section-heading">
                            <div>
                                <p class="dash-eyebrow">Wawasan terbaru</p>
                                <h2>Berita</h2>
                            </div>
                            <button type="button" class="dash-text-action" @click="openNewsModule">Lihat semua</button>
                        </div>
                        <div v-if="latestNews.length" class="dash-news-list">
                            <button
                                v-for="news in latestNews"
                                :key="news.id"
                                type="button"
                                class="dash-news-item"
                                @click="openContentDetail(news, 'berita')"
                            >
                                <ContentFeedThumb :item="news" kind="berita" />
                                <span class="dash-news-copy">
                                    <strong>{{ news.judul }}</strong>
                                    <small>{{ contentDate(news) }}</small>
                                    <span>{{ news.ringkasan || 'Baca informasi selengkapnya.' }}</span>
                                </span>
                                <i class="pi pi-arrow-up-right" aria-hidden="true" />
                            </button>
                        </div>
                        <div v-else class="dash-empty-state is-compact">Belum ada berita terbaru.</div>
                    </article>

                    <article class="dash-surface dash-announcement-panel">
                        <div class="dash-section-heading">
                            <div>
                                <p class="dash-eyebrow">Perlu diketahui</p>
                                <h2>Pengumuman aktif</h2>
                            </div>
                            <span class="dash-count-badge">{{ activeAnnouncements.length }}</span>
                        </div>
                        <div v-if="activeAnnouncements.length" class="dash-announcement-list">
                            <button
                                v-for="announcement in activeAnnouncements"
                                :key="announcement.id"
                                type="button"
                                class="dash-announcement-item"
                                @click="openContentDetail(announcement, 'pengumuman')"
                            >
                                <ContentFeedThumb :item="announcement" kind="pengumuman" />
                                <span class="dash-announcement-copy">
                                    <strong>{{ announcement.judul }}</strong>
                                    <small>
                                        Berlaku sampai
                                        {{ announcement.publish_end ? formatDate(announcement.publish_end, 'DM3Y') : 'seterusnya' }}
                                    </small>
                                </span>
                            </button>
                        </div>
                        <div v-else class="dash-empty-state is-compact">Tidak ada pengumuman aktif.</div>
                    </article>
                </section>
            </template>

            <div v-else-if="!pageError" class="dash-empty-state dash-page-empty">
                Data dashboard belum tersedia.
            </div>
        </div>

        <AppModalDialog
            v-model:visible="detailVisible"
            dialog-class="dash-content-modal"
            :variant="detailKind === 'pengumuman' ? 'info' : 'primary'"
            :icon="detailKind === 'pengumuman' ? 'pi pi-megaphone' : 'pi pi-book'"
            :title="detailItem?.judul || 'Detail informasi'"
            :subtitle="detailSubtitle"
            width="min(42rem, 96vw)"
            maximizable
            @hide="onDetailHide"
        >
            <article v-if="detailItem" class="dash-detail-shell">
                <div class="dash-detail-meta">
                    <Tag :value="detailKindLabel" rounded />
                    <time :datetime="String(detailItem.published_at || detailItem.publish_start || '')">
                        {{ contentDate(detailItem) }}
                    </time>
                    <span
                        v-if="detailKind === 'pengumuman' && detailItem.publish_end"
                        class="dash-detail-period"
                    >
                        Berlaku sampai {{ formatDate(detailItem.publish_end, 'DM3Y') }}
                    </span>
                </div>

                <figure v-if="detailImageUrl" class="dash-detail-figure">
                    <img
                        :src="detailImageUrl"
                        :alt="detailItem.judul || 'Gambar artikel'"
                        class="dash-detail-image"
                    >
                </figure>

                <p v-if="detailItem.ringkasan" class="dash-detail-lead">
                    {{ detailItem.ringkasan }}
                </p>

                <div
                    v-if="detailBodyHtml"
                    class="dash-detail-body"
                    v-html="detailBodyHtml"
                />
                <p v-else-if="!detailItem.ringkasan" class="dash-detail-empty">
                    Belum ada isi artikel.
                </p>
            </article>

            <template #footer>
                <Button label="Tutup" severity="secondary" outlined @click="closeContentDetail" />
                <Button
                    label="Buka modul Berita"
                    icon="pi pi-external-link"
                    @click="openNewsFromDetail"
                />
            </template>
        </AppModalDialog>
    </div>
</template>
