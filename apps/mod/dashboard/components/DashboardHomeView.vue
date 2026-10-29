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
const emit = defineEmits(['open-module', 'open-process', 'open-approval']);

// ============================================================
// COMPOSABLES
// ============================================================
/** Sesi login — nama user untuk judul sapaan. */
const auth = useAuthStore();
/** Formatter tanggal untuk sapaan, tenggat, dan waktu antrian. */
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
        paket: { name: 'Paket', icon: 'ti ti-briefcase' },
        'dashboard-procurement': { name: 'Dashboard Pengadaan', icon: 'ti ti-layout-dashboard' },
        inbox: { name: 'Inbox', icon: 'ti ti-inbox' },
        plan: { name: 'RUP', icon: 'ti ti-calendar' },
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
    { key: 'paket', label: 'Paket', icon: 'ti ti-briefcase', variant: 'dh-quick-btn--blue', moduleId: 'paket', name: 'Paket', moduleIcon: 'ti ti-briefcase' },
    {
        key: 'pengadaan',
        label: 'Dashboard Pengadaan',
        icon: 'ti ti-layout-dashboard',
        variant: 'dh-quick-btn--green',
        moduleId: 'dashboard-procurement',
        name: 'Dashboard Pengadaan',
        moduleIcon: 'ti ti-layout-dashboard',
    },
    { key: 'inbox', label: 'Inbox', icon: 'ti ti-inbox', variant: 'dh-quick-btn--orange', moduleId: 'inbox', name: 'Inbox', moduleIcon: 'ti ti-inbox' },
    { key: 'rup', label: 'RUP', icon: 'ti ti-calendar', variant: 'dh-quick-btn--blue', moduleId: 'plan', name: 'RUP', moduleIcon: 'ti ti-calendar' },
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
                aria-label="Sapaan beranda pengadaan"
            >
                <div
                    class="dh-greet-gradient"
                    aria-hidden="true"
                />
                <div
                    class="dh-greet-ripples"
                    aria-hidden="true"
                />
                <img
                    class="dh-greet-building"
                    src="/assets/greeting/building.png"
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                >
                <aside class="dh-greet-date-card">
                    <span class="dh-greet-date-icon" aria-hidden="true"><i class="pi pi-calendar" /></span>
                    <div class="dh-greet-date-text">
                        <span class="dh-greet-aside-label">Hari ini</span>
                        <strong class="dh-greet-aside-value">{{ todayLabel }}</strong>
                    </div>
                </aside>
                <div class="dh-greet-body">
                    <div class="dh-greet-copy">
                        <p class="dh-greet-eyebrow">
                            <span class="dh-greet-eyebrow-mark" aria-hidden="true" />
                            Portal pengadaan
                        </p>
                        <p class="dh-greet-welcome">Selamat datang,</p>
                        <h1 class="dh-greet-name">{{ userNama }}</h1>
                        <p class="dh-greet-desc">{{ unitNama }}</p>
                    </div>
                </div>
            </section>

            <!-- KPI -->
            <div class="dh-kpi-grid">
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--blue"><i
                        class="pi pi-briefcase"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Paket PIC Saya</p>
                        <p class="dh-kpi-value">{{ s.stats.paket_pic }}</p>
                        <p
                            class="dh-kpi-caption"
                            :class="{ 'dh-kpi-caption--warn': s.stats.paket_pic_segera > 0 }"
                        >
                            {{ s.stats.paket_pic_segera }} segera tenggat
                        </p>
                        <p class="dh-kpi-caption">Nilai {{ s.stats.nilai_hps_label }}</p>
                    </div>
                </div>
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--red"><i
                        class="pi pi-exclamation-circle"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Perlu Tindakan</p>
                        <p class="dh-kpi-value">{{ s.stats.perlu_tindakan }}</p>
                        <p class="dh-kpi-caption">tenggat sudah tiba</p>
                    </div>
                </div>
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--orange"><i
                        class="pi pi-inbox"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Pending Approval</p>
                        <p class="dh-kpi-value">{{ s.stats.pending_approval }}</p>
                        <p class="dh-kpi-caption">menunggu keputusan</p>
                    </div>
                </div>
                <div class="dh-kpi-card">
                    <span class="dh-kpi-icon dh-kpi-icon--green"><i
                        class="pi pi-check-circle"
                        aria-hidden="true"
                    /></span>
                    <div class="dh-kpi-text">
                        <p class="dh-kpi-label">Selesai Tahun Ini</p>
                        <p class="dh-kpi-value">{{ s.stats.paket_selesai_tahun }}</p>
                        <p class="dh-kpi-caption">paket selesai</p>
                    </div>
                </div>
            </div>

            <!-- Beban kerja PIC + Perlu Tindakan -->
            <div class="dh-row-main">
                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-chart-bar"
                                aria-hidden="true"
                            /> Beban Kerja PIC
                        </h2>
                    </div>
                    <div>
                        <span class="dh-completion-percent">{{ s.beban_kerja.percent }}%</span>
                        <span class="dh-kpi-caption"> Paket aktif yang belum jatuh tempo.</span>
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

            <!-- Paket prioritas + antrian persetujuan -->
            <div class="dh-row-bottom">
                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-list"
                                aria-hidden="true"
                            /> Paket Prioritas
                        </h2>
                        <button
                            type="button"
                            class="dh-card-link"
                            @click="emit('open-module', 'paket', 'Paket', 'ti ti-briefcase')"
                        >
                            Lihat semua <i
                                class="pi pi-arrow-right"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                    <div
                        v-if="s.paket_prioritas.length > 0"
                        class="dh-table-wrap"
                    >
                        <table class="dh-table">
                            <thead>
                                <tr>
                                    <th>Kode</th>
                                    <th>Nama</th>
                                    <th>Tahap</th>
                                    <th>Tenggat</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="row in s.paket_prioritas"
                                    :key="row.paket_id"
                                >
                                    <td>{{ row.kode }}</td>
                                    <td class="dh-table-primary">{{ row.judul }}</td>
                                    <td>{{ row.tahap }}</td>
                                    <td>{{ formatTanggal(row.tenggat) }}</td>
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
                                            @click="emit('open-process', row)"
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
                        Belum ada paket yang menjadi tanggung jawab Anda.
                    </p>
                </div>

                <div class="dh-card">
                    <div class="dh-card-head">
                        <h2 class="dh-card-title">
                            <i
                                class="pi pi-inbox"
                                aria-hidden="true"
                            /> Antrian Persetujuan
                        </h2>
                    </div>
                    <div
                        v-if="s.antrian_approval.length > 0"
                        class="dh-table-wrap"
                    >
                        <table class="dh-table">
                            <thead>
                                <tr>
                                    <th>Tipe</th>
                                    <th>Judul</th>
                                    <th>Waktu</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="row in s.antrian_approval"
                                    :key="row.id"
                                    class="dh-table-row--link"
                                    tabindex="0"
                                    role="button"
                                    :aria-label="`Buka persetujuan ${row.judul}`"
                                    @click="emit('open-approval', row)"
                                    @keydown.enter.prevent="emit('open-approval', row)"
                                >
                                    <td>{{ row.tipe_label }}</td>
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
                        Tidak ada antrian persetujuan.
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
