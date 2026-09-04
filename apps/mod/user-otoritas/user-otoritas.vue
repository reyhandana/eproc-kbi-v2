<script setup>
/**
 * User Otoritas — kelola hak group/user operasional (di luar developer, internal-developer, admin).
 * Shell selaras user-group-management / dev-ref-customer.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import AutoComplete from 'primevue/autocomplete';
import {
    buildMenuSectionsFromFlatFwModules,
    fwModuleMatchesMenuPreviewKeyword,
    menuSegmentsPrefixMatch,
    parseFwModuleMenuPathSegments,
} from '@/composables/useMenuTree';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import OtoritasCatalogLeaf from './components/OtoritasCatalogLeaf.vue';
import './user-otoritas.css';

defineProps({
    payload: { type: Object, default: null },
});

/** ID modul dispatcher (= folder). */
const MODULE_ID = 'user-otoritas';

/** Label section orphan (modul tanpa path menu). */
const MENU_ORPHAN_LABEL = 'Lainnya';

// Dispatcher API + RBAC + notifikasi + formatter error
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();

// ── State muat halaman ──
/** Spinner muat katalog awal. */
const loadingRef = ref(true);
/** Spinner saran AutoComplete group. */
const loadingGroupOptions = ref(false);
/** Spinner saran AutoComplete user. */
const loadingUserOptions = ref(false);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');

// ── Katalog & pemilihan ──
/** Katalog modul+action dari data.list. */
const catalog = ref([]);
/** Objek group terpilih (punya label). */
const selectedGroup = ref(null);
/** Objek user terpilih (punya label). */
const selectedUser = ref(null);
/** Saran AutoComplete group. */
const groupSuggestions = ref([]);
/** Saran AutoComplete user. */
const userSuggestions = ref([]);

// ── Filter katalog ──
/** Keyword filter katalog menu. */
const catalogSearchKeyword = ref('');
/** Mode tampilan: all | selected | unselected. */
const catalogVisibilityMode = ref('all');
/** Opsi Select filter tampilan. */
const catalogVisibilityOptions = [
    { label: 'Semua', value: 'all' },
    { label: 'Tercentang saja', value: 'selected' },
    { label: 'Belum tercentang', value: 'unselected' },
];
/** Highlight daun PanelMenu (opsional). */
const otoritasSelectedModuleId = ref(null);
/** expandedKeys PanelMenu. */
const otoritasMenuExpandedKeys = ref({});
/** Expand/collapse per brand section. */
const otoritasSectionExpanded = ref({});

// ── Otoritas centang / simpan ──
/** Memuat centang dari API group/user. */
const loadingAuthority = ref(false);
/** Mode muat: 'group' | 'user' | null. */
const authorityLoadingMode = ref(null);
/** Sedang menyimpan otoritas. */
const savingAuthority = ref(false);
/** Refresh katalog tanpa fullscreen loading. */
const loadingCatalogRefresh = ref(false);
/** { [module_id]: action[] } centang action. */
const selectedActionsByModule = ref({});
/** Modul tanpa action: centang = hanya has_modules. */
const selectedModuleOnlyIds = ref({});

// ── Computed ──

/** Modul aktif untuk katalog (filter keyword + active). */
const catalogBaseModules = computed(() => {
    const kw = catalogSearchKeyword.value;
    return catalog.value.filter((m) => {
        if (m.active === 0) return false;
        if (kw.trim() && !fwModuleMatchesMenuPreviewKeyword(m, kw)) return false;
        return true;
    });
});

/** Index cepat module_id → row katalog. */
const catalogByModuleId = computed(() => {
    const o = {};
    for (const m of catalog.value) {
        o[m.module_id] = m;
    }
    return o;
});

/** Modul punya minimal satu action/modul-only tercentang. */
function moduleHasSelectedAction(moduleId) {
    if (selectedModuleOnlyIds.value[moduleId]) return true;
    return (selectedActionsByModule.value[moduleId] ?? []).length > 0;
}

/** Modul masih punya action yang belum tercentang. */
function moduleHasUnselectedAction(moduleId) {
    const mod = catalogByModuleId.value[moduleId];
    if (!mod?.actions?.length) {
        return !selectedModuleOnlyIds.value[moduleId];
    }
    const sel = new Set((selectedActionsByModule.value[moduleId] ?? []).map((a) => a.action_id));
    return mod.actions.some((a) => !sel.has(a.action_id));
}

/** Modul untuk pohon setelah filter tampilan. */
const catalogModulesForMenu = computed(() => {
    const base = catalogBaseModules.value;
    const mode = catalogVisibilityMode.value;
    if (mode === 'selected') {
        return base.filter((m) => moduleHasSelectedAction(m.module_id));
    }
    if (mode === 'unselected') {
        return base.filter((m) => moduleHasUnselectedAction(m.module_id));
    }
    return base;
});

/** Action yang ditampilkan per modul sesuai mode filter. */
function actionsToShowForModule(moduleId) {
    const mod = catalogByModuleId.value[moduleId];
    const all = mod?.actions ?? [];
    const mode = catalogVisibilityMode.value;
    if (mode === 'all') return all;
    if (mode === 'selected') return selectedActionsByModule.value[moduleId] ?? [];
    if (mode === 'unselected') {
        const selIds = new Set((selectedActionsByModule.value[moduleId] ?? []).map((a) => a.action_id));
        return all.filter((a) => !selIds.has(a.action_id));
    }
    return all;
}

