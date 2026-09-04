<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import { useApi } from '@/composables/useApi';
import {
    bootModuleSidebarFields,
    buildMenuSectionsFromFlatFwModules,
    fwMenuTokenDisplayLabel,
    fwModuleMatchesMenuPreviewKeyword,
    fwModulePathSegmentsToMenuAndName,
    menuPathSegmentDisplay,
    menuSegmentsPrefixMatch,
    parseFwModuleMenuPathSegments,
    splitMenuPathToken,
} from '@/composables/useMenuTree';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import AppIconPicker from '@/components/ui/AppIconPicker.vue';
import {
    MENU_PREVIEW_ORPHAN_BRAND,
    metaConfirmOnCloseEnabled,
    moduleRowToUpdatePayload,
    normalizeMetaObject,
} from './code-module-helpers.js';
import CodeModuleMenuPathEditor from './components/CodeModuleMenuPathEditor.vue';

const { module } = useApi();
const { can } = useRbac('code-module');
const swal = useSwal();
const toast = useToast();
const auth = useAuthStore();

/** Map action list & status loading dari parent (satu cache dengan tabel). */
const props = defineProps({
    /** Map action per module_id. */
    actionsByModule: { type: Object, default: () => ({}) },
    /** Map loading action per module_id. */
    loadingActionsMap: { type: Object, default: () => ({}) },
});

const emit = defineEmits([
    'refresh-table',
    'action-inline-saved',
    'set-error',
    'open-module-edit',
    'export-sql',
    'export-json',
    'copy-module',
    'remove-module',
    'load-actions',
    'open-action-create',
    'open-action-edit',
    'copy-action',
    'remove-action',
]);

const modules = defineModel('modules', { required: true });
const moduleFlagSaving = defineModel('moduleFlagSaving', { required: true });

/** Sinkronkan satu modul ke `auth.modules` (boot) agar menu sidebar ikut berubah. */
function patchAuthModuleForSidebar(moduleId, patch) {
    if (patch == null || typeof patch !== 'object') {
        return;
    }
    auth.patchModulesEntry(moduleId, patch);
}

const loadingMenuPreview = ref(false);
const menuPreviewError = ref('');

const menuPreviewModules = ref([]);
const treeSelectedModuleId = ref(null);
const menuPreviewExpandedKeys = ref({});

const menuPreviewSearchKeyword = ref('');
const menuPreviewFilterActive = ref('all');
const menuPreviewFilterOnmenu = ref('all');

const menuPreviewActiveFilterOptions = [
    { label: 'Active: semua', value: 'all' },
    { label: 'Active: ya', value: '1' },
    { label: 'Active: tidak', value: '0' },
];

const menuPreviewOnmenuFilterOptions = [
    { label: 'Menu: semua', value: 'all' },
    { label: 'Menu: ya', value: '1' },
    { label: 'Menu: tidak', value: '0' },
];

const MENU_PREVIEW_LIMIT = 5000;

const menuPreviewModulesFiltered = computed(() => {
    const kwRaw = menuPreviewSearchKeyword.value;
    const fa = menuPreviewFilterActive.value;
    const fo = menuPreviewFilterOnmenu.value;

    return menuPreviewModules.value.filter((m) => {
        if (kwRaw.trim() && !fwModuleMatchesMenuPreviewKeyword(m, kwRaw)) {
            return false;
        }
        if (fa !== 'all') {
            const on = Number(m.active) !== 0;
            if (fa === '1' && !on) {
                return false;
            }
            if (fa === '0' && on) {
                return false;
            }
        }
        if (fo !== 'all') {
            const on = Number(m.onmenu) !== 0;
            if (fo === '1' && !on) {
                return false;
            }
            if (fo === '0' && on) {
                return false;
            }
        }
        return true;
    });
});

function collectExpandableKeysFromItems(items, keys = {}) {
    if (!Array.isArray(items)) {
        return keys;
    }
    for (const item of items) {
        if (item?.items?.length) {
            keys[item.key] = true;
            collectExpandableKeysFromItems(item.items, keys);
        }
    }
    return keys;
}

const menuPreviewSections = computed(() => {
    const raw = buildMenuSectionsFromFlatFwModules(
        menuPreviewModulesFiltered.value,
        (m) => {
            treeSelectedModuleId.value = m.module_id;
        },
        treeSelectedModuleId,
        {
            onlySidebarVisible: false,
            orphanSectionHeader: MENU_PREVIEW_ORPHAN_BRAND,
        },
    );
    const withBrand = raw.filter((s) => s.sectionBrand != null);
    const orphanOnly = raw.filter((s) => s.sectionBrand == null);
    // Urutan grup brand mengikuti pohon (nomor urut token path / sortTree), sama seperti menu kiri — jangan urutkan alfabetis.

    return [...withBrand, ...orphanOnly];
});

const menuPreviewSectionExpanded = ref({});

watch([menuPreviewSearchKeyword, menuPreviewFilterActive, menuPreviewFilterOnmenu], () => {
    menuPreviewExpandedKeys.value = {};
    menuPreviewSectionExpanded.value = {};
});

function menuPreviewSectionStateKey(section) {
    if (section.sectionBrand?.key) {
        return String(section.sectionBrand.key);
    }

    return `orphan:${String(section.header ?? 'menu')}`;
}

function menuPreviewSectionDomId(section) {
    return menuPreviewSectionStateKey(section).replace(/[^a-zA-Z0-9_-]/g, '-');
}

function isMenuPreviewSectionExpanded(section) {
    const k = menuPreviewSectionStateKey(section);
    return menuPreviewSectionExpanded.value[k] !== false;
}

function toggleMenuPreviewSection(section) {
    const k = menuPreviewSectionStateKey(section);
    const open = !isMenuPreviewSectionExpanded(section);
    menuPreviewSectionExpanded.value = { ...menuPreviewSectionExpanded.value, [k]: open };
}

const menuPreviewExpandableKeySet = computed(() => {
    const keys = {};
    for (const sec of menuPreviewSections.value) {
        collectExpandableKeysFromItems(sec.items, keys);
    }
    return keys;
});

const menuPreviewHasExpandTargets = computed(() => {
    const secs = menuPreviewSections.value;
    if (secs.length > 0) {
        return true;
    }
    return Object.keys(menuPreviewExpandableKeySet.value).length > 0;
});

const menuPreviewFullyExpanded = computed(() => {
    const secs = menuPreviewSections.value;
    if (secs.length === 0) {
        return false;
    }
    const allBrandsOpen = secs.every((section) => isMenuPreviewSectionExpanded(section));

    const submenuKeys = menuPreviewExpandableKeySet.value;
    const exp = menuPreviewExpandedKeys.value;
    const submenuIds = Object.keys(submenuKeys);
    const allSubmenusOpen = submenuIds.length === 0 || submenuIds.every((k) => Boolean(exp[k]));

    return allBrandsOpen && allSubmenusOpen;
});

function expandAllMenuPreview() {
    menuPreviewExpandedKeys.value = { ...menuPreviewExpandableKeySet.value };
    const next = { ...menuPreviewSectionExpanded.value };
    menuPreviewSections.value.forEach((section) => {
        next[menuPreviewSectionStateKey(section)] = true;
    });
    menuPreviewSectionExpanded.value = next;
}

function collapseAllMenuPreview() {
    menuPreviewExpandedKeys.value = {};
    const next = { ...menuPreviewSectionExpanded.value };
    menuPreviewSections.value.forEach((section) => {
        next[menuPreviewSectionStateKey(section)] = false;
    });
    menuPreviewSectionExpanded.value = next;
}

function toggleExpandAllMenuPreview() {
    if (menuPreviewFullyExpanded.value) {
        collapseAllMenuPreview();
    } else {
        expandAllMenuPreview();
    }
}

async function loadMenuPreviewModules() {
    loadingMenuPreview.value = true;
    menuPreviewError.value = '';
    try {
        const res = await module('code-module', 'module', 'list', {
            keyword: '',
            page: 1,
            limit: MENU_PREVIEW_LIMIT,
        });
        const payload = res.result ?? {};
        const rows = Array.isArray(payload) ? payload : (payload.result ?? []);
        menuPreviewModules.value = rows;
    } catch (e) {
        menuPreviewError.value = e.message ?? 'Gagal memuat pratinjau menu';
    } finally {
        loadingMenuPreview.value = false;
    }
}

function patchMenuPreviewModule(moduleId, patch) {
    const idx = menuPreviewModules.value.findIndex((m) => m.module_id === moduleId);
    if (idx === -1) {
        return;
    }
    menuPreviewModules.value[idx] = { ...menuPreviewModules.value[idx], ...patch };
}

/** Grup saudara (serumpun) untuk drag urutan leaf — selaras parseFwModuleMenuPathSegments + section brand. */
function leafSiblingGroupKey(section, modRow) {
    const sk = menuPreviewSectionStateKey(section);
    const segs = parseFwModuleMenuPathSegments(modRow);
    if (segs.length === 0) {
        return `${sk}|__empty__`;
    }
    if (segs.length === 1) {
        return `${sk}|__depth1__`;
    }
    const parentSegs = segs.slice(0, -1);

    return `${sk}|${parentSegs.map((s) => `${String(s.sort ?? '000').trim()};${String(s.label ?? '').trim()}`).join('/')}/`;
}

const menuLeafDragModuleId = ref(null);
const menuLeafDragOverModuleId = ref(null);
const menuReorderSaving = ref(false);

function menuLeafRowDraggable(item) {
    return (
        item.menuTreeKind === 'leaf' &&
        item.module &&
        can('module_update') &&
        !menuReorderSaving.value &&
        !treeMenuSaving.value
    );
}

function onMenuLeafDragStart(ev, item, section) {
    if (!item.module) {
        return;
    }
    ev.stopPropagation();
    menuLeafDragModuleId.value = item.module.module_id;
    ev.dataTransfer?.setData('text/plain', item.module.module_id);
    ev.dataTransfer.effectAllowed = 'move';
}

function onMenuLeafDragOver(ev, item, section) {
    if (!menuLeafDragModuleId.value || item.menuTreeKind !== 'leaf' || !item.module) {
        return;
    }
    const dragRow = menuPreviewModules.value.find((m) => m.module_id === menuLeafDragModuleId.value);
    if (!dragRow) {
        return;
    }
    if (leafSiblingGroupKey(section, dragRow) !== leafSiblingGroupKey(section, item.module)) {
        return;
    }
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    menuLeafDragOverModuleId.value = item.module.module_id;
}

function onMenuLeafDragEnd() {
    menuLeafDragModuleId.value = null;
    menuLeafDragOverModuleId.value = null;
}

