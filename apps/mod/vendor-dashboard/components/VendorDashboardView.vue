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
const emit = defineEmits(['complete-profile', 'open-module', 'open-process-vendor']);

// ============================================================
// COMPOSABLES
// ============================================================
/** Sesi login — nama user untuk judul sapaan. */
const auth = useAuthStore();
/** Formatter tanggal untuk kartu sapaan. */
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
/** Nama penyedia terikat akun login (subtitle sapaan). */
const vendorNama = computed(() => String(s.value?.vendor?.nama ?? '').trim() || '—');
/** Severity Tag PrimeVue dari status kelengkapan vendor. */
const vendorStatusSeverity = computed(() => s.value?.vendor?.status_severity ?? 'info');
/** Ikon tindakan menurut severity. */
function actionIconClass(sev) {
    if (sev === 'danger') return 'dv-action-icon--danger pi pi-exclamation-circle';
    if (sev === 'warn') return 'dv-action-icon--warn pi pi-clock';
    return 'dv-action-icon--info pi pi-info-circle';
}
/** Severity Tag untuk kartu "Perlu Tindakan". */
function actionTagSeverity(sev) {
    if (sev === 'danger') return 'danger';
    if (sev === 'warn') return 'warn';
    return 'info';
}
/** Kelas titik dot aktivitas menurut severity. */
function activityDotClass(sev) {
    if (sev === 'success') return 'dv-activity-dot--success';
    if (sev === 'warn') return 'dv-activity-dot--warn';
    return '';
}
/** Ikon kelengkapan bagian (lengkap/sebagian). */
function completionIconClass(section) {
    if (section.complete) return 'dv-completion-icon--complete pi pi-check';
    if (section.percent > 0) return 'dv-completion-icon--partial pi pi-hourglass';
    return 'pi pi-circle';
}

/** Daftar akses cepat (navigasi ke modul terkait — bukan panggilan API modul lain). */
const quickLinks = [
    { key: 'profil', label: 'Perbarui Profil', icon: 'pi pi-user', variant: 'dv-quick-btn--blue', moduleId: 'vendor-profile', name: 'Profil', moduleIcon: 'ti ti-id' },
    { key: 'tender', label: 'Lihat Paket', icon: 'pi pi-file', variant: 'dv-quick-btn--green', moduleId: 'paket-pekerjaan', name: 'Paket Pekerjaan', moduleIcon: 'ti ti-briefcase' },
    {
        key: 'ikuti',
        label: 'Ikuti Tahapan',
        icon: 'pi pi-sitemap',
        variant: 'dv-quick-btn--green',
        moduleId: 'paket-saya',
        name: 'Paket Saya',
        moduleIcon: 'ti ti-briefcase',
    },
    { key: 'dokumen', label: 'Unggah Dokumen', icon: 'pi pi-upload', variant: 'dv-quick-btn--orange', moduleId: 'vendor-profile', name: 'Profil', moduleIcon: 'ti ti-id' },
    { key: 'kontrak', label: 'Riwayat Kontrak', icon: 'pi pi-briefcase', variant: 'dv-quick-btn--blue', moduleId: 'contract-closure', name: 'Penutupan Kontrak', moduleIcon: 'ti ti-file-text' },
];
</script>

