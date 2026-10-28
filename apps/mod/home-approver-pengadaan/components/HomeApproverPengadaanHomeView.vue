<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { useUtils } from '@/composables/useUtils';
import Button from 'primevue/button';
import ProgressBar from 'primevue/progressbar';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
    summary: { type: Object, default: null },
    loading: { type: Boolean, default: false },
});
const emit = defineEmits(['open-module', 'open-paket', 'open-request']);

// ============================================================
// COMPOSABLES
// ============================================================
/** Sesi login — nama user untuk judul sapaan. */
const auth = useAuthStore();
/** Formatter tanggal untuk sapaan dan waktu antrian. */
const { formatDate } = useUtils();

// ============================================================
// STATE / COMPUTED
// ============================================================
/** Data ringkasan (alias pendek untuk template). */
const s = computed(() => props.summary);
/** Nama user login untuk judul «Selamat datang». */
const userNama = computed(() => {
    const nama = String(auth.user?.nama ?? '').trim();
    if (nama) return nama;
    return String(auth.user?.username ?? '').trim() || 'Pengguna';
});
/** Tanggal hari ini untuk panel kanan kartu sapaan. */
const todayLabel = computed(() => formatDate(new Date(), 'DMY') || '—');
/** Unit organisasi user (subtitle sapaan). */
const unitNama = computed(() => String(s.value?.profile?.unit_nama ?? '').trim() || '—');

/** Ikon tindakan menurut severity. */
function actionIconClass(sev) {
    if (sev === 'danger') return 'dh-action-icon--danger pi pi-exclamation-circle';
    if (sev === 'warn') return 'dh-action-icon--warn pi pi-clock';
    return 'dh-action-icon--info pi pi-info-circle';
}
/** Severity Tag untuk kartu "Perlu Tindakan". */
function actionTagSeverity(sev) {
    if (sev === 'danger') return 'danger';
    if (sev === 'warn') return 'warn';
    return 'info';
}
/** Kelas titik dot aktivitas menurut severity. */
function activityDotClass(sev) {
    if (sev === 'success') return 'dh-activity-dot--success';
    if (sev === 'warn') return 'dh-activity-dot--warn';
    return '';
}
/** Ikon kelengkapan bagian (lengkap/sebagian). */
function completionIconClass(section) {
    if (section.complete) return 'dh-completion-icon--complete pi pi-check';
    if (section.percent > 0) return 'dh-completion-icon--partial pi pi-hourglass';
    return 'pi pi-circle';
}
/** Tanggal singkat; jam ikut bila diminta. Kosong menjadi strip. */
function formatTanggal(value, withTime = false) {
    if (value == null || value === '') return '—';
    const text = formatDate(value, withTime ? 'DM3Y_JAM' : 'DM3Y');
    if (!text || text === 'invalid date') return '—';
    return text;
}
/** Nama dan ikon tab untuk module_id yang dikenali beranda. */
function navMeta(moduleId, fallbackName) {
    const known = {
        'request-inbox': { name: 'Kotak Masuk Permintaan', icon: 'ti ti-mail' },
        'procurement-paket-view': { name: 'Detail Paket', icon: 'ti ti-eye' },
        'procurement-request-approval': { name: 'Review Paket', icon: 'ti ti-checks' },
        'dashboard-procurement': { name: 'Dashboard Pengadaan', icon: 'ti ti-chart-bar' },
        'request-monitoring': { name: 'Monitoring Permintaan', icon: 'ti ti-eye' },
        'request-view': { name: 'Detail Permintaan', icon: 'ti ti-file-text' },
    };
    return known[moduleId] ?? { name: fallbackName || 'Modul', icon: 'ti ti-layout-grid' };
}
/** Buka modul dari kartu tindakan bila item membawa module_id. */
function openAction(item) {
    if (!item?.module_id) return;
    const meta = navMeta(item.module_id, item.title);
    emit('open-module', item.module_id, meta.name, meta.icon);
}

/** Daftar akses cepat (navigasi tab — bukan panggilan API modul lain). */
const quickLinks = [
    { key: 'request-inbox', label: 'Kotak Masuk PR', icon: 'ti ti-mail', variant: 'dh-quick-btn--blue', moduleId: 'request-inbox', name: 'Kotak Masuk Permintaan', moduleIcon: 'ti ti-mail' },
    { key: 'procurement-paket-view', label: 'Paket Pengadaan', icon: 'ti ti-package', variant: 'dh-quick-btn--green', moduleId: 'procurement-paket-view', name: 'Detail Paket', moduleIcon: 'ti ti-package' },
    { key: 'dashboard-procurement', label: 'Dashboard Pengadaan', icon: 'ti ti-chart-bar', variant: 'dh-quick-btn--orange', moduleId: 'dashboard-procurement', name: 'Dashboard Pengadaan', moduleIcon: 'ti ti-chart-bar' },
    { key: 'request-monitoring', label: 'Monitoring PR', icon: 'ti ti-eye', variant: 'dh-quick-btn--blue', moduleId: 'request-monitoring', name: 'Monitoring Permintaan', moduleIcon: 'ti ti-eye' },
];
</script>