/** Jumlah action tercentang. */
const checkedActionCount = computed(() => {
    let n = 0;
    for (const mid of Object.keys(selectedActionsByModule.value)) {
        n += (selectedActionsByModule.value[mid] ?? []).length;
    }
    return n;
});

/** Jumlah modul-only tercentang. */
const checkedModuleOnlyCount = computed(() => {
    let n = 0;
    for (const v of Object.values(selectedModuleOnlyIds.value)) {
        if (v) n += 1;
    }
    return n;
});

/** Boleh klik Simpan. */
const canSaveAuthority = computed(() => {
    if (
        savingAuthority.value ||
        loadingAuthority.value ||
        loadingRef.value ||
        loadingCatalogRefresh.value
    ) {
        return false;
    }
    if (selectedUser.value?.user_id) return can('user_save');
    if (selectedGroup.value?.group_id) return can('group_save');
    return false;
});

/** Pesan empty pohon katalog. */
const catalogListEmptyMessage = computed(() => {
    if (catalogBaseModules.value.length === 0) {
        return 'Tidak ada modul yang cocok. Kosongkan pencarian atau pastikan ada modul aktif di katalog.';
    }
    if (catalogModulesForMenu.value.length === 0) {
        return 'Tidak ada modul untuk filter tampilan ini. Pilih Semua, ubah centang, atau ganti filter Tercentang/Belum tercentang.';
    }
    return '';
});

/** Mode kerja: user override / group / belum pilih. */
const authorityMode = computed(() => {
    if (selectedUser.value?.user_id) return 'user';
    if (selectedGroup.value?.group_id) return 'group';
    return null;
});

/** Subtitle header sesuai subjek terpilih. */
const pageSubtitle = computed(() => {
    if (authorityMode.value === 'user') {
        const u = selectedUser.value;
        return `Override user: ${formatUserPickLabel(u)}`;
    }
    if (authorityMode.value === 'group') {
        const g = selectedGroup.value;
        return `Hak group: ${g.name || g.label || 'group'}`;
    }
    return 'Pilih group untuk mengedit hak group, atau user untuk override per pengguna.';
});

/** Label tampilan user di picklist / subtitle (tanpa user_id). */
function formatUserPickLabel(u) {
    if (!u) return 'pengguna';
    const nama = String(u.nama ?? '').trim();
    const username = String(u.username ?? '').trim();
    if (nama && username) return `${nama} · @${username}`;
    if (nama) return nama;
    if (username) return `@${username}`;
    return u.label || 'pengguna';
}

/** Inisial untuk Avatar bila tidak ada foto. */
function userPickInitials(u) {
    const nama = String(u?.nama ?? '').trim();
    if (nama) {
        const parts = nama.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
        }
        return nama.slice(0, 2).toUpperCase();
    }
    const username = String(u?.username ?? '').trim();
    return username.slice(0, 2).toUpperCase() || '?';
}

/** Teks jumlah anggota group untuk picklist. */
function formatGroupMemberCount(n) {
    const count = Number(n ?? 0);
    if (!Number.isFinite(count) || count <= 0) return '0 anggota';
    return `${count} anggota`;
}

/** Teks konteks panel kiri. */
const contextMessage = computed(() => {
    if (authorityMode.value === 'user') {
        return 'Mode override user — centang disimpan sebagai hak langsung pengguna (bukan gabungan dari group).';
    }
    if (authorityMode.value === 'group') {
        return 'Mode hak group — centang disimpan ke pasangan modul/action group yang dipilih.';
    }
    return 'Pilih group atau user di atas untuk memuat dan menyimpan otoritas.';
});

/** Ringkasan footer. */
const footerSummary = computed(() => {
    return `${catalogModulesForMenu.value.length} modul tampil · ${checkedActionCount.value} action · ${checkedModuleOnlyCount.value} modul tanpa action`;
});

/** Kumpulkan key expandable dari pohon PanelMenu. */
function collectExpandableKeysFromItems(items, keys = {}) {
    if (!Array.isArray(items)) return keys;
    for (const item of items) {
        if (item?.items?.length) {
            keys[item.key] = true;
            collectExpandableKeysFromItems(item.items, keys);
        }
    }
    return keys;
}

/** Section menu (brand + orphan) untuk preview. */
const otoritasMenuSections = computed(() => {
    const raw = buildMenuSectionsFromFlatFwModules(
        catalogModulesForMenu.value,
        () => {},
        otoritasSelectedModuleId,
        { onlySidebarVisible: false, orphanSectionHeader: MENU_ORPHAN_LABEL },
    );
    const withBrand = raw.filter((s) => s.sectionBrand != null);
    const orphanOnly = raw.filter((s) => s.sectionBrand == null);
    withBrand.sort((a, b) =>
        String(a.header ?? '').localeCompare(String(b.header ?? ''), 'id', { sensitivity: 'base' }),
    );
    return [...withBrand, ...orphanOnly];
});

/** Key stabil per section. */
function otoritasSectionKey(section) {
    if (section.sectionBrand?.key) return String(section.sectionBrand.key);
    return `orphan:${String(section.header ?? 'menu')}`;
}