async function onMenuLeafDrop(ev, item, section) {
    ev.preventDefault();
    ev.stopPropagation();
    const fromId = menuLeafDragModuleId.value;
    const toId = item.module?.module_id;
    onMenuLeafDragEnd();
    if (!fromId || !toId || fromId === toId) {
        return;
    }
    await applyMenuLeafSiblingReorder(section, fromId, toId);
}

async function applyMenuLeafSiblingReorder(section, fromId, toId) {
    const dragMod = menuPreviewModules.value.find((m) => m.module_id === fromId);
    const dropMod = menuPreviewModules.value.find((m) => m.module_id === toId);
    if (!dragMod || !dropMod) {
        return;
    }
    const gk = leafSiblingGroupKey(section, dragMod);
    if (gk !== leafSiblingGroupKey(section, dropMod)) {
        return;
    }

    const siblings = menuPreviewModules.value
        .filter((m) => leafSiblingGroupKey(section, m) === gk)
        .sort((a, b) => {
            const d = (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
            if (d !== 0) {
                return d;
            }

            return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'id');
        });

    const fromIdx = siblings.findIndex((m) => m.module_id === fromId);
    const toIdx = siblings.findIndex((m) => m.module_id === toId);
    if (fromIdx < 0 || toIdx < 0) {
        return;
    }

    const next = [...siblings];
    const [removed] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, removed);

    const toSave = [];
    next.forEach((m, i) => {
        const newSo = (i + 1) * 10;
        if (Number(m.sort_order) !== newSo) {
            toSave.push({ row: m, sort_order: newSo });
        }
    });
    if (toSave.length === 0) {
        return;
    }

    menuReorderSaving.value = true;
    try {
        for (const { row, sort_order } of toSave) {
            const updated = { ...row, sort_order };
            await module('code-module', 'module', 'update', moduleRowToUpdatePayload(updated));
            patchMenuPreviewModule(row.module_id, { sort_order });
            patchAuthModuleForSidebar(row.module_id, bootModuleSidebarFields(updated));
            const list = modules.value;
            const li = list.findIndex((x) => x.module_id === row.module_id);
            if (li !== -1) {
                list[li] = { ...list[li], sort_order };
            }
        }
        toast.success('Urutan menu diperbarui');
        await loadMenuPreviewModules();
        emit('refresh-table');
    } catch (e) {
        toast.error(e.message ?? 'Gagal mengubah urutan');
        await loadMenuPreviewModules();
    } finally {
        menuReorderSaving.value = false;
    }
}

const treeOnviewOptions = [
    { value: 'tabpanel', label: 'Tab panel' },
    { value: 'tab-no-close', label: 'Tab panel (tanpa tombol tutup)' },
    { value: 'panel', label: 'Panel' },
    { value: 'modal', label: 'Modal' },
    { value: 'iframe', label: 'Iframe' },
];

const treeHeaderBulkActions = [
    {
        field: 'active',
        asOn: true,
        label: 'Aktifkan semua',
        icon: 'pi pi-check-circle',
        severity: 'success',
        title: 'Semua modul di folder ini aktif',
        hint: 'Menyetel kolom active = 1 pada setiap modul yang path menu-nya diawali segmen di atas. Modul nonaktif tidak dijalankan meski punya hak RBAC.',
    },
    {
        field: 'active',
        asOn: false,
        label: 'Nonaktifkan semua',
        icon: 'pi pi-ban',
        severity: 'danger',
        title: 'Semua modul di folder ini nonaktif',
        hint: 'Menyetel active = 0. Modul tidak akan load; gunakan untuk menonaktifkan sementara seluruh isi grup.',
    },
    {
        field: 'onmenu',
        asOn: true,
        label: 'Tampil di menu',
        icon: 'pi pi-eye',
        severity: 'info',
        title: 'Tampilkan di pohon menu aplikasi',
        hint: 'Menyetel onmenu = 1 agar modul muncul di sidebar (biasanya bersamaan dengan modul yang sudah active).',
    },
    {
        field: 'onmenu',
        asOn: false,
        label: 'Sembunyi dari menu',
        icon: 'pi pi-eye-slash',
        severity: 'secondary',
        title: 'Sembunyikan dari pohon menu',
        hint: 'Menyetel onmenu = 0; entri tidak tampil di sidebar, tanpa menghapus modul atau mengubah path menu.',
    },
];

const treeDetailKind = ref(null);
const treeDetailHeaderKey = ref(null);
const treeEditLeafRow = ref(null);
const treeLeafForm = ref({
    module_id: '',
    /** Opaque ID dispatcher (`fw_modules.slug`) — hanya tampilan. */
    slug: '',
    module: '',
    name: '',
    description: '',
    menu: '',
    icon: '',
    onview: 'tabpanel',
    sort_order: 0,
    active: true,
    onmenu: true,
    meta: null,
});

/** `meta.confirmOnClose` — default ON jika kunci tidak ada / null / kosong. */
const treeLeafConfirmOnClose = computed({
    get() {
        return metaConfirmOnCloseEnabled(treeLeafForm.value.meta);
    },
    set(v) {
        const next = { ...normalizeMetaObject(treeLeafForm.value.meta), confirmOnClose: v ? 1 : 0 };
        treeLeafForm.value.meta = Object.keys(next).length ? next : null;
    },
});
/** Nama leaf untuk judul panel: label tanpa nomor token path. */
const treeLeafDisplayName = computed(() =>
    fwMenuTokenDisplayLabel(treeEditLeafRow.value?.name || treeEditLeafRow.value?.module_id),
);
const treeHeaderNewLabel = ref('');
const treeHeaderSegmentIcon = ref('');
const treeHeaderFolderSegs = ref([]);
const treeMenuSaving = ref(false);
/** Ref editor path menu di panel leaf. */
const menuPathEditorRef = ref(null);

/**
 * Token segmen path untuk UI edit grup: selalu {urut};{label} (urut 3 digit bila numerik).
 * @param {{ sort?: string, label?: string }|null|undefined} seg
 */
function formatMenuSegmentTokenForEdit(seg) {
    if (!seg || typeof seg !== 'object') {
        return '';
    }
    let sortRaw = String(seg.sort ?? '000').trim();
    if (sortRaw === '') {
        sortRaw = '000';
    }
    const urut = /^\d+$/.test(sortRaw) ? sortRaw.padStart(3, '0') : sortRaw;
    const lab = String(seg.label ?? '').trim();

    return lab ? `${urut};${lab}` : `${urut};`;
}

/** Path menu existing untuk editor visual (pilih cepat). */
const existingMenuPaths = computed(() => {
    const set = new Set();
    for (const mod of menuPreviewModules.value || []) {
        const menu = mod?.menu;
        if (menu != null && String(menu).trim() !== '') {
            set.add(String(menu).trim());
        }
    }
    return [...set];
});

/** Error path dari editor visual (atau fallback validasi lokal). */
const treeLeafMenuPathError = computed(() => {
    const fromEditor = menuPathEditorRef.value?.pathError;
    if (fromEditor) return fromEditor;
    const m = String(treeLeafForm.value.menu ?? '').trim();
    if (m === '') return '';
    if (!m.endsWith('/')) {
        return 'Path menu harus diakhiri dengan / (contoh: 010;Grup/020;Folder/).';
    }
    return '';
});

function pathsMatchMenuPrefix(path, prefixSegs) {
    return menuSegmentsPrefixMatch(path, prefixSegs);
}

function getModulesUnderMenuFolder(allModules, folderPathSegments) {
    return allModules.filter((m) =>
        pathsMatchMenuPrefix(parseFwModuleMenuPathSegments(m), folderPathSegments),
    );
}

function countModulesInMenuFolder(folderPathSegments) {
    if (!folderPathSegments?.length) {
        return 0;
    }
    return getModulesUnderMenuFolder(menuPreviewModules.value, folderPathSegments).length;
}

function countLeafModulesInPreviewPanelItems(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return 0;
    }
    let n = 0;
    for (const it of items) {
        if (it?.module_id) {
            n += 1;
        }
        if (it?.items?.length) {
            n += countLeafModulesInPreviewPanelItems(it.items);
        }
    }
    return n;
}

function codeModuleLeafIsActive(mod) {
    return mod != null && Number(mod.active) !== 0;
}

function codeModuleLeafIsOnmenu(mod) {
    return mod != null && Number(mod.onmenu) !== 0;
}

function rebuildMenuStringForFolderSegment(mod, folderPathSegments, patch) {
    const path = parseFwModuleMenuPathSegments(mod);
    if (!pathsMatchMenuPrefix(path, folderPathSegments)) {
        return null;
    }
    const idx = folderPathSegments.length - 1;
    const next = path.map((seg, i) => {
        if (i !== idx) {
            return { ...seg };
        }
        const o = { ...seg };
        if (patch.label !== undefined) {
            o.label = String(patch.label).trim();
        }
        if (patch.sort !== undefined && patch.sort !== null) {
            o.sort = String(patch.sort).trim() || '000';
        }
        if (patch.icon !== undefined) {
            const v = patch.icon;
            o.icon = v != null && String(v).trim() !== '' ? String(v).trim() : null;
        }

        return o;
    });

    return fwModulePathSegmentsToMenuAndName(next);
}

function syncTreeLeafFormFromModule(m) {
    if (!m) {
        return;
    }
    const metaNorm = normalizeMetaObject(m.meta);
    treeLeafForm.value = {
        module_id: m.module_id ?? '',
        slug: m.slug != null && String(m.slug).trim() !== '' ? String(m.slug).trim() : '',
        module: m.module ?? '',
        name: m.name ?? '',
        description: m.description ?? '',
        menu: m.menu ?? '',
        icon: m.icon ?? '',
        onview: m.onview ?? 'tabpanel',
        sort_order: Number(m.sort_order) || 0,
        active: !!m.active,
        onmenu: !!m.onmenu,
        meta: Object.keys(metaNorm).length ? metaNorm : null,
    };
}

function clearTreeDetailPanel() {
    treeDetailKind.value = null;
    treeDetailHeaderKey.value = null;
    treeEditLeafRow.value = null;
}

function clearDetailIfRemoved(moduleId) {
    if (treeEditLeafRow.value?.module_id === moduleId) {
        clearTreeDetailPanel();
    }
}

/** Salin teks identitas ke clipboard (module ID / slug). */
async function copyTreeDetailText(text, label) {
    const value = String(text ?? '').trim();
    if (!value) {
        return;
    }
    try {
        await navigator.clipboard.writeText(value);
        toast.success(`${label} disalin`);
    } catch {
        toast.error(`Gagal menyalin ${label}`);
    }
}