<template>
    <div class="dh-scroll">
        <!-- Loading awal -->
        <div
            v-if="loading && !s"
            class="dh-loading"
        >
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>

        <template v-else-if="s">
            <!-- Kartu sapaan (greeting) -->
            <section
                class="dh-greet"
                aria-label="Sapaan beranda approver pengadaan"
            >
                <div
                    class="dh-greet-atmosphere"
                    aria-hidden="true"
                />
                <div class="dh-greet-body">
                    <div class="dh-greet-copy">
                        <p class="dh-greet-eyebrow">Portal pengadaan</p>
                        <h1 class="dh-greet-title">Selamat datang, {{ userNama }}</h1>
                        <p class="dh-greet-desc">{{ unitNama }}</p>
                    </div>
                    <aside class="dh-greet-aside">
                        <span class="dh-greet-aside-label">Hari ini</span>
                        <strong class="dh-greet-aside-value">{{ todayLabel }}</strong>
                    </aside>
                </div>
            </section>

            <!-- KPI -->
            <div class="dh-kpi-grid">
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--orange"><i
                        class="pi pi-inbox"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Review paket</p>
                        <p class="dh-kpi-value">{{ s.stats.review_paket }}</p>
                        <p class="dh-kpi-caption">draf / pending / disetujui</p>
                    </div>
                </div>
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--blue"><i
                        class="pi pi-file"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">PR masuk</p>
                        <p class="dh-kpi-value">{{ s.stats.pr_masuk }}</p>
                        <p class="dh-kpi-caption">disetujui se-instansi</p>
                    </div>
                </div>
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--green"><i
                        class="pi pi-sync"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Paket berjalan</p>
                        <p class="dh-kpi-value">{{ s.stats.paket_berjalan }}</p>
                        <p class="dh-kpi-caption">diumumkan / berjalan / evaluasi</p>
                    </div>
                </div>
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--red"><i
                        class="pi pi-eye"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Monitoring</p>
                        <p class="dh-kpi-value">{{ s.stats.monitoring }}</p>
                        <p class="dh-kpi-caption">PR pending / dikirim</p>
                    </div>
                </div>
            </div>

            <!-- Beban kerja + Perlu Tindakan -->
            <div class="dh-row-main">
                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-chart-bar"
                                aria-hidden="true"
                            /> Beban Kerja
                        </h2>
                    </div>
                    <div>
                        <span class="dh-completion-percent">{{ s.beban_kerja.percent }}%</span>
                        <span class="dh-kpi-caption"> PR masuk dan paket yang sudah berjalan.</span>
                        <div class="dh-completion-bar">
                            <ProgressBar
                                :value="s.beban_kerja.percent"
                                :show-value="false"
                            />
                        </div>
                    </div>
                    <div
                        v-if="s.beban_kerja.sections.length > 0"
                        class="dh-completion-grid"
                    >
                        <div
                            v-for="section in s.beban_kerja.sections"
                            :key="section.key"
                            class="dh-completion-tile"
                        >
                            <span :class="['dh-completion-icon', completionIconClass(section)]" />
                            <div class="dh-completion-meta">
                                <p class="dh-completion-title">{{ section.title }}</p>
                                <p class="dh-completion-value">{{ section.count }} · {{ section.percent }}%</p>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-bell"
                                aria-hidden="true"
                            /> Perlu Tindakan
                        </h2>
                    </div>
                    <div
                        v-if="s.perlu_tindakan.length > 0"
                        class="dh-action-list"
                    >
                        <div
                            v-for="item in s.perlu_tindakan"
                            :key="item.key"
                            :class="['dh-action-item', { 'dh-action-item--link': !!item.module_id }]"
                            :role="item.module_id ? 'button' : undefined"
                            :tabindex="item.module_id ? 0 : undefined"
                            @click="openAction(item)"
                            @keydown.enter.prevent="openAction(item)"
                        >
                            <span :class="['dh-action-icon', actionIconClass(item.severity)]" />
                            <div class="dh-action-body">
                                <p class="dh-action-title">{{ item.title }}</p>
                                <p class="dh-action-desc">{{ item.desc }}</p>
                            </div>
                            <Tag
                                class="dh-action-badge"
                                :value="item.badge"
                                :severity="actionTagSeverity(item.severity)"
                            />
                        </div>
                    </div>
                    <p
                        v-else
                        class="dh-empty"
                    >
                        Tidak ada tindakan yang perlu dilakukan saat ini.
                    </p>
                </div>
            </div>

            <!-- Daftar kerja + antrian PR masuk -->
            <div class="dh-row-bottom">
                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-list"
                                aria-hidden="true"
                            /> Daftar Kerja
                        </h2>
                        <button
                            type="button"
                            class="dh-card-link"
                            @click="emit('open-module', 'procurement-request-approval', 'Review Paket', 'ti ti-checks')"
                        >
                            Lihat semua <i
                                class="pi pi-arrow-right"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                    <div
                        v-if="s.daftar_kerja.length > 0"
                        class="dh-table-wrap"
                    >
                        <table class="dh-table">
                            <thead>
                                <tr>
                                    <th>Kode</th>
                                    <th>Judul</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="row in s.daftar_kerja"
                                    :key="row.paket_id"
                                >
                                    <td>{{ row.kode }}</td>
                                    <td class="dh-table-primary">{{ row.judul }}</td>
                                    <td>
                                        <Tag
                                            :value="row.status"
                                            :severity="row.status_severity"
                                        />
                                    </td>
                                    <td>
                                        <Button
                                            label="Buka"
                                            size="small"
                                            outlined
                                            @click="emit('open-paket', row)"
                                        />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <p
                        v-else
                        class="dh-empty"
                    >
                        Belum ada paket yang menunggu review.
                    </p>
                </div>

                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-inbox"
                                aria-hidden="true"
                            /> PR Masuk
                        </h2>
                        <button
                            type="button"
                            class="dh-card-link"
                            @click="emit('open-module', 'request-inbox', 'Kotak Masuk Permintaan', 'ti ti-mail')"
                        >
                            Lihat semua <i
                                class="pi pi-arrow-right"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                    <div
                        v-if="s.antrian.length > 0"
                        class="dh-table-wrap"
                    >
                        <table class="dh-table">
                            <thead>
                                <tr>
                                    <th>Kode</th>
                                    <th>Judul</th>
                                    <th>Waktu</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="row in s.antrian"
                                    :key="row.request_id"
                                    class="dh-table-row--link"
                                    tabindex="0"
                                    role="button"
                                    :aria-label="`Buka permintaan ${row.judul}`"
                                    @click="emit('open-request', row)"
                                    @keydown.enter.prevent="emit('open-request', row)"
                                >
                                    <td>{{ row.kode }}</td>
                                    <td class="dh-table-primary">{{ row.judul }}</td>
                                    <td>{{ formatTanggal(row.created_at, true) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <p
                        v-else
                        class="dh-empty"
                    >
                        Tidak ada Purchase Request disetujui yang menunggu.
                    </p>
                </div>
            </div>

            <!-- Akses cepat + aktivitas terakhir -->
            <div class="dh-row-footer">
                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-bolt"
                                aria-hidden="true"
                            /> Akses Cepat
                        </h2>
                    </div>
                    <div class="dh-quick-grid">
                        <button
                            v-for="link in quickLinks"
                            :key="link.key"
                            type="button"
                            :class="['dh-quick-btn', link.variant]"
                            @click="emit('open-module', link.moduleId, link.name, link.moduleIcon)"
                        >
                            <i
                                :class="link.icon"
                                aria-hidden="true"
                            />
                            <span>{{ link.label }}</span>
                        </button>
                    </div>
                </div>

                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-history"
                                aria-hidden="true"
                            /> Aktivitas Terakhir
                        </h2>
                    </div>
                    <div
                        v-if="s.aktivitas.length > 0"
                        class="dh-activity-list"
                    >
                        <div
                            v-for="(item, idx) in s.aktivitas"
                            :key="idx"
                            class="dh-activity-item"
                        >
                            <span :class="['dh-activity-dot', activityDotClass(item.severity)]" />
                            <div class="dh-activity-body">
                                <p class="dh-activity-title">{{ item.title }}</p>
                                <p
                                    v-if="item.desc"
                                    class="dh-activity-desc"
                                >
                                    {{ item.desc }}
                                </p>
                                <p class="dh-activity-time">{{ item.waktu }}</p>
                            </div>
                        </div>
                    </div>
                    <p
                        v-else
                        class="dh-empty"
                    >
                        Belum ada aktivitas.
                    </p>
                </div>
            </div>
        </template>
    </div>
</template>