/** ID DOM aman untuk aria. */
function otoritasSectionDomId(section) {
    return otoritasSectionKey(section).replace(/[^a-zA-Z0-9_-]/g, '-');
}

/** Apakah brand section terbuka. */
function isOtoritasSectionExpanded(section) {
    return otoritasSectionExpanded.value[otoritasSectionKey(section)] !== false;
}

/** Toggle expand brand section. */
function toggleOtoritasSection(section) {
    const k = otoritasSectionKey(section);
    const open = !isOtoritasSectionExpanded(section);
    otoritasSectionExpanded.value = { ...otoritasSectionExpanded.value, [k]: open };
}

/** Buka semua brand + node PanelMenu. */
function expandAllOtoritasCatalog() {
    const sec = { ...otoritasSectionExpanded.value };
    for (const s of otoritasMenuSections.value) {
        sec[otoritasSectionKey(s)] = true;
    }
    otoritasSectionExpanded.value = sec;
    const keys = {};
    for (const s of otoritasMenuSections.value) {
        collectExpandableKeysFromItems(s.items, keys);
    }
    otoritasMenuExpandedKeys.value = keys;
}

/** Tutup semua brand + node PanelMenu. */
function collapseAllOtoritasCatalog() {
    const sec = { ...otoritasSectionExpanded.value };
    for (const s of otoritasMenuSections.value) {
        sec[otoritasSectionKey(s)] = false;
    }
    otoritasSectionExpanded.value = sec;
    otoritasMenuExpandedKeys.value = {};
}

/** True jika semua brand & node expandable terbuka. */
const isOtoritasCatalogFullyExpanded = computed(() => {
    const secs = otoritasMenuSections.value;
    if (secs.length === 0) return false;
    for (const s of secs) {
        if (otoritasSectionExpanded.value[otoritasSectionKey(s)] === false) return false;
    }
    const allKeys = {};
    for (const s of secs) {
        collectExpandableKeysFromItems(s.items, allKeys);
    }
    const required = Object.keys(allKeys);
    const expanded = otoritasMenuExpandedKeys.value;
    for (const key of required) {
        if (!expanded[key]) return false;
    }
    return true;
});

/** Toggle expand/collapse seluruh katalog. */
function toggleExpandCollapseOtoritasCatalog() {
    if (isOtoritasCatalogFullyExpanded.value) {
        collapseAllOtoritasCatalog();
    } else {
        expandAllOtoritasCatalog();
    }
}

/** Modul di bawah folder path. */
function getModulesUnderOtoritasFolder(folderPathSegments) {
    return catalogModulesForMenu.value.filter((m) =>
        menuSegmentsPrefixMatch(parseFwModuleMenuPathSegments(m), folderPathSegments),
    );
}

/** Hitung modul di folder. */
function countModulesInOtoritasFolder(folderPathSegments) {
    if (!folderPathSegments?.length) return 0;
    return getModulesUnderOtoritasFolder(folderPathSegments).length;
}

/** Jumlah action di katalog untuk module_id. */
function countActionsInOtoritasModule(moduleId) {
    return catalogByModuleId.value[moduleId]?.actions?.length ?? 0;
}

/** Modul helper onmenu=0. */
function isModuleOffMenu(moduleId) {
    const mod = catalogByModuleId.value[moduleId];
    return mod != null && Number(mod.onmenu) === 0;
}

/** Hitung daun modul di pohon items. */
function countLeafModulesInOtoritasItems(items) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    let n = 0;
    for (const it of items) {
        if (it?.module_id) n += 1;
        if (it?.items?.length) n += countLeafModulesInOtoritasItems(it.items);
    }
    return n;
}

/** Aria-label checkbox baris modul. */
function moduleRowAriaLabel(moduleId) {
    const mod = catalogByModuleId.value[moduleId];
    const name = mod?.name || 'modul';
    const hasActions = mod?.actions?.length;
    const prefix = hasActions
        ? 'Pilih semua action modul '
        : 'Akses modul (hanya penghubung modul, tanpa action) — ';
    return prefix + name;
}

watch([catalogSearchKeyword, catalogVisibilityMode], () => {
    otoritasMenuExpandedKeys.value = {};
    otoritasSectionExpanded.value = {};
});

watch(
    otoritasMenuSections,
    (secs) => {
        const keys = {};
        for (const sec of secs) {
            collectExpandableKeysFromItems(sec.items, keys);
        }
        otoritasMenuExpandedKeys.value = keys;
        const next = { ...otoritasSectionExpanded.value };
        for (const s of secs) {
            next[otoritasSectionKey(s)] = next[otoritasSectionKey(s)] !== false;
        }
        otoritasSectionExpanded.value = next;
    },
    { immediate: true },
);

/** Inisialisasi map centang selaras katalog. */
function initSelectedActionsByModule() {
    const next = { ...selectedActionsByModule.value };
    const ids = new Set(catalog.value.map((m) => m.module_id));
    for (const id of Object.keys(next)) {
        if (!ids.has(id)) delete next[id];
    }
    for (const m of catalog.value) {
        if (next[m.module_id] === undefined) next[m.module_id] = [];
    }
    selectedActionsByModule.value = next;

    const mo = { ...selectedModuleOnlyIds.value };
    for (const id of Object.keys(mo)) {
        if (!ids.has(id)) delete mo[id];
    }
    for (const m of catalog.value) {
        if (!(m.actions?.length) && mo[m.module_id] === undefined) {
            mo[m.module_id] = false;
        }
    }
    selectedModuleOnlyIds.value = mo;
}