function afterModuleSavedFromDialog(savedId) {
    if (treeDetailKind.value === 'leaf' && savedId) {
        const fresh = menuPreviewModules.value.find((m) => m.module_id === savedId);
        if (fresh) {
            treeEditLeafRow.value = { ...fresh };
            syncTreeLeafFormFromModule(fresh);
        }
    }
}

function isTreeGearActive(item) {
    if (!item || !treeDetailKind.value) {
        return false;
    }
    if (treeDetailKind.value === 'leaf' && item.menuTreeKind === 'leaf') {
        return item.module_id === treeEditLeafRow.value?.module_id;
    }
    if (treeDetailKind.value === 'header' && item.menuTreeKind === 'header') {
        return item.key === treeDetailHeaderKey.value;
    }
    return false;
}

function openMenuTreeItemSettings(item) {
    if (!item || !can('module_update')) {
        return;
    }
    if (item.menuTreeKind === 'header' && item.folderPathSegments?.length) {
        treeDetailKind.value = 'header';
        treeDetailHeaderKey.value = item.key ?? null;
        treeHeaderFolderSegs.value = [...item.folderPathSegments];
        const hdrSegs = item.folderPathSegments ?? [];
        const lastHdr = hdrSegs[hdrSegs.length - 1];
        treeHeaderNewLabel.value =
            lastHdr != null
                ? formatMenuSegmentTokenForEdit(lastHdr)
                : String(item.label ?? '').trim();
        treeHeaderSegmentIcon.value =
            lastHdr != null && lastHdr.icon != null && String(lastHdr.icon).trim() !== ''
                ? String(lastHdr.icon).trim()
                : '';

        return;
    }
    if (item.menuTreeKind === 'leaf' && item.module) {
        cancelTreeInlineActionEdit();
        treeDetailKind.value = 'leaf';
        treeDetailHeaderKey.value = null;
        const mid = item.module.module_id;
        const fresh = menuPreviewModules.value.find((x) => x.module_id === mid) ?? item.module;
        treeEditLeafRow.value = { ...fresh };
        syncTreeLeafFormFromModule(fresh);
        treeSelectedModuleId.value = mid;
        // Muat daftar action RBAC untuk box detail (cache di parent).
        if (mid) {
            emit('load-actions', mid);
        }
    }
}

/** Daftar action modul yang sedang dibuka di panel detail. */
const treeLeafActions = computed(() => {
    const mid = treeEditLeafRow.value?.module_id;
    if (!mid) {
        return [];
    }
    return props.actionsByModule[mid] ?? [];
});

/** True saat parent sedang memuat action untuk modul detail. */
const treeLeafActionsLoading = computed(() => {
    const mid = treeEditLeafRow.value?.module_id;
    if (!mid) {
        return false;
    }
    return !!props.loadingActionsMap[mid];
});

/** Action ID yang sedang diedit langsung pada tabel detail. */
const treeInlineActionId = ref('');
/** Salinan field action agar perubahan dapat dibatalkan sebelum disimpan. */
const treeInlineActionDraft = ref(null);
/** Menandai proses simpan inline agar kontrol baris tidak diklik berulang. */
const treeInlineActionSaving = ref(false);

/** Mulai edit inline dengan menyalin nilai baris tanpa mengubah cache parent. */
function startTreeInlineActionEdit(actionRow) {
    if (!actionRow?.action_id || treeInlineActionSaving.value) {
        return;
    }
    treeInlineActionId.value = actionRow.action_id;
    treeInlineActionDraft.value = {
        module_id: actionRow.module_id,
        action_id: actionRow.action_id,
        option: actionRow.option ?? '',
        action: actionRow.action ?? '',
        description: actionRow.description ?? '',
        log: Number(actionRow.log ?? 0) !== 0,
    };
}

/** Batalkan edit inline dan buang seluruh perubahan lokal pada baris. */
function cancelTreeInlineActionEdit() {
    if (treeInlineActionSaving.value) {
        return;
    }
    treeInlineActionId.value = '';
    treeInlineActionDraft.value = null;
}

/** Simpan perubahan action inline melalui dispatcher modul lalu perbarui cache parent. */
async function saveTreeInlineActionEdit() {
    const draft = treeInlineActionDraft.value;
    if (!draft || treeInlineActionSaving.value) {
        return;
    }
    const option = String(draft.option ?? '').trim();
    const action = String(draft.action ?? '').trim();
    if (!option || !action) {
        toast.warning('Option dan Action wajib diisi');
        return;
    }

    treeInlineActionSaving.value = true;
    try {
        await module('code-module', 'action', 'update', {
            module_id: draft.module_id,
            action_id: draft.action_id,
            option,
            action,
            description: String(draft.description ?? '').trim() || null,
            log: draft.log ? 1 : 0,
        });
        emit('action-inline-saved', {
            previous_action_id: draft.action_id,
            module_id: draft.module_id,
            action_id: `${option}_${action}`,
            option,
            action,
            description: String(draft.description ?? '').trim() || null,
            log: draft.log ? 1 : 0,
        });
        treeInlineActionId.value = '';
        treeInlineActionDraft.value = null;
        toast.success('Action berhasil diperbarui');
    } catch (error) {
        toast.error(error?.message ?? 'Gagal memperbarui action');
    } finally {
        treeInlineActionSaving.value = false;
    }
}

function onMenuPreviewLeafLinkClick(item, event) {
    if (item?.menuTreeKind === 'leaf' && item.module && can('module_update')) {
        event.preventDefault();
        event.stopPropagation();
        openMenuTreeItemSettings(item);
    }
}

async function saveTreeLeafFromMenu() {
    const m = treeEditLeafRow.value;
    if (!m?.module_id || treeMenuSaving.value) {
        return;
    }
    if (treeLeafMenuPathError.value) {
        toast.error(treeLeafMenuPathError.value);

        return;
    }
    const f = treeLeafForm.value;
    treeMenuSaving.value = true;
    try {
        const metaMerged = {
            ...normalizeMetaObject(f.meta),
            confirmOnClose: treeLeafConfirmOnClose.value ? 1 : 0,
        };
        const updated = {
            ...m,
            module: f.module,
            name: (f.name || '').trim() || m.module_id,
            description: f.description || null,
            menu: f.menu || null,
            icon: f.icon || null,
            onview: f.onview ?? 'tabpanel',
            sort_order: Number(f.sort_order) || 0,
            active: f.active ? 1 : 0,
            onmenu: f.onmenu ? 1 : 0,
            meta: metaMerged,
        };
        await module('code-module', 'module', 'update', moduleRowToUpdatePayload(updated));
        patchMenuPreviewModule(m.module_id, updated);
        patchAuthModuleForSidebar(m.module_id, bootModuleSidebarFields(updated));
        const list = modules.value;
        const idx = list.findIndex((x) => x.module_id === m.module_id);
        if (idx !== -1) {
            list[idx] = { ...list[idx], ...updated };
        }
        treeEditLeafRow.value = { ...updated };
        syncTreeLeafFormFromModule(updated);
        treeSelectedModuleId.value = m.module_id;
        toast.success('Modul diperbarui');
        await loadMenuPreviewModules();
    } catch (e) {
        toast.error(e.message ?? 'Gagal menyimpan');
    } finally {
        treeMenuSaving.value = false;
    }
}

async function saveTreeHeaderSegment() {
    const segs = treeHeaderFolderSegs.value;
    const raw = treeHeaderNewLabel.value.trim();
    const parsed = splitMenuPathToken(raw);
    const newLabel = String(parsed.label ?? '').trim();
    const newSort = String(parsed.sort ?? '000').trim() || '000';
    const iconStr = treeHeaderSegmentIcon.value?.trim() ?? '';
    const iconPatchVal = iconStr === '' ? null : iconStr;
    if (!segs.length || !newLabel || treeMenuSaving.value) {
        if (!newLabel && segs.length) {
            toast.error('Isi token segmen (format urut;label, contoh 010;Nama grup).');
        }

        return;
    }
    const targets = getModulesUnderMenuFolder(menuPreviewModules.value, segs);
    if (targets.length === 0) {
        toast.warning('Tidak ada modul yang terdampak');

        return;
    }
    const ok = await swal.confirm(
        'Perbarui segmen grup?',
        `Path menu (nomor urut, label, dan ikon segmen) akan disesuaikan pada ${targets.length} modul.`,
    );
    if (!ok) {
        return;
    }
    treeMenuSaving.value = true;
    try {
        for (const mod of targets) {
            const nextRow = rebuildMenuStringForFolderSegment(mod, segs, {
                label: newLabel,
                sort: newSort,
                icon: iconPatchVal,
            });
            if (nextRow === null) {
                continue;
            }
            const updated = {
                ...mod,
                menu: nextRow.menu || null,
                name: nextRow.name ?? mod.name,
            };
            await module('code-module', 'module', 'update', moduleRowToUpdatePayload(updated));
            patchMenuPreviewModule(mod.module_id, { menu: updated.menu, name: updated.name });
            const list = modules.value;
            const idx = list.findIndex((x) => x.module_id === mod.module_id);
            if (idx !== -1) {
                list[idx] = { ...list[idx], menu: updated.menu, name: updated.name };
            }
        }
        // Muat ulang modul dari boot agar pohon menu kiri (SidebarLeft / useMenuTree) selaras path segmen.
        await auth.boot();
        toast.success('Segmen grup diperbarui');
        await loadMenuPreviewModules();
        emit('refresh-table');

        const segIdx = segs.length - 1;
        treeHeaderFolderSegs.value = segs.map((seg, i) => {
            if (i !== segIdx) {
                return { ...seg };
            }
            const next = { sort: newSort, label: newLabel, icon: iconPatchVal };
            return { ...next, displayText: menuPathSegmentDisplay(next) };
        });
        treeHeaderNewLabel.value = formatMenuSegmentTokenForEdit({
            sort: newSort,
            label: newLabel,
        });
    } catch (e) {
        toast.error(e.message ?? 'Gagal menyimpan');
    } finally {
        treeMenuSaving.value = false;
    }
}

