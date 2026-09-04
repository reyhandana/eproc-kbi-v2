<script setup>
/**
 * Pengelolaan Pengguna & Group — tab User/Group, AppModalDialog (view / edit / create).
 * Terisolasi: hanya module_id ini + composable/komponen framework.
 */
import { computed, onMounted, ref, watch } from 'vue';
import CodeMirror from 'vue-codemirror6';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import AppHighlightText from '@/components/ui/AppHighlightText.vue';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath';
import { iconSeverityToPrimeflexClass, parseIconField } from '@/utils/iconField';
import emptyTableImg from '@/assets/fw-empty-table.png';

import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import ColorPicker from 'primevue/colorpicker';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Divider from 'primevue/divider';
import Drawer from 'primevue/drawer';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import MultiSelect from 'primevue/multiselect';
import Password from 'primevue/password';
import Popover from 'primevue/popover';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import UgmStatusTag from './components/UgmStatusTag.vue';
import UgmModulePickOption from './components/UgmModulePickOption.vue';
import './dev-user-group-management.css';

/** Maksimum chip group di kolom tabel sebelum overflow +N. */
const GROUP_CHIP_VISIBLE = 3;

/** Warna default tag group baru. */
const DEFAULT_GROUP_COLOR = '#2563eb';

/** Palette cepat untuk form group. */
const GROUP_COLOR_PRESETS = [
    '#2563eb',
    '#7c3aed',
    '#db2777',
    '#ea580c',
    '#059669',
    '#0891b2',
    '#4f46e5',
    '#c026d3',
    '#ca8a04',
    '#0d9488',
];

const MODULE_ID = 'dev-user-group-management';
/** Placeholder Select First Load bila kosong (buka halaman welcome). */
const FIRST_LOAD_EMPTY_PLACEHOLDER = '(tidak ada — buka welcome)';
/** Placeholder filter pencarian picklist modul. */
const MODULE_PICK_FILTER_PLACEHOLDER = 'Cari modul…';

// Dispatcher API + RBAC + notifikasi + formatter + auth + tema
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatDateTime, formatUserFacingError } = useUtils();
const auth = useAuthStore();
const theme = useThemeStore();

/** Bahasa JSON untuk CodeMirror meta. */
const jsonLang = json();
/** Linter JSON untuk CodeMirror meta. */
const jsonLinter = jsonParseLinter();

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Palet warna avatar inisial. */
const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#059669', '#0891b2', '#4f46e5', '#c026d3'];