/** Semua action modul tercentang. */
function isAllActionsSelected(moduleId, actions) {
    if (!actions?.length) return false;
    const sel = selectedActionsByModule.value[moduleId] ?? [];
    const want = new Set(actions.map((a) => a.action_id));
    const have = new Set(sel.map((a) => a.action_id));
    if (have.size !== want.size) return false;
    for (const id of want) {
        if (!have.has(id)) return false;
    }
    return true;
}

/** Sebagian action tercentang. */
function isSomeActionsSelected(moduleId, actions) {
    if (!actions?.length) return false;
    const sel = selectedActionsByModule.value[moduleId] ?? [];
    return sel.length > 0 && !isAllActionsSelected(moduleId, actions);
}

/** Set semua / kosongkan action modul. */
function toggleSelectAllActionsForModule(moduleId, actions, checked) {
    if (!actions?.length) return;
    selectedActionsByModule.value = {
        ...selectedActionsByModule.value,
        [moduleId]: checked ? [...actions] : [],
    };
}

/** Modul-only tercentang. */
function isModuleOnlyRowSelected(moduleId) {
    return !!selectedModuleOnlyIds.value[moduleId];
}

/** Model checkbox baris modul. */
function moduleRowCheckboxModel(moduleId, actions) {
    const list = actions ?? [];
    if (list.length) return isAllActionsSelected(moduleId, list);
    return isModuleOnlyRowSelected(moduleId);
}

/** Indeterminate checkbox baris modul. */
function moduleRowCheckboxIndeterminate(moduleId, actions) {
    const list = actions ?? [];
    if (!list.length) return false;
    return isSomeActionsSelected(moduleId, list);
}

/** Update checkbox baris modul. */
function moduleRowCheckboxUpdate(moduleId, actions, checked) {
    const list = actions ?? [];
    if (list.length) {
        toggleSelectAllActionsForModule(moduleId, list, checked);
    } else {
        selectedModuleOnlyIds.value = {
            ...selectedModuleOnlyIds.value,
            [moduleId]: checked,
        };
    }
}

/** Action tercentang. */
function isActionSelected(moduleId, action) {
    const sel = selectedActionsByModule.value[moduleId] ?? [];
    return sel.some((a) => a.action_id === action.action_id);
}

/** Toggle satu action. */
function toggleAction(moduleId, action, checked) {
    const current = selectedActionsByModule.value[moduleId] ?? [];
    if (checked) {
        if (!current.some((a) => a.action_id === action.action_id)) {
            selectedActionsByModule.value = {
                ...selectedActionsByModule.value,
                [moduleId]: [...current, action],
            };
        }
    } else {
        selectedActionsByModule.value = {
            ...selectedActionsByModule.value,
            [moduleId]: current.filter((a) => a.action_id !== action.action_id),
        };
    }
}

/** Terapkan pasangan module/action dari API ke centang. */
function applyActionPairsToSelection(pairsFromApi) {
    const pairSet = new Set();
    for (const row of pairsFromApi ?? []) {
        if (row?.module_id && row?.action_id) {
            pairSet.add(`${row.module_id}\0${row.action_id}`);
        }
    }
    const next = { ...selectedActionsByModule.value };
    for (const m of catalog.value) {
        const mid = m.module_id;
        const selected = [];
        for (const a of m.actions ?? []) {
            if (pairSet.has(`${mid}\0${a.action_id}`)) selected.push(a);
        }
        next[mid] = selected;
    }
    selectedActionsByModule.value = next;
}

/** Sinkron centang modul tanpa action dari module_ids API. */
function applyModuleIdsFromApi(moduleIdsFromApi) {
    const set = new Set((moduleIdsFromApi ?? []).map((id) => String(id)));
    const next = { ...selectedModuleOnlyIds.value };
    for (const m of catalog.value) {
        const mid = m.module_id;
        if (!(m.actions?.length)) {
            next[mid] = set.has(mid);
        } else if (next[mid] !== undefined) {
            delete next[mid];
        }
    }
    for (const k of Object.keys(next)) {
        if (!catalog.value.some((m) => m.module_id === k)) delete next[k];
    }
    selectedModuleOnlyIds.value = next;
}

/** Kosongkan semua centang. */
function clearAuthoritySelection() {
    const next = {};
    for (const m of catalog.value) {
        next[m.module_id] = [];
    }
    selectedActionsByModule.value = next;
    const mo = {};
    for (const m of catalog.value) {
        if (!(m.actions?.length)) mo[m.module_id] = false;
    }
    selectedModuleOnlyIds.value = mo;
}

/** Muat otoritas group dari API. */
async function loadGroupSelection(groupId) {
    if (!groupId || !can('group_get')) return;
    authorityLoadingMode.value = 'group';
    loadingAuthority.value = true;
    try {
        const res = await module(MODULE_ID, 'group', 'get', { group_id: groupId });
        const data = res.result ?? res;
        applyActionPairsToSelection(data.actions);
        applyModuleIdsFromApi(data.module_ids);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        loadingAuthority.value = false;
        authorityLoadingMode.value = null;
    }
}