async function bulkFolderModulesSet(field, asOn) {
    const segs = treeHeaderFolderSegs.value;
    if (!segs.length || treeMenuSaving.value) {
        return;
    }
    const targets = getModulesUnderMenuFolder(menuPreviewModules.value, segs);
    if (targets.length === 0) {
        toast.warning('Tidak ada modul');

        return;
    }
    const fieldLabel = field === 'active' ? 'aktif' : 'tampil di menu';
    const stateLabel = asOn ? 'aktif' : 'nonaktif';
    const ok = await swal.confirm(
        'Ubah semua modul di grup?',
        `Set ${targets.length} modul menjadi ${stateLabel} untuk ${fieldLabel}.`,
    );
    if (!ok) {
        return;
    }
    treeMenuSaving.value = true;
    const val = asOn ? 1 : 0;
    try {
        for (const mod of targets) {
            await module('code-module', 'module', 'update', moduleRowToUpdatePayload({ ...mod, [field]: val }));
            patchMenuPreviewModule(mod.module_id, { [field]: val });
            patchAuthModuleForSidebar(mod.module_id, { [field]: val });
            const list = modules.value;
            const idx = list.findIndex((x) => x.module_id === mod.module_id);
            if (idx !== -1) {
                list[idx] = { ...list[idx], [field]: val };
            }
        }
        toast.success('Modul di grup diperbarui');
        await loadMenuPreviewModules();
    } catch (e) {
        toast.error(e.message ?? 'Gagal');
    } finally {
        treeMenuSaving.value = false;
    }
}

const treeHeaderAffectedCount = computed(() => {
    if (!treeHeaderFolderSegs.value.length) {
        return 0;
    }
    return getModulesUnderMenuFolder(menuPreviewModules.value, treeHeaderFolderSegs.value).length;
});

async function toggleModuleFlagPreview(row, field, boolValue) {
    if (!can('module_update')) {
        return;
    }
    const nextInt = boolValue ? 1 : 0;
    const prevInt = row[field] ? 1 : 0;
    if (prevInt === nextInt) {
        return;
    }
    const idx = menuPreviewModules.value.findIndex((m) => m.module_id === row.module_id);
    if (idx === -1) {
        return;
    }
    const snapshot = { ...menuPreviewModules.value[idx] };
    const updated = { ...menuPreviewModules.value[idx], [field]: nextInt };
    menuPreviewModules.value[idx] = updated;

    const saving = { ...moduleFlagSaving.value, [row.module_id]: true };
    moduleFlagSaving.value = saving;
    try {
        await module('code-module', 'module', 'update', moduleRowToUpdatePayload(updated));
        patchMenuPreviewModule(row.module_id, { [field]: nextInt });
        patchAuthModuleForSidebar(row.module_id, { [field]: nextInt });
        toast.success(field === 'active' ? 'Status aktif diperbarui' : 'Tampilan di menu diperbarui');
    } catch (e) {
        menuPreviewModules.value[idx] = snapshot;
        const msg = e.message ?? 'Gagal menyimpan';
        emit('set-error', msg);
        toast.error(msg);
    } finally {
        const { [row.module_id]: _, ...rest } = moduleFlagSaving.value;
        moduleFlagSaving.value = rest;
    }
}

onMounted(() => {
    loadMenuPreviewModules();
});

defineExpose({
    loadMenuPreviewModules,
    patchMenuPreviewModule,
    clearDetailIfRemoved,
    afterModuleSavedFromDialog,
});
</script>