/** Warna avatar dari hash nama. */
function avatarColor(name) {
    const s = String(name || '?');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

/** Inisial 1–2 huruf dari nama. */
function initials(row) {
    const n = String(row?.nama || row?.username || '?').trim();
    const parts = n.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return n.slice(0, 2).toUpperCase();
}

/** Tone badge status akun. */
function statusTone(key) {
    if (key === 'aktif') return 'green';
    if (key === 'pending') return 'amber';
    return 'red';
}

/** Daftar group baris tabel (array API atau fallback string). */
function rowGroups(data) {
    if (Array.isArray(data?.groups) && data.groups.length > 0) return data.groups;
    const names = String(data?.group_names || '').split(',').map((s) => s.trim()).filter(Boolean);
    return names.map((name) => ({ group_id: name, name }));
}

/** Chip group yang ditampilkan di sel (maks 3). */
function visibleRowGroups(data) {
    return rowGroups(data).slice(0, GROUP_CHIP_VISIBLE);
}

/** Jumlah group tersembunyi di luar 3 chip pertama. */
function overflowGroupCount(data) {
    const n = rowGroups(data).length;
    return n > GROUP_CHIP_VISIBLE ? n - GROUP_CHIP_VISIBLE : 0;
}

/** Meta object → string JSON untuk textarea. */
function metaToJsonString(meta) {
    if (meta == null) return '';
    if (typeof meta === 'string') {
        const t = meta.trim();
        if (!t || t === '{}') return '';
        try {
            return JSON.stringify(JSON.parse(t), null, 2);
        } catch {
            return t;
        }
    }
    if (typeof meta === 'object' && Object.keys(meta).length === 0) return '';
    try {
        return JSON.stringify(meta, null, 2);
    } catch {
        return '';
    }
}

// ── Tab utama ──
/** Tab aktif: user | group. */
const mainTab = ref('user');

// ── Statistik ──
/** Ringkasan KPI kartu atas. */
const stats = ref({
    total_user: 0,
    user_aktif: 0,
    user_aktif_pct: 0,
    total_group: 0,
    total_admin: 0,
    admin_pct: 0,
    menunggu_aktivasi: 0,
});

// ── List user ──
/** Baris tabel user. */
const users = ref([]);
/** Total record server-side. */
const total = ref(0);
/** Halaman aktif (1-based). */
const page = ref(1);
/** Ukuran halaman. */
const limit = ref(25);
/** Spinner muat user. */
const loadingUsers = ref(false);
/** Keyword input toolbar. */
const keyword = ref('');
/** Keyword diterapkan (highlight). */
const appliedKeyword = ref('');
/** Filter status akun (aktif/nonaktif/pending/admin). */
const filterStatus = ref(null);
/** Filter group. */
const filterGroup = ref(null);
/** Filter admin framework (null|0|1). */
const filterIsAdmin = ref(null);
/** Filter email: null | yes | no. */
const filterHasEmail = ref(null);
/** Filter login: null | yes | no. */
const filterLoginState = ref(null);
/** Sort field tabel user. */
const userSortField = ref('nama');
/** Sort order PrimeVue (1 asc, -1 desc). */
const userSortOrder = ref(1);
/** Drawer filter user terbuka. */
const userFilterDrawerVisible = ref(false);
/** Draft status di drawer filter user. */
const draftUserStatus = ref(null);
/** Draft group di drawer. */
const draftUserGroup = ref(null);
/** Draft isadmin di drawer. */
const draftUserIsAdmin = ref(null);
/** Draft has_email di drawer. */
const draftUserHasEmail = ref(null);
/** Draft login_state di drawer. */
const draftUserLoginState = ref(null);
/** Pesan error halaman. */
const pageError = ref('');

/** Offset untuk nomor baris + paginator. */
const first = computed(() => (page.value - 1) * limit.value);

/** Opsi status akun di drawer filter. */
const userStatusFilterOptions = [
    { label: 'Semua status', value: null },
    { label: 'Aktif', value: 'aktif' },
    { label: 'Nonaktif', value: 'nonaktif' },
    { label: 'Menunggu aktivasi', value: 'pending' },
    { label: 'Administrator', value: 'admin' },
];

/** Opsi ya/tidak/semua untuk filter tri-state. */
const presenceFilterOptions = [
    { label: 'Semua', value: null },
    { label: 'Ada', value: 'yes' },
    { label: 'Tidak / kosong', value: 'no' },
];

/** Opsi admin framework. */
const isAdminFilterOptions = [
    { label: 'Semua', value: null },
    { label: 'Ya', value: 1 },
    { label: 'Tidak', value: 0 },
];

/** Jumlah kriteria filter user aktif. */
const userActiveFilterCount = computed(() => {
    let n = 0;
    if (filterStatus.value) n += 1;
    if (filterGroup.value) n += 1;
    if (filterIsAdmin.value !== null && filterIsAdmin.value !== undefined) n += 1;
    if (filterHasEmail.value) n += 1;
    if (filterLoginState.value) n += 1;
    return n;
});

// ── List group ──
/** Daftar group (halaman tabel). */
const groups = ref([]);
/** Opsi group untuk form (picklist, limit tinggi). */
const groupsOptions = ref([]);
/** Total group server-side. */
const totalGroups = ref(0);
/** Halaman group 1-based. */
const groupPage = ref(1);
/** Limit per halaman group. */
const groupLimit = ref(25);
/** Spinner muat group. */
const loadingGroups = ref(false);
/** Keyword pencarian group. */
const groupKeyword = ref('');
/** Keyword group diterapkan. */
const appliedGroupKeyword = ref('');
/** Filter status group (null|aktif|nonaktif). */
const groupFilterStatus = ref(null);
/** Filter level group. */
const groupFilterLevel = ref(null);
/** Filter keanggotaan: null | yes | no. */
const groupFilterMembers = ref(null);
/** Sort field tabel group. */
const groupSortField = ref('name');
/** Sort order group (1 / -1). */
const groupSortOrder = ref(1);
/** Drawer filter group terbuka. */
const groupFilterDrawerVisible = ref(false);
/** Draft status filter group. */
const draftGroupStatus = ref(null);
/** Draft level filter group. */
const draftGroupLevel = ref(null);
/** Draft members filter group. */
const draftGroupMembers = ref(null);

/** Offset group untuk nomor baris + paginator. */
const groupFirst = computed(() => (groupPage.value - 1) * groupLimit.value);

/** Opsi Select filter group (dari picklist). */
const groupFilterOptions = computed(() => [
    { label: 'Semua Group', value: null },
    ...groupsOptions.value.map((g) => ({ label: g.name, value: g.group_id })),
]);

/** Jumlah kriteria filter group aktif. */
const groupActiveFilterCount = computed(() => {
    let n = 0;
    if (groupFilterStatus.value) n += 1;
    if (groupFilterLevel.value !== null && groupFilterLevel.value !== undefined) n += 1;
    if (groupFilterMembers.value) n += 1;
    return n;
});

/** Opsi level group. */
const levelOptions = [
    { label: '0 — Umum', value: 0 },
    { label: '1 — Operasional', value: 1 },
    { label: '2 — Manajerial', value: 2 },
    { label: '3 — Administrator', value: 3 },
    { label: '4 — Super Admin', value: 4 },
];

/** Opsi level untuk filter (dengan Semua). */
const levelFilterOptions = [
    { label: 'Semua level', value: null },
    ...levelOptions,
];

/** Opsi status aktif/nonaktif (Select form). */
const activeOptions = [
    { label: 'Aktif', value: 1 },
    { label: 'Nonaktif', value: 0 },
];

/** Opsi status group di filter drawer. */
const groupStatusFilterOptions = [
    { label: 'Semua status', value: null },
    { label: 'Aktif', value: 'aktif' },
    { label: 'Nonaktif', value: 'nonaktif' },
];

/** Opsi filter jumlah member. */
const membersFilterOptions = [
    { label: 'Semua', value: null },
    { label: 'Ada anggota', value: 'yes' },
    { label: 'Tanpa anggota', value: 'no' },
];

// ── Modal user (detail / edit / create) ──
/** Modal user terbuka. */
const userDrawerVisible = ref(false);
/** Key remount modal user. */
const userDrawerKey = ref(0);
/** Mode modal: view | edit | create. */
const userDrawerMode = ref('view');
/** Ref Popover daftar lengkap group di sel tabel. */
const groupsPopoverRef = ref(null);
/** Daftar group yang ditampilkan di Popover overflow. */
const groupsPopoverList = ref([]);
/** Tab internal form user (bukan Tabs bersarang). */
const userFormTab = ref('biodata');
/** Opsi navigasi section form user. */
const userFormTabOptions = [
    { label: 'Biodata', value: 'biodata', icon: 'pi pi-user' },
    { label: 'Group', value: 'membership', icon: 'pi pi-sitemap' },
    { label: 'Data Tambahan', value: 'param', icon: 'pi pi-list' },
    { label: 'Meta', value: 'meta', icon: 'pi pi-code' },
    { label: 'Password', value: 'password', icon: 'pi pi-lock' },
];
/** Data detail view mode. */
const viewUser = ref(null);
/** Spinner muat detail user. */
const viewUserLoading = ref(false);
/** Form user lengkap. */
const userForm = ref(emptyUserForm());
/** Spinner simpan user. */
const userSaving = ref(false);
/** Spinner hapus group dari detail. */
const groupRemoveLoading = ref(false);
/** Error validasi form user. */
const userFormError = ref('');
/** Error JSON meta. */
const metaJsonError = ref('');
/** Opsi Select First Load user (param10). */
const firstLoadModuleOptions = ref([]);
/** Spinner muat picklist First Load user. */
const loadingFirstLoadModules = ref(false);
/** Opsi Select First Load group (meta.first_load_module). */
const groupFirstLoadModuleOptions = ref([]);
/** Spinner muat picklist First Load group. */
const loadingGroupFirstLoadModules = ref(false);

// ── Modal update password (scope username / group) ──
/** Modal update password terbuka. */
const showPasswordDialog = ref(false);
/** Key remount modal password. */
const passwordDialogKey = ref(0);
/** Form update password massal/terarah. */
const passwordForm = ref({
    scope: 'username',
    group_id: [],
    username: '',
    new_password: '',
    confirm_password: '',
});
/** Spinner submit update password. */
const passwordLoading = ref(false);
/** Error validasi / API di dialog password. */
const passwordFormError = ref('');
/** Opsi scope update password. */
const passwordScopeOptions = [
    { label: 'Username tertentu', value: 'username' },
    { label: 'Per group', value: 'group' },
];

/** Judul modal user. */
const userDrawerTitle = computed(() => {
    if (userDrawerMode.value === 'view') return 'Detail Pengguna';
    if (userDrawerMode.value === 'create') return 'Tambah Pengguna';
    return 'Edit Pengguna';
});

/** Subjudul modal user. */
const userDrawerSubtitle = computed(() => {
    if (userDrawerMode.value === 'view') {
        return viewUser.value?.nama || viewUser.value?.username || 'Informasi akun pengguna';
    }
    if (userDrawerMode.value === 'create') return 'Lengkapi formulir untuk menambah pengguna';
    return userForm.value.nama || userForm.value.username || 'Ubah data pengguna';
});

/** Ikon header modal user. */
const userDrawerIcon = computed(() => {
    if (userDrawerMode.value === 'view') return 'pi pi-user';
    if (userDrawerMode.value === 'create') return 'pi pi-user-plus';
    return 'pi pi-pencil';
});

/** URL avatar form edit. */
const userAvatarUrl = computed(() => resolveStorageUrlForBrowser(userForm.value.avatar));

/** URL avatar detail view. */
const viewUserAvatarUrl = computed(() => resolveStorageUrlForBrowser(viewUser.value?.avatar));

/** Status label/tone untuk detail view. */
const viewUserStatus = computed(() => {
    const u = viewUser.value;
    if (!u) return { label: '—', tone: 'gray' };
    const active = Number(u.active) === 1;
    if (active) return { label: 'Aktif', tone: 'green' };
    if (u.last_login === null || u.last_login === undefined) return { label: 'Menunggu', tone: 'amber' };
    return { label: 'Nonaktif', tone: 'red' };
});

/** Form kosong user baru. */
function emptyUserForm() {
    return {
        user_id: '',
        nama: '',
        username: '',
        email: '',
        no_hp: '',
        nik: '',
        avatar: '',
        password: '',
        confirm_password: '',
        active: true,
        isadmin: false,
        group_ids: [],
        metaJson: '',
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
    };
}

// ── Modal form group ──
/** Modal form group terbuka. */
const groupDrawerVisible = ref(false);
/** Key remount modal group. */
const groupDrawerKey = ref(0);
/** Form group. */
const groupForm = ref(emptyGroupForm());
/** Spinner simpan group. */
const groupSaving = ref(false);

/** Judul modal group. */
const groupDrawerTitle = computed(() => (groupForm.value._mode === 'edit' ? 'Edit Group' : 'Tambah Group'));

/** Subjudul modal group. */
const groupDrawerSubtitle = computed(() =>
    groupForm.value._mode === 'edit'
        ? groupForm.value.name || 'Ubah data group'
        : 'Lengkapi formulir untuk menambah group',
);

/** Ikon header modal group. */
const groupDrawerIcon = computed(() => (groupForm.value._mode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'));

/** Modal daftar anggota group terbuka. */
const groupMembersVisible = ref(false);
/** Group yang sedang dilihat anggotanya. */
const groupMembersTarget = ref(null);
/** Baris anggota group (halaman aktif). */
const groupMembers = ref([]);
/** Total anggota group (server). */
const groupMembersTotal = ref(0);
/** Halaman aktif daftar anggota (1-based). */
const groupMembersPage = ref(1);
/** Ukuran halaman daftar anggota. */
const GROUP_MEMBERS_PAGE_SIZE = 20;
/** Spinner muat anggota group. */
const loadingGroupMembers = ref(false);

/** Offset nomor baris anggota. */
const groupMembersFirst = computed(() => (groupMembersPage.value - 1) * GROUP_MEMBERS_PAGE_SIZE);

/** Tampilkan paginator bila total > ukuran halaman. */
const groupMembersShowPaginator = computed(() => groupMembersTotal.value > GROUP_MEMBERS_PAGE_SIZE);

/** Judul modal anggota. */
const groupMembersTitle = computed(() =>
    groupMembersTarget.value?.name ? `Anggota: ${groupMembersTarget.value.name}` : 'Anggota Group',
);

/** Subjudul modal anggota. */
const groupMembersSubtitle = computed(() => {
    const total = groupMembersTotal.value;
    if (total <= 0) return 'Belum ada anggota';
    return `${total} anggota`;
});

// ── Modal otoritas user / group ──
/** Modal otoritas terbuka. */
const otoritasVisible = ref(false);
/** Subjek otoritas yang sedang dilihat. */
const otoritasSubject = ref(null);
/** Daftar modul otoritas. */
const otoritasModules = ref([]);
/** Flag admin framework (akses penuh). */
const otoritasIsAdmin = ref(false);
/** Catatan khusus (mis. admin). */
const otoritasNote = ref('');
/** Spinner muat otoritas. */
const loadingOtoritas = ref(false);
/** Keyword filter di modal otoritas. */
const otoritasKeyword = ref('');
/** Module_id yang dibuka (accordion sederhana). */
const otoritasExpanded = ref({});

/** Judul modal otoritas. */
const otoritasTitle = computed(() => {
    const s = otoritasSubject.value;
    if (!s) return 'Otoritas';
    return s.type === 'group' ? `Otoritas Group` : `Otoritas Pengguna`;
});

/** Subjudul modal otoritas. */
const otoritasSubtitle = computed(() => {
    const s = otoritasSubject.value;
    if (!s) return '';
    if (s.type === 'group') return s.name || s.id;
    return s.name ? `${s.name}${s.username ? ` (@${s.username})` : ''}` : s.id;
});

/** Modul tersaring keyword. */
const otoritasFilteredModules = computed(() => {
    const q = String(otoritasKeyword.value || '').trim().toLowerCase();
    const rows = otoritasModules.value || [];
    if (!q) return rows;
    return rows.filter((m) => {
        const hay = `${m.name || ''} ${m.module_id || ''} ${(m.actions || []).map((a) => a.action_id).join(' ')}`.toLowerCase();
        return hay.includes(q);
    });
});

/** Form kosong group. */
function emptyGroupForm() {
    return {
        group_id: '',
        name: '',
        description: '',
        level: 0,
        active: 1,
        color: DEFAULT_GROUP_COLOR,
        first_load_module: '',
        _mode: 'create',
    };
}

/** Normalisasi hex warna group untuk tag/form (#rrggbb). */
function normalizeGroupColorUi(raw, fallback = DEFAULT_GROUP_COLOR) {
    let s = String(raw ?? '').trim().toLowerCase();
    if (!s) return fallback;
    if (!s.startsWith('#')) s = `#${s}`;
    if (/^#[0-9a-f]{3}$/.test(s)) {
        return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    }
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    return fallback;
}

/** Model ColorPicker (tanpa #) ↔ form.color (#rrggbb). */
const groupFormColorPicker = computed({
    get() {
        return String(groupForm.value.color || DEFAULT_GROUP_COLOR).replace(/^#/, '');
    },
    set(val) {
        groupForm.value.color = normalizeGroupColorUi(val);
    },
});

/** Pilih warna dari palette cepat. */
function setGroupColorPreset(hex) {
    groupForm.value.color = normalizeGroupColorUi(hex);
}

// ── Menu aksi ──
/** Ref menu user. */
const userMenuRef = ref(null);
/** Target menu user. */
const userMenuTarget = ref(null);
/** Item menu user. */
const userMenuItems = computed(() => [
    {
        label: 'Edit',
        icon: 'pi pi-pencil',
        command: () => openUserEdit(userMenuTarget.value),
        visible: can('user_update'),
    },
    {
        label: Number(userMenuTarget.value?.active) === 1 ? 'Nonaktifkan' : 'Aktifkan',
        icon: Number(userMenuTarget.value?.active) === 1 ? 'pi pi-ban' : 'pi pi-check',
        command: () => toggleUserActive(userMenuTarget.value),
        visible: can('user_delete') || can('user_activate'),
    },
]);

/** Ref menu group. */
const groupMenuRef = ref(null);
/** Target menu group. */
const groupMenuTarget = ref(null);
/** Item menu group. */
const groupMenuItems = computed(() => [
    {
        label: 'Edit',
        icon: 'pi pi-pencil',
        command: () => openGroupEdit(groupMenuTarget.value),
        visible: can('group_update'),
    },
    {
        label: 'Hapus',
        icon: 'pi pi-trash',
        command: () => deleteGroup(groupMenuTarget.value),
        visible: can('group_delete'),
    },
]);

/** Muat statistik KPI. */
async function loadStats() {
    try {
        const res = await module(MODULE_ID, 'stats', 'summary', {});
        const row = res.result?.result ?? res.result ?? {};
        stats.value = {
            total_user: Number(row.total_user ?? 0),
            user_aktif: Number(row.user_aktif ?? 0),
            user_aktif_pct: Number(row.user_aktif_pct ?? 0),
            total_group: Number(row.total_group ?? 0),
            total_admin: Number(row.total_admin ?? 0),
            admin_pct: Number(row.admin_pct ?? 0),
            menunggu_aktivasi: Number(row.menunggu_aktivasi ?? 0),
        };
    } catch {
        /* non-blocking */
    }
}

/** Muat daftar user. */
async function loadUsers() {
    loadingUsers.value = true;
    pageError.value = '';
    try {
        const payload = {
            page: page.value,
            limit: limit.value,
            keyword: keyword.value,
            sortField: userSortField.value || 'nama',
            sortOrder: userSortOrder.value ?? 1,
        };
        const statusVal = filterStatus.value;
        if (statusVal) payload.active = statusVal;
        if (filterGroup.value) payload.group_id = filterGroup.value;
        if (filterIsAdmin.value !== null && filterIsAdmin.value !== undefined) {
            payload.isadmin = filterIsAdmin.value;
        }
        if (filterHasEmail.value) payload.has_email = filterHasEmail.value;
        if (filterLoginState.value) payload.login_state = filterLoginState.value;

        const res = await module(MODULE_ID, 'user', 'list', payload);
        users.value = unwrapList(res.result);
        total.value = Number(res.total ?? res.result?.total ?? 0);
        appliedKeyword.value = keyword.value;
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        users.value = [];
        total.value = 0;
    } finally {
        loadingUsers.value = false;
    }
}

/** Muat daftar group (paginated untuk tabel). */
async function loadGroups() {
    loadingGroups.value = true;
    try {
        const payload = {
            keyword: groupKeyword.value,
            page: groupPage.value,
            limit: groupLimit.value,
            sortField: groupSortField.value || 'name',
            sortOrder: groupSortOrder.value ?? 1,
        };
        if (groupFilterStatus.value) payload.active = groupFilterStatus.value;
        if (groupFilterLevel.value !== null && groupFilterLevel.value !== undefined) {
            payload.level = groupFilterLevel.value;
        }
        if (groupFilterMembers.value) payload.members = groupFilterMembers.value;

        const res = await module(MODULE_ID, 'group', 'list', payload);
        groups.value = unwrapList(res.result);
        totalGroups.value = Number(res.total ?? res.result?.total ?? 0);
        appliedGroupKeyword.value = groupKeyword.value;
    } catch (e) {
        toast.error(formatUserFacingError(e));
        groups.value = [];
        totalGroups.value = 0;
    } finally {
        loadingGroups.value = false;
    }
}

/** Muat opsi group untuk filter/form (bukan halaman tabel). */
async function loadGroupsOptions() {
    try {
        const res = await module(MODULE_ID, 'group', 'list', {
            keyword: '',
            page: 1,
            limit: 500,
        });
        groupsOptions.value = unwrapList(res.result);
    } catch {
        groupsOptions.value = [];
    }
}

/** Muat ulang semua. */
async function refreshAll() {
    await Promise.all([loadStats(), loadUsers(), loadGroups(), loadGroupsOptions()]);
    if (mainTab.value === 'group') {
        await loadGroupFirstLoadModuleCatalog();
    }
}

/** Cari user. */
function onSearchUsers() {
    page.value = 1;
    loadUsers();
}

/** Buka Popover daftar lengkap group untuk baris tabel. */
function showGroupsPopover(event, data) {
    groupsPopoverList.value = rowGroups(data);
    groupsPopoverRef.value?.toggle(event);
}

/** Sort server-side tabel user. */
function onUserSort(event) {
    userSortField.value = event.sortField || 'nama';
    userSortOrder.value = event.sortOrder == null || event.sortOrder === 0 ? 1 : event.sortOrder;
    page.value = 1;
    loadUsers();
}

/** Buka drawer filter user (salin draft). */
function openUserFilterDrawer() {
    draftUserStatus.value = filterStatus.value;
    draftUserGroup.value = filterGroup.value;
    draftUserIsAdmin.value = filterIsAdmin.value;
    draftUserHasEmail.value = filterHasEmail.value;
    draftUserLoginState.value = filterLoginState.value;
    userFilterDrawerVisible.value = true;
}

/** Terapkan draft filter user. */
function applyUserDraftFilters() {
    filterStatus.value = draftUserStatus.value;
    filterGroup.value = draftUserGroup.value;
    filterIsAdmin.value = draftUserIsAdmin.value;
    filterHasEmail.value = draftUserHasEmail.value;
    filterLoginState.value = draftUserLoginState.value;
    userFilterDrawerVisible.value = false;
    page.value = 1;
    loadUsers();
}

/** Reset filter user. */
function resetUserFilters() {
    draftUserStatus.value = null;
    draftUserGroup.value = null;
    draftUserIsAdmin.value = null;
    draftUserHasEmail.value = null;
    draftUserLoginState.value = null;
    filterStatus.value = null;
    filterGroup.value = null;
    filterIsAdmin.value = null;
    filterHasEmail.value = null;
    filterLoginState.value = null;
    userFilterDrawerVisible.value = false;
    page.value = 1;
    loadUsers();
}

/** Paginator user. */
function onPage(event) {
    page.value = event.page + 1;
    limit.value = event.rows;
    loadUsers();
}

/** Cari group. */
function onSearchGroups() {
    groupPage.value = 1;
    loadGroups();
}

/** Sort server-side tabel group. */
function onGroupSort(event) {
    groupSortField.value = event.sortField || 'name';
    groupSortOrder.value = event.sortOrder == null || event.sortOrder === 0 ? 1 : event.sortOrder;
    groupPage.value = 1;
    loadGroups();
}

/** Buka drawer filter group. */
function openGroupFilterDrawer() {
    draftGroupStatus.value = groupFilterStatus.value;
    draftGroupLevel.value = groupFilterLevel.value;
    draftGroupMembers.value = groupFilterMembers.value;
    groupFilterDrawerVisible.value = true;
}

/** Terapkan draft filter group. */
function applyGroupDraftFilters() {
    groupFilterStatus.value = draftGroupStatus.value;
    groupFilterLevel.value = draftGroupLevel.value;
    groupFilterMembers.value = draftGroupMembers.value;
    groupFilterDrawerVisible.value = false;
    groupPage.value = 1;
    loadGroups();
}

/** Reset filter group. */
function resetGroupFilters() {
    draftGroupStatus.value = null;
    draftGroupLevel.value = null;
    draftGroupMembers.value = null;
    groupFilterStatus.value = null;
    groupFilterLevel.value = null;
    groupFilterMembers.value = null;
    groupFilterDrawerVisible.value = false;
    groupPage.value = 1;
    loadGroups();
}

/** Paginator group. */
function onGroupPage(event) {
    groupPage.value = event.page + 1;
    groupLimit.value = event.rows;
    loadGroups();
}

/** Ganti section form user di drawer. */
function setUserFormTab(tab) {
    userFormTab.value = String(tab || 'biodata');
}

/** Apakah group_id sudah terpilih di form user. */
function isUserGroupChecked(groupId) {
    return (userForm.value.group_ids || []).includes(groupId);
}

/** Toggle keanggotaan group di form user. */
function toggleUserGroup(groupId, checked) {
    const ids = Array.isArray(userForm.value.group_ids) ? [...userForm.value.group_ids] : [];
    if (checked) {
        if (!ids.includes(groupId)) ids.push(groupId);
    } else {
        const i = ids.indexOf(groupId);
        if (i >= 0) ids.splice(i, 1);
    }
    userForm.value.group_ids = ids;
}

/** Muat picklist modul First Load group (hanya modul aktif). */
async function loadGroupFirstLoadModules() {
    loadingGroupFirstLoadModules.value = true;
    try {
        const res = await module(MODULE_ID, 'group', 'firstloadmodules', {
            group_id: groupForm.value.group_id || '',
            first_load_module: groupForm.value.first_load_module || '',
        });
        groupFirstLoadModuleOptions.value = unwrapList(res.result);
        const cur = String(groupForm.value.first_load_module || '').trim();
        if (cur && !groupFirstLoadModuleOptions.value.some((m) => m.module_id === cur)) {
            groupForm.value.first_load_module = '';
        }
    } catch (e) {
        groupFirstLoadModuleOptions.value = [];
        toast.error(formatUserFacingError(e));
    } finally {
        loadingGroupFirstLoadModules.value = false;
    }
}

/** Muat katalog modul aktif untuk kolom First Load group. */
async function loadGroupFirstLoadModuleCatalog() {
    try {
        const res = await module(MODULE_ID, 'group', 'firstloadmodules', { group_id: '' });
        groupFirstLoadModuleOptions.value = unwrapList(res.result);
    } catch (e) {
        groupFirstLoadModuleOptions.value = [];
    }
}

/** Muat picklist modul First Load menurut user_id + group_ids (+ isadmin). */
async function loadFirstLoadModules() {
    // Jangan blok diam-diam: action baru mungkin belum ada di hash permission sesi
    if (!can('user_firstloadmodules') && !can('user_update') && !can('user_get')) {
        firstLoadModuleOptions.value = [];
        return;
    }
    loadingFirstLoadModules.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'firstloadmodules', {
            user_id: userForm.value.user_id || '',
            group_ids: Array.isArray(userForm.value.group_ids) ? [...userForm.value.group_ids] : [],
            isadmin: userForm.value.isadmin ? 1 : 0,
            current_module_id: userForm.value.param10 || '',
        });
        firstLoadModuleOptions.value = unwrapList(res.result);
        // Kosongkan jika modul tersimpan sudah di luar otoritas (dan bukan nilai yang di-include API)
        const cur = String(userForm.value.param10 || '').trim();
        if (cur && !firstLoadModuleOptions.value.some((m) => m.module_id === cur)) {
            userForm.value.param10 = '';
        }
    } catch (e) {
        firstLoadModuleOptions.value = [];
        toast.error(formatUserFacingError(e));
    } finally {
        loadingFirstLoadModules.value = false;
    }
}

/** Validasi meta JSON saat mengetik di editor. */
watch(
    () => userForm.value.metaJson,
    (raw) => {
        const t = typeof raw === 'string' ? raw.trim() : '';
        if (!t) {
            metaJsonError.value = '';
            return;
        }
        try {
            const parsed = JSON.parse(t);
            if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
                metaJsonError.value = 'Meta harus berupa objek JSON (bukan array).';
                return;
            }
            metaJsonError.value = '';
        } catch (e) {
            metaJsonError.value = 'JSON tidak valid: ' + (e?.message || 'Format salah');
        }
    },
);

/** Muat ulang First Load saat group / admin berubah di form edit/create. */
watch(
    () => [
        userDrawerMode.value,
        userFormTab.value,
        userForm.value.user_id,
        userForm.value.isadmin,
        ...(userForm.value.group_ids || []),
    ],
    () => {
        if (userDrawerMode.value !== 'edit' && userDrawerMode.value !== 'create') return;
        // Muat saat tab Param dibuka atau saat otoritas berubah
        if (userFormTab.value === 'param' || userForm.value.group_ids?.length || userForm.value.isadmin) {
            loadFirstLoadModules();
        }
    },
);

/** Muat picklist First Load group saat modal group dibuka. */
watch(groupDrawerVisible, (visible) => {
    if (visible) {
        void loadGroupFirstLoadModules();
    }
});

/** Muat katalog First Load group saat tab Group aktif. */
watch(mainTab, (tab) => {
    if (tab === 'group') {
        void loadGroupFirstLoadModuleCatalog();
    }
});

/** Isi form edit dari objek detail API. */
function populateUserFormFromDetail(u) {
    const gidFromIds = Array.isArray(u.group_ids) ? u.group_ids.map((x) => String(x)) : [];
    const gidFromGroups = Array.isArray(u.groups) ? u.groups.map((g) => String(g.group_id)) : [];
    userForm.value = {
        user_id: u.user_id,
        nama: u.nama ?? '',
        username: u.username ?? '',
        email: u.email ?? '',
        no_hp: u.no_hp ?? '',
        nik: u.nik ?? '',
        avatar: u.avatar ?? '',
        password: '',
        confirm_password: '',
        active: Number(u.active) === 1,
        isadmin: Number(u.isadmin) === 1,
        group_ids: gidFromIds.length > 0 ? gidFromIds : gidFromGroups,
        metaJson: metaToJsonString(u.meta),
        param01: u.param01 ?? '',
        param02: u.param02 ?? '',
        param03: u.param03 ?? '',
        param04: u.param04 ?? '',
        param05: u.param05 ?? '',
        param06: u.param06 ?? '',
        param07: u.param07 ?? '',
        param08: u.param08 ?? '',
        param09: u.param09 ?? '',
        param10: u.param10 ?? '',
    };
}

/** Muat detail user untuk drawer view. */
async function loadUserDetail(userId) {
    viewUserLoading.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'get', { user_id: userId });
        viewUser.value = res.result?.result ?? res.result;
    } catch (e) {
        toast.error(formatUserFacingError(e));
        viewUser.value = null;
    } finally {
        viewUserLoading.value = false;
    }
}