/** Muat override otoritas user dari API. */
async function loadUserOverrideSelection(userId) {
    if (!userId || !can('user_get')) return;
    authorityLoadingMode.value = 'user';
    loadingAuthority.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'get', { user_id: userId });
        const data = res.result ?? res;
        applyActionPairsToSelection(data.actions);
        applyModuleIdsFromApi(data.module_ids);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        loadingAuthority.value = false;
        authorityLoadingMode.value = null;
    }
}

/** Refresh centang sesuai subjek terpilih. */
async function refreshAuthorityCheckboxes() {
    if (selectedUser.value?.user_id) {
        if (!can('user_get')) {
            clearAuthoritySelection();
            return;
        }
        await loadUserOverrideSelection(selectedUser.value.user_id);
        return;
    }
    if (selectedGroup.value?.group_id) {
        if (!can('group_get')) {
            clearAuthoritySelection();
            return;
        }
        await loadGroupSelection(selectedGroup.value.group_id);
        return;
    }
    clearAuthoritySelection();
}

watch(
    () => selectedGroup.value?.group_id,
    async () => {
        selectedUser.value = null;
        userSuggestions.value = [];
        await nextTick();
        await refreshAuthorityCheckboxes();
    },
);

watch(
    () => selectedUser.value?.user_id,
    async () => {
        await refreshAuthorityCheckboxes();
    },
);

/** Muat katalog awal (fullscreen). */
async function loadReference() {
    loadingRef.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'data', 'list');
        const data = res.result ?? res;
        catalog.value = data.catalog ?? [];
        initSelectedActionsByModule();
        await refreshAuthorityCheckboxes();
    } catch (e) {
        pageError.value = formatUserFacingError(e);
    } finally {
        loadingRef.value = false;
    }
}

/** Muat ulang katalog + otoritas (toolbar). */
async function reloadCatalogAndAuthority() {
    loadingCatalogRefresh.value = true;
    try {
        const res = await module(MODULE_ID, 'data', 'list');
        const data = res.result ?? res;
        catalog.value = data.catalog ?? [];
        initSelectedActionsByModule();
        await refreshAuthorityCheckboxes();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        loadingCatalogRefresh.value = false;
    }
}

/** Pasangan module/action yang tercentang. */
function buildCheckedPairs() {
    const pairs = [];
    for (const m of catalog.value) {
        const mid = m.module_id;
        for (const a of selectedActionsByModule.value[mid] ?? []) {
            pairs.push({ module_id: mid, action_id: a.action_id });
        }
    }
    return pairs;
}

/** Simpan otoritas group atau override user. */
async function saveAuthority() {
    if (!canSaveAuthority.value) {
        toast.warning('Pilih group atau user terlebih dahulu, atau Anda tidak punya izin simpan.');
        return;
    }
    const actions = buildCheckedPairs();
    const fromPairs = new Set(actions.map((p) => p.module_id));
    const moduleOnly = Object.entries(selectedModuleOnlyIds.value)
        .filter(([, on]) => on)
        .map(([id]) => id);
    const moduleIds = [...new Set([...fromPairs, ...moduleOnly])];

    savingAuthority.value = true;
    try {
        if (selectedUser.value?.user_id) {
            await module(MODULE_ID, 'user', 'save', {
                user_id: selectedUser.value.user_id,
                module_ids: moduleIds,
                actions,
            });
            toast.success('Otoritas override user telah diperbarui.');
        } else if (selectedGroup.value?.group_id) {
            await module(MODULE_ID, 'group', 'save', {
                group_id: selectedGroup.value.group_id,
                module_ids: moduleIds,
                actions,
            });
            toast.success('Otoritas group telah diperbarui.');
        }
        await refreshAuthorityCheckboxes();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        savingAuthority.value = false;
    }
}

/** Complete AutoComplete group. */
async function onGroupComplete(event) {
    if (!can('group_list')) {
        groupSuggestions.value = [];
        return;
    }
    const q = (event.query ?? '').trim();
    loadingGroupOptions.value = true;
    try {
        const res = await module(MODULE_ID, 'group', 'list', {
            page: 1,
            limit: 50,
            keyword: q,
        });
        const data = res.result ?? res;
        const rows = Array.isArray(data) ? data : (data.result ?? []);
        groupSuggestions.value = rows.map((g) => ({
            group_id: g.group_id,
            name: g.name,
            description: g.description || '',
            member_count: Number(g.member_count ?? 0),
            label: g.name || 'Group',
        }));
    } catch (e) {
        toast.error(formatUserFacingError(e));
        groupSuggestions.value = [];
    } finally {
        loadingGroupOptions.value = false;
    }
}

/** Complete AutoComplete user. */
async function onUserComplete(event) {
    if (!can('user_list')) {
        userSuggestions.value = [];
        return;
    }
    const q = (event.query ?? '').trim();
    loadingUserOptions.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'list', {
            page: 1,
            limit: 50,
            keyword: q,
            group_id: selectedGroup.value?.group_id ?? '',
        });
        const data = res.result ?? res;
        const rows = Array.isArray(data) ? data : (data.result ?? []);
        userSuggestions.value = rows.map((u) => ({
            ...u,
            label: u.label || formatUserPickLabel(u),
        }));
    } catch (e) {
        toast.error(formatUserFacingError(e));
        userSuggestions.value = [];
    } finally {
        loadingUserOptions.value = false;
    }
}