<template>
    <div class="code-module-pane code-module-tree-pane">
        <div class="code-module-tree-split-root flex flex-column flex-1 min-h-0">
            <div class="code-module-tree-toolbar flex-shrink-0">
                <div class="code-module-tree-toolbar-row">
                    <IconField class="code-module-tree-toolbar-search">
                        <InputIcon class="pi pi-search" />
                        <InputText
                            v-model="menuPreviewSearchKeyword"
                            placeholder="Cari path, ID, atau nama…"
                            class="w-full"
                            size="small"
                            aria-label="Filter pratinjau menu"
                        />
                    </IconField>
                    <Select
                        v-model="menuPreviewFilterActive"
                        :options="menuPreviewActiveFilterOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        class="code-module-tree-toolbar-select"
                        aria-label="Filter status aktif"
                    />
                    <Select
                        v-model="menuPreviewFilterOnmenu"
                        :options="menuPreviewOnmenuFilterOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        class="code-module-tree-toolbar-select"
                        aria-label="Filter tampil di menu"
                    />
                    <span class="code-module-tree-toolbar-spacer" aria-hidden="true" />
                    <Button
                        icon="pi pi-refresh"
                        severity="secondary"
                        size="small"
                        variant="outlined"
                        rounded
                        :loading="loadingMenuPreview"
                        aria-label="Muat ulang pratinjau menu"
                        @click="loadMenuPreviewModules"
                    />
                    <Button
                        :icon="menuPreviewFullyExpanded ? 'pi pi-angle-double-up' : 'pi pi-angle-double-down'"
                        text
                        rounded
                        size="small"
                        severity="secondary"
                        :disabled="!menuPreviewHasExpandTargets"
                        :aria-label="
                            menuPreviewFullyExpanded
                                ? 'Tutup semua kotak brand dan submenu'
                                : 'Buka semua kotak brand dan submenu'
                        "
                        @click="toggleExpandAllMenuPreview"
                    />
                </div>
            </div>
            <Message v-if="menuPreviewError" severity="warn" :closable="false" size="small" class="mb-0 flex-shrink-0">
                {{ menuPreviewError }}
            </Message>
            <div v-else-if="loadingMenuPreview && menuPreviewModules.length === 0"
                class="p-3 text-center text-color-secondary flex-shrink-0">
                <i class="pi pi-spin pi-spinner" aria-hidden="true" /> Memuat…
            </div>
            <div v-else class="code-module-tree-split-panels flex flex-column lg:flex-row flex-1 min-h-0 gap-2">
                <div class="code-module-tree-split-left flex flex-column min-h-0 min-w-0">
                    <div class="code-module-tree-scroll flex-1 min-h-0">
                        <template v-if="menuPreviewModules.length === 0 && menuPreviewSections.length === 0">
                            <div class="cm-empty">
                                <p class="cm-empty-title">Belum ada modul</p>
                                <p class="cm-empty-desc">
                                    Muat ulang pratinjau, atau tambah modul dari tampilan tabel.
                                </p>
                            </div>
                        </template>
                        <template v-else-if="menuPreviewSections.length === 0">
                            <div class="cm-empty">
                                <p class="cm-empty-title">Tidak ada yang cocok</p>
                                <p class="cm-empty-desc">
                                    Sesuaikan kata kunci atau filter status / tampil di menu.
                                </p>
                            </div>
                        </template>
                        <template v-else>
                            <nav class="code-module-menu-preview-nav" aria-label="Pratinjau struktur menu per brand">
                                <div v-for="section in menuPreviewSections" :key="menuPreviewSectionStateKey(section)"
                                    class="code-module-menu-preview-section">
                                    <div class="code-module-menu-preview-brand-row" :class="{
                                        'code-module-menu-preview-brand-row--open': isMenuPreviewSectionExpanded(section),
                                    }">
                                        <button type="button" class="code-module-menu-preview-brand" :class="{
                                            'code-module-menu-preview-brand--open': isMenuPreviewSectionExpanded(section),
                                        }" :aria-expanded="isMenuPreviewSectionExpanded(section)"
                                            :aria-controls="'code-module-menu-preview-panel-' + menuPreviewSectionDomId(section)"
                                            :id="'code-module-menu-preview-brand-' + menuPreviewSectionDomId(section)"
                                            @click="toggleMenuPreviewSection(section)">
                                            <span class="code-module-menu-preview-brand-accent" aria-hidden="true" />
                                            <i class="code-module-menu-preview-chevron pi"
                                                :class="isMenuPreviewSectionExpanded(section) ? 'pi-chevron-down' : 'pi-chevron-right'"
                                                aria-hidden="true" />
                                            <i v-if="section.sectionBrand?.brandIconClass"
                                                :class="[section.sectionBrand.brandIconClass, section.sectionBrand.brandIconColorClass].filter(Boolean)"
                                                :style="section.sectionBrand.brandIconStyle || undefined"
                                                class="code-module-menu-preview-brand-path-icon flex-shrink-0"
                                                aria-hidden="true" />
                                            <span class="code-module-menu-preview-brand-label">
                                                {{ section.header }}
                                                <span v-if="section.sectionBrand"
                                                    class="code-module-menu-preview-folder-count">
                                                    ({{
                                                        countModulesInMenuFolder(section.sectionBrand.folderPathSegments) }}
                                                    modul)
                                                </span>
                                                <span v-else-if="section.items?.length"
                                                    class="code-module-menu-preview-folder-count">
                                                    ({{ countLeafModulesInPreviewPanelItems(section.items) }} modul)
                                                </span>
                                            </span>
                                        </button>
                                        <Button v-if="can('module_update') && section.sectionBrand" icon="pi pi-cog"
                                            rounded text size="small" severity="secondary"
                                            class="code-module-menu-preview-brand-gear flex-shrink-0 align-self-center"
                                            :aria-label="'Pengaturan grup menu: ' + (section.header || '')"
                                            :aria-pressed="isTreeGearActive(section.sectionBrand)"
                                            @click.stop="openMenuTreeItemSettings(section.sectionBrand)" />
                                    </div>
                                    <div :id="'code-module-menu-preview-panel-' + menuPreviewSectionDomId(section)"
                                        class="code-module-menu-preview-body" :class="{
                                            'code-module-menu-preview-body--collapsed': !isMenuPreviewSectionExpanded(section),
                                        }" role="region"
                                        :aria-labelledby="'code-module-menu-preview-brand-' + menuPreviewSectionDomId(section)">
                                        <div class="code-module-menu-preview-body-inner">
                                            <PanelMenu v-if="section.items?.length"
                                                v-model:expandedKeys="menuPreviewExpandedKeys" :model="section.items"
                                                :multiple="true"
                                                class="fw-panelmenu code-module-tree-panel code-module-content-panelmenu">
                                                <template
                                                    #item="{ item, root, active, hasSubmenu, label, props: slotProps }">
                                                    <div class="flex align-items-center gap-2 w-full min-w-0 code-module-pm-item-row"
                                                        :class="{
                                                            'code-module-pm-item-row--drag-over':
                                                                item.menuTreeKind === 'leaf' &&
                                                                item.module &&
                                                                menuLeafDragOverModuleId === item.module.module_id,
                                                        }"
                                                        @dragover="onMenuLeafDragOver($event, item, section)"
                                                        @drop="onMenuLeafDrop($event, item, section)">
                                                        <span v-if="menuLeafRowDraggable(item)"
                                                            class="code-module-menu-drag-handle flex-shrink-0"
                                                            draggable="true" role="button" tabindex="0"
                                                            aria-label="Seret untuk mengubah urutan"
                                                            @dragstart="onMenuLeafDragStart($event, item, section)"
                                                            @dragend="onMenuLeafDragEnd" @click.stop>
                                                            <i class="pi pi-bars text-xs text-color-secondary"
                                                                aria-hidden="true" />
                                                        </span>
                                                        <template v-if="root">
                                                            <a v-if="item.menuTreeKind === 'leaf' && item.module"
                                                                :href="item.url || '#'"
                                                                class="flex align-items-center flex-1 min-w-0 overflow-hidden code-module-pm-item-link"
                                                                :class="{
                                                                    'code-module-menu-preview-label-hit--action': can('module_update'),
                                                                }" @click="onMenuPreviewLeafLinkClick(item, $event)">
                                                                <i v-if="hasSubmenu"
                                                                    :class="active ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                                                                    class="fw-submenu-icon flex-shrink-0 mr-1"
                                                                    aria-hidden="true" />
                                                                <span v-if="item.icon" class="mr-1"
                                                                    :class="[item.icon, item.iconColorClass, 'flex-shrink-0'].filter(Boolean)"
                                                                    :style="item.iconStyle" aria-hidden="true" />
                                                                <span v-bind="slotProps?.label"
                                                                    class="text-overflow-ellipsis"
                                                                    :class="{
                                                                        'code-module-tree-leaf-label--inactive':
                                                                            !codeModuleLeafIsActive(item.module),
                                                                    }">{{ label }}</span>
                                                            </a>
                                                            <div v-else
                                                                class="flex align-items-center flex-1 min-w-0 gap-2 overflow-hidden cursor-pointer font-bold">
                                                                <i v-if="hasSubmenu"
                                                                    :class="active ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                                                                    class="code-module-pm-header-chevron"
                                                                    aria-hidden="true" />
                                                                <span v-if="item.icon"
                                                                    :class="[item.icon, item.iconColorClass].filter(Boolean)"
                                                                    class="flex-shrink-0" :style="item.iconStyle"
                                                                    aria-hidden="true" />
                                                                <span v-bind="slotProps?.label"
                                                                    class="code-module-menu-preview-label">
                                                                    {{ label }}
                                                                    <span
                                                                        v-if="item.menuTreeKind === 'header' && item.folderPathSegments?.length"
                                                                        class="code-module-menu-preview-folder-count">
                                                                        ({{
                                                                            countModulesInMenuFolder(item.folderPathSegments)
                                                                        }} modul)
                                                                    </span>
                                                                </span>
                                                            </div>
                                                        </template>
                                                        <template v-else>
                                                            <a v-bind="slotProps?.action" :href="item.url || '#'"
                                                                class="flex align-items-center flex-1 min-w-0 overflow-hidden code-module-pm-item-link"
                                                                :class="{
                                                                    'code-module-menu-preview-label-hit--action':
                                                                        can('module_update') && item.menuTreeKind === 'leaf' && item.module,
                                                                }" @click="onMenuPreviewLeafLinkClick(item, $event)">
                                                                <i v-if="hasSubmenu"
                                                                    :class="active ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                                                                    class="fw-submenu-icon flex-shrink-0 mr-1"
                                                                    aria-hidden="true" />
                                                                <span v-if="item.icon"
                                                                    :class="[item.icon, item.iconColorClass, 'flex-shrink-0'].filter(Boolean)"
                                                                    :style="item.iconStyle" aria-hidden="true" />
                                                                <span v-bind="slotProps?.label"
                                                                    class="text-overflow-ellipsis"
                                                                    :class="{
                                                                        'code-module-tree-leaf-label--inactive':
                                                                            item.menuTreeKind === 'leaf' &&
                                                                            item.module &&
                                                                            !codeModuleLeafIsActive(item.module),
                                                                    }">{{ label }}</span>
                                                            </a>
                                                        </template>
                                                        <span v-if="item.menuTreeKind === 'leaf' && item.module"
                                                            class="code-module-tree-leaf-flags flex align-items-center flex-shrink-0">
                                                            <i v-if="!codeModuleLeafIsActive(item.module)"
                                                                class="pi pi-ban code-module-tree-flag code-module-tree-flag--inactive cursor-pointer"
                                                                role="button"
                                                                tabindex="0"
                                                                aria-label="Modul nonaktif — klik untuk aktifkan"
                                                                title="Modul nonaktif — klik untuk aktifkan"
                                                                @click.stop="toggleModuleFlagPreview(item.module, 'active', true)"
                                                                @keydown.enter.stop.prevent="toggleModuleFlagPreview(item.module, 'active', true)"
                                                                @keydown.space.stop.prevent="toggleModuleFlagPreview(item.module, 'active', true)" />
                                                            <i class="pi code-module-tree-flag code-module-tree-flag--onmenu cursor-pointer"
                                                                :class="codeModuleLeafIsOnmenu(item.module) ? 'pi-eye' : 'pi-eye-slash'"
                                                                aria-hidden="true"
                                                                :title="codeModuleLeafIsOnmenu(item.module) ? 'Sembunyikan dari menu' : 'Tampilkan di menu'"
                                                                @click.stop="toggleModuleFlagPreview(item.module, 'onmenu', !codeModuleLeafIsOnmenu(item.module))" />
                                                        </span>
                                                        <Button v-if="
                                                            can('module_update') &&
                                                            (item.menuTreeKind === 'leaf' || item.menuTreeKind === 'header')
                                                        " icon="pi pi-cog" rounded text size="small"
                                                            :severity="isTreeGearActive(item) ? 'primary' : 'secondary'"
                                                            class="flex-shrink-0"
                                                            :aria-label="'Detail menu: ' + (label || '')"
                                                            :aria-pressed="isTreeGearActive(item)"
                                                            @click.stop="openMenuTreeItemSettings(item)" />
                                                    </div>
                                                </template>
                                                <template #submenuicon="{ active }">
                                                    <i :class="active ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                                                        class="fw-submenu-icon" aria-hidden="true" />
                                                </template>
                                            </PanelMenu>
                                        </div>
                                    </div>
                                </div>
                            </nav>
                        </template>
                    </div>
                </div>

                <aside v-if="can('module_update')"
                    class="code-module-tree-split-right code-module-tree-detail-aside flex flex-column min-h-0 min-w-0 flex-1">
                    <div class="flex align-items-center justify-content-between gap-2 mb-2 flex-shrink-0 code-module-tree-detail-head">
                        <div class="min-w-0 flex flex-column gap-1">
                            <span class="code-module-tree-detail-title">
                                <template v-if="treeDetailKind === 'leaf'">Detail modul</template>
                                <template v-else-if="treeDetailKind === 'header'">Grup menu</template>
                                <template v-else>Panel detail</template>
                            </span>
                            <span
                                v-if="treeDetailKind === 'leaf' && treeEditLeafRow"
                                class="code-module-tree-detail-sub"
                                :title="treeLeafDisplayName"
                            >{{ treeLeafDisplayName }}</span>
                            <div
                                v-else-if="treeDetailKind === 'header'"
                                class="flex flex-wrap gap-1 align-items-center"
                            >
                                <Tag
                                    v-for="(seg, si) in treeHeaderFolderSegs"
                                    :key="'hdr-top-' + si"
                                    severity="secondary"
                                    :value="formatMenuSegmentTokenForEdit(seg)"
                                />
                            </div>
                        </div>
                        <Button v-if="treeDetailKind" icon="pi pi-times" severity="secondary" size="small"
                            rounded text aria-label="Tutup panel detail" @click="clearTreeDetailPanel" />
                    </div>

                    <div class="code-module-tree-detail-scroll flex-1 min-h-0 overflow-auto">
                        <template v-if="!treeDetailKind">
                            <div class="code-module-tree-detail-empty">
                                <i class="pi pi-sitemap" aria-hidden="true" />
                                <p class="code-module-tree-detail-empty-title">Belum ada item dipilih</p>
                                <p class="code-module-tree-detail-empty-desc">
                                    Klik nama modul atau ikon gerigi di pohon untuk mengedit. Klik baris grup hanya membuka atau menutup submenu.
                                </p>
                            </div>
                        </template>

                        <template v-else-if="treeDetailKind === 'header'">
                            <div class="flex flex-column gap-2 code-module-tree-detail-form">
                                <div class="code-module-tree-detail-section">
                                    <div class="code-module-tree-detail-section-head">
                                        <i class="pi pi-pencil" aria-hidden="true" />
                                        <span>Ubah token segmen &amp; ikon path</span>
                                    </div>
                                    <p v-if="treeHeaderAffectedCount > 0" class="code-module-tree-field-hint mb-2">
                                        {{ treeHeaderAffectedCount }} modul terdampak.
                                    </p>
                                    <div
                                        class="flex flex-column sm:flex-row gap-2 align-items-stretch w-full min-w-0 code-module-tree-header-label-icon-row">
                                        <div class="flex-1 min-w-0">
                                            <label for="tree-hdr-label" class="block text-xs font-medium mb-1">Token
                                                segmen</label>
                                            <InputText id="tree-hdr-label" v-model="treeHeaderNewLabel"
                                                class="w-full font-mono" size="small" fluid
                                                placeholder="010;Nama grup"
                                                aria-describedby="tree-hdr-token-hint" autocomplete="off" />
                                            <p id="tree-hdr-token-hint"
                                                class="m-0 mt-1 text-xs text-color-secondary line-height-3">
                                                Format <span class="font-mono">urut;label</span> (nomor urut 3 digit
                                                disarankan). Tanpa <span class="font-mono">;</span> seluruh teks dianggap
                                                label (urut 000). Ikon path tetap di kolom kanan.
                                            </p>
                                        </div>
                                        <div
                                            class="min-w-0 w-full sm:w-auto sm:flex-shrink-0 code-module-tree-header-icon-col">
                                            <span class="block text-xs font-medium mb-1">Ikon path</span>
                                            <div class="code-module-tree-icon-picker">
                                                <AppIconPicker v-model="treeHeaderSegmentIcon" label=""
                                                    placeholder="" />
                                            </div>
                                        </div>
                                    </div>
                                    <Button label="Simpan" icon="pi pi-check" severity="primary" size="small"
                                        class="mt-2" :loading="treeMenuSaving"
                                        :disabled="treeMenuSaving || !treeHeaderFolderSegs.length || treeHeaderAffectedCount === 0"
                                        @click="saveTreeHeaderSegment" />
                                </div>

                                <div class="code-module-tree-detail-section">
                                    <div class="code-module-tree-detail-section-head">
                                        <i class="pi pi-sliders-h" aria-hidden="true" />
                                        <span>Pembaruan massal</span>
                                    </div>
                                    <p class="code-module-tree-field-hint mb-2">
                                        Setiap aksi menyimpan ke server untuk semua modul di grup ini.
                                    </p>
                                    <div class="flex flex-column gap-2">
                                        <div v-for="(act, bi) in treeHeaderBulkActions" :key="'tree-bulk-' + bi"
                                            class="code-module-tree-bulk-row">
                                            <Button :label="act.label" :icon="act.icon" :severity="act.severity"
                                                size="small" variant="outlined"
                                                class="code-module-tree-bulk-row__btn flex-shrink-0"
                                                :disabled="treeMenuSaving || treeHeaderAffectedCount === 0"
                                                :aria-describedby="'tree-bulk-hint-' + bi"
                                                @click="bulkFolderModulesSet(act.field, act.asOn)" />
                                            <div class="flex flex-column gap-1 min-w-0 code-module-tree-bulk-row__meta">
                                                <span class="font-medium text-sm text-color">{{ act.title }}</span>
                                                <p :id="'tree-bulk-hint-' + bi"
                                                    class="text-xs text-color-secondary m-0 line-height-3">
                                                    {{ act.hint }}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </template>

                        <template v-else-if="treeDetailKind === 'leaf' && treeEditLeafRow">
                            <div class="flex flex-column gap-2 code-module-tree-detail-form">
                                <!-- Identitas readonly + field edit utama -->
                                <div class="code-module-tree-detail-section">
                                    <div class="code-module-tree-detail-section-head">
                                        <i class="pi pi-id-card" aria-hidden="true" />
                                        <span>Identitas</span>
                                    </div>

                                    <div class="code-module-tree-id-grid" role="group" aria-label="Identitas tetap">
                                        <div class="code-module-tree-id-row">
                                            <span class="code-module-tree-id-label">Module ID</span>
                                            <div class="code-module-tree-id-value">
                                                <code class="code-module-tree-id-mono" :title="treeLeafForm.module_id">{{
                                                    treeLeafForm.module_id || '—'
                                                }}</code>
                                                <Button
                                                    v-if="treeLeafForm.module_id"
                                                    icon="pi pi-copy"
                                                    text
                                                    rounded
                                                    size="small"
                                                    severity="secondary"
                                                    aria-label="Salin module ID"
                                                    @click="copyTreeDetailText(treeLeafForm.module_id, 'Module ID')"
                                                />
                                            </div>
                                        </div>
                                        <div class="code-module-tree-id-row">
                                            <span class="code-module-tree-id-label" title="Opaque ID path dispatcher POST /api/m/{slug}/…">Slug</span>
                                            <div class="code-module-tree-id-value">
                                                <code
                                                    class="code-module-tree-id-mono"
                                                    :class="{ 'code-module-tree-id-mono--muted': !treeLeafForm.slug }"
                                                    :title="treeLeafForm.slug || 'Belum ada slug — jalankan skrip 012'"
                                                >{{ treeLeafForm.slug || '—' }}</code>
                                                <Button
                                                    v-if="treeLeafForm.slug"
                                                    icon="pi pi-copy"
                                                    text
                                                    rounded
                                                    size="small"
                                                    severity="secondary"
                                                    aria-label="Salin slug"
                                                    @click="copyTreeDetailText(treeLeafForm.slug, 'Slug')"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div class="code-module-tree-field-grid mt-3">
                                        <div class="code-module-tree-field">
                                            <label for="tree-d-name" class="code-module-tree-field-label">Nama</label>
                                            <InputText
                                                id="tree-d-name"
                                                v-model="treeLeafForm.name"
                                                class="w-full"
                                                size="small"
                                            />
                                            <p class="code-module-tree-field-hint">
                                                Menu menampilkan teks setelah titik koma. Contoh: 030;Dashboard → Dashboard.
                                            </p>
                                        </div>
                                        <div class="code-module-tree-field">
                                            <label for="tree-d-module-class" class="code-module-tree-field-label">ClassName</label>
                                            <InputText
                                                id="tree-d-module-class"
                                                v-model="treeLeafForm.module"
                                                class="w-full"
                                                size="small"
                                            />
                                        </div>
                                        <div class="code-module-tree-field code-module-tree-field--full">
                                            <label for="tree-d-desc" class="code-module-tree-field-label">Deskripsi</label>
                                            <Textarea
                                                id="tree-d-desc"
                                                v-model="treeLeafForm.description"
                                                class="w-full"
                                                rows="2"
                                                auto-resize
                                            />
                                        </div>
                                    </div>
                                </div>

                                <!-- Menu & tampilan -->
                                <div class="code-module-tree-detail-section">
                                    <div class="code-module-tree-detail-section-head">
                                        <i class="pi pi-palette" aria-hidden="true" />
                                        <span>Menu &amp; tampilan</span>
                                    </div>
                                    <div class="flex flex-column gap-3">
                                        <CodeModuleMenuPathEditor
                                            ref="menuPathEditorRef"
                                            v-model="treeLeafForm.menu"
                                            :existing-paths="existingMenuPaths"
                                            :disabled="treeMenuSaving"
                                            input-id="tree-d-menu-path"
                                        />
                                        <div class="code-module-tree-field-grid">
                                            <div class="code-module-tree-field code-module-tree-icon-picker">
                                                <span class="code-module-tree-field-label">Ikon</span>
                                                <AppIconPicker v-model="treeLeafForm.icon" label="" placeholder="" />
                                            </div>
                                            <div class="code-module-tree-field">
                                                <label for="tree-d-onview" class="code-module-tree-field-label">Tipe tampilan</label>
                                                <Select
                                                    id="tree-d-onview"
                                                    v-model="treeLeafForm.onview"
                                                    :options="treeOnviewOptions"
                                                    option-label="label"
                                                    option-value="value"
                                                    class="w-full"
                                                    size="small"
                                                />
                                            </div>
                                            <div class="code-module-tree-field">
                                                <label for="tree-d-sort" class="code-module-tree-field-label">Urutan</label>
                                                <InputNumber
                                                    id="tree-d-sort"
                                                    v-model="treeLeafForm.sort_order"
                                                    :min="0"
                                                    class="w-full"
                                                    input-class="w-full"
                                                    size="small"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <!-- Status -->
                                <div class="code-module-tree-detail-section">
                                    <div class="code-module-tree-detail-section-head">
                                        <i class="pi pi-cog" aria-hidden="true" />
                                        <span>Status</span>
                                    </div>
                                    <div class="code-module-tree-status-grid">
                                        <div class="code-module-tree-status-item">
                                            <ToggleSwitch input-id="tree-d-active" v-model="treeLeafForm.active" />
                                            <label for="tree-d-active" class="code-module-tree-status-label">Aktif</label>
                                        </div>
                                        <div class="code-module-tree-status-item">
                                            <ToggleSwitch input-id="tree-d-onmenu" v-model="treeLeafForm.onmenu" />
                                            <label for="tree-d-onmenu" class="code-module-tree-status-label">Tampil di menu</label>
                                        </div>
                                        <div class="code-module-tree-status-item">
                                            <ToggleSwitch
                                                :model-value="treeLeafConfirmOnClose"
                                                input-id="tree-d-confirm-on-close"
                                                @update:model-value="treeLeafConfirmOnClose = $event"
                                            />
                                            <label for="tree-d-confirm-on-close" class="code-module-tree-status-label"
                                                >Konfirmasi tutup tab</label
                                            >
                                        </div>
                                    </div>
                                </div>

                                <div class="code-module-tree-detail-actions">
                                    <Button
                                        label="Simpan"
                                        icon="pi pi-check"
                                        size="small"
                                        :loading="treeMenuSaving"
                                        :disabled="!!treeLeafMenuPathError"
                                        @click="saveTreeLeafFromMenu"
                                    />
                                    <Button
                                        label="Editor lengkap"
                                        icon="pi pi-external-link"
                                        severity="secondary"
                                        size="small"
                                        variant="outlined"
                                        @click="emit('open-module-edit', treeEditLeafRow)"
                                    />
                                </div>

                                <!-- Actions RBAC -->
                                <div class="code-module-tree-detail-section">
                                    <div class="code-module-tree-detail-section-head code-module-tree-detail-section-head--row">
                                        <div class="inline-flex align-items-center gap-2 min-w-0">
                                            <i class="pi pi-lock" aria-hidden="true" />
                                            <span>Actions (RBAC)</span>
                                            <Tag
                                                v-if="!treeLeafActionsLoading"
                                                :value="String(treeLeafActions.length)"
                                                severity="secondary"
                                                class="flex-shrink-0"
                                            />
                                        </div>
                                        <Button
                                            v-if="can('action_update')"
                                            label="Tambah"
                                            icon="pi pi-plus"
                                            size="small"
                                            @click="emit('open-action-create', treeEditLeafRow)"
                                        />
                                    </div>
                                    <div
                                        v-if="treeLeafActionsLoading"
                                        class="p-3 text-center text-color-secondary text-sm"
                                    >
                                        <i class="pi pi-spin pi-spinner" aria-hidden="true" /> Memuat action…
                                    </div>
                                    <DataTable
                                        v-else
                                        :value="treeLeafActions"
                                        data-key="action_id"
                                        class="p-datatable-sm code-module-tree-actions-table"
                                        show-gridlines
                                        size="small"
                                        scrollable
                                        scroll-height="220px"
                                    >
                                        <Column header="#" style="width: 2.5rem; text-align: center">
                                            <template #body="{ index }">{{ index + 1 }}</template>
                                        </Column>
                                        <Column field="action_id" header="Action ID" style="min-width: 7rem">
                                            <template #body="{ data: act }">
                                                <span
                                                    class="font-mono text-xs"
                                                    :class="{ 'text-color-secondary': treeInlineActionId === act.action_id }"
                                                >{{
                                                    treeInlineActionId === act.action_id && treeInlineActionDraft
                                                        ? `${treeInlineActionDraft.option || '…'}_${treeInlineActionDraft.action || '…'}`
                                                        : act.action_id
                                                }}</span>
                                            </template>
                                        </Column>
                                        <Column field="option" header="Option" style="min-width: 6rem">
                                            <template #body="{ data: act }">
                                                <InputText
                                                    v-if="treeInlineActionId === act.action_id && treeInlineActionDraft"
                                                    v-model="treeInlineActionDraft.option"
                                                    size="small"
                                                    class="w-full code-module-tree-inline-input"
                                                    aria-label="Option action"
                                                    :disabled="treeInlineActionSaving"
                                                    @keyup.enter="saveTreeInlineActionEdit"
                                                    @keyup.esc="cancelTreeInlineActionEdit"
                                                />
                                                <span v-else>{{ act.option }}</span>
                                            </template>
                                        </Column>
                                        <Column field="action" header="Action" style="min-width: 6rem">
                                            <template #body="{ data: act }">
                                                <InputText
                                                    v-if="treeInlineActionId === act.action_id && treeInlineActionDraft"
                                                    v-model="treeInlineActionDraft.action"
                                                    size="small"
                                                    class="w-full code-module-tree-inline-input"
                                                    aria-label="Nama action"
                                                    :disabled="treeInlineActionSaving"
                                                    @keyup.enter="saveTreeInlineActionEdit"
                                                    @keyup.esc="cancelTreeInlineActionEdit"
                                                />
                                                <span v-else>{{ act.action }}</span>
                                            </template>
                                        </Column>
                                        <Column field="description" header="Deskripsi" style="min-width: 6rem">
                                            <template #body="{ data: act }">
                                                <InputText
                                                    v-if="treeInlineActionId === act.action_id && treeInlineActionDraft"
                                                    v-model="treeInlineActionDraft.description"
                                                    size="small"
                                                    class="w-full code-module-tree-inline-input"
                                                    aria-label="Deskripsi action"
                                                    :disabled="treeInlineActionSaving"
                                                    @keyup.enter="saveTreeInlineActionEdit"
                                                    @keyup.esc="cancelTreeInlineActionEdit"
                                                />
                                                <span
                                                    v-else
                                                    class="code-module-tree-actions-ellipsis"
                                                    :title="act.description || ''"
                                                >{{ act.description || '—' }}</span>
                                            </template>
                                        </Column>
                                        <Column field="log" header="Log" style="width: 3.5rem">
                                            <template #body="{ data: act }">
                                                <ToggleSwitch
                                                    v-if="treeInlineActionId === act.action_id && treeInlineActionDraft"
                                                    v-model="treeInlineActionDraft.log"
                                                    :disabled="treeInlineActionSaving"
                                                    :input-id="`tree-action-log-${act.action_id}`"
                                                    :aria-label="`Log action ${act.action_id}`"
                                                />
                                                <span v-else>{{ act.log ? '1' : '0' }}</span>
                                            </template>
                                        </Column>
                                        <Column header="Aksi" style="width: 7.5rem">
                                            <template #body="{ data: act }">
                                                <div class="flex gap-1">
                                                    <template v-if="treeInlineActionId === act.action_id">
                                                        <Button
                                                            icon="pi pi-check"
                                                            text
                                                            rounded
                                                            severity="success"
                                                            size="small"
                                                            aria-label="Simpan perubahan action"
                                                            :loading="treeInlineActionSaving"
                                                            @click="saveTreeInlineActionEdit"
                                                        />
                                                        <Button
                                                            icon="pi pi-times"
                                                            text
                                                            rounded
                                                            severity="secondary"
                                                            size="small"
                                                            aria-label="Batalkan perubahan action"
                                                            :disabled="treeInlineActionSaving"
                                                            @click="cancelTreeInlineActionEdit"
                                                        />
                                                    </template>
                                                    <Button
                                                        v-else-if="can('action_update')"
                                                        icon="pi pi-pencil"
                                                        text
                                                        rounded
                                                        severity="info"
                                                        size="small"
                                                        aria-label="Edit action inline"
                                                        :disabled="!!treeInlineActionId"
                                                        @click="startTreeInlineActionEdit(act)"
                                                    />
                                                    <Button
                                                        v-if="treeInlineActionId !== act.action_id && can('action_copy')"
                                                        icon="pi pi-copy"
                                                        text
                                                        rounded
                                                        severity="help"
                                                        size="small"
                                                        aria-label="Salin action"
                                                        :disabled="!!treeInlineActionId"
                                                        @click="emit('copy-action', act)"
                                                    />
                                                    <Button
                                                        v-if="treeInlineActionId !== act.action_id && can('action_delete')"
                                                        icon="pi pi-trash"
                                                        text
                                                        rounded
                                                        size="small"
                                                        severity="danger"
                                                        aria-label="Hapus action"
                                                        :disabled="!!treeInlineActionId"
                                                        @click="emit('remove-action', act)"
                                                    />
                                                </div>
                                            </template>
                                        </Column>
                                        <template #empty>
                                            <div class="p-3 text-center text-color-secondary text-sm">
                                                Belum ada action.
                                            </div>
                                        </template>
                                    </DataTable>
                                </div>

                                <!-- Tools -->
                                <div class="code-module-tree-detail-section code-module-tree-detail-section--tools">
                                    <div class="code-module-tree-detail-section-head">
                                        <i class="pi pi-bolt" aria-hidden="true" />
                                        <span>Alat</span>
                                    </div>
                                    <div class="code-module-tree-tools-row">
                                        <Button
                                            v-if="can('module_export_sql')"
                                            label="SQL"
                                            icon="pi pi-file"
                                            severity="secondary"
                                            size="small"
                                            variant="outlined"
                                            @click="emit('export-sql', treeEditLeafRow)"
                                        />
                                        <Button
                                            v-if="can('module_export_json')"
                                            label="JSON"
                                            icon="pi pi-code"
                                            severity="secondary"
                                            size="small"
                                            variant="outlined"
                                            @click="emit('export-json', treeEditLeafRow)"
                                        />
                                        <Button
                                            v-if="can('module_copy')"
                                            label="Salin"
                                            icon="pi pi-copy"
                                            severity="help"
                                            size="small"
                                            variant="outlined"
                                            @click="emit('copy-module', treeEditLeafRow)"
                                        />
                                        <Button
                                            v-if="can('module_delete')"
                                            label="Hapus"
                                            icon="pi pi-trash"
                                            severity="danger"
                                            size="small"
                                            variant="outlined"
                                            @click="emit('remove-module', treeEditLeafRow)"
                                        />
                                    </div>
                                </div>
                            </div>
                        </template>
                    </div>
                </aside>
            </div>
        </div>
    </div>
