<script setup>
import { ref, computed, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue';
import Popover from 'primevue/popover';
import OverlayBadge from 'primevue/overlaybadge';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { useLayoutStore } from '@/stores/layout';
import { useModulesStore } from '@/stores/modules';
import { useSwal } from '@/composables/useSwal';
import { useFwHeaderTabs } from '@/composables/useFwHeaderTabs';
import { useFwModuleTabActions } from '@/composables/useFwModuleTabActions';
import { useFwNotifikasi } from '@/composables/useFwNotifikasi';
import { useSelectableUserGroups } from '@/composables/useSelectableUserGroups';
import { useUtils } from '@/composables/useUtils';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import { brandShowsText, normalizeBranding, resolveAppDisplayName } from '@/utils/fwBranding';

/** Editor JSON profil — lazy load agar CodeMirror tidak masuk first paint. */
const AppJsonCodeMirror = defineAsyncComponent(() => import('@/components/ui/AppJsonCodeMirror.vue'));

const auth = useAuthStore();
const theme = useThemeStore();
const layout = useLayoutStore();
const modulesStore = useModulesStore();
const { toast } = useSwal();
const { tabsVisible } = useFwHeaderTabs();
const { requestCloseTab, activateTab } = useFwModuleTabActions();
const { formatDateTime } = useUtils();
const {
    enabled: notifikasiEnabled,
    items: notifikasiItems,
    listLoading: notifikasiLoading,
    badgeValue: notifikasiBadgeValue,
    unreadCount: notifikasiUnreadCount,
    refreshAll: refreshNotifikasi,
    markRead: markNotifikasiRead,
    markAllRead: markAllNotifikasiRead,
    startPolling: startNotifikasiPolling,
    stopPolling: stopNotifikasiPolling,
} = useFwNotifikasi();

const {
    showGroupSwitcher,
    activeGroupDisplayName,
    groupSelectOptions,
} = useSelectableUserGroups();

/** Popover daftar tab saat strip tab disembunyikan. */
const headerTabsMenuRef = ref(null);
/** Popover panel notifikasi lonceng. */
const notifikasiMenuRef = ref(null);
/** Tab aktif panel notifikasi: inbox | semua | arsip. */
const notifikasiActiveTab = ref('inbox');

const userMenuRef = ref(null);
const profileDialogVisible = ref(false);
const profileSaving = ref(false);
const profileForm = ref({
    nama: '',
    email: '',
    no_hp: '',
    nik: '',
    avatar: '',
    param01: '',
    param02: '',
    param03: '',
    param04: '',
    param05: '',
    param06: '',
    param07: '',
    param08: '',
    param09: '',
    param10: '',
    meta: null,
});
const metaJson = ref('');
const metaJsonError = ref('');
const menuLayoutOptions = [
    { label: 'Vertical', value: 'vertical' },
    { label: 'Horizontal', value: 'horizontal' },
];

const menuLayout = computed({
    get() {
        const v = profileForm.value?.meta?.menu_layout;
        return v === 'horizontal' ? 'horizontal' : 'vertical';
    },
    set(value) {
        if (!profileForm.value.meta || typeof profileForm.value.meta !== 'object') {
            profileForm.value.meta = {};
        }
        profileForm.value.meta.menu_layout = value;
        metaJson.value = formatMetaJson(profileForm.value.meta);
        metaJsonError.value = '';
    },
});
const passwordForm = ref({
    current_password: '',
    new_password: '',
    new_password_confirmation: '',
});
const activeProfileTab = ref(0);
const avatarModalVisible = ref(false);
const avatarUploading = ref(false);
const avatarInputRef = ref(null);

const hasSidebarRight = computed(() => !!auth.config?.sidebar_right);

/**
 * Menu vertikal: brand ada di sidebar; header hanya strip konten utama.
 * Preferensi user menang; jika belum diset → default organisasi.
 */
const isMenuHorizontal = computed(() => {
    const userLayout = String(auth.user?.meta?.menu_layout ?? '')
        .trim()
        .toLowerCase();
    if (userLayout === 'horizontal' || userLayout === 'vertical') {
        return userLayout === 'horizontal';
    }
    return String(auth.config?.ui_defaults?.menu_layout ?? 'vertical').trim().toLowerCase() === 'horizontal';
});

const initials = computed(() => {
    if (!auth.user?.nama) {
        return auth.user?.username?.slice(0, 2)?.toUpperCase() || '?';
    }
    return auth.user.nama
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('');
});

/** Nama tampilan user di strip header. */
const displayName = computed(() => auth.user?.nama || auth.user?.username || 'User');

/** Nama jabatan utama dari boot `user_context` (`is_primary`). */
const primaryJabatanName = computed(() => {
    const name = auth.user_context?.jabatan?.jabatan;
    return typeof name === 'string' ? name.trim() : '';
});

const switchGroupLoading = ref(false);
/** Loading ganti / hentikan persona demo. */
const demoPersonaLoading = ref(false);

/** Konfigurasi logo branding dari boot. */
const uiBranding = computed(() => normalizeBranding(auth.config?.ui_branding));

/** Nama aplikasi di header (override tampilan atau APP_NAME). */
const brandAppName = computed(() =>
    resolveAppDisplayName(uiBranding.value, auth.config?.app_name || 'E-Proc KBI'),
);

const brandSubAppName = computed(() => {
    const n = auth.config?.app_sub_name;
    if (typeof n === 'string' && n.trim()) {
        return n.trim();
    }
    return 'PT Kliring Berjangka Indonesia';
});

/** Tampilkan teks brand di samping logo aplikasi. */
const showAppBrandText = computed(() => brandShowsText(uiBranding.value.logo_app_display));

/** Deskripsi aplikasi dari boot (`APP_DESCRIPTION` di apps/api/.env). */
const appDescriptionLabel = computed(() => {
    const d = auth.config?.app_description;
    if (typeof d === 'string' && d.trim()) {
        return d.trim();
    }
    return '';
});


const showHeaderCenterStrip = computed(
    () => !!(appDescriptionLabel.value || displayName.value),
);

/** Tombol daftar tab di header (strip tab disembunyikan, ada tab terbuka). */
const showHeaderTabsMenuButton = computed(
    () => !tabsVisible.value && modulesStore.tabs.length > 0,
);

/** Teks badge jumlah tab terbuka (maks. 99+). */
const openTabsBadgeValue = computed(() => {
    const n = modulesStore.tabs.length;
    if (n <= 0) {
        return '';
    }
    return n > 99 ? '99+' : String(n);
});

function toggleHeaderTabsMenu(event) {
    headerTabsMenuRef.value?.toggle(event);
}

function onHeaderTabPick(tabId) {
    activateTab(tabId);
    headerTabsMenuRef.value?.hide();
}

function toggleUserMenu(event) {
    userMenuRef.value?.toggle(event);
}

async function onSwitchActiveGroup(groupId) {
    const gid = groupId != null ? String(groupId).trim() : '';
    if (!gid || gid === auth.active_group_id) {
        return;
    }
    switchGroupLoading.value = true;
    try {
        await auth.switchGroup(gid);
    } catch (e) {
        const msg = e.response?.data?.message || e.message || 'Gagal mengganti grup';
        toast(msg, 'error');
    } finally {
        switchGroupLoading.value = false;
    }
}

/** Tampilkan blok persona di menu profil (akun demo + mode on). */
const showDemoPersonaMenu = computed(() => auth.isDemoAccount);

/** Daftar persona dari boot. */
const demoPersonaItems = computed(() => auth.demoPersonas);

/** Pilih persona demo lalu reload. */
async function onPickDemoPersona(userId) {
    const uid = userId != null ? String(userId).trim() : '';
    if (!uid) {
        return;
    }
    demoPersonaLoading.value = true;
    userMenuRef.value?.hide();
    try {
        await auth.demoImpersonate(uid);
    } catch (e) {
        const msg = e.response?.data?.message || e.message || 'Gagal masuk sebagai persona';
        toast(msg, 'error');
        demoPersonaLoading.value = false;
    }
}

/** Hentikan impersonasi demo. */
async function onStopDemoPersona() {
    demoPersonaLoading.value = true;
    userMenuRef.value?.hide();
    try {
        await auth.demoStop();
    } catch (e) {
        const msg = e.response?.data?.message || e.message || 'Gagal menghentikan mode demo';
        toast(msg, 'error');
        demoPersonaLoading.value = false;
    }
}

function openProfile() {
    userMenuRef.value?.hide();
    resetProfileForm();
    profileDialogVisible.value = true;
}

/** Buka halaman modul Profil Saya (fw-my-profile). */
function openMyProfilePage() {
    userMenuRef.value?.hide();
    modulesStore.openModule('fw-my-profile');
}

/** Klik header menu user — skip untuk akun demo (profil tetap milik actor, bukan persona). */
function onUserMenuHeaderClick() {
    if (auth.isDemoAccount) {
        return;
    }
    openMyProfilePage();
}

function resetProfileForm() {
    const u = auth.user || {};
    profileForm.value = {
        nama: u.nama || '',
        email: u.email || '',
        no_hp: u.no_hp || '',
        nik: u.nik || '',
        avatar: u.avatar || '',
        param01: u.param01 || '',
        param02: u.param02 || '',
        param03: u.param03 || '',
        param04: u.param04 || '',
        param05: u.param05 || '',
        param06: u.param06 || '',
        param07: u.param07 || '',
        param08: u.param08 || '',
        param09: u.param09 || '',
        param10: u.param10 || '',
        meta: u.meta ? { ...u.meta } : {},
    };
    metaJson.value = formatMetaJson(profileForm.value.meta);
    metaJsonError.value = '';
    passwordForm.value = {
        current_password: '',
        new_password: '',
        new_password_confirmation: '',
    };
    activeProfileTab.value = 0;
}

function formatMetaJson(obj) {
    if (obj === null || obj === undefined) return '{}';
    try {
        return JSON.stringify(obj, null, 2);
    } catch {
        return '{}';
    }
}

function formatMetaJsonEditor() {
    try {
        const parsed = JSON.parse(metaJson.value || '{}');
        metaJson.value = JSON.stringify(parsed, null, 2);
        metaJsonError.value = '';
    } catch (e) {
        metaJsonError.value = 'JSON tidak valid: ' + (e.message || 'Format salah');
    }
}

function syncMetaFromJson() {
    const str = (metaJson.value || '{}').trim();
    if (!str) {
        profileForm.value.meta = {};
        metaJsonError.value = '';
        return true;
    }
    try {
        const parsed = JSON.parse(str);
        if (typeof parsed === 'object') {
            profileForm.value.meta = parsed;
            metaJsonError.value = '';
            return true;
        }
    } catch (e) {
        metaJsonError.value = 'JSON tidak valid: ' + (e.message || 'Format salah');
        return false;
    }
    metaJsonError.value = 'Meta harus berupa object JSON';
    return false;
}

function openAvatarModal() {
    avatarModalVisible.value = true;
}

function closeAvatarModal() {
    avatarModalVisible.value = false;
}

async function removeAvatar() {
    try {
        await auth.updateProfile({ avatar: '' });
        profileForm.value.avatar = '';
        toast('Avatar dihapus', 'success');
        closeAvatarModal();
    } catch (e) {
        toast(e.message || 'Gagal menghapus avatar', 'error');
    }
}

async function saveProfile() {
    if (!syncMetaFromJson()) {
        toast('Perbaiki format JSON pada Meta sebelum menyimpan', 'error');
        return;
    }
    profileSaving.value = true;
    try {
        const payload = { ...profileForm.value };
        if (passwordForm.value.new_password) {
            payload.current_password = passwordForm.value.current_password;
            payload.new_password = passwordForm.value.new_password;
            payload.new_password_confirmation = passwordForm.value.new_password_confirmation;
        }
        await auth.updateProfile(payload);
        toast('Profil berhasil diperbarui', 'success');
        profileDialogVisible.value = false;
    } catch (e) {
        const data = e.response?.data;
        let msg = data?.message || e.message || 'Gagal menyimpan profil';
        if (data?.errors && typeof data.errors === 'object') {
            const first = Object.values(data.errors).flat()[0];
            if (first) msg = first;
        }
        toast(msg, 'error');
    } finally {
        profileSaving.value = false;
    }
}

/** Baris notifikasi menurut tab aktif panel. */
const notifikasiFilteredItems = computed(() => {
    const rows = notifikasiItems.value;
    if (notifikasiActiveTab.value === 'inbox') {
        return rows.filter((n) => !n.read_at);
    }
    if (notifikasiActiveTab.value === 'arsip') {
        return rows.filter((n) => n.read_at);
    }
    return rows;
});

/** Pesan kosong per tab notifikasi. */
const notifikasiEmptyMessage = computed(() => {
    if (notifikasiActiveTab.value === 'inbox') return 'Tidak ada notifikasi baru.';
    if (notifikasiActiveTab.value === 'arsip') return 'Belum ada notifikasi arsip.';
    return 'Belum ada notifikasi.';
});

/** Buka/tutup panel notifikasi di header. */
async function toggleNotifikasiMenu(event) {
    if (!notifikasiEnabled.value) {
        toast('Notifikasi tidak tersedia untuk akun ini', 'info');
        return;
    }
    notifikasiMenuRef.value?.toggle(event);
    await refreshNotifikasi();
    notifikasiActiveTab.value = notifikasiUnreadCount.value > 0 ? 'inbox' : 'semua';
}

/** Ganti tab panel notifikasi. */
function setNotifikasiTab(tab) {
    notifikasiActiveTab.value = tab;
}

/** Tutup panel notifikasi. */
function hideNotifikasiMenu() {
    notifikasiMenuRef.value?.hide();
}

/** Ikon PrimeIcons per jenis notifikasi. */
function notifikasiJenisIcon(jenis) {
    const j = String(jenis ?? '').toLowerCase();
    if (j.includes('chat') || j.includes('obrolan')) return 'pi pi-comments';
    if (j.includes('workflow')) return 'pi pi-check-circle';
    if (j.includes('surat') || j.includes('disposisi')) return 'pi pi-inbox';
    if (j.includes('warning') || j.includes('peringatan')) return 'pi pi-exclamation-triangle';
    return 'pi pi-info-circle';
}

/** Kelas warna avatar ikon per jenis notifikasi. */
function notifikasiJenisAvatarClass(jenis) {
    const j = String(jenis ?? '').toLowerCase();
    if (j.includes('chat') || j.includes('obrolan')) return 'fw-header-notif-avatar--info';
    if (j.includes('workflow')) return 'fw-header-notif-avatar--workflow';
    if (j.includes('surat') || j.includes('disposisi')) return 'fw-header-notif-avatar--surat';
    if (j.includes('warning') || j.includes('peringatan')) return 'fw-header-notif-avatar--warning';
    return 'fw-header-notif-avatar--info';
}

/** Waktu relatif Bahasa Indonesia untuk baris notifikasi. */
function formatNotifikasiRelativeTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return formatDateTime(value);
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 0) return formatDateTime(value);
    const sec = Math.floor(diffMs / 1000);
    if (sec < 60) return 'Baru saja';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} menit lalu`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} jam lalu`;
    const days = Math.floor(hr / 24);
    if (days === 1) return 'Kemarin';
    if (days < 7) return `${days} hari lalu`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `${weeks} minggu lalu`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} bulan lalu`;
    return `${Math.floor(days / 365)} tahun lalu`;
}

/** Klik satu baris: tandai dibaca; buka modul jika ada module_id. */
async function onNotifikasiItemClick(row) {
    if (!row?.id) return;
    if (!row.read_at) {
        await markNotifikasiRead(row.id);
    }
    if (row.module_id) {
        hideNotifikasiMenu();
        let meta = row.meta;
        if (typeof meta === 'string' && meta.trim() !== '') {
            try {
                meta = JSON.parse(meta);
            } catch {
                meta = null;
            }
        }
        const payload = {
            ...(meta && typeof meta === 'object' ? meta : {}),
            entity_type: row.entity_type,
            entity_id: row.entity_id,
        };
        if (row.module_id === 'fw-chat') {
            const convId = Number(
                payload.conversation_id
                ?? (payload.entity_type === 'conversation' ? payload.entity_id : 0),
            );
            if (Number.isFinite(convId) && convId > 0) {
                payload.conversation_id = convId;
            }
        }
        modulesStore.openModule(
            {
                module_id: row.module_id,
                name: row.judul || row.module_id,
                icon: 'pi pi-bell',
            },
            false,
            payload,
        );
    }
}

/** Tandai semua notifikasi dibaca dari panel header. */
async function onNotifikasiMarkAllRead() {
    await markAllNotifikasiRead();
}

onMounted(() => {
    startNotifikasiPolling();
});

onUnmounted(() => {
    stopNotifikasiPolling();
});

watch(
    () => auth.user?.user_id,
    (uid) => {
        if (uid) {
            startNotifikasiPolling();
        } else {
            stopNotifikasiPolling();
        }
    },
);

watch(profileDialogVisible, (v) => {
    if (v) resetProfileForm();
});

function triggerAvatarUpload() {
    avatarInputRef.value?.click();
}

async function onAvatarFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
        toast('Pilih file gambar (JPEG, PNG, GIF, WebP)', 'error');
        return;
    }
    if (file.size > 2 * 1024 * 1024) {
        toast('Ukuran maksimal 2 MB', 'error');
        return;
    }
    avatarUploading.value = true;
    try {
        const result = await auth.uploadAvatar(file);
        profileForm.value.avatar = result?.avatar_url || result?.user?.avatar || '';
        toast('Avatar berhasil diunggah', 'success');
        closeAvatarModal();
    } catch (e) {
        const data = e.response?.data;
        let msg = data?.message || e.message || 'Gagal mengunggah avatar';
        if (data?.errors?.avatar) {
            msg = Array.isArray(data.errors.avatar) ? data.errors.avatar[0] : data.errors.avatar;
        }
        toast(msg, 'error');
    } finally {
        avatarUploading.value = false;
        event.target.value = '';
    }
}

function avatarPreviewUrl() {
    const url = profileForm.value.avatar;
    if (!url) return null;
    if (url.startsWith('data:') || url.startsWith('http') || url.startsWith('/')) return url;
    return url.startsWith('.') ? url : '/' + url;
}

async function applyAvatarUrl() {
    const url = profileForm.value.avatar?.trim();
    if (!url) {
        toast('Masukkan URL gambar', 'warning');
        return;
    }
    try {
        await auth.updateProfile({ avatar: url });
        toast('Avatar berhasil diperbarui', 'success');
        closeAvatarModal();
    } catch (e) {
        toast(e.message || 'Gagal memperbarui avatar', 'error');
    }
}
</script>

<template>
    <header class="fw-header" :class="{ 'fw-header--main-column': !isMenuHorizontal }">
        <div v-if="isMenuHorizontal" class="fw-header-left">
            <AppBrandLogo
                variant="app"
                :logo-path="uiBranding.logo_app"
                :width="uiBranding.logo_app_width"
                :height="uiBranding.logo_app_height"
            >
                <template #fallback>
                    <div class="fw-logo">
                        <span>FW</span>
                    </div>
                </template>
            </AppBrandLogo>
            <div v-if="showAppBrandText" class="fw-brand">
                <span class="fw-app-name">{{ brandAppName }} </span>
                <span class="fw-app-sub">{{ brandSubAppName }}</span>
            </div>
        </div>

        <div v-if="showHeaderCenterStrip" class="fw-header-app-env" role="status">
            <span v-if="appDescriptionLabel" class="fw-app-env-text">{{ appDescriptionLabel }}</span>
            <span class="fw-app-loged-as-text">
                Login As
                <strong class="fw-app-loged-as-name">{{ displayName }}</strong>
                <span v-if="primaryJabatanName" class="fw-app-loged-as-jabatan">- {{ primaryJabatanName }}</span>
            </span>
        </div>

        <div class="fw-header-right">
            <div class="fw-header-actions">
                <div class="fw-header-actions-tools">
                <OverlayBadge
                    v-if="showHeaderTabsMenuButton"
                    :value="openTabsBadgeValue"
                    severity="info"
                    size="small"
                    class="fw-header-action-badge"
                >
                    <Button
                        icon="pi pi-sitemap"
                        text
                        rounded
                        severity="secondary"
                        size="small"
                        class="fw-header-tabs-trigger"
                        :aria-label="`Daftar tab modul terbuka (${modulesStore.tabs.length})`"
                        :title="`Daftar tab modul terbuka (${modulesStore.tabs.length})`"
                        @click="toggleHeaderTabsMenu"
                    />
                </OverlayBadge>
                <Popover
                    ref="headerTabsMenuRef"
                    class="fw-header-tabs-menu"
                    :pt="{ root: { class: 'fw-header-tabs-menu-panel' } }"
                >
                    <div class="fw-header-tabs-menu-head">
                        <span class="font-semibold text-sm">Tab modul aktif</span>
                        <span class="text-xs text-color-secondary">{{ modulesStore.tabs.length }} terbuka</span>
                    </div>
                    <ul class="fw-header-tabs-menu-list m-0 p-0 list-none" role="list">
                        <li
                            v-for="tab in modulesStore.tabs"
                            :key="tab.id"
                            role="listitem"
                            class="fw-header-tabs-menu-item"
                            :class="{ 'fw-header-tabs-menu-item--active': tab.id === modulesStore.activeTab }"
                        >
                            <button
                                type="button"
                                class="fw-header-tabs-menu-pick"
                                @click="onHeaderTabPick(tab.id)"
                            >
                                <i
                                    :class="[tab.icon || 'pi pi-folder', tab.iconColorClass].filter(Boolean)"
                                    class="shrink-0"
                                    :style="tab.iconStyle"
                                    aria-hidden="true"
                                />
                                <span class="fw-header-tabs-menu-label">{{ tab.label ?? tab.module_id }}</span>
                            </button>
                            <button
                                v-if="tab.closable !== false"
                                type="button"
                                class="fw-header-tabs-menu-close"
                                aria-label="Tutup tab"
                                @click.stop="void requestCloseTab(tab.id)"
                            >
                                <i class="pi pi-times" aria-hidden="true" />
                            </button>
                        </li>
                    </ul>
                </Popover>
                <OverlayBadge
                    v-if="notifikasiEnabled && notifikasiBadgeValue"
                    :value="notifikasiBadgeValue"
                    severity="danger"
                    size="small"
                    class="fw-header-action-badge"
                >
                    <Button
                        icon="pi pi-bell"
                        text
                        rounded
                        severity="secondary"
                        size="small"
                        aria-label="Notifikasi"
                        @click="toggleNotifikasiMenu"
                    />
                </OverlayBadge>
                <Button
                    v-else
                    icon="pi pi-bell"
                    text
                    rounded
                    severity="secondary"
                    size="small"
                    aria-label="Notifikasi"
                    @click="toggleNotifikasiMenu"
                />
                <Popover
                    ref="notifikasiMenuRef"
                    class="fw-header-notif-menu"
                    append-to="body"
                    :dismissable="true"
                    :pt="{
                        root: { class: 'fw-header-notif-menu-panel' },
                        content: { class: 'fw-header-notif-menu-content' },
                    }"
                >
                    <div class="fw-header-notif-menu-head">
                        <div class="fw-header-notif-head-left">
                            <i class="pi pi-bell fw-header-notif-head-icon" aria-hidden="true" />
                            <span class="fw-header-notif-heading">Notifikasi</span>
                        </div>
                        <button
                            v-if="notifikasiUnreadCount > 0"
                            type="button"
                            class="fw-header-notif-mark-all"
                            @click="onNotifikasiMarkAllRead"
                        >
                            Tandai semua dibaca
                        </button>
                    </div>
                    <div class="fw-header-notif-tabs-wrap">
                        <div class="fw-header-notif-tabs" role="tablist" aria-label="Filter notifikasi">
                        <button
                            type="button"
                            role="tab"
                            class="fw-header-notif-tab"
                            :class="{ 'fw-header-notif-tab--active': notifikasiActiveTab === 'inbox' }"
                            :aria-selected="notifikasiActiveTab === 'inbox'"
                            @click="setNotifikasiTab('inbox')"
                        >
                            Kotak Masuk
                            <Badge
                                v-if="notifikasiUnreadCount > 0"
                                :value="notifikasiUnreadCount > 99 ? '99+' : String(notifikasiUnreadCount)"
                                severity="success"
                                class="fw-header-notif-tab-badge"
                            />
                        </button>
                        <button
                            type="button"
                            role="tab"
                            class="fw-header-notif-tab"
                            :class="{ 'fw-header-notif-tab--active': notifikasiActiveTab === 'semua' }"
                            :aria-selected="notifikasiActiveTab === 'semua'"
                            @click="setNotifikasiTab('semua')"
                        >
                            Semua
                        </button>
                        <button
                            type="button"
                            role="tab"
                            class="fw-header-notif-tab"
                            :class="{ 'fw-header-notif-tab--active': notifikasiActiveTab === 'arsip' }"
                            :aria-selected="notifikasiActiveTab === 'arsip'"
                            @click="setNotifikasiTab('arsip')"
                        >
                            Arsip
                        </button>
                        </div>
                    </div>
                    <div v-if="notifikasiLoading" class="fw-header-notif-empty fw-header-notif-loading">
                        <i class="pi pi-spin pi-spinner fw-header-notif-loading-icon" aria-hidden="true" />
                        <span>Memuat notifikasi…</span>
                    </div>
                    <ul
                        v-else-if="notifikasiFilteredItems.length"
                        class="fw-header-notif-list m-0 p-0 list-none"
                        role="list"
                    >
                        <li
                            v-for="row in notifikasiFilteredItems"
                            :key="row.id"
                            role="listitem"
                            class="fw-header-notif-item"
                            :class="{ 'fw-header-notif-item--unread': !row.read_at }"
                        >
                            <button
                                type="button"
                                class="fw-header-notif-pick"
                                @click="onNotifikasiItemClick(row)"
                            >
                                <span class="fw-header-notif-avatar-wrap shrink-0">
                                    <span
                                        class="fw-header-notif-avatar"
                                        :class="notifikasiJenisAvatarClass(row.jenis)"
                                    >
                                        <i
                                            :class="notifikasiJenisIcon(row.jenis)"
                                            aria-hidden="true"
                                        />
                                    </span>
                                    <span
                                        v-if="!row.read_at"
                                        class="fw-header-notif-avatar-dot"
                                        aria-hidden="true"
                                    />
                                </span>
                                <span class="fw-header-notif-body min-w-0">
                                    <span class="fw-header-notif-title">{{ row.judul }}</span>
                                    <span v-if="row.pesan" class="fw-header-notif-text">{{ row.pesan }}</span>
                                    <span class="fw-header-notif-time">{{
                                        formatNotifikasiRelativeTime(row.created_at)
                                    }}</span>
                                </span>
                                <span
                                    v-if="!row.read_at"
                                    class="fw-header-notif-status-dot shrink-0"
                                    aria-label="Belum dibaca"
                                />
                            </button>
                        </li>
                    </ul>
                    <div v-else class="fw-header-notif-empty">
                        <i class="pi pi-inbox fw-header-notif-empty-icon" aria-hidden="true" />
                        <span>{{ notifikasiEmptyMessage }}</span>
                    </div>
                </Popover>
                <Tag v-if="auth.config?.encrypt" value="Encrypted" severity="success" class="fw-tag-encrypt" />
                </div>
            </div>

            <div class="fw-header-user-area">
                <div class="fw-header-group-slot">
                    <button
                        type="button"
                        class="fw-header-group-box fw-header-group-box--clickable"
                        :title="`Grup aktif: ${activeGroupDisplayName}`"
                        :aria-label="`Menu akun — grup aktif: ${activeGroupDisplayName}`"
                        :disabled="switchGroupLoading"
                        @click="toggleUserMenu($event)"
                    >
                        <Avatar
                            :image="auth.user?.avatar || null"
                            :label="auth.user?.avatar ? null : initials"
                            shape="circle"
                            size="normal"
                            class="fw-header-avatar fw-header-group-box-avatar"
                        />
                        <span class="fw-header-group-text">
                            <span class="fw-header-group-caption">Grup aktif</span>
                            <span class="fw-header-group-name">{{ activeGroupDisplayName }}</span>
                        </span>
                        <i
                            v-if="!switchGroupLoading"
                            class="pi pi-chevron-down fw-header-group-chevron"
                            aria-hidden="true"
                        />
                        <i v-else class="pi pi-spin pi-spinner fw-header-group-chevron" aria-hidden="true" />
                    </button>
                </div>
                <Button v-if="hasSidebarRight"
                :icon="layout.sidebarRightVisible ? 'pi pi-angle-double-right' : 'pi pi-angle-double-left'" text rounded
                severity="secondary" size="small"
                :aria-label="layout.sidebarRightVisible ? 'Sembunyikan panel kanan' : 'Tampilkan panel kanan'"
                @click="layout.toggleSidebarRight" />
            <Popover
                ref="userMenuRef"
                class="fw-user-menu"
                append-to="body"
                :dismissable="true"
                :pt="{ root: { class: 'fw-user-menu-panel' } }"
            >
                <div
                    class="fw-user-menu-header"
                    :class="{ 'fw-user-menu-header--static': auth.isDemoAccount }"
                    @click="onUserMenuHeaderClick"
                >
                    <Avatar :image="auth.user?.avatar || null" :label="auth.user?.avatar ? null : initials"
                        shape="circle" size="large" class="fw-menu-avatar" />
                    <div class="fw-user-menu-info">
                        <span class="fw-menu-name">{{ displayName }}</span>
                        <span class="fw-menu-email">{{ auth.user?.email || auth.user?.username }}</span>
                    </div>
                </div>
                <div v-if="showGroupSwitcher" class="fw-user-menu-groups">
                    <label for="fw-header-active-group" class="fw-user-menu-groups-label">
                        Grup aktif
                    </label>
                    <Select
                        id="fw-header-active-group"
                        :model-value="auth.active_group_id"
                        :options="groupSelectOptions"
                        option-label="label"
                        option-value="value"
                        :disabled="switchGroupLoading"
                        size="small"
                        fluid
                        checkmark
                        append-to="body"
                        aria-label="Pilih grup aktif"
                        class="fw-user-menu-group-select"
                        :pt="{
                            label: { class: 'fw-user-menu-group-select-label' },
                        }"
                        @update:model-value="onSwitchActiveGroup"
                    />
                    <span class="fw-user-menu-groups-hint">
                        Hak akses menu mengikuti grup yang dipilih
                    </span>
                </div>
                <div
                    v-if="showDemoPersonaMenu"
                    class="fw-user-menu-groups fw-user-menu-demo"
                >
                    <span class="fw-user-menu-groups-label">Masuk sebagai (Demo)</span>
                    <span class="fw-user-menu-groups-hint">
                        Pilih user persona. Hak akses dan data mengikuti user tersebut.
                    </span>
                    <div v-if="demoPersonaItems.length === 0" class="fw-user-menu-groups-hint">
                        Belum ada persona. Admin menambahkan lewat modul Pengaturan Demo.
                    </div>
                    <button
                        v-for="p in demoPersonaItems"
                        :key="p.user_id"
                        type="button"
                        class="fw-menu-item"
                        :disabled="demoPersonaLoading"
                        :aria-current="auth.isDemoImpersonating && auth.user?.user_id === p.user_id ? 'true' : undefined"
                        @click="onPickDemoPersona(p.user_id)"
                    >
                        <i class="pi pi-user" aria-hidden="true" />
                        <span>{{ p.label || p.nama || p.username }}</span>
                    </button>
                    <button
                        v-if="auth.isDemoImpersonating"
                        type="button"
                        class="fw-menu-item"
                        :disabled="demoPersonaLoading"
                        @click="onStopDemoPersona"
                    >
                        <i class="pi pi-times-circle" aria-hidden="true" />
                        <span>Hentikan mode demo</span>
                    </button>
                </div>
                <div class="fw-user-menu-actions">
                    <button v-if="0" type="button" class="fw-menu-item" @click="openProfile">
                        <i class="pi pi-user-edit" aria-hidden="true"></i>
                        <span>Edit Profil</span>
                    </button>
                    <button
                        v-if="!auth.isDemoAccount"
                        type="button"
                        class="fw-menu-item"
                        @click="openMyProfilePage"
                    >
                        <i class="pi pi-id-card" aria-hidden="true"></i>
                        <span>Profil Saya</span>
                    </button>
                    <button type="button" class="fw-menu-item fw-menu-item-danger"
                        @click="userMenuRef?.hide(); auth.logout()">
                        <i class="pi pi-sign-out" aria-hidden="true"></i>
                        <span>Keluar</span>
                    </button>
                </div>
            </Popover>
            </div>
        </div>
    </header>

    <Dialog v-model:visible="profileDialogVisible" modal :style="{ width: 'min(640px, 95vw)' }"
        :closable="!profileSaving" class="fw-profile-dialog" :pt="{
            mask: { class: 'fw-profile-dialog-mask' },
            root: { class: 'fw-profile-dialog-root' },
            header: { class: 'fw-profile-dialog-header' },
            headerActions: { class: 'fw-profile-dialog-header-actions' },
            content: { class: 'fw-profile-dialog-content' },
            footer: { class: 'fw-profile-dialog-footer' },
        }">
        <template #header>
            <div class="fw-profile-dialog-title">
                <div class="fw-profile-dialog-avatar-wrap" @click.stop>
                    <div class="fw-profile-avatar-container">
                        <Avatar :image="avatarPreviewUrl() || null" :label="!avatarPreviewUrl() ? initials : null"
                            shape="circle" size="xlarge" class="fw-profile-avatar" />
                        <div class="fw-profile-avatar-overlay">
                            <Button icon="pi pi-pencil" text rounded size="small"
                                class="fw-avatar-btn fw-avatar-btn-edit" aria-label="Edit avatar"
                                @click="openAvatarModal" />
                            <Button icon="pi pi-trash" text rounded size="small" severity="danger"
                                class="fw-avatar-btn fw-avatar-btn-del" aria-label="Hapus avatar"
                                @click="removeAvatar" />
                        </div>
                    </div>
                </div>
                <div class="fw-profile-dialog-title-text">
                    <h2 class="fw-profile-dialog-h2">Edit Profil</h2>
                    <p class="fw-profile-dialog-sub">Kelola informasi akun Anda</p>
                </div>
            </div>
        </template>

        <TabView v-model:activeIndex="activeProfileTab" class="fw-profile-tabs">
            <TabPanel header="Biodata">
                <div class="fw-profile-section">
                    <div class="fw-profile-section-title">
                        <i class="pi pi-user" aria-hidden="true"></i>
                        Informasi Dasar
                    </div>
                    <div class="fw-profile-grid">
                        <div class="fw-profile-field">
                            <span class="fw-profile-toggle-label">Layout Menu</span>
                            <SelectButton v-model="menuLayout" :options="menuLayoutOptions" optionLabel="label"
                                optionValue="value" size="small" class="w-full fw-menu-layout-toggle"
                                aria-label="Pilih layout menu" />
                            <span class="fw-profile-hint">Pilih menu di sidebar (Vertical) atau bar atas
                                (Horizontal)</span>
                        </div>
                        <div class="fw-profile-field">
                            <FloatLabel variant="on">
                                <InputText id="profile-username" :modelValue="auth.user?.username" class="w-full"
                                    size="small" disabled />
                                <label for="profile-username">Username</label>
                            </FloatLabel>
                        </div>
                        <div class="fw-profile-field">
                            <FloatLabel variant="on">
                                <InputText id="profile-nama" v-model="profileForm.nama" class="w-full" size="small" />
                                <label for="profile-nama">Nama Lengkap</label>
                            </FloatLabel>
                        </div>
                        <div class="fw-profile-field">
                            <FloatLabel variant="on">
                                <InputGroup>
                                    <InputText id="profile-email" v-model="profileForm.email" type="email"
                                        class="w-full" size="small" placeholder="" />
                                    <InputGroupAddon :pt="{
                                        root: 'rounded rounded-l-none border border-l-0 border-gray-300 bg-gray-50 text-gray-500 ',
                                    }">
                                        <i class="pi pi-envelope" aria-hidden="true"></i>
                                    </InputGroupAddon>
                                    <label for="profile-email">Email</label>
                                </InputGroup>
                            </FloatLabel>
                        </div>
                        <div class="fw-profile-field">
                            <FloatLabel variant="on">
                                <InputText id="profile-nik" v-model="profileForm.nik" class="w-full" size="small"
                                    placeholder="" />
                                <label for="profile-nik">NIK</label>
                            </FloatLabel>
                        </div>
                        <div class="fw-profile-field">
                            <FloatLabel variant="on">
                                <InputText id="profile-no_hp" v-model="profileForm.no_hp" class="w-full" size="small"
                                    placeholder="" />
                                <label for="profile-no_hp">No. HP</label>
                            </FloatLabel>
                        </div>
                    </div>
                </div>
            </TabPanel>
            <TabPanel header="Data Tambahan">
                <div class="fw-profile-section">
                    <div class="fw-profile-section-title">
                        <i class="pi pi-list" aria-hidden="true"></i>
                        Parameter Tambahan (Param01–Param10)
                    </div>
                    <div class="fw-profile-param-grid">
                        <div v-for="i in 10" :key="i" class="fw-profile-field">
                            <FloatLabel variant="on">
                                <InputText :id="`profile-param${i < 10 ? '0' + i : i}`"
                                    v-model="profileForm[`param${i < 10 ? '0' + i : i}`]" class="w-full" size="small"
                                    placeholder="" />
                                <label :for="`profile-param${i < 10 ? '0' + i : i}`">Param{{ i < 10 ? '0' + i : i
                                        }}</label>
                            </FloatLabel>
                        </div>
                    </div>
                </div>
            </TabPanel>
            <TabPanel header="Konfiigurasi">
                <div class="fw-profile-section">
                    <div class="fw-profile-section-title">
                        <i class="pi pi-code" aria-hidden="true"></i>
                        Metadata JSON
                    </div>
                    <div class="fw-profile-field">
                        <AppJsonCodeMirror v-model="metaJson" :dark="theme.mode === 'dark'" placeholder="{}" />
                        <Message v-if="metaJsonError" severity="error" variant="simple" size="small" class="mt-2">{{
                            metaJsonError }}</Message>
                    </div>
                </div>
            </TabPanel>
            <TabPanel header="Ganti Password">
                <div class="fw-profile-section">
                    <div class="fw-profile-section-title">
                        <i class="pi pi-lock" aria-hidden="true"></i>
                        Ubah Password
                    </div>
                    <div class="fw-password-grid">
                        <div class="fw-password-col-input">
                            <div class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <Password id="profile-current-password" v-model="passwordForm.current_password"
                                        class="w-full" size="small" :feedback="false" toggleMask placeholder="" />
                                    <label for="profile-current-password">Password Saat Ini</label>
                                </FloatLabel>
                            </div>
                            <div class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <Password id="profile-new-password" v-model="passwordForm.new_password"
                                        class="w-full" size="small" :feedback="false" toggleMask placeholder="" />
                                    <label for="profile-new-password">Password Baru</label>
                                </FloatLabel>
                            </div>
                            <div class="fw-profile-field">
                                <FloatLabel variant="on">
                                    <Password id="profile-confirm-password"
                                        v-model="passwordForm.new_password_confirmation" class="w-full" size="small"
                                        :feedback="false" toggleMask placeholder="" />
                                    <label for="profile-confirm-password">Konfirmasi Password Baru</label>
                                </FloatLabel>
                            </div>
                            <div class="fw-profile-password-hint mt-5">
                                <i class="pi pi-info-circle" aria-hidden="true"></i>
                                Kosongkan jika tidak ingin mengubah password
                            </div>
                        </div>
                        <div class="fw-password-col-info">
                            <div class="fw-password-info-card">
                                <div class="fw-password-info-title">
                                    <i class="pi pi-shield" aria-hidden="true"></i>
                                    Ketentuan Password
                                </div>
                                <ul class="fw-password-info-list">
                                    <li>Minimal 6 karakter</li>
                                    <li>Gunakan kombinasi huruf dan angka</li>
                                    <li>Hindari password yang mudah ditebak (tanggal lahir, nama, dll.)</li>
                                    <li>Jangan gunakan password yang sama dengan akun lain</li>
                                    <li>Ganti password secara berkala untuk keamanan</li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </div>
            </TabPanel>
        </TabView>

        <Dialog v-model:visible="avatarModalVisible" header="Avatar" modal :style="{ width: '400px' }"
            :closable="!avatarUploading" class="fw-avatar-modal">
            <div class="fw-avatar-modal-content">
                <div class="fw-avatar-preview-wrap">
                    <Avatar :image="avatarPreviewUrl() || null" :label="!avatarPreviewUrl() ? initials : null"
                        shape="circle" size="xlarge" class="fw-avatar-preview" />
                    <div v-if="avatarUploading" class="fw-avatar-loading">
                        <i class="pi pi-spin pi-spinner"></i>
                    </div>
                </div>
                <div class="fw-avatar-actions">
                    <input ref="avatarInputRef" type="file" accept="image/jpeg,image/jpg,image/png,image/gif,image/webp"
                        class="fw-avatar-input-hidden" @change="onAvatarFileChange" />
                    <Button type="button" label="Upload" icon="pi pi-upload" size="small" variant="outlined"
                        :loading="avatarUploading" :disabled="avatarUploading" @click="triggerAvatarUpload" />
                    <span class="fw-avatar-or">atau</span>
                    <InputText v-model="profileForm.avatar" class="fw-avatar-url-input" size="small"
                        placeholder="Tempel URL gambar" />
                    <Button type="button" label="Terapkan URL" size="small" @click="applyAvatarUrl" />
                </div>
                <span class="fw-profile-hint">Upload (max 2 MB) atau tempel URL. Format: JPEG, PNG, GIF, WebP</span>
            </div>
        </Dialog>

        <template #footer>
            <div class="fw-profile-footer">
                <Button label="Batal" severity="secondary" variant="outlined" size="small" :disabled="profileSaving"
                    @click="profileDialogVisible = false" />
                <Button label="Simpan" icon="pi pi-check" size="small" :loading="profileSaving" @click="saveProfile" />
            </div>
        </template>
    </Dialog>
</template>

<style scoped>
.fw-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 1.5rem 0 0;
    background: var(--fw-bg-header);
    border-bottom: 1px solid var(--fw-header-border);
    box-shadow: var(--fw-header-shadow);
    min-height: var(--fw-header-height);
    gap: 1rem;
    min-width: 0;
    box-sizing: border-box;
}

/* Header di kolom konten (layout vertikal — tetap pakai token header dari konfigurasi) */
.fw-header--main-column {
    padding: 0 1.5rem;
    background: var(--fw-bg-header);
    border-bottom: 1px solid var(--fw-header-border);
    box-shadow: var(--fw-header-shadow);
}

.fw-header--main-column .fw-app-env-text {
    color: var(--fw-header-text);
}

.fw-header--main-column .fw-app-loged-as-text {
    color: var(--fw-header-text-muted);
}

.fw-header--main-column .fw-header-actions {
    border-right-color: var(--fw-header-border);
}

.fw-header--main-column.fw-header :deep(.p-button.p-button-text) {
    color: var(--fw-header-text-muted);
}

.fw-header--main-column.fw-header :deep(.p-button.p-button-text:hover) {
    color: var(--fw-header-text);
    background: color-mix(in srgb, var(--fw-header-text) 12%, transparent);
}

.fw-header--main-column .fw-header-group-box--clickable:hover:not(:disabled) {
    background: transparent;
    opacity: 0.85;
}

.fw-header-left,
.fw-header-right {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.fw-header-app-env {
    display: flex;
    flex-direction: column;
    gap: 0;
    flex-wrap: nowrap;
}

.fw-app-env-text {
    font-size: var(--fw-font-size-lg, 15px);
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--fw-header-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 0 1 auto;
    min-width: 0;
}

.fw-app-env-sep {
    flex-shrink: 0;
    color: var(--fw-header-text-muted);
    font-weight: 600;
    user-select: none;
}

.fw-app-rilis-text {
    font-size: var(--fw-font-size-md, 15px);
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--fw-header-text-muted);
    flex-shrink: 0;
    white-space: nowrap;
}

.fw-header-right {
    margin-left: auto;
    flex-shrink: 0;
    align-self: stretch;
}

.fw-header-left {
    background: var(--fw-bg-header-left);
    border-right: 1px solid var(--fw-header-border);
    width: var(--fw-sidebar-width);
    align-self: stretch;
    justify-content: center;
    align-items: center;
    position: relative;
    padding: 0 1rem;
}

.fw-header-left :deep(.fw-brand-logo) {
    margin-inline: auto;
}

/* Saat menu horizontal, header-left tidak mengunci lebar sidebar */
:deep(.fw-shell.menu-horizontal) .fw-header-left {
    width: auto;
    min-width: 0;
    background: transparent;
    border-right: none;
    justify-content: center;
    padding: 0 0.5rem;
}

:deep(.fw-shell.menu-horizontal) .fw-header-left .fw-header-slidebar-toggle {
    display: none;
}

.fw-header-left .fw-header-slidebar-toggle {
    position: absolute;
    top: 50%;
    margin-top: -1.25rem;
    right: -1.25rem;
    width: 2.5rem;
    height: 2.5rem;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    color: var(--fw-header-text-muted);
    background: var(--fw-bg-header-toggle);
    border: 1px solid rgba(148, 163, 184, 0.3);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08), 0 4px 16px -4px rgba(99, 102, 241, 0.2);
    transition: background 0.2s, transform 0.2s;
    cursor: pointer;
}

.fw-header-left .fw-header-slidebar-toggle:hover {
    background: rgba(148, 163, 184, 0.2);
    color: var(--fw-header-text);
    transform: scale(1.05);
}

.fw-logo {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: linear-gradient(145deg, var(--fw-accent, #3b82f6) 0%, #6366f1 50%, #8b5cf6 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-weight: 700;
    font-size: 14px;
    letter-spacing: -0.02em;
    box-shadow: 0 4px 14px -2px rgba(99, 102, 241, 0.4);
    flex-shrink: 0;
}

.fw-brand {
    display: flex;
    flex-direction: column;
    gap: 0;
}

.fw-app-name {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--fw-header-text);
    line-height: 1.2;
}

.fw-app-sub {
    font-size: 11px;
    color: var(--fw-header-text-muted);
    font-weight: 500;
}

.fw-header-actions {
    display: flex;
    align-items: center;
    align-self: center;
    gap: 0;
    padding-right: 0.75rem;
    margin-right: 0.25rem;
    border-right: 1px solid var(--fw-header-border);
}

.fw-header-actions-tools {
    display: flex;
    align-items: center;
    gap: 2px;
}

.fw-header-user-area {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    flex-shrink: 0;
    min-width: 0;
}

.fw-header-user-area > .p-button {
    align-self: center;
    flex-shrink: 0;
}

.fw-header-group-slot {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    max-width: min(13rem, 36vw);
    flex-shrink: 1;
    min-width: 0;
    padding: 0.2rem;
}

.fw-header-group-box {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    padding: 0.3rem 0.35rem 0.3rem 0.2rem;
    border-radius: 0;
    border: none;
    background: transparent;
    min-width: 0;
    font: inherit;
    text-align: left;
}

.fw-header-group-box--clickable {
    cursor: pointer;
    transition: opacity 0.15s ease;
}

.fw-header-group-box--clickable:hover:not(:disabled) {
    background: transparent;
    opacity: 0.85;
}

.fw-header-group-box--clickable:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--fw-accent, #3b82f6) 65%, transparent);
    outline-offset: 2px;
}

.fw-header-group-box--clickable:disabled {
    cursor: wait;
    opacity: 0.85;
}

.fw-header-group-box-avatar {
    flex-shrink: 0;
    width: 2rem;
    height: 2rem;
    font-size: 0.6875rem;
}

.fw-header-group-text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 0.1rem;
    min-width: 0;
    flex: 1;
}

.fw-header-group-caption {
    font-size: 10px;
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: 0.03em;
    text-transform: capitalize;
    color: var(--fw-header-text-muted);
    white-space: nowrap;
}

.fw-header-group-name {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.25;
    color: #d09f0c;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
}

.fw-header-group-chevron {
    font-size: 0.6875rem;
    flex-shrink: 0;
    color: var(--fw-header-text-muted);
    align-self: center;
}

.fw-header-right :deep(.p-button.p-button-text) {
    color: var(--fw-header-text-muted);
}

.fw-header-right :deep(.p-button.p-button-text:hover) {
    color: var(--fw-header-text);
    background: rgba(148, 163, 184, 0.15);
}

.fw-tag-encrypt {
    margin-left: 4px;
}

/* Badge merah kompak di pojok ikon tab (selaras notifikasi, lebih kecil) */
.fw-header-action-badge {
    display: inline-flex;
    line-height: 0;
}

.fw-header-action-badge :deep(.p-badge) {
    border-radius: 999px;
    min-width: 0;
    width: auto;
    height: auto;
    min-height: 0;
    padding: 0.1rem 0.3rem;
    font-size: 0.5625rem;
    font-weight: 700;
    line-height: 1;
    box-shadow: 0 0 0 1px var(--fw-bg-header, #fff);
    transform: translate(15%, -15%) scale(0.92);
    transform-origin: 100% 0%;
}

/* Satu digit: lingkaran kecil, bukan bulatan besar default tema */
.fw-header-action-badge :deep(.p-badge.p-badge-circle) {
    width: 0.875rem;
    height: 0.875rem;
    min-width: 0.875rem;
    min-height: 0.875rem;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.5625rem;
}

.fw-header-tabs-trigger {
    flex-shrink: 0;
}

:deep(.fw-header-notif-menu-panel) {
    min-width: min(360px, 92vw);
    max-width: 420px;
    padding: 0;
    border-radius: var(--fw-radius, 0.75rem);
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--fw-border) 80%, transparent);
    box-shadow:
        0 4px 6px -2px color-mix(in srgb, var(--fw-text) 8%, transparent),
        0 12px 28px -4px color-mix(in srgb, var(--fw-text) 14%, transparent);
    animation: fw-header-panel-in 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    transform-origin: top right;
}

:deep(.fw-header-notif-menu-content) {
    padding: 0;
}

@keyframes fw-header-panel-in {
    from {
        opacity: 0;
        transform: translateY(-8px) scale(0.97);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

.fw-header-notif-menu-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.875rem 1rem;
    border-bottom: 1px solid color-mix(in srgb, var(--fw-border) 70%, transparent);
    background: color-mix(in srgb, var(--fw-bg2, var(--fw-bg)) 60%, transparent);
}

.fw-header-notif-head-left {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
}

.fw-header-notif-head-icon {
    font-size: 0.9375rem;
    color: var(--fw-accent, #3b82f6);
    flex-shrink: 0;
}

.fw-header-notif-heading {
    font-weight: 600;
    font-size: 0.9375rem;
    color: var(--fw-text);
}

.fw-header-notif-mark-all {
    border: 1px solid color-mix(in srgb, var(--fw-border) 85%, transparent);
    background: transparent;
    color: var(--fw-text);
    cursor: pointer;
    padding: 0.3rem 0.625rem;
    border-radius: 0.375rem;
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.fw-header-notif-mark-all:hover {
    background: color-mix(in srgb, var(--fw-border) 30%, transparent);
    border-color: color-mix(in srgb, var(--fw-accent) 35%, var(--fw-border));
    color: var(--fw-accent);
}

.fw-header-notif-tabs-wrap {
    padding: 0.625rem 0.75rem;
}

.fw-header-notif-tabs {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 0.5rem;
    background: color-mix(in srgb, var(--fw-border) 38%, transparent);
}

.fw-header-notif-tab {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 1px solid transparent;
    background: transparent;
    color: var(--fw-text-muted, var(--p-text-muted-color));
    cursor: pointer;
    padding: 0.4rem 0.625rem;
    border-radius: 0.375rem;
    font-size: 0.8125rem;
    line-height: 1.2;
    white-space: nowrap;
    flex: 1;
    justify-content: center;
    transition:
        background 0.22s ease,
        color 0.22s ease,
        box-shadow 0.22s ease,
        border-color 0.22s ease;
}

.fw-header-notif-tab:hover {
    color: var(--fw-text);
    background: color-mix(in srgb, var(--fw-bg) 55%, transparent);
}

.fw-header-notif-tab--active {
    border-color: transparent;
    background: var(--fw-bg, var(--p-content-background));
    color: var(--fw-text);
    font-weight: 600;
    box-shadow:
        0 1px 2px color-mix(in srgb, var(--fw-text) 8%, transparent),
        0 2px 6px color-mix(in srgb, var(--fw-text) 6%, transparent);
}

:deep(.fw-header-notif-tab-badge) {
    min-width: 1.125rem;
    height: 1.125rem;
    line-height: 1.125rem;
    font-size: 0.625rem;
    padding: 0 0.25rem;
}

.fw-header-notif-list {
    max-height: min(55vh, 380px);
    overflow-y: auto;
    padding: 0.35rem 0.5rem;
    scroll-behavior: smooth;
}

.fw-header-notif-item {
    border-radius: 0.5rem;
    margin-bottom: 0.125rem;
}

.fw-header-notif-item:last-child {
    margin-bottom: 0;
}

.fw-header-notif-item--unread .fw-header-notif-pick {
    background: color-mix(in srgb, var(--fw-accent) 7%, transparent);
}

.fw-header-notif-pick {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.75rem;
    border: none;
    background: transparent;
    cursor: pointer;
    text-align: left;
    color: var(--fw-text);
    font-size: var(--fw-font-size-md);
    border-radius: 0.5rem;
    transition: background 0.22s ease, transform 0.18s ease;
}

.fw-header-notif-pick:hover {
    background: color-mix(in srgb, var(--fw-border) 35%, transparent);
}

.fw-header-notif-pick:active {
    transform: scale(0.99);
}

.fw-header-notif-avatar-wrap {
    position: relative;
    flex-shrink: 0;
}

.fw-header-notif-avatar {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 0.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1rem;
}

.fw-header-notif-avatar--info {
    background: color-mix(in srgb, var(--p-blue-500, #3b82f6) 14%, transparent);
    color: var(--p-blue-500, #3b82f6);
}

.fw-header-notif-avatar--workflow {
    background: color-mix(in srgb, var(--p-green-500, #22c55e) 14%, transparent);
    color: var(--p-green-500, #22c55e);
}

.fw-header-notif-avatar--surat {
    background: color-mix(in srgb, var(--p-indigo-500, #6366f1) 14%, transparent);
    color: var(--p-indigo-500, #6366f1);
}

.fw-header-notif-avatar--warning {
    background: color-mix(in srgb, var(--p-orange-500, #f97316) 14%, transparent);
    color: var(--p-orange-500, #f97316);
}

.fw-header-notif-avatar-dot {
    position: absolute;
    top: -0.125rem;
    right: -0.125rem;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
    background: var(--p-red-500, #ef4444);
    border: 2px solid var(--p-content-background, var(--fw-bg));
}

.fw-header-notif-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.fw-header-notif-title {
    font-weight: 600;
    font-size: 0.875rem;
    line-height: 1.35;
    word-break: break-word;
}

.fw-header-notif-text {
    font-size: 0.8125rem;
    color: var(--fw-text-muted, var(--p-text-muted-color));
    line-height: 1.35;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.fw-header-notif-time {
    font-size: 0.75rem;
    color: var(--fw-text-muted, var(--p-text-muted-color));
    margin-top: 0.125rem;
}

.fw-header-notif-status-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
    background: var(--p-green-500, #22c55e);
    flex-shrink: 0;
}

.fw-header-notif-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 2rem 1.25rem;
    text-align: center;
    font-size: 0.875rem;
    color: var(--fw-text-muted, var(--p-text-muted-color));
}

.fw-header-notif-loading-icon,
.fw-header-notif-empty-icon {
    font-size: 1.5rem;
    opacity: 0.55;
    color: var(--fw-text-muted, var(--p-text-muted-color));
}

.fw-header-notif-loading {
    gap: 0.65rem;
}

:deep(.fw-header-tabs-menu-panel) {
    min-width: min(320px, 92vw);
    max-width: 400px;
    padding: 0;
}

.fw-header-tabs-menu-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--fw-border);
}

.fw-header-tabs-menu-list {
    max-height: min(50vh, 320px);
    overflow-y: auto;
}

.fw-header-tabs-menu-item {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    border-bottom: 1px solid color-mix(in srgb, var(--fw-border) 60%, transparent);
}

.fw-header-tabs-menu-item:last-child {
    border-bottom: none;
}

.fw-header-tabs-menu-item--active .fw-header-tabs-menu-pick {
    font-weight: 600;
    color: var(--fw-accent);
}

.fw-header-tabs-menu-pick {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    padding: 0.55rem 0.5rem 0.55rem 1rem;
    border: none;
    background: transparent;
    cursor: pointer;
    font-size: var(--fw-font-size-md);
    color: var(--fw-text);
    text-align: left;
}

.fw-header-tabs-menu-pick:hover {
    background: var(--fw-sidebar-hover);
}

.fw-header-tabs-menu-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.fw-header-tabs-menu-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    margin-right: 0.35rem;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--fw-text-muted);
    cursor: pointer;
    flex-shrink: 0;
}

.fw-header-tabs-menu-close:hover {
    background: var(--fw-sidebar-hover);
    color: var(--fw-text);
}

.fw-header-avatar {
    background: linear-gradient(135deg, var(--fw-accent, #3b82f6), #6366f1);
    color: white;
    flex-shrink: 0;
}

.fw-app-loged-as-text {
    font-size: 11px;
    color: var(--fw-header-text-muted);
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem;
}

/* Nama pengguna di strip login — warna info */
.fw-app-loged-as-name {
    color: var(--fw-info, #2563eb);
    font-weight: 700;
}

.fw-header--main-column .fw-app-loged-as-name {
    color: var(--fw-info, #3b82f6);
}

/* Jabatan utama — bobot dan warna sama dengan label Login As */
.fw-app-loged-as-jabatan {
    font-weight: 500;
    color: inherit;
}

/* User menu overlay */
:deep(.fw-user-menu-panel) {
    min-width: 240px;
    padding: 0;
    border-radius: var(--fw-radius);
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.15);
    border: 1px solid var(--fw-border);
    overflow: hidden;
}

.fw-user-menu-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 1rem 1.25rem;
    background: var(--fw-bg2);
    border-bottom: 1px solid var(--fw-border);
    cursor: pointer;
    transition: background 0.2s ease;
}

.fw-user-menu-header:hover {
    background: color-mix(in srgb, var(--fw-border) 25%, var(--fw-bg2));
}

.fw-menu-avatar {
    background: linear-gradient(135deg, var(--fw-accent), #6366f1);
    color: white;
    flex-shrink: 0;
}

.fw-user-menu-info {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
}

.fw-menu-name {
    font-size: var(--fw-font-size-md);
    font-weight: 600;
    color: var(--fw-text);
}

.fw-menu-email {
    font-size: 11px;
    color: var(--fw-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
}

.fw-user-menu-groups {
    padding: 0.875rem 1rem;
    border-bottom: 1px solid var(--fw-border);
    background: var(--fw-bg);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.fw-user-menu-header--static {
    cursor: default;
}

.fw-user-menu-demo .fw-menu-item[aria-current='true'] {
    background: color-mix(in srgb, var(--p-primary-color, #3b82f6) 12%, transparent);
}

.fw-user-menu-groups-label {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--fw-text-muted);
    line-height: 1.2;
}

.fw-user-menu-group-select {
    width: 100%;
}

.fw-user-menu-group-select :deep(.p-select) {
    width: 100%;
}

.fw-user-menu-group-select :deep(.p-select-label) {
    font-size: var(--fw-font-size-md);
    font-weight: 500;
}

.fw-user-menu-groups-hint {
    font-size: 0.6875rem;
    line-height: 1.35;
    color: var(--fw-text-muted);
}

.fw-user-menu-actions {
    padding: 0.5rem;
}

.fw-menu-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: none;
    background: transparent;
    border-radius: 10px;
    font-size: var(--fw-font-size-md);
    color: var(--fw-text);
    cursor: pointer;
    transition: background 0.2s;
    text-align: left;
}

/* Hover panel menu user — netral light, tidak ikut token sidebar */
.fw-menu-item:hover {
    background: color-mix(in srgb, var(--fw-border, #e2e8f0) 55%, var(--fw-bg, #fff));
}

.fw-menu-item i {
    font-size: 0.875rem;
    opacity: 0.85;
}

.fw-menu-item-danger {
    color: var(--p-danger);
}

.fw-menu-item-danger:hover {
    background: rgba(220, 53, 69, 0.1);
}

/* Profile Dialog — lihat blok <style> global di bawah: mask/root dialog di-teleport ke body */

.fw-profile-dialog-title {
    display: flex;
    align-items: center;
    gap: 1.25rem;
    padding: 1.5rem 1.5rem 0;
}

.fw-profile-dialog-avatar-wrap {
    flex-shrink: 0;
}

.fw-profile-avatar-container {
    position: relative;
    width: 72px;
    height: 72px;
}

.fw-profile-avatar-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    background: rgba(0, 0, 0, 0.5);
    border-radius: 50%;
    opacity: 0;
    transition: opacity 0.2s;
}

.fw-profile-avatar-container:hover .fw-profile-avatar-overlay {
    opacity: 1;
}

.fw-avatar-btn {
    color: white !important;
}

.fw-avatar-btn-del {
    color: #fca5a5 !important;
}

.fw-profile-avatar {
    width: 72px;
    height: 72px;
    background: linear-gradient(135deg, var(--fw-accent), #6366f1);
    color: white;
    font-size: 1.5rem;
    font-weight: 600;
}

.fw-profile-dialog-title-text {
    flex: 1;
    min-width: 0;
}

.fw-profile-dialog-h2 {
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--fw-text);
    margin: 0 0 0.25rem 0;
}

.fw-profile-dialog-sub {
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    margin: 0;
}

.fw-profile-tabs :deep(.p-tablist) {
    margin-bottom: 1rem;
}

.fw-profile-tabs :deep(.p-tabpanel-content) {
    padding: 0;
}

.fw-profile-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.fw-profile-section-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-md);
    font-weight: 600;
    color: var(--fw-text);
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--fw-border);
}

.fw-profile-section-title i {
    color: var(--fw-accent);
}

.fw-profile-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 1rem;
}

.fw-profile-param-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 1rem;
}

@media (max-width: 480px) {
    .fw-profile-param-grid {
        grid-template-columns: 1fr;
    }
}

.fw-profile-meta-desc {
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    margin: 0 0 0.75rem 0;
}

.fw-profile-meta-desc code {
    font-family: ui-monospace, monospace;
    font-size: 0.85em;
    padding: 0.15rem 0.35rem;
    background: var(--fw-accent-soft);
    border-radius: 4px;
}

.fw-json-editor-toolbar {
    margin-bottom: 0.5rem;
}

.fw-json-editor {
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace !important;
    font-size: 12px !important;
    line-height: 1.5 !important;
    min-height: 240px;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
    overflow: hidden;
}

.fw-json-editor :deep(.cm-editor) {
    min-height: 238px;
}

.fw-json-editor :deep(.cm-scroller) {
    min-height: 238px;
}

.fw-json-editor :deep(.cm-content) {
    padding: 0.75rem;
}

.fw-profile-field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.fw-profile-field-half {
    flex: 1;
    min-width: 0;
}

.fw-profile-row {
    display: flex;
    gap: 1rem;
}

@media (max-width: 480px) {
    .fw-profile-row {
        flex-direction: column;
    }
}

.fw-profile-label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-sm);
    font-weight: 600;
    color: var(--fw-text);
}

.fw-profile-label i {
    font-size: 0.875rem;
    color: var(--fw-accent);
    opacity: 0.9;
}

.fw-profile-hint {
    font-size: 11px;
    color: var(--fw-text-muted);
    margin-top: 0.25rem;
}

.fw-profile-toggle-label {
    font-size: var(--fw-font-size-sm);
    font-weight: 600;
    color: var(--fw-text);
}

.fw-menu-layout-toggle :deep(.p-button) {
    flex: 1;
    justify-content: center;
    font-size: var(--fw-font-size-sm);
}

.fw-avatar-upload-area {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.fw-avatar-preview-wrap {
    position: relative;
    width: 80px;
    height: 80px;
    flex-shrink: 0;
}

.fw-avatar-preview {
    width: 80px !important;
    height: 80px !important;
    font-size: 1.5rem !important;
    background: linear-gradient(135deg, var(--fw-accent), #6366f1) !important;
    color: white !important;
}

.fw-avatar-loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.4);
    border-radius: 50%;
    color: white;
    font-size: 1.5rem;
}

.fw-avatar-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.fw-avatar-input-hidden {
    position: absolute;
    width: 0;
    height: 0;
    opacity: 0;
    pointer-events: none;
}

.fw-avatar-or {
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
}

.fw-avatar-url-input {
    flex: 1;
    min-width: 160px;
}

.fw-avatar-modal-content {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.fw-profile-password-hint {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    padding: 0.75rem;
    background: var(--fw-accent-soft);
    border-radius: var(--fw-radius);
}

.fw-profile-password-hint i {
    flex-shrink: 0;
}

.fw-password-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5rem;
    align-items: start;
}

.fw-password-grid :deep(.p-inputtext) {
    width: 100%;
}

@media (max-width: 600px) {
    .fw-password-grid {
        grid-template-columns: 1fr;
    }
}

.fw-password-col-input {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.fw-password-col-info {
    position: sticky;
    top: 0;
}

.fw-password-info-card {
    padding: 1rem 1.25rem;
    background: var(--fw-bg2);
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
}

.fw-password-info-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-md);
    font-weight: 600;
    color: var(--fw-text);
    margin-bottom: 0.75rem;
}

.fw-password-info-title i {
    color: var(--fw-accent);
}

.fw-password-info-list {
    margin: 0;
    padding-left: 1.25rem;
    font-size: var(--fw-font-size-sm);
    color: var(--fw-text-muted);
    line-height: 1.7;
}

.fw-password-info-list li {
    margin-bottom: 0.35rem;
}

.fw-password-info-list li:last-child {
    margin-bottom: 0;
}

.fw-profile-footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
}
</style>

<!--
  Dialog PrimeVue di-teleport ke document.body. Scoped AppHeader menghasilkan selector
  [data-v-*] .kelas yang hanya cocok jika .kelas ada DI BAWAH node ber-data-v — sedangkan
  .fw-profile-dialog-root/mask adalah induk slot, bukan keturunannya, jadi :deep tidak pernah match.
-->
<style>
.fw-profile-dialog-root {
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 24px 48px rgba(0, 0, 0, 0.12);
    transform-origin: center center;
}

.fw-profile-dialog-header {
    padding: 0;
    padding-right: 0.75rem;
    border: none;
    background: transparent;
    cursor: move;
    align-items: center;
    gap: 0.5rem;
}

/* Area judul: tetap move (drag handle); area avatar tidak terlihat seperti drag handle */
.fw-profile-dialog-header .fw-profile-dialog-avatar-wrap {
    cursor: default;
}

/* Kontrol interaktif: kembalikan kursor sesuai peran (menangkal inherit move dari header) */
.fw-profile-dialog-header button,
.fw-profile-dialog-header a[href],
.fw-profile-dialog-header .p-button,
.fw-profile-dialog-header [role='button'] {
    cursor: pointer;
}

.fw-profile-dialog-header input:not([type='checkbox']):not([type='radio']):not([type='button']):not([type='submit']):not([type='reset']),
.fw-profile-dialog-header textarea {
    cursor: text;
}

.fw-profile-dialog-header input[type='checkbox'],
.fw-profile-dialog-header input[type='radio'] {
    cursor: pointer;
}

.fw-profile-dialog-header select,
.fw-profile-dialog-header .p-select,
.fw-profile-dialog-header .p-dropdown {
    cursor: pointer;
}

.fw-profile-dialog-header :disabled,
.fw-profile-dialog-header [aria-disabled='true'] {
    cursor: not-allowed;
}

.fw-profile-dialog-header-actions {
    flex-shrink: 0;
    margin-left: 0.25rem;
    padding-left: 0.25rem;
    padding-right: 0.25rem;
}

.fw-profile-dialog-content {
    padding: 1rem 1.5rem 1.5rem;
}

.fw-profile-dialog-footer {
    padding: 1rem 1.5rem 1.5rem;
    border-top: 1px solid var(--fw-border);
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
}

/* Tema Prime bisa set transition di .p-dialog; nonaktifkan saat fase transisi Vue */
.fw-profile-dialog-root.p-dialog-enter-active,
.fw-profile-dialog-root.p-dialog-leave-active {
    transition: none !important;
}

.fw-profile-dialog-mask.p-overlay-mask-enter-active {
    animation: fw-profile-mask-in 0.28s ease-out both;
}

.fw-profile-dialog-mask.p-overlay-mask-leave-active {
    animation: fw-profile-mask-out 0.22s ease-in both;
}

.fw-profile-dialog-root.p-dialog-enter-active {
    animation: fw-profile-dialog-in 0.32s cubic-bezier(0.32, 0.72, 0, 1) both;
}

.fw-profile-dialog-root.p-dialog-leave-active {
    animation: fw-profile-dialog-out 0.22s cubic-bezier(0.4, 0, 1, 1) both;
}

@keyframes fw-profile-mask-in {
    from {
        opacity: 0;
    }
}

@keyframes fw-profile-mask-out {
    to {
        opacity: 0;
    }
}

@keyframes fw-profile-dialog-in {
    from {
        opacity: 0;
        transform: translateY(-10%) scale(1.1);
        filter: blur(10px);
    }
}

@keyframes fw-profile-dialog-out {
    to {
        opacity: 0;
        transform: translateY(200%) rotate(-90deg);
    }
}
</style>