/** Buka modal view detail user. */
async function openUserView(row) {
    if (!row?.user_id) return;
    userDrawerMode.value = 'view';
    viewUser.value = null;
    userFormError.value = '';
    userDrawerKey.value += 1;
    userDrawerVisible.value = true;
    await loadUserDetail(row.user_id);
}

/** Buka modal tambah user. */
function openUserCreate() {
    userDrawerMode.value = 'create';
    viewUser.value = null;
    userForm.value = emptyUserForm();
    userFormTab.value = 'biodata';
    userFormError.value = '';
    metaJsonError.value = '';
    userDrawerKey.value += 1;
    userDrawerVisible.value = true;
    if (groupsOptions.value.length === 0) loadGroupsOptions();
}

/** Isi form dari detail API lalu buka modal edit. */
async function openUserEdit(row) {
    if (!row?.user_id) return;
    try {
        if (groupsOptions.value.length === 0) await loadGroupsOptions();
        const res = await module(MODULE_ID, 'user', 'get', { user_id: row.user_id });
        const u = res.result?.result ?? res.result;
        populateUserFormFromDetail(u);
        userDrawerMode.value = 'edit';
        userFormTab.value = 'biodata';
        userFormError.value = '';
        metaJsonError.value = '';
        userDrawerKey.value += 1;
        userDrawerVisible.value = true;
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Dari view → mode edit biodata. */
function switchViewToEdit() {
    if (!viewUser.value) return;
    populateUserFormFromDetail(viewUser.value);
    userDrawerMode.value = 'edit';
    userFormTab.value = 'biodata';
    userFormError.value = '';
}

/** Dari view → mode edit keanggotaan group. */
function switchViewToMembership() {
    if (!viewUser.value) return;
    populateUserFormFromDetail(viewUser.value);
    userDrawerMode.value = 'edit';
    userFormTab.value = 'membership';
    userFormError.value = '';
}

/** Hapus satu group dari detail view (setgroups). */
async function removeUserGroupFromDetail(groupId) {
    if (!viewUser.value?.user_id || !can('user_update')) return;
    const currentGroups = Array.isArray(viewUser.value.groups) ? viewUser.value.groups : [];
    const newIds = currentGroups.filter((g) => g.group_id !== groupId).map((g) => g.group_id);
    groupRemoveLoading.value = true;
    try {
        await module(MODULE_ID, 'user', 'setgroups', {
            user_id: viewUser.value.user_id,
            group_ids: newIds,
        });
        toast.success('Keanggotaan group diperbarui.');
        await Promise.all([loadUserDetail(viewUser.value.user_id), loadUsers(), loadStats()]);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        groupRemoveLoading.value = false;
    }
}

/** Validasi meta JSON di form. */
function parseMetaPayload() {
    const raw = String(userForm.value.metaJson ?? '').trim();
    if (!raw) {
        metaJsonError.value = '';
        return null;
    }
    try {
        const parsed = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            metaJsonError.value = 'Meta harus berupa objek JSON (bukan array).';
            throw new Error(metaJsonError.value);
        }
        metaJsonError.value = '';
        return parsed;
    } catch (e) {
        if (!metaJsonError.value) {
            metaJsonError.value = 'JSON tidak valid.';
        }
        throw e;
    }
}

/** Buka dialog update password (username / group). */
function openPasswordDialog() {
    if (!can('password_update')) return;
    passwordFormError.value = '';
    passwordForm.value = {
        scope: 'username',
        group_id: [],
        username: '',
        new_password: '',
        confirm_password: '',
    };
    passwordDialogKey.value += 1;
    if (groupsOptions.value.length === 0) loadGroupsOptions();
    showPasswordDialog.value = true;
}

/** Submit update password ke API. */
async function submitPasswordUpdate() {
    if (!can('password_update')) return;
    const f = passwordForm.value;
    passwordFormError.value = '';

    if (!f.new_password || f.new_password.length < 6) {
        passwordFormError.value = 'Kata sandi baru minimal 6 karakter.';
        return;
    }
    if (f.new_password !== f.confirm_password) {
        passwordFormError.value = 'Konfirmasi kata sandi tidak cocok.';
        return;
    }
    if (f.scope === 'group' && (!Array.isArray(f.group_id) || f.group_id.length === 0)) {
        passwordFormError.value = 'Pilih minimal satu group.';
        return;
    }
    if (f.scope === 'username' && !f.username?.trim()) {
        passwordFormError.value = 'Username wajib diisi.';
        return;
    }

    passwordLoading.value = true;
    try {
        const payload = {
            new_password: f.new_password,
            scope: f.scope,
        };
        if (f.scope === 'group') {
            payload.group_id = Array.isArray(f.group_id) ? f.group_id : [f.group_id];
        }
        if (f.scope === 'username') {
            payload.username = f.username.trim();
        }

        const res = await module(MODULE_ID, 'password', 'update', payload);
        const row = res.result?.result ?? res.result;
        const count = Number(row?.updated_count ?? 0);

        showPasswordDialog.value = false;
        toast.success(`Kata sandi berhasil diubah untuk ${count} pengguna`);
    } catch (e) {
        passwordFormError.value = formatUserFacingError(e);
        toast.error(passwordFormError.value);
    } finally {
        passwordLoading.value = false;
    }
}

/** Simpan form user lengkap. */
async function saveUser() {
    if (!can('user_update')) return;
    userFormError.value = '';

    if (!userForm.value.nama?.trim()) {
        userFormError.value = 'Nama lengkap wajib diisi.';
        userFormTab.value = 'biodata';
        return;
    }
    if (!userForm.value.username?.trim()) {
        userFormError.value = 'Username wajib diisi.';
        userFormTab.value = 'biodata';
        return;
    }
    if (!userForm.value.user_id) {
        if (!userForm.value.password) {
            userFormError.value = 'Kata sandi wajib untuk pengguna baru.';
            userFormTab.value = 'password';
            return;
        }
        if (userForm.value.password.length < 6) {
            userFormError.value = 'Kata sandi minimal 6 karakter.';
            userFormTab.value = 'password';
            return;
        }
        if (userForm.value.password !== userForm.value.confirm_password) {
            userFormError.value = 'Konfirmasi kata sandi tidak cocok.';
            userFormTab.value = 'password';
            return;
        }
    } else if (userForm.value.password) {
        if (userForm.value.password.length < 6) {
            userFormError.value = 'Kata sandi minimal 6 karakter.';
            userFormTab.value = 'password';
            return;
        }
        if (userForm.value.password !== userForm.value.confirm_password) {
            userFormError.value = 'Konfirmasi kata sandi tidak cocok.';
            userFormTab.value = 'password';
            return;
        }
    }

    let metaPayload;
    try {
        metaPayload = parseMetaPayload();
    } catch {
        userFormError.value = metaJsonError.value || 'Meta tidak valid.';
        userFormTab.value = 'meta';
        return;
    }

    userSaving.value = true;
    try {
        const f = userForm.value;
        const payload = {
            user_id: f.user_id,
            nama: f.nama,
            username: f.username,
            email: f.email,
            no_hp: f.no_hp,
            nik: f.nik,
            avatar: f.avatar,
            password: f.password,
            active: f.active ? 1 : 0,
            isadmin: f.isadmin ? 1 : 0,
            group_ids: f.group_ids,
            meta: metaPayload,
            param01: f.param01,
            param02: f.param02,
            param03: f.param03,
            param04: f.param04,
            param05: f.param05,
            param06: f.param06,
            param07: f.param07,
            param08: f.param08,
            param09: f.param09,
            param10: f.param10,
        };
        const res = await module(MODULE_ID, 'user', 'update', payload);
        toast.success(res.message || 'Pengguna disimpan.');
        userDrawerVisible.value = false;
        await refreshAll();
    } catch (e) {
        userFormError.value = formatUserFacingError(e);
        toast.error(userFormError.value);
    } finally {
        userSaving.value = false;
    }
}

/** Tutup modal user. */
function closeUserDrawer() {
    userDrawerVisible.value = false;
}

/** Nonaktifkan / aktifkan user. */
async function toggleUserActive(row) {
    if (!row?.user_id) return;
    const isActive = Number(row.active) === 1;
    if (isActive) {
        if (!can('user_delete')) return;
        const ok = await confirm(
            'Nonaktifkan pengguna?',
            `${row.nama || row.username} tidak dapat login setelah dinonaktifkan.`,
            'Nonaktifkan',
        );
        if (!ok) return;
        try {
            await module(MODULE_ID, 'user', 'delete', { user_id: row.user_id });
            toast.success('Pengguna dinonaktifkan.');
            if (userDrawerVisible.value && (viewUser.value?.user_id === row.user_id || userForm.value.user_id === row.user_id)) {
                closeUserDrawer();
            }
            await refreshAll();
        } catch (e) {
            toast.error(formatUserFacingError(e));
        }
    } else {
        if (!can('user_activate')) return;
        try {
            await module(MODULE_ID, 'user', 'activate', { user_id: row.user_id });
            toast.success('Pengguna diaktifkan.');
            if (userDrawerVisible.value && viewUser.value?.user_id === row.user_id) {
                await loadUserDetail(row.user_id);
            }
            await refreshAll();
        } catch (e) {
            toast.error(formatUserFacingError(e));
        }
    }
}

/** Buka modal tambah group. */
function openGroupCreate() {
    groupForm.value = { ...emptyGroupForm(), _mode: 'create' };
    groupDrawerKey.value += 1;
    groupDrawerVisible.value = true;
}

/** Buka modal edit group. */
function openGroupEdit(row) {
    if (!row) return;
    groupForm.value = {
        group_id: row.group_id,
        name: row.name ?? '',
        description: row.description ?? '',
        level: Number(row.level ?? 0),
        active: Number(row.active ?? 1),
        color: normalizeGroupColorUi(row.color),
        first_load_module: String(row.first_load_module || '').trim(),
        _mode: 'edit',
    };
    groupDrawerKey.value += 1;
    groupDrawerVisible.value = true;
}

/** Muat satu halaman anggota group. */
async function loadGroupMembersPage() {
    const row = groupMembersTarget.value;
    if (!row?.group_id) return;
    loadingGroupMembers.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'list', {
            group_id: row.group_id,
            page: groupMembersPage.value,
            limit: GROUP_MEMBERS_PAGE_SIZE,
            sortField: 'nama',
            sortOrder: 1,
        });
        groupMembers.value = unwrapList(res.result);
        groupMembersTotal.value = Number(res.total ?? res.result?.total ?? groupMembers.value.length);
    } catch (e) {
        toast.error(formatUserFacingError(e));
        groupMembers.value = [];
        groupMembersTotal.value = 0;
    } finally {
        loadingGroupMembers.value = false;
    }
}