</template>

<style scoped>
.code-module-pane {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
}

.code-module-tree-pane {
    min-height: 14rem;
}

.code-module-tree-split-root {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
}

.code-module-tree-toolbar {
    margin-bottom: 0.5rem;
    padding: 0.5rem 0.65rem;
    border: 1px solid var(--cm-border, var(--fw-border));
    border-radius: var(--cm-radius, var(--fw-radius));
    background: var(--cm-surface, var(--fw-bg2, var(--fw-bg)));
}

.code-module-tree-toolbar-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
}

.code-module-tree-toolbar-search {
    flex: 1 1 14rem;
    min-width: 12rem;
    max-width: 28rem;
}

.code-module-tree-toolbar-select {
    width: 11rem;
    max-width: 100%;
}

.code-module-tree-toolbar-spacer {
    flex: 1 1 auto;
    min-width: 0;
}

.code-module-pm-item-row {
    padding-left: 0.5rem;
}

.code-module-pm-header-chevron {
    font-size: 0.7rem;
}

.code-module-tree-detail-title {
    font-weight: 600;
    font-size: var(--fw-font-size-sm, 0.8125rem);
    line-height: 1.3;
    color: var(--cm-text, var(--fw-text));
}

.code-module-tree-detail-sub {
    font-size: var(--fw-font-size-xs, 0.75rem);
    color: var(--cm-text-muted, var(--fw-text-muted));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.code-module-tree-detail-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 12rem;
    padding: 1.5rem 1rem;
    text-align: center;
    color: var(--cm-text-muted, var(--fw-text-muted));
}