onMounted(async () => {
    await loadReference();
});
</script>

<template>
    <div class="module-user-otoritas">
        <AppPageAlert v-if="!can('data_list')" severity="warn" title="Akses ditolak" class="m-2">
            Anda tidak punya akses ke modul ini.
        </AppPageAlert>

        <AppPageAlert v-else-if="pageError" severity="error" title="Gagal memuat" class="m-2">
            <div class="flex flex-column gap-2">
                <span>{{ pageError }}</span>
                <Button
                    label="Coba lagi"
                    icon="pi pi-refresh"
                    size="small"
                    severity="secondary"
                    outlined
                    class="align-self-start"
                    @click="loadReference"
                />
            </div>
        </AppPageAlert>

        <div v-else class="duo-shell">
            <header class="duo-shell-header">
                <div class="duo-shell-header-text">
                    <h1 class="duo-page-title">
                        <i class="pi pi-shield" aria-hidden="true" />
                        Otoritas user &amp; group
                    </h1>
                    <p class="duo-page-subtitle">{{ pageSubtitle }}</p>
                </div>
                <div class="duo-shell-header-actions flex flex-wrap align-items-center gap-2">
                    <Button
                        icon="pi pi-refresh"
                        label="Refresh"
                        size="small"
                        severity="secondary"
                        outlined
                        :disabled="loadingRef || loadingAuthority || loadingCatalogRefresh"
                        :loading="loadingCatalogRefresh"
                        aria-label="Muat ulang katalog dan otoritas"
                        @click="reloadCatalogAndAuthority"
                    />
                    <Button
                        label="Simpan"
                        icon="pi pi-check"
                        size="small"
                        severity="primary"
                        :disabled="!canSaveAuthority"
                        :loading="savingAuthority"
                        aria-label="Simpan otoritas"
                        @click="saveAuthority"
                    />
                </div>
            </header>

            <div class="duo-shell-body">
                <div v-if="loadingRef" class="duo-loading">
                    <ProgressSpinner style="width: 48px; height: 48px" stroke-width="4" aria-label="Memuat" />
                </div>

                <Splitter v-else class="duo-splitter" layout="horizontal">
                    <SplitterPanel :size="28" :min-size="18" class="pr-1">
                        <div class="duo-panel duo-panel-pad">
                            <div class="duo-field-group">
                                <label class="duo-field-label" for="otoritas-group">Group</label>
                                <AutoComplete
                                    input-id="otoritas-group"
                                    v-model="selectedGroup"
                                    :suggestions="groupSuggestions"
                                    option-label="label"
                                    dropdown
                                    force-selection
                                    :loading="loadingGroupOptions"
                                    placeholder="Ketik atau pilih group…"
                                    class="w-full duo-group-ac"
                                    :disabled="!can('group_list')"
                                    empty-search-message="Tidak ada group yang cocok"
                                    show-clear
                                    size="small"
                                    panel-class="duo-group-ac-panel"
                                    aria-label="Cari dan pilih group"
                                    @complete="onGroupComplete"
                                >
                                    <template #option="{ option }">
                                        <div class="duo-group-opt">
                                            <div class="duo-group-opt__body min-w-0">
                                                <div class="duo-group-opt__name">
                                                    {{ option.name || option.label || 'Group' }}
                                                </div>
                                                <div
                                                    v-if="option.description"
                                                    class="duo-group-opt__desc"
                                                    :title="option.description"
                                                >
                                                    {{ option.description }}
                                                </div>
                                            </div>
                                            <span class="duo-group-opt__members">
                                                <i class="pi pi-users" aria-hidden="true" />
                                                {{ formatGroupMemberCount(option.member_count) }}
                                            </span>
                                        </div>
                                    </template>
                                </AutoComplete>
                            </div>
                            <div class="duo-field-group">
                                <label class="duo-field-label" for="otoritas-user">User</label>
                                <AutoComplete
                                    input-id="otoritas-user"
                                    v-model="selectedUser"
                                    :suggestions="userSuggestions"
                                    option-label="label"
                                    dropdown
                                    force-selection
                                    :loading="loadingUserOptions"
                                    placeholder="Cari nama, username, atau email…"
                                    class="w-full duo-user-ac"
                                    :disabled="!can('user_list')"
                                    empty-search-message="Tidak ada pengguna yang cocok"
                                    show-clear
                                    size="small"
                                    panel-class="duo-user-ac-panel"
                                    aria-label="Cari dan pilih user"
                                    @complete="onUserComplete"
                                >
                                    <template #option="{ option }">
                                        <div class="duo-user-opt">
                                            <Avatar
                                                :image="option.avatar || undefined"
                                                :label="option.avatar ? undefined : userPickInitials(option)"
                                                shape="circle"
                                                size="normal"
                                                class="duo-user-opt__avatar"
                                                :aria-hidden="true"
                                            />
                                            <div class="duo-user-opt__body min-w-0">
                                                <div class="duo-user-opt__name">
                                                    {{ option.nama || option.username || 'Pengguna' }}
                                                </div>
                                                <div class="duo-user-opt__meta">
                                                    <span v-if="option.username" class="duo-user-opt__user">
                                                        @{{ option.username }}
                                                    </span>
                                                    <span
                                                        v-if="option.username && option.email"
                                                        class="duo-user-opt__sep"
                                                        aria-hidden="true"
                                                    >·</span>
                                                    <span v-if="option.email" class="duo-user-opt__email">
                                                        {{ option.email }}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </template>
                                </AutoComplete>
                            </div>
                            <Message
                                class="duo-context"
                                :severity="authorityMode === 'user' ? 'info' : authorityMode === 'group' ? 'success' : 'secondary'"
                                :closable="false"
                                size="small"
                            >
                                {{ contextMessage }}
                            </Message>
                        </div>
                    </SplitterPanel>

                    <SplitterPanel :size="72" :min-size="40" class="pl-1">
                        <div class="duo-panel duo-catalog">
                            <div class="duo-catalog-toolbar">
                                <IconField class="duo-search">
                                    <InputIcon class="pi pi-search" />
                                    <InputText
                                        v-model="catalogSearchKeyword"
                                        placeholder="Cari modul / path menu…"
                                        size="small"
                                        class="w-full"
                                        aria-label="Filter katalog menu"
                                    />
                                </IconField>
                                <div class="duo-toolbar-actions">
                                    <Button
                                        :icon="
                                            isOtoritasCatalogFullyExpanded
                                                ? 'pi pi-angle-double-up'
                                                : 'pi pi-angle-double-down'
                                        "
                                        size="small"
                                        severity="secondary"
                                        outlined
                                        class="duo-toolbar-btn"
                                        :disabled="
                                            loadingAuthority ||
                                            loadingCatalogRefresh ||
                                            otoritasMenuSections.length === 0
                                        "
                                        :aria-pressed="isOtoritasCatalogFullyExpanded"
                                        :aria-label="
                                            isOtoritasCatalogFullyExpanded
                                                ? 'Tutup semua brand dan submenu'
                                                : 'Buka semua brand dan submenu'
                                        "
                                        :title="
                                            isOtoritasCatalogFullyExpanded ? 'Collapse all' : 'Expand all'
                                        "
                                        @click="toggleExpandCollapseOtoritasCatalog"
                                    />
                                    <Select
                                        v-model="catalogVisibilityMode"
                                        :options="catalogVisibilityOptions"
                                        option-label="label"
                                        option-value="value"
                                        placeholder="Tampilan"
                                        class="duo-toolbar-select"
                                        size="small"
                                        aria-label="Filter tampilan daftar modul"
                                    />
                                </div>
                            </div>

                            <div
                                v-if="loadingAuthority"
                                class="duo-tree-loading"
                                aria-live="polite"
                            >
                                <ProgressSpinner
                                    style="width: 32px; height: 32px"
                                    stroke-width="4"
                                    :aria-label="
                                        authorityLoadingMode === 'user'
                                            ? 'Memuat override otoritas user'
                                            : 'Memuat otoritas group'
                                    "
                                />
                                <span class="text-sm text-color-secondary">
                                    <template v-if="authorityLoadingMode === 'user'">
                                        Memuat override otoritas user…
                                    </template>
                                    <template v-else>Memuat otoritas group…</template>
                                </span>
                            </div>

                            <div v-else class="duo-tree-scroll">
                                <nav class="duo-menu-nav" aria-label="Katalog modul dan action">
                                    <div
                                        v-if="otoritasMenuSections.length === 0"
                                        class="p-3 text-center text-color-secondary text-sm"
                                    >
                                        {{ catalogListEmptyMessage }}
                                    </div>
                                    <div
                                        v-for="section in otoritasMenuSections"
                                        v-else
                                        :key="otoritasSectionKey(section)"
                                        class="duo-menu-section"
                                    >
                                        <div class="duo-menu-brand-row">
                                            <button
                                                type="button"
                                                class="duo-menu-brand"
                                                :class="{
                                                    'duo-menu-brand--open': isOtoritasSectionExpanded(section),
                                                }"
                                                :aria-expanded="isOtoritasSectionExpanded(section)"
                                                :aria-controls="
                                                    'otoritas-menu-panel-' + otoritasSectionDomId(section)
                                                "
                                                :id="'otoritas-menu-brand-' + otoritasSectionDomId(section)"
                                                @click="toggleOtoritasSection(section)"
                                            >
                                                <span class="duo-menu-brand__toggle" aria-hidden="true">
                                                    <i
                                                        class="pi"
                                                        :class="
                                                            isOtoritasSectionExpanded(section)
                                                                ? 'pi-chevron-down'
                                                                : 'pi-chevron-right'
                                                        "
                                                    />
                                                </span>
                                                <i
                                                    v-if="section.sectionBrand?.brandIconClass"
                                                    :class="[
                                                        section.sectionBrand.brandIconClass,
                                                        section.sectionBrand.brandIconColorClass,
                                                    ].filter(Boolean)"
                                                    :style="section.sectionBrand.brandIconStyle || undefined"
                                                    class="duo-menu-brand__icon"
                                                    aria-hidden="true"
                                                />
                                                <span class="duo-menu-brand__text min-w-0">
                                                    <span class="duo-menu-brand__eyebrow">Grup menu</span>
                                                    <span class="duo-menu-brand__title">{{ section.header }}</span>
                                                </span>
                                                <span class="duo-menu-brand__count">
                                                    {{
                                                        section.sectionBrand
                                                            ? countModulesInOtoritasFolder(
                                                                  section.sectionBrand.folderPathSegments,
                                                              )
                                                            : countLeafModulesInOtoritasItems(section.items)
                                                    }}
                                                    modul
                                                </span>
                                            </button>
                                        </div>
                                        <div
                                            :id="'otoritas-menu-panel-' + otoritasSectionDomId(section)"
                                            class="duo-menu-body"
                                            :class="{
                                                'duo-menu-body--collapsed': !isOtoritasSectionExpanded(section),
                                            }"
                                            role="region"
                                            :aria-labelledby="
                                                'otoritas-menu-brand-' + otoritasSectionDomId(section)
                                            "
                                        >
                                            <div class="duo-menu-body-inner">
                                                <PanelMenu
                                                    v-if="section.items?.length"
                                                    v-model:expanded-keys="otoritasMenuExpandedKeys"
                                                    :model="section.items"
                                                    :multiple="true"
                                                    class="fw-panelmenu otoritas-tree-panel otoritas-content-panelmenu"
                                                >
                                                    <template
                                                        #item="{
                                                            item,
                                                            active,
                                                            hasSubmenu,
                                                            label,
                                                            props: slotProps,
                                                        }"
                                                    >
                                                        <OtoritasCatalogLeaf
                                                            v-if="
                                                                item.menuTreeKind === 'leaf' && item.module_id
                                                            "
                                                            :item="item"
                                                            :label="label"
                                                            :label-props="slotProps?.label"
                                                            :visible-actions="
                                                                actionsToShowForModule(item.module_id)
                                                            "
                                                            :module-checked="
                                                                moduleRowCheckboxModel(
                                                                    item.module_id,
                                                                    catalogByModuleId[item.module_id]
                                                                        ?.actions ?? [],
                                                                )
                                                            "
                                                            :indeterminate="
                                                                moduleRowCheckboxIndeterminate(
                                                                    item.module_id,
                                                                    catalogByModuleId[item.module_id]
                                                                        ?.actions ?? [],
                                                                )
                                                            "
                                                            :module-aria-label="
                                                                moduleRowAriaLabel(item.module_id)
                                                            "
                                                            :action-count="
                                                                countActionsInOtoritasModule(item.module_id)
                                                            "
                                                            :off-menu="isModuleOffMenu(item.module_id)"
                                                            :is-action-selected="isActionSelected"
                                                            @update:module-checked="
                                                                (v) =>
                                                                    moduleRowCheckboxUpdate(
                                                                        item.module_id,
                                                                        catalogByModuleId[item.module_id]
                                                                            ?.actions ?? [],
                                                                        v,
                                                                    )
                                                            "
                                                            @toggle-action="
                                                                (action, v) =>
                                                                    toggleAction(item.module_id, action, v)
                                                            "
                                                        />
                                                        <div
                                                            v-else
                                                            class="duo-folder"
                                                            :class="{ 'duo-folder--open': active }"
                                                        >
                                                            <span class="duo-folder__toggle" aria-hidden="true">
                                                                <i
                                                                    v-if="hasSubmenu"
                                                                    class="pi"
                                                                    :class="
                                                                        active
                                                                            ? 'pi-folder-open'
                                                                            : 'pi-folder'
                                                                    "
                                                                />
                                                                <i v-else class="pi pi-folder" />
                                                            </span>
                                                            <span
                                                                v-if="item.icon"
                                                                :class="[
                                                                    item.icon,
                                                                    item.iconColorClass,
                                                                ].filter(Boolean)"
                                                                class="duo-folder__icon"
                                                                :style="item.iconStyle"
                                                                aria-hidden="true"
                                                            />
                                                            <span class="duo-folder__text min-w-0">
                                                                <span class="duo-folder__eyebrow">Submenu</span>
                                                                <span
                                                                    v-bind="slotProps?.label"
                                                                    class="duo-folder__label"
                                                                >{{ label }}</span>
                                                            </span>
                                                            <span
                                                                v-if="
                                                                    item.menuTreeKind === 'header' &&
                                                                    item.folderPathSegments?.length
                                                                "
                                                                class="duo-folder__count"
                                                            >
                                                                {{
                                                                    countModulesInOtoritasFolder(
                                                                        item.folderPathSegments,
                                                                    )
                                                                }}
                                                                modul
                                                            </span>
                                                        </div>
                                                    </template>
                                                    <template #submenuicon="{ active }">
                                                        <i
                                                            :class="
                                                                active
                                                                    ? 'pi pi-chevron-down'
                                                                    : 'pi pi-chevron-right'
                                                            "
                                                            class="fw-submenu-icon"
                                                            aria-hidden="true"
                                                        />
                                                    </template>
                                                </PanelMenu>
                                            </div>
                                        </div>
                                    </div>
                                </nav>
                            </div>
                        </div>
                    </SplitterPanel>
                </Splitter>
            </div>

            <footer v-if="!loadingRef" class="duo-shell-footer">
                <Tag severity="secondary" class="text-xs" :value="footerSummary" />
                <span class="text-xs text-color-secondary">
                    <template v-if="authorityMode === 'user'">Simpan menulis override user</template>
                    <template v-else-if="authorityMode === 'group'">Simpan menulis hak group</template>
                    <template v-else>Belum ada subjek — Simpan nonaktif</template>
                </span>
            </footer>
        </div>
    </div>
</template>