/** Buka modal daftar anggota group (filter user.list by group_id). */
async function openGroupMembers(row) {
    if (!row?.group_id) return;
    groupMembersTarget.value = row;
    groupMembers.value = [];
    groupMembersTotal.value = Number(row.members ?? 0);
    groupMembersPage.value = 1;
    groupMembersVisible.value = true;
    await loadGroupMembersPage();
}

/** Paginator modal anggota. */
function onGroupMembersPage(event) {
    groupMembersPage.value = event.page + 1;
    loadGroupMembersPage();
}

/** Tutup modal anggota lalu buka detail user. */
function openMemberDetail(row) {
    groupMembersVisible.value = false;
    openUserView(row);
}

/** Toggle expand satu modul di modal otoritas. */
function toggleOtoritasModule(moduleId) {
    const mid = String(moduleId);
    otoritasExpanded.value = {
        ...otoritasExpanded.value,
        [mid]: !otoritasExpanded.value[mid],
    };
}

/** Props AppMenuIcon dari string fw_modules.icon. */
function otoritasModuleIconProps(raw) {
    const { classNames, color, severity } = parseIconField(raw || '');
    return {
        icon: classNames || 'pi pi-box',
        iconStyle: color ? { color } : null,
        iconColorClass: severity ? iconSeverityToPrimeflexClass(severity) : '',
    };
}

/** Map module_id → baris picklist First Load user (param10). */
const firstLoadModuleMap = computed(() => {
    const map = {};
    for (const row of firstLoadModuleOptions.value) {
        if (row?.module_id) {
            map[row.module_id] = row;
        }
    }
    return map;
});

/** Baris picklist First Load user untuk module_id. */
function firstLoadModuleRow(moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id) {
        return null;
    }
    return firstLoadModuleMap.value[id] ?? null;
}

/** Map module_id → baris picklist First Load group. */
const groupFirstLoadModuleMap = computed(() => {
    const map = {};
    for (const row of groupFirstLoadModuleOptions.value) {
        if (row?.module_id) {
            map[row.module_id] = row;
        }
    }
    return map;
});

/** Baris picklist First Load group untuk module_id. */
function groupFirstLoadModuleRow(moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id) {
        return null;
    }
    return groupFirstLoadModuleMap.value[id] ?? null;
}

/** Buka modal otoritas untuk user. */
async function openUserOtoritas(row) {
    if (!row?.user_id) return;
    otoritasVisible.value = true;
    otoritasKeyword.value = '';
    otoritasExpanded.value = {};
    otoritasModules.value = [];
    otoritasIsAdmin.value = false;
    otoritasNote.value = '';
    otoritasSubject.value = {
        type: 'user',
        id: row.user_id,
        name: row.nama || row.username || row.user_id,
        username: row.username || '',
    };
    loadingOtoritas.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'otoritas', { user_id: row.user_id });
        const data = res.result?.result ?? res.result ?? {};
        otoritasSubject.value = data.subject || otoritasSubject.value;
        otoritasModules.value = Array.isArray(data.modules) ? data.modules : [];
        otoritasIsAdmin.value = !!data.isadmin;
        otoritasNote.value = data.note || '';
        // Buka beberapa modul pertama agar isi langsung terlihat
        const next = {};
        for (const m of otoritasModules.value.slice(0, 3)) {
            next[m.module_id] = true;
        }
        otoritasExpanded.value = next;
    } catch (e) {
        toast.error(formatUserFacingError(e));
        otoritasVisible.value = false;
    } finally {
        loadingOtoritas.value = false;
    }
}

/** Buka modal otoritas untuk group. */
async function openGroupOtoritas(row) {
    if (!row?.group_id) return;
    otoritasVisible.value = true;
    otoritasKeyword.value = '';
    otoritasExpanded.value = {};
    otoritasModules.value = [];
    otoritasIsAdmin.value = false;
    otoritasNote.value = '';
    otoritasSubject.value = {
        type: 'group',
        id: row.group_id,
        name: row.name || row.group_id,
        color: row.color,
    };
    loadingOtoritas.value = true;
    try {
        const res = await module(MODULE_ID, 'group', 'otoritas', { group_id: row.group_id });
        const data = res.result?.result ?? res.result ?? {};
        otoritasSubject.value = data.subject || otoritasSubject.value;
        otoritasModules.value = Array.isArray(data.modules) ? data.modules : [];
        otoritasIsAdmin.value = !!data.isadmin;
        otoritasNote.value = data.note || '';
        const next = {};
        for (const m of otoritasModules.value.slice(0, 5)) {
            next[m.module_id] = true;
        }
        otoritasExpanded.value = next;
    } catch (e) {
        toast.error(formatUserFacingError(e));
        otoritasVisible.value = false;
    } finally {
        loadingOtoritas.value = false;
    }
}

/** Simpan form group. */
async function saveGroup() {
    if (!groupForm.value.name?.trim()) {
        toast.warning('Nama group wajib diisi.');
        return;
    }
    const isCreate = groupForm.value._mode === 'create';
    if (isCreate && !can('group_insert')) {
        toast.error('Anda tidak berhak menambah group.');
        return;
    }
    if (!isCreate && !can('group_update')) {
        toast.error('Anda tidak berhak mengubah group.');
        return;
    }

    groupSaving.value = true;
    try {
        const payload = {
            name: groupForm.value.name,
            description: groupForm.value.description,
            level: groupForm.value.level,
            active: groupForm.value.active,
            color: normalizeGroupColorUi(groupForm.value.color),
            first_load_module: groupForm.value.first_load_module ?? '',
        };
        const res = isCreate
            ? await module(MODULE_ID, 'group', 'insert', payload)
            : await module(MODULE_ID, 'group', 'update', { ...payload, group_id: groupForm.value.group_id });
        toast.success(res.message || 'Group disimpan.');
        groupDrawerVisible.value = false;
        await Promise.all([loadStats(), loadGroups(), loadGroupsOptions()]);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        groupSaving.value = false;
    }
}