.code-module-tree-detail-empty .pi {
    font-size: 1.75rem;
    color: var(--cm-primary, var(--fw-accent));
    opacity: 0.7;
}

.code-module-tree-detail-empty-title {
    margin: 0;
    font-weight: 600;
    font-size: 0.9rem;
    color: var(--cm-text, var(--fw-text));
}

.code-module-tree-detail-empty-desc {
    margin: 0;
    max-width: 22rem;
    font-size: var(--fw-font-size-sm, 0.8125rem);
    line-height: 1.45;
}

.code-module-tree-field-hint {
    margin: 0.25rem 0 0;
    font-size: var(--fw-font-size-xs, 0.75rem);
    line-height: 1.4;
    color: var(--cm-text-muted, var(--fw-text-muted));
}

/* Layar kecil: pohon + detail distack — batasi tinggi pohon agar panel detail
   dapat ruang dan scroll vertikal sendiri. */
@media (max-width: 991.98px) {
    .code-module-tree-split-panels {
        overflow: hidden;
    }

    .code-module-tree-split-left {
        flex: 0 0 auto;
    }

    .code-module-tree-scroll {
        max-height: min(38vh, 20rem);
    }

    .code-module-tree-split-right {
        flex: 1 1 auto;
        min-height: 0;
    }

    .code-module-tree-detail-scroll {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
    }
}

@media (min-width: 992px) {
    .code-module-tree-split-panels {
        align-items: stretch;
    }

    .code-module-tree-split-left {
        flex: 0 0 38%;
        max-width: 46%;
    }

    .code-module-tree-split-right {
        flex: 1 1 0;
        min-width: 280px;
    }
}

.code-module-tree-detail-aside {
    border: 1px solid var(--cm-border, var(--fw-border));
    border-radius: var(--cm-radius, var(--fw-radius));
    background: var(--cm-surface, var(--fw-bg2, var(--fw-bg)));
    padding: 0.75rem 0.85rem;
}

.code-module-tree-detail-section {
    min-width: 0;
    padding: 0.65rem 0.75rem;
    background: var(--cm-surface, var(--p-surface-50, var(--fw-bg2)));
    border: 1px solid var(--cm-border, var(--fw-border));
    border-radius: var(--cm-radius, var(--fw-radius));
}

.code-module-tree-detail-section--tools {
    background: color-mix(in srgb, var(--fw-bg2, var(--fw-bg)) 70%, transparent);
}

.code-module-tree-detail-section-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.55rem;
    font-weight: 600;
    font-size: var(--fw-font-size-sm);
    color: var(--cm-text, var(--fw-text));
}

.code-module-tree-detail-section-head--row {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
}

.code-module-tree-detail-section-head .pi {
    color: var(--fw-accent);
}