<template>
    <div class="dv-scroll">
        <!-- Loading awal -->
        <div
            v-if="loading && !s"
            class="dv-loading"
        >
            <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
        </div>

        <template v-else-if="s">
            <!-- Kartu sapaan (greeting) -->
            <section
                class="dv-greet"
                aria-label="Sapaan beranda penyedia"
            >
                <div
                    class="dv-greet-atmosphere"
                    aria-hidden="true"
                />
                <div class="dv-greet-body">
                    <div class="dv-greet-copy">
                        <p class="dv-greet-eyebrow">Portal penyedia</p>
                        <h1 class="dv-greet-title">Selamat datang, {{ userNama }}</h1>
                        <p class="dv-greet-desc">{{ vendorNama }}</p>
                        <div class="dv-greet-meta">
                            <Tag
                                :value="s.vendor.status_label"
                                :severity="vendorStatusSeverity"
                                icon="pi pi-info-circle"
                            />
                        </div>
                    </div>
                    <aside class="dv-greet-aside">
                        <span class="dv-greet-aside-label">Hari ini</span>
                        <strong class="dv-greet-aside-value">{{ todayLabel }}</strong>
                    </aside>
                </div>
            </section>

            <!-- KPI -->
            <div class="dv-kpi-grid">
                <div class="dv-kpi-card">
                    <span class="dv-kpi-icon dv-kpi-icon--blue"><i
                        class="pi pi-envelope"
                        aria-hidden="true"
                    /></span>
                    <div class="dv-kpi-text">
                        <p class="dv-kpi-label">Undangan Tender</p>
                        <p class="dv-kpi-value">{{ s.stats.undangan_total }}</p>
                        <p class="dv-kpi-caption">+{{ s.stats.undangan_minggu_ini }} minggu ini</p>
                    </div>
                </div>
                <div class="dv-kpi-card">
                    <span class="dv-kpi-icon dv-kpi-icon--blue"><i
                        class="pi pi-file"
                        aria-hidden="true"
                    /></span>
                    <div class="dv-kpi-text">
                        <p class="dv-kpi-label">Tender Aktif</p>
                        <p class="dv-kpi-value">{{ s.stats.tender_aktif }}</p>
                        <p
                            class="dv-kpi-caption"
                            :class="{ 'dv-kpi-caption--warn': s.stats.tender_aktif_segera > 0 }"
                        >
                            {{ s.stats.tender_aktif_segera }} segera berakhir
                        </p>
                    </div>
                </div>
                <div class="dv-kpi-card">
                    <span class="dv-kpi-icon dv-kpi-icon--red"><i
                        class="pi pi-file-excel"
                        aria-hidden="true"
                    /></span>
                    <div class="dv-kpi-text">
                        <p class="dv-kpi-label">Dokumen Kedaluwarsa</p>
                        <p class="dv-kpi-value">{{ s.stats.dokumen_kedaluwarsa }}</p>
                        <p class="dv-kpi-caption">dalam {{ s.stats.dokumen_kedaluwarsa_hari }} hari</p>
                    </div>
                </div>
                <div class="dv-kpi-card">
                    <span class="dv-kpi-icon dv-kpi-icon--green"><i
                        class="pi pi-briefcase"
                        aria-hidden="true"
                    /></span>
                    <div class="dv-kpi-text">
                        <p class="dv-kpi-label">Kontrak Berjalan</p>
                        <p class="dv-kpi-value">{{ s.stats.kontrak_berjalan }}</p>
                        <p class="dv-kpi-caption">Nilai {{ s.stats.kontrak_nilai_label }}</p>
                    </div>
                </div>
            </div>

            <!-- Kelengkapan profil + Perlu Tindakan -->
            <div class="dv-row-main">
                <div class="dv-card">
                    <div class="dv-card-head">
                        <h2 class="dv-card-title">
                            <i
                                class="pi pi-id-card"
                                aria-hidden="true"
                            /> Kelengkapan Profil Penyedia
                        </h2>
                        <button
                            type="button"
                            class="dv-card-link"
                            @click="emit('complete-profile')"
                        >
                            Lengkapi profil <i
                                class="pi pi-arrow-right"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                    <div>
                        <span class="dv-completion-percent">{{ s.completeness.percent }}%</span>
                        <span class="dv-kpi-caption"> Profil Anda belum lengkap. Lengkapi data untuk mengikuti lebih banyak tender.</span>
                        <div class="dv-completion-bar">
                            <ProgressBar
                                :value="s.completeness.percent"
                                :show-value="false"
                            />
                        </div>
                    </div>
                    <div
                        v-if="s.completeness.sections.length > 0"
                        class="dv-completion-grid"
                    >
                        <div
                            v-for="section in s.completeness.sections"
                            :key="section.key"
                            class="dv-completion-tile"
                        >
                            <span :class="['dv-completion-icon', completionIconClass(section)]" />
                            <div class="dv-completion-meta">
                                <p class="dv-completion-title">{{ section.title }}</p>
                                <p class="dv-completion-value">{{ section.percent }}%</p>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="dv-card">
                    <div class="dv-card-head">
                        <h2 class="dv-card-title">
                            <i
                                class="pi pi-bell"
                                aria-hidden="true"
                            /> Perlu Tindakan
                        </h2>
                    </div>
                    <div
                        v-if="s.perlu_tindakan.length > 0"
                        class="dv-action-list"
                    >
                        <div
                            v-for="item in s.perlu_tindakan"
                            :key="item.key"
                            class="dv-action-item"
                        >
                            <span :class="['dv-action-icon', actionIconClass(item.severity)]" />
                            <div class="dv-action-body">
                                <p class="dv-action-title">{{ item.title }}</p>
                                <p class="dv-action-desc">{{ item.desc }}</p>
                            </div>
                            <Tag
                                class="dv-action-badge"
                                :value="item.badge"
                                :severity="actionTagSeverity(item.severity)"
                            />
                        </div>
                    </div>
                    <p
                        v-else
                        class="dv-empty"
                    >
                        Tidak ada tindakan yang perlu dilakukan saat ini.
                    </p>
                </div>
            </div>

            <!-- Tender & aanwijzing + Dokumen & legalitas -->
            <div class="dv-row-bottom">
                <div class="dv-card">
                    <div class="dv-card-head">
                        <h2 class="dv-card-title">
                            <i
                                class="pi pi-list"
                                aria-hidden="true"
                            /> Tender & Aanwijzing Terbaru
                        </h2>
                        <button
                            type="button"
                            class="dv-card-link"
                            @click="emit('open-module', 'paket-pekerjaan', 'Paket Pekerjaan', 'ti ti-briefcase')"
                        >
                            Lihat semua <i
                                class="pi pi-arrow-right"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                    <div
                        v-if="s.tender_terbaru.length > 0"
                        class="dv-table-wrap"
                    >
                        <table class="dv-table">
                            <thead>
                                <tr>
                                    <th>Kode Paket</th>
                                    <th>Nama Paket</th>
                                    <th>Tahap</th>
                                    <th>Batas Waktu</th>
                                    <th>Status</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="row in s.tender_terbaru"
                                    :key="row.paket_id"
                                >
                                    <td>{{ row.kode }}</td>
                                    <td class="dv-table-primary">{{ row.judul }}</td>
                                    <td>{{ row.tahap }}</td>
                                    <td>{{ row.batas_waktu ?? '—' }}</td>
                                    <td>
                                        <Tag
                                            :value="row.status"
                                            :severity="row.status_severity"
                                        />
                                    </td>
                                    <td>
                                        <Button
                                            :label="row.action_label"
                                            size="small"
                                            outlined
                                            @click="
                                              row.paket_id
                                                ? emit('open-process-vendor', row)
                                                : emit('open-module', 'paket-pekerjaan', 'Paket Pekerjaan', 'ti ti-briefcase')
                                            "
                                        />
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <p
                        v-else
                        class="dv-empty"
                    >
                        Belum ada undangan tender untuk Anda.
                    </p>
                </div>

                <div class="dv-card">
                    <div class="dv-card-head">
                        <h2 class="dv-card-title">
                            <i
                                class="pi pi-folder"
                                aria-hidden="true"
                            /> Dokumen & Legalitas
                        </h2>
                        <button
                            type="button"
                            class="dv-card-link"
                            @click="emit('open-module', 'vendor-profile', 'Profil', 'ti ti-id')"
                        >
                            Kelola dokumen <i
                                class="pi pi-arrow-right"
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                    <div
                        v-if="s.dokumen.length > 0"
                        class="dv-table-wrap"
                    >
                        <table class="dv-table">
                            <thead>
                                <tr>
                                    <th>Dokumen</th>
                                    <th>Status</th>
                                    <th>Berlaku Hingga</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr
                                    v-for="(row, idx) in s.dokumen"
                                    :key="`${row.jenis}-${idx}`"
                                >
                                    <td class="dv-table-primary">{{ row.jenis }}</td>
                                    <td>
                                        <Tag
                                            :value="row.status"
                                            :severity="row.status_severity"
                                        />
                                    </td>
                                    <td>{{ row.berlaku_sampai ?? '—' }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <p
                        v-else
                        class="dv-empty"
                    >
                        Belum ada dokumen yang diunggah.
                    </p>
                </div>
            </div>

            <!-- Akses cepat + aktivitas terakhir -->
            <div class="dv-row-footer">
                <div class="dv-card">
                    <div class="dv-card-head">
                        <h2 class="dv-card-title">
                            <i
                                class="pi pi-bolt"
                                aria-hidden="true"
                            /> Akses Cepat
                        </h2>
                    </div>
                    <div class="dv-quick-grid">
                        <button
                            v-for="link in quickLinks"
                            :key="link.key"
                            type="button"
                            :class="['dv-quick-btn', link.variant]"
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

                <div class="dv-card">
                    <div class="dv-card-head">
                        <h2 class="dv-card-title">
                            <i
                                class="pi pi-history"
                                aria-hidden="true"
                            /> Aktivitas Terakhir
                        </h2>
                    </div>
                    <div
                        v-if="s.aktivitas.length > 0"
                        class="dv-activity-list"
                    >
                        <div
                            v-for="(item, idx) in s.aktivitas"
                            :key="idx"
                            class="dv-activity-item"
                        >
                            <span :class="['dv-activity-dot', activityDotClass(item.severity)]" />
                            <div class="dv-activity-body">
                                <p class="dv-activity-title">{{ item.title }}</p>
                                <p
                                    v-if="item.desc"
                                    class="dv-activity-desc"
                                >
                                    {{ item.desc }}
                                </p>
                                <p class="dv-activity-time">{{ item.waktu }}</p>
                            </div>
                        </div>
                    </div>
                    <p
                        v-else
                        class="dv-empty"
                    >
                        Belum ada aktivitas.
                    </p>
                </div>
            </div>
        </template>
    </div>
</template>