/** Hapus group. */
async function deleteGroup(row) {
    if (!row?.group_id || !can('group_delete')) return;
    const ok = await confirmDelete(
        'Hapus group?',
        `Group "${row.name}" beserta keanggotaannya akan dihapus.`,
    );
    if (!ok) return;
    try {
        await module(MODULE_ID, 'group', 'delete', { group_id: row.group_id });
        toast.success('Group dihapus.');
        await Promise.all([loadStats(), loadGroups(), loadGroupsOptions()]);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Ekspor CSV. */
async function exportUsers() {
    if (!can('user_export')) return;
    try {
        const res = await module(MODULE_ID, 'user', 'export', { keyword: keyword.value });
        const payload = res.result?.result ?? res.result;
        if (!payload?.content) {
            toast.warning('Tidak ada data untuk diekspor.');
            return;
        }
        const blob = new Blob([payload.content], { type: payload.mime || 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = payload.filename || 'users.csv';
        a.click();
        URL.revokeObjectURL(url);
        toast.success('Ekspor diunduh.');
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Parse baris CSV. */
function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQ) {
            if (ch === '"' && line[i + 1] === '"') {
                cur += '"';
                i += 1;
            } else if (ch === '"') {
                inQ = false;
            } else {
                cur += ch;
            }
        } else if (ch === '"') {
            inQ = true;
        } else if (ch === ',') {
            out.push(cur);
            cur = '';
        } else {
            cur += ch;
        }
    }
    out.push(cur);
    return out;
}

/** Ref input import. */
const importInputRef = ref(null);

/** Picu file picker. */
function triggerImport() {
    importInputRef.value?.click();
}

/** Import CSV sederhana. */
async function onImportFile(event) {
    const file = event?.target?.files?.[0];
    event.target.value = '';
    if (!file || !can('user_update')) return;
    try {
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
        if (lines.length < 2) {
            toast.warning('Berkas CSV kosong atau tidak valid.');
            return;
        }
        let ok = 0;
        let fail = 0;
        for (let i = 1; i < lines.length; i++) {
            const cols = parseCsvLine(lines[i]);
            const username = (cols[1] || '').trim();
            if (!username) {
                fail += 1;
                continue;
            }
            try {
                await module(MODULE_ID, 'user', 'update', {
                    user_id: (cols[0] || '').trim(),
                    username,
                    nama: (cols[2] || username).trim(),
                    email: (cols[3] || '').trim() || null,
                    no_hp: (cols[4] || '').trim() || null,
                    active: Number(cols[5] ?? 1),
                    password: cols[0] ? '' : 'ChangeMe123',
                });
                ok += 1;
            } catch {
                fail += 1;
            }
        }
        toast.success(`Import selesai: ${ok} berhasil, ${fail} gagal.`);
        await refreshAll();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Tampilkan menu user. */
function showUserMenu(event, row) {
    userMenuTarget.value = row;
    userMenuRef.value?.toggle(event);
}

/** Tampilkan menu group. */
function showGroupMenu(event, row) {
    groupMenuTarget.value = row;
    groupMenuRef.value?.toggle(event);
}

onMounted(() => {
    refreshAll();
});
</script>

<template>
    <div class="module-dev-user-group-management">
        <AppPageAlert v-if="pageError" class="mb-2 shrink-0">{{ pageError }}</AppPageAlert>

        <div class="ugm-shell">
            <header class="ugm-shell-header">
                <div class="ugm-shell-header-text">
                    <h1 class="ugm-page-title">
                        <i class="pi pi-users" aria-hidden="true" />
                        <span>Pengguna &amp; Group</span>
                    </h1>
                    <p class="ugm-page-subtitle">Kelola akun pengguna dan keanggotaan group</p>
                </div>
                <div class="ugm-shell-header-actions flex flex-wrap align-items-center gap-2">
                    <Button
                        v-if="mainTab === 'user' && can('password_update')"
                        label="Update Password"
                        icon="pi pi-key"
                        size="small"
                        severity="secondary"
                        outlined
                        @click="openPasswordDialog"
                    />
                    <Button
                        v-if="mainTab === 'user' && can('user_update')"
                        label="Tambah Pengguna"
                        icon="pi pi-plus"
                        size="small"
                        @click="openUserCreate"
                    />
                    <Button
                        v-if="mainTab === 'group' && can('group_insert')"
                        label="Tambah Group"
                        icon="pi pi-plus"
                        size="small"
                        @click="openGroupCreate"
                    />
                </div>
            </header>

            <div class="ugm-shell-body">
                <div class="ugm-kpi-grid">
                    <div class="ugm-kpi-card">
                        <span class="ugm-kpi-icon ugm-kpi-icon--blue" aria-hidden="true"><i class="pi pi-users" /></span>
                        <div class="min-w-0">
                            <p class="ugm-kpi-label">Total Pengguna</p>
                            <p class="ugm-kpi-value">{{ stats.total_user }}</p>
                        </div>
                    </div>
                    <div class="ugm-kpi-card">
                        <span class="ugm-kpi-icon ugm-kpi-icon--green" aria-hidden="true"><i class="pi pi-check-circle" /></span>
                        <div class="min-w-0">
                            <p class="ugm-kpi-label">Pengguna Aktif</p>
                            <div class="ugm-kpi-value-row">
                                <p class="ugm-kpi-value">{{ stats.user_aktif }}</p>
                                <span class="ugm-kpi-meta ugm-kpi-meta--ok">{{ stats.user_aktif_pct }}%</span>
                            </div>
                        </div>
                    </div>
                    <div class="ugm-kpi-card">
                        <span class="ugm-kpi-icon ugm-kpi-icon--purple" aria-hidden="true"><i class="pi pi-sitemap" /></span>
                        <div class="min-w-0">
                            <p class="ugm-kpi-label">Total Group</p>
                            <p class="ugm-kpi-value">{{ stats.total_group }}</p>
                        </div>
                    </div>
                    <div class="ugm-kpi-card">
                        <span class="ugm-kpi-icon ugm-kpi-icon--indigo" aria-hidden="true"><i class="pi pi-shield" /></span>
                        <div class="min-w-0">
                            <p class="ugm-kpi-label">Administrator</p>
                            <div class="ugm-kpi-value-row">
                                <p class="ugm-kpi-value">{{ stats.total_admin }}</p>
                                <span class="ugm-kpi-meta ugm-kpi-meta--accent">{{ stats.admin_pct }}%</span>
                            </div>
                        </div>
                    </div>
                </div>

                <input
                    ref="importInputRef"
                    type="file"
                    accept=".csv,text/csv"
                    style="display: none"
                    @change="onImportFile"
                >

                <div class="ugm-card ugm-table-panel">
                    <div class="ugm-main-tabbar" role="tablist" aria-label="Pilih daftar">
                        <button
                            type="button"
                            class="ugm-main-tab"
                            :class="{ 'ugm-main-tab--active': mainTab === 'user' }"
                            role="tab"
                            :aria-selected="mainTab === 'user'"
                            @click="mainTab = 'user'"
                        >
                            <i class="pi pi-users" aria-hidden="true" />
                            <span>Pengguna</span>
                            <span class="ugm-main-tab-count">{{ stats.total_user }}</span>
                        </button>
                        <button
                            type="button"
                            class="ugm-main-tab"
                            :class="{ 'ugm-main-tab--active': mainTab === 'group' }"
                            role="tab"
                            :aria-selected="mainTab === 'group'"
                            @click="mainTab = 'group'"
                        >
                            <i class="pi pi-sitemap" aria-hidden="true" />
                            <span>Group</span>
                            <span class="ugm-main-tab-count">{{ stats.total_group }}</span>
                        </button>
                    </div>

                    <div v-show="mainTab === 'user'" class="ugm-view-pane" role="tabpanel">
                            <div class="ugm-tab-pane">
                                <div class="ugm-toolbar px-3 py-2">
                                    <div class="flex flex-wrap align-items-center justify-content-between gap-2 w-full">
                                        <div class="flex flex-wrap align-items-center gap-2 flex-1 min-w-0">
                                            <IconField icon-position="left" class="w-full max-w-24rem">
                                                <InputIcon><i class="pi pi-search" /></InputIcon>
                                                <InputText
                                                    v-model="keyword"
                                                    size="small"
                                                    fluid
                                                    placeholder="Cari pengguna…"
                                                    @keyup.enter="onSearchUsers"
                                                />
                                            </IconField>
                                            <Button
                                                type="button"
                                                icon="pi pi-filter"
                                                :label="userActiveFilterCount > 0 ? `Filter (${userActiveFilterCount})` : 'Filter'"
                                                size="small"
                                                :severity="userActiveFilterCount > 0 ? 'primary' : 'secondary'"
                                                :outlined="userActiveFilterCount === 0"
                                                aria-label="Buka filter pengguna"
                                                @click="openUserFilterDrawer"
                                            />
                                            <Button
                                                icon="pi pi-refresh"
                                                size="small"
                                                severity="secondary"
                                                outlined
                                                rounded
                                                aria-label="Muat ulang"
                                                :loading="loadingUsers"
                                                @click="refreshAll"
                                            />
                                        </div>
                                        <div class="flex flex-wrap align-items-center gap-2">
                                            <Button
                                                v-if="can('user_update')"
                                                label="Import"
                                                icon="pi pi-upload"
                                                size="small"
                                                severity="secondary"
                                                outlined
                                                @click="triggerImport"
                                            />
                                            <Button
                                                v-if="can('user_export')"
                                                label="Export"
                                                icon="pi pi-download"
                                                size="small"
                                                severity="secondary"
                                                outlined
                                                @click="exportUsers"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div class="ugm-table-scroll">
                                    <DataTable
                                        :value="users"
                                        :loading="loadingUsers"
                                        data-key="user_id"
                                        lazy
                                        :sort-field="userSortField"
                                        :sort-order="userSortOrder"
                                        scrollable
                                        scroll-height="flex"
                                        class="p-datatable-sm ugm-datatable"
                                        striped-rows
                                        show-gridlines
                                        @sort="onUserSort"
                                    >
                                        <Column
                                            header="No."
                                            header-class="ugm-col-no"
                                            body-class="ugm-col-no"
                                            style="width: 3.5rem"
                                            :sortable="false"
                                        >
                                            <template #body="{ index }">{{ first + index + 1 }}</template>
                                        </Column>
                                        <Column field="nama" header="Pengguna" style="min-width: 14rem" sortable>
                                            <template #body="{ data }">
                                                <button
                                                    type="button"
                                                    class="ugm-user-name-btn flex align-items-center gap-2 min-w-0 text-left"
                                                    :aria-label="`Lihat detail ${data.nama || data.username || 'pengguna'}`"
                                                    @click="openUserView(data)"
                                                >
                                                    <Avatar
                                                        :image="resolveStorageUrlForBrowser(data.avatar) || undefined"
                                                        :label="resolveStorageUrlForBrowser(data.avatar) ? undefined : initials(data)"
                                                        shape="circle"
                                                        size="normal"
                                                        :style="resolveStorageUrlForBrowser(data.avatar) ? undefined : { backgroundColor: avatarColor(data.nama), color: '#fff' }"
                                                    />
                                                    <div class="min-w-0 flex-1">
                                                        <div class="font-semibold ugm-user-name-btn__name">
                                                            <AppHighlightText :text="data.nama || '—'" :keyword="appliedKeyword" />
                                                        </div>
                                                        <div class="text-xs text-color-secondary">
                                                            <AppHighlightText :text="data.email || '—'" :keyword="appliedKeyword" />
                                                        </div>
                                                    </div>
                                                </button>
                                            </template>
                                        </Column>
                                        <Column field="username" header="Username" style="min-width: 8rem" sortable>
                                            <template #body="{ data }">
                                                <AppHighlightText :text="data.username" :keyword="appliedKeyword" />
                                            </template>
                                        </Column>
                                        <Column header="Group" style="min-width: 10rem" :sortable="false">
                                            <template #body="{ data }">
                                                <div v-if="rowGroups(data).length" class="flex flex-wrap gap-1 align-items-center">
                                                    <UgmStatusTag
                                                        v-for="g in visibleRowGroups(data)"
                                                        :key="g.group_id"
                                                        :label="g.name"
                                                        tone="blue"
                                                        shape="box"
                                                        :color="g.color"
                                                    />
                                                    <button
                                                        v-if="overflowGroupCount(data) > 0"
                                                        type="button"
                                                        class="ugm-group-more"
                                                        :aria-label="`Tampilkan ${overflowGroupCount(data)} group lainnya`"
                                                        @click="showGroupsPopover($event, data)"
                                                    >
                                                        +{{ overflowGroupCount(data) }}
                                                    </button>
                                                </div>
                                                <span v-else class="text-color-secondary text-sm">—</span>
                                            </template>
                                        </Column>
                                        <Column field="status" header="Status" style="min-width: 7rem" sortable>
                                            <template #body="{ data }">
                                                <UgmStatusTag :label="data.status_label" :tone="statusTone(data.status_key)" />
                                            </template>
                                        </Column>
                                        <Column field="last_login" header="Terakhir Login" style="min-width: 9rem" sortable>
                                            <template #body="{ data }">
                                                {{ formatDateTime(data.last_login) || '—' }}
                                            </template>
                                        </Column>
                                        <Column header="Otoritas" style="width: 7.5rem" :sortable="false">
                                            <template #body="{ data }">
                                                <Button
                                                    v-if="can('user_otoritas') || can('user_get') || can('user_list')"
                                                    label="Otoritas"
                                                    icon="pi pi-key"
                                                    size="small"
                                                    severity="secondary"
                                                    outlined
                                                    aria-label="Lihat otoritas pengguna"
                                                    @click="openUserOtoritas(data)"
                                                />
                                                <span v-else class="text-color-secondary text-sm">—</span>
                                            </template>
                                        </Column>
                                        <Column header="Aksi" style="width: 6rem" :sortable="false">
                                            <template #body="{ data }">
                                                <div class="flex align-items-center gap-1">
                                                    <Button
                                                        icon="pi pi-eye"
                                                        size="small"
                                                        text
                                                        rounded
                                                        aria-label="Lihat detail pengguna"
                                                        @click="openUserView(data)"
                                                    />
                                                    <Button
                                                        icon="pi pi-ellipsis-v"
                                                        size="small"
                                                        text
                                                        rounded
                                                        aria-label="Menu aksi"
                                                        @click="showUserMenu($event, data)"
                                                    />
                                                </div>
                                            </template>
                                        </Column>
                                        <template #empty>
                                            <div class="ugm-empty">
                                                <img :src="emptyTableImg" alt="" class="ugm-empty-illust" />
                                                <p class="ugm-empty-title">{{ appliedKeyword || userActiveFilterCount ? 'Tidak ada pengguna yang cocok' : 'Belum ada pengguna' }}</p>
                                                <p class="ugm-empty-desc">
                                                    {{ appliedKeyword || userActiveFilterCount ? 'Sesuaikan kata kunci atau filter.' : 'Tambah pengguna baru atau import dari CSV.' }}
                                                </p>
                                            </div>
                                        </template>
                                    </DataTable>
                                </div>
                            </div>
                    </div>

                    <div v-show="mainTab === 'group'" class="ugm-view-pane" role="tabpanel">
                            <div class="ugm-tab-pane">
                                <div class="ugm-toolbar px-3 py-2">
                                    <div class="flex flex-wrap align-items-center justify-content-between gap-2 w-full">
                                        <div class="flex flex-wrap align-items-center gap-2 flex-1 min-w-0">
                                            <IconField icon-position="left" class="w-full max-w-24rem">
                                                <InputIcon><i class="pi pi-search" /></InputIcon>
                                                <InputText
                                                    v-model="groupKeyword"
                                                    size="small"
                                                    fluid
                                                    placeholder="Cari group…"
                                                    @keyup.enter="onSearchGroups"
                                                />
                                            </IconField>
                                            <Button
                                                type="button"
                                                icon="pi pi-filter"
                                                :label="groupActiveFilterCount > 0 ? `Filter (${groupActiveFilterCount})` : 'Filter'"
                                                size="small"
                                                :severity="groupActiveFilterCount > 0 ? 'primary' : 'secondary'"
                                                :outlined="groupActiveFilterCount === 0"
                                                aria-label="Buka filter group"
                                                @click="openGroupFilterDrawer"
                                            />
                                            <Button
                                                icon="pi pi-refresh"
                                                size="small"
                                                severity="secondary"
                                                outlined
                                                rounded
                                                aria-label="Muat ulang"
                                                :loading="loadingGroups"
                                                @click="loadGroups"
                                            />
                                        </div>
                                        <Button
                                            v-if="can('group_insert')"
                                            label="Tambah Group"
                                            icon="pi pi-plus"
                                            size="small"
                                            @click="openGroupCreate"
                                        />
                                    </div>
                                </div>

                                <div class="ugm-table-scroll">
                                    <DataTable
                                        :value="groups"
                                        :loading="loadingGroups"
                                        data-key="group_id"
                                        lazy
                                        :sort-field="groupSortField"
                                        :sort-order="groupSortOrder"
                                        scrollable
                                        scroll-height="flex"
                                        class="p-datatable-sm ugm-datatable"
                                        striped-rows
                                        show-gridlines
                                        @sort="onGroupSort"
                                    >
                                        <Column
                                            header="No."
                                            header-class="ugm-col-no"
                                            body-class="ugm-col-no"
                                            style="width: 3.5rem"
                                            :sortable="false"
                                        >
                                            <template #body="{ index }">{{ groupFirst + index + 1 }}</template>
                                        </Column>
                                        <Column field="name" header="Nama Group" style="min-width: 10rem" sortable>
                                            <template #body="{ data }">
                                                <div class="flex align-items-center gap-2 min-w-0">
                                                    <span
                                                        class="ugm-group-color-dot shrink-0"
                                                        :style="{ background: normalizeGroupColorUi(data.color) }"
                                                        aria-hidden="true"
                                                    />
                                                    <span class="font-medium min-w-0">
                                                        <AppHighlightText :text="data.name" :keyword="appliedGroupKeyword" />
                                                    </span>
                                                </div>
                                            </template>
                                        </Column>
                                        <Column field="description" header="Deskripsi" style="min-width: 14rem" :sortable="false">
                                            <template #body="{ data }">
                                                <AppHighlightText :text="data.description || '—'" :keyword="appliedGroupKeyword" />
                                            </template>
                                        </Column>
                                        <Column field="level" header="Level" style="width: 5rem" sortable>
                                            <template #body="{ data }">{{ data.level }}</template>
                                        </Column>
                                        <Column field="first_load_module" header="First Load" style="min-width: 11rem" :sortable="false">
                                            <template #body="{ data }">
                                                <UgmModulePickOption
                                                    v-if="data.first_load_module"
                                                    class="ugm-fl-option--table"
                                                    :row="groupFirstLoadModuleRow(data.first_load_module)"
                                                    :module-id="data.first_load_module"
                                                    compact
                                                />
                                                <span v-else class="text-color-secondary">—</span>
                                            </template>
                                        </Column>
                                        <Column field="members" header="Member" style="width: 8rem" sortable>
                                            <template #body="{ data }">
                                                <button
                                                    v-if="Number(data.members) > 0"
                                                    type="button"
                                                    class="ugm-members-link"
                                                    :aria-label="`Lihat ${data.members} anggota group ${data.name}`"
                                                    @click="openGroupMembers(data)"
                                                >
                                                    {{ data.members }}
                                                </button>
                                                <span v-else class="text-color-secondary">0</span>
                                            </template>
                                        </Column>
                                        <Column field="status" header="Status" style="min-width: 7rem" sortable>
                                            <template #body="{ data }">
                                                <UgmStatusTag
                                                    :label="data.status_label"
                                                    :tone="Number(data.active) === 1 ? 'green' : 'red'"
                                                />
                                            </template>
                                        </Column>
                                        <Column header="Otoritas" style="width: 7.5rem" :sortable="false">
                                            <template #body="{ data }">
                                                <Button
                                                    v-if="can('group_otoritas') || can('group_list') || can('group_modules')"
                                                    label="Otoritas"
                                                    icon="pi pi-key"
                                                    size="small"
                                                    severity="secondary"
                                                    outlined
                                                    aria-label="Lihat otoritas group"
                                                    @click="openGroupOtoritas(data)"
                                                />
                                                <span v-else class="text-color-secondary text-sm">—</span>
                                            </template>
                                        </Column>
                                        <Column header="Aksi" style="width: 6rem" :sortable="false">
                                            <template #body="{ data }">
                                                <div class="flex align-items-center gap-1">
                                                    <Button
                                                        v-if="can('group_update')"
                                                        icon="pi pi-pencil"
                                                        size="small"
                                                        text
                                                        rounded
                                                        aria-label="Edit group"
                                                        @click="openGroupEdit(data)"
                                                    />
                                                    <Button
                                                        icon="pi pi-ellipsis-v"
                                                        size="small"
                                                        text
                                                        rounded
                                                        aria-label="Menu group"
                                                        @click="showGroupMenu($event, data)"
                                                    />
                                                </div>
                                            </template>
                                        </Column>
                                        <template #empty>
                                            <div class="ugm-empty">
                                                <img :src="emptyTableImg" alt="" class="ugm-empty-illust" />
                                                <p class="ugm-empty-title">{{ appliedGroupKeyword || groupActiveFilterCount ? 'Tidak ada group yang cocok' : 'Belum ada group' }}</p>
                                                <p class="ugm-empty-desc">
                                                    {{ appliedGroupKeyword || groupActiveFilterCount ? 'Sesuaikan kata kunci atau filter.' : 'Tambah group baru untuk mengelompokkan pengguna.' }}
                                                </p>
                                                <Button
                                                    v-if="can('group_insert') && !appliedGroupKeyword && !groupActiveFilterCount"
                                                    label="Tambah Group"
                                                    icon="pi pi-plus"
                                                    size="small"
                                                    class="mt-2"
                                                    @click="openGroupCreate"
                                                />
                                            </div>
                                        </template>
                                    </DataTable>
                                </div>
                            </div>
                    </div>
                </div>
            </div>

            <footer class="ugm-shell-footer">
                <AppPaginatorBar
                    v-if="mainTab === 'user'"
                    :first="first"
                    :rows="limit"
                    :total-records="total"
                    record-label="pengguna"
                    @page="onPage"
                />
                <AppPaginatorBar
                    v-else
                    :first="groupFirst"
                    :rows="groupLimit"
                    :total-records="totalGroups"
                    record-label="group"
                    @page="onGroupPage"
                />
            </footer>
        </div>

        <Menu ref="userMenuRef" :model="userMenuItems" popup />
        <Menu ref="groupMenuRef" :model="groupMenuItems" popup />

        <Popover ref="groupsPopoverRef" class="ugm-groups-popover">
            <div class="ugm-groups-popover__list flex flex-column gap-1">
                <div class="ugm-groups-popover__title">Semua group</div>
                <UgmStatusTag
                    v-for="g in groupsPopoverList"
                    :key="`pop-${g.group_id}`"
                    :label="g.name"
                    tone="blue"
                    shape="box"
                    :color="g.color"
                />
            </div>
        </Popover>

        <!-- ═══ Modal User (view / edit / create) ═══ -->
        <AppModalDialog
            :key="userDrawerKey"
            v-model:visible="userDrawerVisible"
            variant="primary"
            :icon="userDrawerIcon"
            :title="userDrawerTitle"
            :subtitle="userDrawerSubtitle"
            :size="userDrawerMode === 'view' ? 'md' : 'form'"
            :width="userDrawerMode === 'view' ? 'min(36rem, 96vw)' : ''"
            :maximizable="userDrawerMode !== 'view'"
            @hide="closeUserDrawer"
        >
            <!-- ── MODE VIEW ── -->
            <div v-if="userDrawerMode === 'view'" class="module-dev-user-group-management fw-dialog-host ugm-modal-body flex flex-column gap-3 w-full min-w-0">
                <div v-if="viewUserLoading" class="text-center p-4 text-color-secondary">Memuat…</div>
                <template v-else-if="viewUser">
                    <!-- Profil -->
                    <div class="flex flex-column align-items-center gap-2 text-center">
                        <Avatar
                            :image="viewUserAvatarUrl || undefined"
                            :label="viewUserAvatarUrl ? undefined : initials(viewUser)"
                            shape="circle"
                            size="xlarge"
                            :style="viewUserAvatarUrl ? undefined : { backgroundColor: avatarColor(viewUser.nama), color: '#fff' }"
                        />
                        <div class="font-semibold text-xl">{{ viewUser.nama }}</div>
                        <UgmStatusTag :label="viewUserStatus.label" :tone="viewUserStatus.tone" />
                        <div class="text-sm text-color-secondary">{{ viewUser.email || '—' }}</div>
                        <div v-if="viewUser.no_hp" class="text-sm">{{ viewUser.no_hp }}</div>
                        <Button
                            v-if="can('user_update')"
                            label="Edit Profil"
                            icon="pi pi-pencil"
                            size="small"
                            outlined
                            class="mt-1"
                            @click="switchViewToEdit"
                        />
                    </div>

                    <Divider />

                    <!-- Group yang dimiliki -->
                    <section>
                        <div class="flex align-items-center justify-content-between gap-2 mb-2">
                            <h3 class="text-base font-semibold m-0">Group yang Dimiliki</h3>
                            <Button
                                v-if="can('user_update')"
                                label="Kelola"
                                size="small"
                                text
                                @click="switchViewToMembership"
                            />
                        </div>
                        <div v-if="!viewUser.groups?.length" class="text-sm text-color-secondary">Belum tergabung dalam group.</div>
                        <div v-else class="flex flex-column gap-2">
                            <div
                                v-for="g in viewUser.groups"
                                :key="g.group_id"
                                class="flex align-items-center gap-2 p-2 border-1 surface-border border-round"
                            >
                                <span
                                    class="ugm-group-color-dot shrink-0"
                                    :style="{ background: normalizeGroupColorUi(g.color) }"
                                    aria-hidden="true"
                                />
                                <div class="min-w-0 flex-1">
                                    <div class="font-medium">{{ g.name }}</div>
                                    <div class="text-xs text-color-secondary">Level {{ g.level ?? 0 }}</div>
                                </div>
                                <Button
                                    v-if="can('user_update')"
                                    icon="pi pi-times"
                                    size="small"
                                    text
                                    rounded
                                    severity="danger"
                                    aria-label="Hapus dari group"
                                    :loading="groupRemoveLoading"
                                    @click="removeUserGroupFromDetail(g.group_id)"
                                />
                            </div>
                        </div>
                    </section>

                    <Divider />

                    <!-- Informasi akun -->
                    <section>
                        <h3 class="text-base font-semibold m-0 mb-3">Informasi Akun</h3>
                        <dl class="ugm-info-list m-0">
                            <div class="ugm-info-row">
                                <dt>Username</dt>
                                <dd>{{ viewUser.username }}</dd>
                            </div>
                            <div class="ugm-info-row">
                                <dt>Terakhir Login</dt>
                                <dd>{{ formatDateTime(viewUser.last_login) || '—' }}</dd>
                            </div>
                            <div class="ugm-info-row">
                                <dt>Dibuat Oleh</dt>
                                <dd>{{ viewUser.user_input || '—' }}</dd>
                            </div>
                            <div class="ugm-info-row">
                                <dt>Tanggal Dibuat</dt>
                                <dd>{{ formatDateTime(viewUser.created_at || viewUser.tgl_input) || '—' }}</dd>
                            </div>
                        </dl>
                    </section>
                </template>
            </div>

            <!-- ── MODE EDIT / CREATE ── -->
            <div v-else class="module-dev-user-group-management fw-dialog-host ugm-modal-body flex flex-column gap-3 w-full min-w-0">
                <Message v-if="userFormError" severity="error" variant="simple" size="small" :closable="false">
                    {{ userFormError }}
                </Message>

                <div class="flex flex-column align-items-center gap-2 shrink-0">
                    <Avatar
                        :image="userAvatarUrl || undefined"
                        :label="userAvatarUrl ? undefined : initials(userForm)"
                        shape="circle"
                        size="xlarge"
                        :style="userAvatarUrl ? undefined : { backgroundColor: avatarColor(userForm.nama), color: '#fff' }"
                    />
                    <span class="text-xs text-color-secondary">Isi URL avatar di Biodata</span>
                </div>

                <div class="ugm-form-nav flex flex-wrap gap-1 w-full" role="tablist" aria-label="Bagian form user">
                    <Button
                        v-for="opt in userFormTabOptions"
                        :key="opt.value"
                        type="button"
                        size="small"
                        :icon="opt.icon"
                        :label="opt.label"
                        :severity="userFormTab === opt.value ? 'primary' : 'secondary'"
                        :outlined="userFormTab !== opt.value"
                        :aria-selected="userFormTab === opt.value"
                        role="tab"
                        class="ugm-form-nav-btn"
                        @click="setUserFormTab(opt.value)"
                    />
                </div>

                <div v-if="userFormTab === 'biodata'" class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div class="formgrid grid w-full min-w-0">
                        <div v-if="userForm.user_id" class="field col-12">
                            <label for="uf-id" class="font-medium text-sm">User ID</label>
                            <InputText id="uf-id" :model-value="userForm.user_id" size="small" fluid readonly />
                        </div>
                        <div class="field col-12">
                            <label for="uf-nama" class="font-medium text-sm">Nama Lengkap <span class="text-red-500">*</span></label>
                            <InputText id="uf-nama" v-model="userForm.nama" size="small" fluid maxlength="100" />
                        </div>
                        <div class="field col-12">
                            <label for="uf-user" class="font-medium text-sm">Username <span class="text-red-500">*</span></label>
                            <InputText
                                id="uf-user"
                                v-model="userForm.username"
                                size="small"
                                fluid
                                autocomplete="username"
                                :disabled="!!userForm.user_id"
                            />
                        </div>
                        <div class="field col-12">
                            <label for="uf-email" class="font-medium text-sm">Email</label>
                            <InputText id="uf-email" v-model="userForm.email" type="email" size="small" fluid autocomplete="email" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-hp" class="font-medium text-sm">No. HP</label>
                            <InputText id="uf-hp" v-model="userForm.no_hp" size="small" fluid maxlength="50" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-nik" class="font-medium text-sm">NIK</label>
                            <InputText id="uf-nik" v-model="userForm.nik" size="small" fluid maxlength="50" />
                        </div>
                        <div class="field col-12">
                            <label for="uf-avatar" class="font-medium text-sm">URL Avatar</label>
                            <InputText id="uf-avatar" v-model="userForm.avatar" size="small" fluid placeholder="https://… atau /storage/…" maxlength="255" />
                        </div>
                        <div class="field col-12">
                            <div class="flex flex-wrap align-items-center gap-4">
                                <div class="flex align-items-center gap-2">
                                    <ToggleSwitch v-model="userForm.active" input-id="uf-active" />
                                    <label for="uf-active" class="text-sm">Akun aktif</label>
                                </div>
                                <div v-if="auth.isAdmin" class="flex align-items-center gap-2">
                                    <ToggleSwitch v-model="userForm.isadmin" input-id="uf-admin" />
                                    <label for="uf-admin" class="text-sm">Admin framework</label>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div v-if="userFormTab === 'membership'" class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div class="field">
                        <label for="uf-groups-ms" class="font-medium text-sm">Keanggotaan Group</label>
                        <MultiSelect
                            id="uf-groups-ms"
                            v-model="userForm.group_ids"
                            :options="groupsOptions"
                            option-label="name"
                            option-value="group_id"
                            placeholder="Pilih group…"
                            display="chip"
                            filter
                            size="small"
                            fluid
                            :show-clear="true"
                            append-to="body"
                            :max-selected-labels="6"
                            selected-items-label="{0} group dipilih"
                            class="w-full"
                        />
                    </div>
                    <div v-if="groupsOptions.length === 0" class="text-color-secondary text-sm">
                        Belum ada group. Tambah group di tab Group terlebih dahulu.
                    </div>
                    <div v-else class="flex flex-column gap-2">
                        <div class="text-sm font-medium">Centang cepat</div>
                        <div
                            v-for="g in groupsOptions"
                            :key="`ufg-${g.group_id}`"
                            class="flex align-items-start gap-2 p-2 border-1 surface-border border-round"
                        >
                            <Checkbox
                                :model-value="isUserGroupChecked(g.group_id)"
                                :input-id="`uf-chk-grp-${g.group_id}`"
                                :binary="true"
                                class="mt-1"
                                @update:model-value="(checked) => toggleUserGroup(g.group_id, checked)"
                            />
                            <label :for="`uf-chk-grp-${g.group_id}`" class="cursor-pointer min-w-0 flex-1 select-none">
                                <span class="font-medium block">{{ g.name }}</span>
                                <span class="text-xs text-color-secondary">{{ g.group_id }} · level {{ g.level }}</span>
                            </label>
                        </div>
                    </div>
                </div>

                <div v-if="userFormTab === 'param'" class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div class="formgrid grid w-full min-w-0">
                        <div class="field col-12 md:col-6">
                            <label for="uf-p01" class="font-medium text-sm">Param 01</label>
                            <InputText id="uf-p01" v-model="userForm.param01" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p02" class="font-medium text-sm">Param 02</label>
                            <InputText id="uf-p02" v-model="userForm.param02" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p03" class="font-medium text-sm">Param 03</label>
                            <InputText id="uf-p03" v-model="userForm.param03" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p04" class="font-medium text-sm">Param 04</label>
                            <InputText id="uf-p04" v-model="userForm.param04" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p05" class="font-medium text-sm">Param 05</label>
                            <InputText id="uf-p05" v-model="userForm.param05" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p06" class="font-medium text-sm">Param 06</label>
                            <InputText id="uf-p06" v-model="userForm.param06" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p07" class="font-medium text-sm">Param 07</label>
                            <InputText id="uf-p07" v-model="userForm.param07" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p08" class="font-medium text-sm">Param 08</label>
                            <InputText id="uf-p08" v-model="userForm.param08" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-p09" class="font-medium text-sm">Param 09</label>
                            <InputText id="uf-p09" v-model="userForm.param09" size="small" fluid maxlength="255" />
                        </div>
                        <div class="field col-12 md:col-6">
                            <label for="uf-first-load" class="font-medium text-sm">First Load</label>
                            <Select
                                id="uf-first-load"
                                v-model="userForm.param10"
                                :options="firstLoadModuleOptions"
                                option-label="label"
                                option-value="module_id"
                                :placeholder="FIRST_LOAD_EMPTY_PLACEHOLDER"
                                size="small"
                                fluid
                                filter
                                show-clear
                                reset-filter-on-hide
                                append-to="body"
                                scroll-height="16rem"
                                :filter-placeholder="MODULE_PICK_FILTER_PLACEHOLDER"
                                empty-filter-message="Tidak ada modul yang cocok."
                                empty-message="Belum ada modul dalam otoritas."
                                :filter-fields="['label', 'name', 'module_id']"
                                :loading="loadingFirstLoadModules"
                                :disabled="loadingFirstLoadModules"
                                class="ugm-fl-select"
                                panel-class="ugm-fl-select-panel"
                                @show="loadFirstLoadModules"
                            >
                                <template #value="{ value, placeholder }">
                                    <UgmModulePickOption
                                        v-if="value"
                                        :row="firstLoadModuleRow(value)"
                                        :module-id="value"
                                    />
                                    <span v-else class="ugm-fl-placeholder">{{ placeholder }}</span>
                                </template>
                                <template #option="{ option }">
                                    <UgmModulePickOption :row="option" :module-id="option.module_id" />
                                </template>
                            </Select>
                            <span class="text-xs text-color-secondary mt-1 block">
                                Modul yang dibuka otomatis saat login (dari otoritas group/user).
                            </span>
                            <span
                                v-if="!loadingFirstLoadModules && firstLoadModuleOptions.length === 0 && !userForm.isadmin"
                                class="text-xs text-orange-500 mt-1 block"
                            >
                                Belum ada modul. Pilih keanggotaan group di tab Membership, atau aktifkan Admin framework.
                            </span>
                        </div>
                    </div>
                </div>

                <div v-if="userFormTab === 'meta'" class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div class="field">
                        <label for="uf-meta" class="font-medium text-sm">Meta (JSON)</label>
                        <CodeMirror
                            id="uf-meta"
                            v-model="userForm.metaJson"
                            :basic="true"
                            :lang="jsonLang"
                            :linter="jsonLinter"
                            :gutter="true"
                            :dark="theme.mode === 'dark'"
                            placeholder="{}"
                            class="ugm-json-editor"
                        />
                        <Message v-if="metaJsonError" severity="error" variant="simple" size="small" class="mt-2" :closable="false">
                            {{ metaJsonError }}
                        </Message>
                    </div>
                </div>

                <div v-if="userFormTab === 'password'" class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div class="ugm-password-grid">
                        <div class="ugm-password-col-input flex flex-column gap-3 min-w-0">
                            <div class="field">
                                <label for="uf-pass" class="font-medium text-sm">
                                    Kata Sandi
                                    <span v-if="!userForm.user_id" class="text-red-500">*</span>
                                </label>
                                <Password
                                    id="uf-pass"
                                    v-model="userForm.password"
                                    size="small"
                                    fluid
                                    toggle-mask
                                    :feedback="false"
                                    autocomplete="new-password"
                                    :placeholder="userForm.user_id ? '(kosongkan jika tidak diubah)' : ''"
                                />
                                <span class="text-xs text-color-secondary mt-1 block">
                                    <template v-if="userForm.user_id">Kosongkan jika tidak ingin mengubah kata sandi.</template>
                                    <template v-else>Wajib diisi untuk pengguna baru.</template>
                                </span>
                            </div>
                            <div class="field">
                                <label for="uf-pass2" class="font-medium text-sm">
                                    Konfirmasi Kata Sandi
                                    <span v-if="!userForm.user_id || userForm.password" class="text-red-500">*</span>
                                </label>
                                <Password
                                    id="uf-pass2"
                                    v-model="userForm.confirm_password"
                                    size="small"
                                    fluid
                                    toggle-mask
                                    :feedback="false"
                                    autocomplete="new-password"
                                />
                            </div>
                        </div>
                        <div class="ugm-password-col-info">
                            <div class="ugm-password-info-card">
                                <div class="ugm-password-info-title">
                                    <i class="pi pi-shield" aria-hidden="true" />
                                    Ketentuan Password
                                </div>
                                <ul class="ugm-password-info-list">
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
            </div>

            <template #footer>
                <div v-if="userDrawerMode === 'view'" class="flex justify-content-start w-full">
                    <Button
                        v-if="viewUser && (can('user_delete') || can('user_activate'))"
                        :label="Number(viewUser.active) === 1 ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna'"
                        :icon="Number(viewUser.active) === 1 ? 'pi pi-ban' : 'pi pi-check'"
                        size="small"
                        severity="danger"
                        outlined
                        @click="toggleUserActive(viewUser)"
                    />
                </div>
                <div v-else class="flex justify-content-end gap-2 w-full">
                    <Button label="Batal" severity="secondary" outlined size="small" @click="closeUserDrawer" />
                    <Button
                        v-if="can('user_update')"
                        label="Simpan"
                        icon="pi pi-check"
                        size="small"
                        :loading="userSaving"
                        @click="saveUser"
                    />
                </div>
            </template>
        </AppModalDialog>

        <!-- ═══ Modal Update Password ═══ -->
        <AppModalDialog
            :key="passwordDialogKey"
            v-model:visible="showPasswordDialog"
            variant="primary"
            icon="pi pi-key"
            title="Update Password"
            subtitle="Ubah kata sandi menurut username atau group"
            size="md"
            @hide="showPasswordDialog = false"
        >
            <div class="module-dev-user-group-management fw-dialog-host ugm-modal-body flex flex-column gap-3 w-full min-w-0">
                <Message v-if="passwordFormError" severity="error" variant="simple" size="small" :closable="false">
                    {{ passwordFormError }}
                </Message>
                <div class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div>
                        <label class="font-medium text-sm block mb-2">Cakupan</label>
                        <SelectButton
                            v-model="passwordForm.scope"
                            :options="passwordScopeOptions"
                            option-label="label"
                            option-value="value"
                            class="w-full"
                            :allow-empty="false"
                        />
                    </div>
                    <div v-if="passwordForm.scope === 'group'">
                        <label for="pwd-groups" class="font-medium text-sm block mb-1">Group</label>
                        <MultiSelect
                            id="pwd-groups"
                            v-model="passwordForm.group_id"
                            :options="groupsOptions"
                            option-label="name"
                            option-value="group_id"
                            placeholder="Pilih group"
                            class="w-full"
                            size="small"
                            display="chip"
                            filter
                            show-clear
                            :max-selected-labels="3"
                        />
                    </div>
                    <div v-if="passwordForm.scope === 'username'">
                        <label for="pwd-username" class="font-medium text-sm block mb-1">Username</label>
                        <InputText
                            id="pwd-username"
                            v-model="passwordForm.username"
                            placeholder="Masukkan username"
                            size="small"
                            class="w-full"
                            autocomplete="username"
                        />
                    </div>
                    <div>
                        <label for="pwd-new" class="font-medium text-sm block mb-1">Kata sandi baru</label>
                        <Password
                            id="pwd-new"
                            v-model="passwordForm.new_password"
                            :feedback="false"
                            toggle-mask
                            size="small"
                            class="w-full"
                            input-class="w-full"
                            autocomplete="new-password"
                        />
                    </div>
                    <div>
                        <label for="pwd-confirm" class="font-medium text-sm block mb-1">Konfirmasi kata sandi</label>
                        <Password
                            id="pwd-confirm"
                            v-model="passwordForm.confirm_password"
                            :feedback="false"
                            toggle-mask
                            size="small"
                            class="w-full"
                            input-class="w-full"
                            autocomplete="new-password"
                        />
                    </div>
                </div>
            </div>
            <template #footer>
                <div class="flex justify-content-end gap-2 w-full">
                    <Button
                        label="Batal"
                        severity="secondary"
                        outlined
                        size="small"
                        :disabled="passwordLoading"
                        @click="showPasswordDialog = false"
                    />
                    <Button
                        label="Update Password"
                        icon="pi pi-key"
                        size="small"
                        :loading="passwordLoading"
                        :disabled="passwordLoading"
                        @click="submitPasswordUpdate"
                    />
                </div>
            </template>
        </AppModalDialog>

        <!-- ═══ Modal Form Group ═══ -->
        <AppModalDialog
            :key="groupDrawerKey"
            v-model:visible="groupDrawerVisible"
            variant="primary"
            :icon="groupDrawerIcon"
            :title="groupDrawerTitle"
            :subtitle="groupDrawerSubtitle"
            size="md"
            @hide="groupDrawerVisible = false"
        >
            <div class="module-dev-user-group-management fw-dialog-host ugm-modal-body flex flex-column gap-3 w-full min-w-0">
                <div class="module-dev-user-group-management-form flex flex-column gap-3 w-full min-w-0">
                    <div class="formgrid grid w-full min-w-0">
                        <div class="field col-12">
                            <label for="gf-name" class="font-medium text-sm">Nama Group <span class="text-red-500">*</span></label>
                            <InputText id="gf-name" v-model="groupForm.name" size="small" fluid />
                        </div>
                        <div class="field col-12">
                            <label for="gf-desc" class="font-medium text-sm">Deskripsi</label>
                            <Textarea id="gf-desc" v-model="groupForm.description" rows="4" size="small" fluid auto-resize />
                        </div>
                        <div class="field col-12">
                            <span class="font-medium text-sm block mb-2">Warna Tag</span>
                            <div class="flex flex-wrap align-items-center gap-2">
                                <ColorPicker
                                    v-model="groupFormColorPicker"
                                    input-id="gf-color"
                                    format="hex"
                                />
                                <InputText
                                    v-model="groupForm.color"
                                    size="small"
                                    class="ugm-color-hex-input"
                                    maxlength="7"
                                    placeholder="#2563eb"
                                    aria-label="Kode warna hex"
                                    @blur="groupForm.color = normalizeGroupColorUi(groupForm.color)"
                                />
                                <UgmStatusTag :label="groupForm.name || 'Pratinjau'" shape="box" :color="groupForm.color" />
                            </div>
                            <div class="ugm-color-presets flex flex-wrap gap-1 mt-2" role="group" aria-label="Palette warna cepat">
                                <button
                                    v-for="hex in GROUP_COLOR_PRESETS"
                                    :key="hex"
                                    type="button"
                                    class="ugm-color-swatch"
                                    :class="{ 'ugm-color-swatch--active': normalizeGroupColorUi(groupForm.color) === hex }"
                                    :style="{ background: hex }"
                                    :aria-label="`Pilih warna ${hex}`"
                                    :title="hex"
                                    @click="setGroupColorPreset(hex)"
                                />
                            </div>
                        </div>
                        <div class="field col-12">
                            <label for="gf-level" class="font-medium text-sm">Level</label>
                            <Select
                                id="gf-level"
                                v-model="groupForm.level"
                                :options="levelOptions"
                                option-label="label"
                                option-value="value"
                                size="small"
                                fluid
                            />
                        </div>
                        <div class="field col-12">
                            <label for="gf-active" class="font-medium text-sm">Status</label>
                            <Select
                                id="gf-active"
                                v-model="groupForm.active"
                                :options="activeOptions"
                                option-label="label"
                                option-value="value"
                                size="small"
                                fluid
                            />
                        </div>
                        <div class="field col-12">
                            <label for="gf-first-load" class="font-medium text-sm">Modul First Load</label>
                            <Select
                                id="gf-first-load"
                                v-model="groupForm.first_load_module"
                                :options="groupFirstLoadModuleOptions"
                                option-label="label"
                                option-value="module_id"
                                :placeholder="FIRST_LOAD_EMPTY_PLACEHOLDER"
                                size="small"
                                fluid
                                filter
                                show-clear
                                reset-filter-on-hide
                                append-to="body"
                                scroll-height="16rem"
                                :filter-placeholder="MODULE_PICK_FILTER_PLACEHOLDER"
                                empty-filter-message="Tidak ada modul yang cocok."
                                empty-message="Belum ada modul aktif."
                                :filter-fields="['label', 'name', 'module_id']"
                                :loading="loadingGroupFirstLoadModules"
                                :disabled="loadingGroupFirstLoadModules"
                                class="ugm-fl-select"
                                panel-class="ugm-fl-select-panel"
                                @show="loadGroupFirstLoadModules"
                            >
                                <template #value="{ value, placeholder }">
                                    <UgmModulePickOption
                                        v-if="value"
                                        :row="groupFirstLoadModuleRow(value)"
                                        :module-id="value"
                                    />
                                    <span v-else class="ugm-fl-placeholder">{{ placeholder }}</span>
                                </template>
                                <template #option="{ option }">
                                    <UgmModulePickOption :row="option" :module-id="option.module_id" />
                                </template>
                            </Select>
                            <span v-if="false" class="text-xs text-color-secondary mt-1 block">
                                Modul aktif yang dibuka otomatis setelah login (atau level tertinggi saat mode All).
                            </span>
                            <span
                                v-if="!loadingGroupFirstLoadModules && groupFirstLoadModuleOptions.length === 0"
                                class="text-xs text-orange-500 mt-1 block"
                            >
                                Tidak ada modul aktif atau gagal memuat daftar modul.
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            <template #footer>
                <div class="flex justify-content-end gap-2 w-full">
                    <Button label="Batal" severity="secondary" outlined size="small" @click="groupDrawerVisible = false" />
                    <Button label="Simpan" icon="pi pi-check" size="small" :loading="groupSaving" @click="saveGroup" />
                </div>
            </template>
        </AppModalDialog>

        <!-- ═══ Modal Anggota Group ═══ -->
        <AppModalDialog
            v-model:visible="groupMembersVisible"
            variant="info"
            icon="pi pi-users"
            :title="groupMembersTitle"
            :subtitle="groupMembersSubtitle"
            size="md"
            width="min(42rem, 96vw)"
        >
            <div class="module-dev-user-group-management fw-dialog-host ugm-modal-body">
                <div v-if="loadingGroupMembers" class="text-center p-4 text-color-secondary">Memuat anggota…</div>
                <div v-else-if="groupMembers.length === 0" class="ugm-empty py-4">
                    <p class="ugm-empty-title">Belum ada anggota</p>
                    <p class="ugm-empty-desc">Group ini belum memiliki pengguna.</p>
                </div>
                <template v-else>
                    <ul class="ugm-members-list m-0 p-0 list-none flex flex-column gap-2">
                        <li v-for="(m, idx) in groupMembers" :key="m.user_id">
                            <button
                                type="button"
                                class="ugm-members-item"
                                :aria-label="`Lihat detail ${m.nama || m.username}`"
                                @click="openMemberDetail(m)"
                            >
                                <span class="ugm-members-no" aria-hidden="true">{{ groupMembersFirst + idx + 1 }}</span>
                                <Avatar
                                    :image="resolveStorageUrlForBrowser(m.avatar) || undefined"
                                    :label="resolveStorageUrlForBrowser(m.avatar) ? undefined : initials(m)"
                                    shape="circle"
                                    size="normal"
                                    :style="resolveStorageUrlForBrowser(m.avatar) ? undefined : { backgroundColor: avatarColor(m.nama), color: '#fff' }"
                                />
                                <div class="min-w-0 flex-1">
                                    <div class="font-semibold">{{ m.nama || '—' }}</div>
                                    <div class="text-xs text-color-secondary">
                                        {{ m.username }}<template v-if="m.email"> · {{ m.email }}</template>
                                    </div>
                                </div>
                                <UgmStatusTag :label="m.status_label" :tone="statusTone(m.status_key)" />
                            </button>
                        </li>
                    </ul>
                    <div v-if="groupMembersShowPaginator" class="mt-3">
                        <AppPaginatorBar
                            :first="groupMembersFirst"
                            :rows="GROUP_MEMBERS_PAGE_SIZE"
                            :total-records="groupMembersTotal"
                            :rows-per-page-options="[GROUP_MEMBERS_PAGE_SIZE]"
                            record-label="anggota"
                            @page="onGroupMembersPage"
                        />
                    </div>
                </template>
            </div>
            <template #footer>
                <Button label="Tutup" severity="secondary" outlined size="small" @click="groupMembersVisible = false" />
            </template>
        </AppModalDialog>

        <!-- ═══ Modal Otoritas User / Group ═══ -->
        <AppModalDialog
            v-model:visible="otoritasVisible"
            variant="primary"
            icon="pi pi-key"
            :title="otoritasTitle"
            :subtitle="otoritasSubtitle"
            size="form"
            maximizable
        >
            <div class="module-dev-user-group-management fw-dialog-host ugm-modal-body ugm-otoritas">
                <div v-if="loadingOtoritas" class="text-center p-4 text-color-secondary">Memuat otoritas…</div>
                <template v-else>
                    <Message v-if="otoritasIsAdmin" severity="info" variant="simple" size="small" :closable="false" class="mb-3 w-full">
                        {{ otoritasNote || 'Admin framework — akses penuh ke semua modul dan action.' }}
                    </Message>

                    <div v-if="!otoritasIsAdmin" class="flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                        <IconField icon-position="left" class="w-full max-w-20rem">
                            <InputIcon><i class="pi pi-search" /></InputIcon>
                            <InputText
                                v-model="otoritasKeyword"
                                size="small"
                                fluid
                                placeholder="Cari modul / action…"
                            />
                        </IconField>
                        <div class="text-sm text-color-secondary">
                            {{ otoritasFilteredModules.length }} modul
                            · {{ otoritasFilteredModules.reduce((n, m) => n + (m.actions?.length || 0), 0) }} action
                        </div>
                    </div>

                    <div v-if="!otoritasIsAdmin && otoritasFilteredModules.length === 0" class="ugm-empty py-4">
                        <p class="ugm-empty-title">Belum ada otoritas</p>
                        <p class="ugm-empty-desc">
                            {{ otoritasKeyword ? 'Tidak ada modul yang cocok dengan pencarian.' : 'Belum ada modul atau action yang diberikan.' }}
                        </p>
                    </div>

                    <div v-else-if="!otoritasIsAdmin" class="ugm-otoritas-list flex flex-column gap-2">
                        <div
                            v-for="(m, mi) in otoritasFilteredModules"
                            :key="m.module_id"
                            class="ugm-otoritas-mod"
                        >
                            <button
                                type="button"
                                class="ugm-otoritas-mod__head"
                                :aria-expanded="!!otoritasExpanded[m.module_id]"
                                @click="toggleOtoritasModule(m.module_id)"
                            >
                                <span class="ugm-otoritas-no" aria-hidden="true">{{ mi + 1 }}</span>
                                <i
                                    class="pi shrink-0"
                                    :class="otoritasExpanded[m.module_id] ? 'pi-chevron-down' : 'pi-chevron-right'"
                                    aria-hidden="true"
                                />
                                <span
                                    v-for="ip in [otoritasModuleIconProps(m.icon)]"
                                    :key="`${m.module_id}-icon`"
                                    class="ugm-otoritas-mod__icon shrink-0"
                                    aria-hidden="true"
                                >
                                    <AppMenuIcon
                                        v-if="ip.icon"
                                        :icon="ip.icon"
                                        :icon-style="ip.iconStyle"
                                        :icon-color-class="ip.iconColorClass"
                                    />
                                    <i v-else class="pi pi-box" />
                                </span>
                                <div class="min-w-0 flex-1 text-left">
                                    <div class="font-semibold">{{ m.name }}</div>
                                </div>
                                <span class="ugm-otoritas-mod__count">{{ m.actions?.length || 0 }} action</span>
                            </button>
                            <div v-if="otoritasExpanded[m.module_id]" class="ugm-otoritas-mod__body">
                                <div v-if="!m.actions?.length" class="text-sm text-color-secondary px-2 py-1">
                                    Modul diberikan tanpa action spesifik.
                                </div>
                                <ul v-else class="m-0 p-0 list-none flex flex-column gap-1">
                                    <li
                                        v-for="(a, ai) in m.actions"
                                        :key="`${m.module_id}-${a.action_id}`"
                                        class="ugm-otoritas-action"
                                    >
                                        <span class="ugm-otoritas-no ugm-otoritas-action__no" aria-hidden="true">{{ ai + 1 }}</span>
                                        <code class="ugm-otoritas-action__id">{{ a.action_id }}</code>
                                        <span class="ugm-otoritas-action__desc min-w-0">{{ a.description || '—' }}</span>
                                        <div v-if="a.sources?.length" class="ugm-otoritas-action__src flex flex-wrap gap-1">
                                            <UgmStatusTag
                                                v-for="(src, si) in a.sources"
                                                :key="`${a.action_id}-src-${si}`"
                                                :label="src"
                                                tone="gray"
                                                shape="box"
                                            />
                                        </div>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </template>
            </div>
            <template #footer>
                <Button label="Tutup" severity="secondary" outlined size="small" @click="otoritasVisible = false" />
            </template>
        </AppModalDialog>

        <!-- ═══ Drawer Filter User ═══ -->
        <Drawer
            v-model:visible="userFilterDrawerVisible"
            position="right"
            class="ugm-filter-drawer"
            :style="{ width: 'min(var(--fw-filter-panel-width, 22rem), 92vw)' }"
            :pt="{
                root: { class: 'ugm-filter-drawer' },
                header: { class: 'ugm-filter-drawer__header' },
                content: { class: 'ugm-filter-drawer__content' },
                closeButton: { class: 'ugm-filter-drawer__close' },
            }"
        >
            <template #header>
                <div class="fw-modal__heading">
                    <span class="fw-modal__icon" aria-hidden="true"><i class="pi pi-filter" /></span>
                    <div class="fw-modal__titles min-w-0">
                        <div class="fw-modal__title">Filter Pengguna</div>
                        <div class="fw-modal__subtitle">Saring daftar sesuai kriteria</div>
                    </div>
                </div>
            </template>
            <div class="ugm-filter-form flex flex-column gap-3">
                <div class="ugm-field">
                    <label for="ugm-f-status">Status akun</label>
                    <Select
                        id="ugm-f-status"
                        v-model="draftUserStatus"
                        :options="userStatusFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua status"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-field">
                    <label for="ugm-f-group">Group</label>
                    <Select
                        id="ugm-f-group"
                        v-model="draftUserGroup"
                        :options="groupFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua group"
                        fluid
                        size="small"
                        show-clear
                        filter
                    />
                </div>
                <div class="ugm-field">
                    <label for="ugm-f-admin">Admin framework</label>
                    <Select
                        id="ugm-f-admin"
                        v-model="draftUserIsAdmin"
                        :options="isAdminFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-field">
                    <label for="ugm-f-email">Email</label>
                    <Select
                        id="ugm-f-email"
                        v-model="draftUserHasEmail"
                        :options="presenceFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-field">
                    <label for="ugm-f-login">Riwayat login</label>
                    <Select
                        id="ugm-f-login"
                        v-model="draftUserLoginState"
                        :options="[
                            { label: 'Semua', value: null },
                            { label: 'Pernah login', value: 'yes' },
                            { label: 'Belum pernah login', value: 'no' },
                        ]"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-filter-actions">
                    <Button label="Reset" severity="secondary" outlined icon="pi pi-refresh" size="small" @click="resetUserFilters" />
                    <Button label="Terapkan" icon="pi pi-check" size="small" @click="applyUserDraftFilters" />
                </div>
            </div>
        </Drawer>

        <!-- ═══ Drawer Filter Group ═══ -->
        <Drawer
            v-model:visible="groupFilterDrawerVisible"
            position="right"
            class="ugm-filter-drawer"
            :style="{ width: 'min(var(--fw-filter-panel-width, 22rem), 92vw)' }"
            :pt="{
                root: { class: 'ugm-filter-drawer' },
                header: { class: 'ugm-filter-drawer__header' },
                content: { class: 'ugm-filter-drawer__content' },
                closeButton: { class: 'ugm-filter-drawer__close' },
            }"
        >
            <template #header>
                <div class="fw-modal__heading">
                    <span class="fw-modal__icon" aria-hidden="true"><i class="pi pi-filter" /></span>
                    <div class="fw-modal__titles min-w-0">
                        <div class="fw-modal__title">Filter Group</div>
                        <div class="fw-modal__subtitle">Saring daftar sesuai kriteria</div>
                    </div>
                </div>
            </template>
            <div class="ugm-filter-form flex flex-column gap-3">
                <div class="ugm-field">
                    <label for="ugm-gf-status">Status</label>
                    <Select
                        id="ugm-gf-status"
                        v-model="draftGroupStatus"
                        :options="groupStatusFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua status"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-field">
                    <label for="ugm-gf-level">Level</label>
                    <Select
                        id="ugm-gf-level"
                        v-model="draftGroupLevel"
                        :options="levelFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua level"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-field">
                    <label for="ugm-gf-members">Anggota</label>
                    <Select
                        id="ugm-gf-members"
                        v-model="draftGroupMembers"
                        :options="membersFilterOptions"
                        option-label="label"
                        option-value="value"
                        placeholder="Semua"
                        fluid
                        size="small"
                        show-clear
                    />
                </div>
                <div class="ugm-filter-actions">
                    <Button label="Reset" severity="secondary" outlined icon="pi pi-refresh" size="small" @click="resetGroupFilters" />
                    <Button label="Terapkan" icon="pi pi-check" size="small" @click="applyGroupDraftFilters" />
                </div>
            </div>
        </Drawer>
    </div>
</template>

<style scoped>
.ugm-filter-select {
    min-width: 8.5rem;
}
.ugm-info-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
}
.ugm-info-row {
    display: grid;
    grid-template-columns: 9rem 1fr;
    gap: 0.5rem;
    align-items: baseline;
}
.ugm-info-row dt {
    font-size: 0.8125rem;
    color: var(--p-text-muted-color, var(--text-color-secondary));
    margin: 0;
}
.ugm-info-row dd {
    font-size: 0.875rem;
    margin: 0;
    word-break: break-word;
}
.module-dev-user-group-management-form .field label {
    display: block;
    margin-bottom: 0.35rem;
}
.module-dev-user-group-management-form :deep(.p-select),
.module-dev-user-group-management-form :deep(.p-multiselect),
.module-dev-user-group-management-form :deep(.p-password),
.module-dev-user-group-management-form :deep(.p-iconfield) {
    display: flex;
    width: 100%;
    max-width: 100%;
}
.module-dev-user-group-management-form :deep(.p-multiselect-label),
.module-dev-user-group-management-form :deep(.p-select-label) {
    flex: 1 1 auto;
    min-width: 0;
}
.module-dev-user-group-management-form :deep(.p-password-input) {
    width: 100%;
}
.ugm-form-nav-btn {
    flex: 1 1 auto;
}
.ugm-group-more {
    appearance: none;
    border: 1px solid var(--fw-border, var(--p-content-border-color, #e2e8f0));
    background: color-mix(in srgb, var(--fw-accent, var(--p-primary-color, #3b82f6)) 10%, transparent);
    color: var(--fw-accent, var(--p-primary-color, #2563eb));
    font: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1;
    padding: 0.35rem 0.5rem;
    border-radius: 999px;
    cursor: pointer;
}
.ugm-group-more:hover {
    background: color-mix(in srgb, var(--fw-accent, var(--p-primary-color, #3b82f6)) 18%, transparent);
}
.ugm-group-more:focus-visible {
    outline: 2px solid var(--fw-accent, var(--p-primary-color, #3b82f6));
    outline-offset: 2px;
}
.ugm-color-hex-input {
    width: 7.5rem;
    max-width: 100%;
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace;
}
.ugm-color-swatch {
    appearance: none;
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 999px;
    border: 2px solid transparent;
    cursor: pointer;
    padding: 0;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, #000 12%, transparent);
}
.ugm-color-swatch:hover {
    transform: scale(1.08);
}
.ugm-color-swatch--active {
    border-color: var(--fw-text, var(--p-text-color, #0f172a));
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--fw-accent, #3b82f6) 35%, transparent);
}
.ugm-group-color-dot {
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 999px;
    flex-shrink: 0;
}
.ugm-user-name-btn {
    appearance: none;
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    cursor: pointer;
    color: inherit;
    font: inherit;
    width: 100%;
    border-radius: var(--fw-radius, 6px);
}
.ugm-user-name-btn:hover .ugm-user-name-btn__name {
    color: var(--fw-accent, var(--p-primary-color, #2563eb));
    text-decoration: underline;
}
.ugm-user-name-btn:focus-visible {
    outline: 2px solid var(--fw-accent, var(--p-primary-color, #2563eb));
    outline-offset: 2px;
}
.ugm-members-link {
    appearance: none;
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    cursor: pointer;
    font: inherit;
    font-weight: 700;
    color: var(--fw-accent, var(--p-primary-color, #2563eb));
    text-decoration: underline;
    text-underline-offset: 2px;
}
.ugm-members-link:hover {
    opacity: 0.85;
}
.ugm-members-link:focus-visible {
    outline: 2px solid var(--fw-accent, var(--p-primary-color, #2563eb));
    outline-offset: 2px;
}
.ugm-members-item {
    appearance: none;
    border: 1px solid var(--fw-border, var(--p-content-border-color, #e2e8f0));
    background: var(--fw-bg2, var(--p-content-background, #fff));
    border-radius: var(--fw-radius, 8px);
    padding: 0.55rem 0.7rem;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    width: 100%;
    text-align: left;
    cursor: pointer;
    color: inherit;
    font: inherit;
}
.ugm-members-no {
    flex-shrink: 0;
    min-width: 1.5rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
    text-align: right;
    font-variant-numeric: tabular-nums;
}
.ugm-otoritas-no {
    flex-shrink: 0;
    min-width: 1.35rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
    text-align: right;
    font-variant-numeric: tabular-nums;
    line-height: 1.4;
}
.ugm-otoritas-mod {
    border: 1px solid var(--fw-border, var(--p-content-border-color, #e2e8f0));
    border-radius: var(--fw-radius, 8px);
    overflow: hidden;
    background: var(--fw-bg2, var(--p-content-background, #fff));
}
.ugm-otoritas-mod__head {
    appearance: none;
    border: none;
    background: transparent;
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.55rem 0.7rem;
    cursor: pointer;
    color: inherit;
    font: inherit;
    text-align: left;
}
.ugm-otoritas-mod__head:hover {
    background: color-mix(in srgb, var(--fw-accent, #3b82f6) 6%, transparent);
}
.ugm-otoritas-mod__count {
    flex-shrink: 0;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}
.ugm-otoritas-mod__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    font-size: 1rem;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}
.ugm-otoritas-mod__body {
    padding: 0.35rem 0.7rem 0.7rem 0.7rem;
    border-top: 1px solid var(--fw-border, var(--p-content-border-color, #e2e8f0));
}
.ugm-otoritas-action {
    display: grid;
    grid-template-columns: 1.35rem minmax(7rem, 11rem) 1fr;
    gap: 0.35rem 0.5rem;
    align-items: start;
    padding: 0.35rem 0.4rem;
    border-radius: 0.35rem;
}
.ugm-otoritas-action:hover {
    background: color-mix(in srgb, var(--fw-text, #0f172a) 4%, transparent);
}
.ugm-otoritas-action__no {
    padding-top: 0.1rem;
}
.ugm-otoritas-action__id {
    font-size: 0.75rem;
    font-weight: 600;
    word-break: break-all;
}
.ugm-otoritas-action__desc {
    font-size: 0.8rem;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}
.ugm-otoritas-action__src {
    grid-column: 2 / -1;
}
@media (max-width: 640px) {
    .ugm-otoritas-action {
        grid-template-columns: 1.35rem 1fr;
    }
    .ugm-otoritas-action__id {
        grid-column: 2;
    }
    .ugm-otoritas-action__desc {
        grid-column: 2;
    }
    .ugm-otoritas-action__src {
        grid-column: 2;
    }
}
.ugm-members-item:hover {
    border-color: color-mix(in srgb, var(--fw-accent, #3b82f6) 45%, transparent);
    background: color-mix(in srgb, var(--fw-accent, #3b82f6) 6%, transparent);
}
.ugm-members-item:focus-visible {
    outline: 2px solid var(--fw-accent, var(--p-primary-color, #2563eb));
    outline-offset: 2px;
}
.ugm-json-editor {
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace !important;
    font-size: 12px !important;
    line-height: 1.5 !important;
    min-height: 240px;
    border: 1px solid var(--fw-border, var(--p-content-border-color, #e5e7eb));
    border-radius: var(--fw-radius, 6px);
    overflow: hidden;
}
.ugm-json-editor :deep(.cm-editor) {
    min-height: 238px;
}
.ugm-json-editor :deep(.cm-scroller) {
    min-height: 238px;
}
.ugm-json-editor :deep(.cm-content) {
    padding: 0.75rem;
}
.ugm-password-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.5rem;
    align-items: start;
}
.ugm-password-grid :deep(.p-inputtext) {
    width: 100%;
}
@media (max-width: 600px) {
    .ugm-password-grid {
        grid-template-columns: 1fr;
    }
}
.ugm-password-info-card {
    padding: 1rem 1.25rem;
    background: var(--fw-bg2, var(--p-content-background, #f8fafc));
    border: 1px solid var(--fw-border, var(--p-content-border-color, #e5e7eb));
    border-radius: var(--fw-radius, 6px);
}
.ugm-password-info-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--fw-font-size-md, 0.875rem);
    font-weight: 600;
    color: var(--fw-text, inherit);
    margin-bottom: 0.75rem;
}
.ugm-password-info-title i {
    color: var(--fw-accent, var(--p-primary-color, #3b82f6));
}
.ugm-password-info-list {
    margin: 0;
    padding-left: 1.25rem;
    font-size: var(--fw-font-size-sm, 0.8125rem);
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
    line-height: 1.7;
}
.ugm-password-info-list li {
    margin-bottom: 0.35rem;
}
.ugm-password-info-list li:last-child {
    margin-bottom: 0;
}
</style>