.code-module-tree-id-grid {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.55rem 0.65rem;
    border-radius: calc(var(--fw-radius) - 2px);
    border: 1px dashed var(--fw-border);
    background: color-mix(in srgb, var(--fw-bg, var(--p-surface-0, #fff)) 55%, transparent);
}

.code-module-tree-id-row {
    display: grid;
    grid-template-columns: 5.5rem minmax(0, 1fr);
    gap: 0.5rem;
    align-items: center;
    min-width: 0;
}

.code-module-tree-id-label {
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.code-module-tree-id-value {
    display: flex;
    align-items: center;
    gap: 0.15rem;
    min-width: 0;
}

.code-module-tree-id-mono {
    display: block;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.75rem;
    line-height: 1.35;
    color: var(--fw-text);
}

.code-module-tree-id-mono--muted {
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
    font-style: italic;
}

.code-module-tree-field-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
}

@media (min-width: 640px) {
    .code-module-tree-field-grid {
        grid-template-columns: 1fr 1fr;
    }

    .code-module-tree-field--full {
        grid-column: 1 / -1;
    }
}

.code-module-tree-field {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
}

.code-module-tree-field-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.code-module-tree-status-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
}

.code-module-tree-status-item {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.4rem 0.65rem;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
    background: color-mix(in srgb, var(--fw-bg, var(--p-surface-0, #fff)) 65%, transparent);
}

.code-module-tree-status-label {
    font-size: 0.8125rem;
    font-weight: 500;
    cursor: pointer;
    line-height: 1.2;
}

.code-module-tree-detail-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding: 0.15rem 0;
}

.code-module-tree-tools-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
}

.code-module-tree-actions-table {
    font-size: var(--fw-font-size-sm);
}

.code-module-tree-actions-table :deep(.p-datatable-tbody > tr > td) {
    vertical-align: middle;
}

.code-module-tree-inline-input {
    min-width: 5rem;
    font-size: var(--fw-font-size-sm);
}

.code-module-tree-actions-table :deep(.p-toggleswitch) {
    transform: scale(0.82);
    transform-origin: center;
}

.code-module-tree-actions-ellipsis {
    display: inline-block;
    max-width: 10rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
}

.code-module-tree-bulk-row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.7rem 0.85rem;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
    background: color-mix(in srgb, var(--fw-bg2, var(--fw-bg)) 55%, transparent);
    transition:
        border-color 0.2s ease,
        background-color 0.2s ease;
}

.code-module-tree-bulk-row:hover {
    border-color: color-mix(in srgb, var(--fw-accent) 28%, var(--fw-border));
    background: color-mix(in srgb, var(--fw-accent) 6%, var(--fw-bg2, var(--fw-bg)));
}

.code-module-tree-bulk-row__btn {
    min-width: 10.5rem;
    justify-content: center;
}

.code-module-tree-bulk-row__meta {
    padding-top: 0.15rem;
}

.code-module-tree-icon-picker {
    min-width: 0;
    max-width: 100%;
}

.code-module-tree-icon-picker :deep(.app-icon-picker) {
    min-width: 0;
    max-width: 100%;
}

.code-module-tree-icon-picker :deep(.fw-floatlabel-icon-picker-inner),
.code-module-tree-icon-picker :deep(.p-floatlabel) {
    width: 100%;
    min-width: 0;
    max-width: 100%;
}

.code-module-leaf-seg {
    border: 1px solid var(--fw-border);
    background: color-mix(in srgb, var(--fw-bg2, var(--fw-bg)) 40%, transparent);
}

.code-module-leaf-seg-icon {
    max-width: 100%;
}

@media (min-width: 576px) {
    .code-module-leaf-seg-icon {
        max-width: 20rem;
    }
}

.code-module-menu-path-error {
    color: var(--p-red-500, #ef4444);
    font-size: var(--fw-font-size-sm);
}

.code-module-menu-path-select-panel {
    min-width: min(100vw - 2rem, 22rem);
    max-width: min(100vw - 2rem, 42rem);
}

.code-module-menu-path-select-value {
    line-height: 1.35;
    word-break: break-word;
}

.code-module-tree-header-icon-col {
    min-width: 0;
    width: 100%;
}

@media (min-width: 576px) {
    .code-module-tree-header-icon-col {
        width: auto;
        min-width: 11rem;
        max-width: 14rem;
    }
}

.code-module-tree-scroll {
    overflow: auto;
    border: 1px solid var(--fw-border);
    border-radius: var(--fw-radius);
    background: var(--fw-bg2, var(--fw-bg));
}

.code-module-menu-preview-nav {
    flex: 1;
    min-height: 0;
    padding: 0.35rem 0.2rem 0.5rem;
}

.code-module-menu-preview-section {
    margin-bottom: 0.65rem;
    border: 1px solid var(--fw-border);
    border-radius: 0.5rem;
    overflow: visible;
    background: color-mix(in srgb, var(--fw-bg2, var(--fw-bg)) 92%, transparent);
}

.code-module-menu-preview-section:last-child {
    margin-bottom: 0.15rem;
}

.code-module-menu-preview-brand-row {
    display: flex;
    align-items: stretch;
    gap: 0.125rem;
    position: sticky;
    top: 1px;
    z-index: 4;
    isolation: isolate;
    border-bottom: 1px solid var(--fw-border);
    background: color-mix(in srgb, var(--fw-bg2, var(--fw-bg)) 70%, transparent);
    box-shadow: 0 1px 0 color-mix(in srgb, var(--fw-border) 85%, transparent);
}

.code-module-menu-preview-brand-row--open {
    border-bottom-color: color-mix(in srgb, var(--fw-accent) 35%, var(--fw-border));
    background: color-mix(in srgb, var(--fw-accent) 10%, var(--fw-bg2, var(--fw-bg)));
}

.code-module-menu-preview-brand-row .code-module-menu-preview-brand-gear {
    margin-right: 0.35rem;
}

.code-module-menu-preview-brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 0.5rem 0.65rem 0.5rem 0.45rem;
    border: none;
    border-bottom: none;
    border-radius: 0;
    background: transparent;
    font-family: var(--fw-font);
    font-size: var(--fw-font-size-sm);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-align: left;
    color: var(--fw-text-muted, var(--fw-text));
    cursor: pointer;
    transition:
        background-color 0.2s ease,
        border-color 0.2s ease,
        color 0.2s ease;
    position: relative;
    overflow: hidden;
}

.code-module-menu-preview-brand:hover {
    background: var(--fw-tab-hover, color-mix(in srgb, var(--fw-accent) 8%, var(--fw-bg2)));
    color: var(--fw-text);
}

.code-module-menu-preview-brand:focus-visible {
    outline: 2px solid var(--fw-accent);
    outline-offset: 2px;
}

.code-module-menu-preview-brand--open {
    color: var(--fw-text);
}

.code-module-menu-preview-brand-accent {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    border-radius: 0 2px 2px 0;
    background: var(--fw-accent);
    opacity: 0;
    transform: scaleY(0.6);
    transition:
        opacity 0.2s ease,
        transform 0.22s ease;
}

.code-module-menu-preview-brand--open .code-module-menu-preview-brand-accent {
    opacity: 1;
    transform: scaleY(1);
}

.code-module-menu-preview-chevron {
    flex-shrink: 0;
    font-size: 0.7rem;
    color: var(--fw-text-muted, var(--fw-text));
    opacity: 0.85;
}

.code-module-menu-preview-brand:hover .code-module-menu-preview-chevron,
.code-module-menu-preview-brand--open .code-module-menu-preview-chevron {
    color: var(--fw-text);
}

.code-module-menu-preview-brand-path-icon {
    font-size: 1.05rem;
    line-height: 1;
    color: var(--fw-text-muted, var(--fw-text));
    opacity: 0.92;
}

.code-module-menu-preview-brand:hover .code-module-menu-preview-brand-path-icon,
.code-module-menu-preview-brand--open .code-module-menu-preview-brand-path-icon {
    color: var(--fw-accent, var(--fw-text));
    opacity: 1;
}

.code-module-menu-preview-brand-label {
    flex: 1;
    min-width: 0;
    line-height: 1.25;
}

.code-module-menu-preview-folder-count {
    margin-left: 0.35rem;
    font-size: var(--fw-font-size-xs);
    font-weight: 500;
    letter-spacing: normal;
    text-transform: none;
    color: var(--fw-text-muted, var(--text-color-secondary, var(--fw-text)));
    white-space: nowrap;
}

.code-module-menu-preview-label-hit--action {
    cursor: pointer;
}

.code-module-menu-preview-label-hit--action:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
}

.code-module-tree-leaf-flags {
    margin-left: 0.35rem;
    margin-right: 0.15rem;
    gap: 0.55rem;
}

.code-module-tree-flag {
    font-size: 0.75rem;
    line-height: 1;
    opacity: 0.92;
    padding: 0.2rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}

.code-module-tree-flag--active {
    color: color-mix(in srgb, var(--fw-accent) 82%, var(--fw-text));
}

.code-module-tree-flag--inactive {
    color: var(--p-red-500, var(--p-danger-color, #ef4444));
}

.code-module-tree-leaf-label--inactive {
    color: var(--fw-text-muted, var(--text-color-secondary, var(--fw-text)));
    opacity: 0.72;
}

.code-module-tree-flag--onmenu {
    color: color-mix(in srgb, var(--fw-accent) 48%, var(--fw-text));
}

.code-module-menu-preview-body {
    display: grid;
    grid-template-rows: 1fr;
    transition: grid-template-rows 0.28s cubic-bezier(0.4, 0, 0.2, 1);
}

.code-module-menu-preview-body--collapsed {
    grid-template-rows: 0fr;
}

.code-module-menu-preview-body-inner {
    overflow: hidden;
    min-height: 0;
    border-radius: 0 0 calc(0.5rem - 1px) calc(0.5rem - 1px);
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu) {
    border: none;
    background: var(--fw-bg2, var(--fw-bg));
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-panel) {
    border: none;
    font-size: var(--fw-font-size-sm);
    padding: 0;
    background: transparent;
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-header-content) {
    background: var(--fw-bg2, var(--fw-bg));
    border: none;
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-header-content:hover) {
    background: var(--fw-tab-hover, color-mix(in srgb, var(--fw-accent) 8%, var(--fw-bg2)));
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-header-link),
.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-item-link) {
    color: var(--fw-text);
    font-size: var(--fw-font-size-sm);
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-content) {
    background: transparent;
    border: none;
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-item-content) {
    background: var(--fw-bg2, var(--fw-bg));
}

.code-module-menu-preview-body-inner :deep(.code-module-content-panelmenu.fw-panelmenu .p-panelmenu-item-content:hover) {
    background: var(--fw-tab-hover, color-mix(in srgb, var(--fw-accent) 8%, var(--fw-bg2)));
}

.code-module-menu-drag-handle {
    cursor: grab;
    padding: 0.15rem 0.2rem 0.15rem 0;
    border-radius: var(--fw-radius, 4px);
    line-height: 1;
    opacity: 0.85;
}

.code-module-menu-drag-handle:active {
    cursor: grabbing;
}

.code-module-menu-drag-handle:focus-visible {
    outline: 2px solid var(--fw-accent, var(--p-primary-color));
    outline-offset: 1px;
}

.code-module-pm-item-row--drag-over {
    outline: 2px dashed color-mix(in srgb, var(--fw-accent) 55%, var(--fw-border));
    outline-offset: -2px;
    border-radius: var(--fw-radius, 4px);
    background: color-mix(in srgb, var(--fw-accent) 6%, transparent);
}
</style>
