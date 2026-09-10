<script setup>
import { computed, markRaw, ref, onMounted, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useFwFilterPanel } from '@/composables/useFwFilterPanel';
import { resolveStorageUrlForBrowser } from '@/utils/storagePublicPath';
import { firstLoadModuleFromMeta } from '@/utils/fwStartupModule';
import { iconSeverityToPrimeflexClass, parseIconField } from '@/utils/iconField';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import DevUserGroupsEdit from './dev-user-groupsEdit.vue';
import DevUserGroupsFilter from './dev-user-groups-filter.vue';
import Select from 'primevue/select';

const MODULE_ID = 'dev-user-groups';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const swal = useSwal();
const toast = useToast();

const activeTabIndex = ref(0);

const loadingUsers = ref(false);
const loadingGroups = ref(false);
const error = ref('');

const users = ref([]);
const groups = ref([]);

const page = ref(1);
const limit = ref(5);
const total = ref(0);

/** Offset 0-based untuk AppPaginatorBar / nomor baris tabel. */
const first = computed(() => (page.value - 1) * limit.value);

const rowsPerPageValues = [5, 10, 20, 50, 100, 500, 1000];

/** URL gambar avatar baris tabel — kosong bila tidak ada / path tidak valid. */
function userAvatarImage(row) {
    return resolveStorageUrlForBrowser(row?.avatar);
}

/** Inisial fallback PrimeVue Avatar bila tidak ada gambar (prioritas: label > image). */
function userAvatarInitials(row) {
    const n = String(row?.nama || row?.username || '?').trim();

    return n.slice(0, 2).toUpperCase();
}

function onPageChange(event) {
    const newPage = event.page + 1;
    const newLimit = event.rows;
    if (newPage === page.value && newLimit === limit.value) return;
    page.value = newPage;
    limit.value = newLimit;
    loadUsers();
}

function onFilterChange() {
    page.value = 1;
    loadUsers();
}

const keyword = ref('');

const isadminOptions = [
    { label: 'Semua user', value: null },
    { label: 'Admin framework', value: 1 },
    { label: 'Bukan admin', value: 0 },
];

/** Context reaktif untuk komponen filter (daftar group dimuat async). */
const userFilterContext = computed(() => ({
    groupOptions: groups.value,
    isadminOptions,
}));

/** Panel filter kanan — group RBAC & hak admin (keyword di toolbar). */
const { filters: userFilters, visible: userFilterPanelVisible, toggle: toggleUserFilterPanel } = useFwFilterPanel({
    title: 'Filter User',
    component: markRaw(DevUserGroupsFilter),
    initialFilters: { group_ids: [], isadmin: null },
    context: userFilterContext,
    defaultMode: 'floating',
    onApply: () => {
        page.value = 1;
        loadUsers();
    },
    onReset: () => {
        page.value = 1;
        loadUsers();
    },
});

/** Ada filter panel aktif — untuk highlight tombol Filter. */
const hasActiveUserFilters = computed(() => {
    const f = userFilters.value ?? {};
    const ids = f.group_ids;
    return (Array.isArray(ids) && ids.length > 0)
        || f.isadmin === 0
        || f.isadmin === 1;
});

const showEdit = ref(false);
const editingUser = ref(null);
const showGroupEdit = ref(false);
const editingGroup = ref(null);
const showPasswordDialog = ref(false);

const passwordForm = ref({
    scope: 'username',
    group_id: [],
    username: '',
    new_password: '',
    confirm_password: '',
});
const passwordLoading = ref(false);

/** Opsi Select modul First Load untuk form grup. */
const firstLoadModuleOptions = ref([]);
/** Spinner muat picklist First Load grup. */
const loadingFirstLoadModules = ref(false);

/** Payload list dari API modul — array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Map module_id → baris picklist untuk label/ikon cepat. */
const firstLoadModuleMap = computed(() => {
    const map = {};
    for (const row of firstLoadModuleOptions.value) {
        if (row?.module_id) {
            map[row.module_id] = row;
        }
    }
    return map;
});

/** Props AppMenuIcon dari string fw_modules.icon. */
function firstLoadModuleIconProps(raw) {
    const { classNames, color, severity } = parseIconField(raw || '');
    return {
        icon: classNames || 'pi pi-box',
        iconStyle: color ? { color } : null,
        iconColorClass: severity ? iconSeverityToPrimeflexClass(severity) : '',
    };
}

/** Baris picklist untuk module_id tertentu. */
function firstLoadModuleRow(moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id) {
        return null;
    }
    return firstLoadModuleMap.value[id] ?? null;
}

/** Label modul first load untuk tampilan tabel grup. */
function groupFirstLoadLabel(row) {
    const moduleId = String(row?.first_load_module || firstLoadModuleFromMeta(row?.meta) || '').trim();
    if (!moduleId) {
        return '';
    }
    const hit = firstLoadModuleRow(moduleId);
    return hit?.name ? `${hit.name}` : moduleId;
}

const userGroups = computed(() => {
    return groups.value.reduce((acc, g) => {
        acc[g.group_id] = g;
        return acc;
    }, {});
});

async function loadUsers() {
    loadingUsers.value = true;
    error.value = '';

    try {
        const f = userFilters.value ?? {};
        const payload = {
            page: page.value,
            limit: limit.value,
            keyword: keyword.value,
            group_id: Array.isArray(f.group_ids) ? f.group_ids : [],
        };
        if (f.isadmin === 0 || f.isadmin === 1) payload.isadmin = f.isadmin;
        const res = await module(MODULE_ID, 'user', 'list', payload);

        const data = res.result ?? {};
        users.value = Array.isArray(data) ? data : (data.result ?? data.data ?? []);
        total.value = res.total ?? data.total ?? users.value.length;
    } catch (e) {
        error.value = e.message;
    } finally {
        loadingUsers.value = false;
    }
}

async function loadGroups() {
    loadingGroups.value = true;
    error.value = '';

    try {
        const res = await module('dev-user-groups', 'group', 'list');
        groups.value = res.result ?? res;
    } catch (e) {
        error.value = e.message;
    } finally {
        loadingGroups.value = false;
    }
}

function openCreate() {
    editingUser.value = null;
    showEdit.value = true;
}

function openEdit(user) {
    editingUser.value = user;
    showEdit.value = true;
}

async function removeUser(user) {
    if (!can('user_delete')) return;
    const ok = await swal.confirmDelete(`Hapus user ${user.username}?`, 'User akan dinonaktifkan.');
    if (!ok) return;

    try {
        await module('dev-user-groups', 'user', 'delete', { user_id: user.user_id });
        await loadUsers();
        toast.success('User dinonaktifkan');
    } catch (e) {
        error.value = e.message;
    }
}

function onSaved() {
    showEdit.value = false;
    loadUsers();
    loadGroups();
    toast.success('User berhasil disimpan');
}

function openGroupCreate() {
    editingGroup.value = { name: '', description: '', level: 0, first_load_module: '' };
    showGroupEdit.value = true;
}

function openGroupEdit(group) {
    editingGroup.value = {
        ...group,
        first_load_module: String(group.first_load_module || firstLoadModuleFromMeta(group.meta) || '').trim(),
    };
    showGroupEdit.value = true;
}

/** Muat picklist modul First Load (hanya modul aktif). */
async function loadGroupFirstLoadModules() {
    loadingFirstLoadModules.value = true;
    try {
        const g = editingGroup.value;
        const res = await module(MODULE_ID, 'group', 'firstloadmodules', {
            group_id: g?.group_id || '',
            first_load_module: g?.first_load_module || '',
        });
        firstLoadModuleOptions.value = unwrapList(res.result);
        const cur = String(g?.first_load_module || '').trim();
        if (cur && !firstLoadModuleOptions.value.some((m) => m.module_id === cur)) {
            if (g) {
                g.first_load_module = '';
            }
        }
    } catch (e) {
        firstLoadModuleOptions.value = [];
        toast.error(e.message || 'Gagal memuat daftar modul.');
    } finally {
        loadingFirstLoadModules.value = false;
    }
}

watch(showGroupEdit, (visible) => {
    if (visible) {
        void loadGroupFirstLoadModules();
    }
});

/** Muat ulang picklist saat tab Groups dibuka. */
watch(activeTabIndex, (idx) => {
    if (idx === 1) {
        void loadFirstLoadModuleCatalog();
    }
});

/** Muat katalog modul aktif untuk label/ikon kolom First Load. */
async function loadFirstLoadModuleCatalog() {
    try {
        const res = await module(MODULE_ID, 'group', 'firstloadmodules', { group_id: '' });
        firstLoadModuleOptions.value = unwrapList(res.result);
    } catch (e) {
        firstLoadModuleOptions.value = [];
        toast.error(e.message || 'Gagal memuat daftar modul First Load.');
    }
}

async function saveGroup() {
    const g = editingGroup.value;
    if (!g?.name?.trim()) return;
    try {
        const level = parseInt(g.level, 10) || 0;
        if (g.group_id) {
            await module('dev-user-groups', 'group', 'update', {
                group_id: g.group_id,
                name: g.name,
                description: g.description ?? '',
                level,
                first_load_module: g.first_load_module ?? '',
            });
        } else {
            await module('dev-user-groups', 'group', 'insert', {
                name: g.name.trim(),
                description: g.description ?? '',
                level,
                first_load_module: g.first_load_module ?? '',
            });
        }
        showGroupEdit.value = false;
        await loadGroups();
        toast.success('Group berhasil disimpan');
    } catch (e) {
        error.value = e.message;
    }
}

async function removeGroup(group) {
    if (!can('group_delete')) return;
    const ok = await swal.confirmDelete(`Hapus group "${group.name}"?`, 'Semua assignment user ke group ini akan dihapus.');
    if (!ok) return;
    try {
        await module('dev-user-groups', 'group', 'delete', { group_id: group.group_id });
        await loadGroups();
        toast.success('Group dihapus');
    } catch (e) {
        error.value = e.message;
    }
}

function openPasswordDialog() {
    error.value = '';
    passwordForm.value = {
        scope: 'username',
        group_id: [],
        username: '',
        new_password: '',
        confirm_password: '',
    };
    showPasswordDialog.value = true;
}

async function submitPasswordUpdate() {
    const f = passwordForm.value;
    if (!f.new_password || f.new_password.length < 6) {
        error.value = 'Password minimal 6 karakter';
        return;
    }
    if (f.new_password !== f.confirm_password) {
        error.value = 'Password dan konfirmasi tidak sama';
        return;
    }
    if (f.scope === 'group' && (!Array.isArray(f.group_id) || f.group_id.length === 0)) {
        error.value = 'Pilih minimal satu group';
        return;
    }
    if (f.scope === 'username' && !f.username?.trim()) {
        error.value = 'Username wajib diisi';
        return;
    }

    passwordLoading.value = true;
    error.value = '';

    try {
        const payload = {
            new_password: f.new_password,
            scope: f.scope,
        };
        if (f.scope === 'group') payload.group_id = Array.isArray(f.group_id) ? f.group_id : [f.group_id];
        if (f.scope === 'username') payload.username = f.username.trim();

        const res = await module('dev-user-groups', 'password', 'update', payload);
        const count = res.result?.updated_count ?? res.updated_count ?? 1;

        showPasswordDialog.value = false;
        toast.success(`Password berhasil diupdate untuk ${count} user`);
    } catch (e) {
        error.value = e.message || 'Gagal update password';
    } finally {
        passwordLoading.value = false;
    }
}

onMounted(async () => {
    await Promise.all([loadUsers(), loadGroups(), loadFirstLoadModuleCatalog()]);
});
</script>

<template>
    <div class="module-dev-user-groups">
        <TabView v-model:activeIndex="activeTabIndex">
            <TabPanel header="Users">
                <Panel>
                    <template #header>
                        <span class="font-semibold">Daftar User</span>
                    </template>

                    <Message v-if="error" severity="error" :closable="false" class="mb-3">
                        {{ error }}
                    </Message>

                    <template v-else>
                        <div class="flex flex-column flex-1 min-h-0">
                            <AppTableSearchBar
                                class="mb-3"
                                :loading="loadingUsers"
                                :has-active-filters="hasActiveUserFilters"
                                :filter-panel-visible="userFilterPanelVisible"
                                :show-filter="activeTabIndex === 0"
                                @search="onFilterChange"
                                @filter="toggleUserFilterPanel('floating')"
                            >
                                <template #search>
                                    <IconField class="flex-1" style="min-width: 12rem; max-width: 24rem">
                                        <InputIcon class="pi pi-search" />
                                        <InputText
                                            v-model="keyword"
                                            placeholder="Cari nama / username / email..."
                                            class="w-full"
                                            @keyup.enter="onFilterChange"
                                            size="small"
                                        />
                                    </IconField>
                                </template>
                                <template #actions>
                                    <Button label="Refresh" icon="pi pi-refresh" severity="secondary" variant="outlined" size="small" @click="loadUsers" />
                                    <Button
                                        v-if="can('password_update')"
                                        label="Update Password"
                                        icon="pi pi-key"
                                        severity="secondary"
                                        variant="outlined"
                                        size="small"
                                        @click="openPasswordDialog"
                                    />
                                    <Button
                                        v-if="can('user_update')"
                                        label="Tambah User"
                                        icon="pi pi-plus"
                                        size="small"
                                        @click="openCreate"
                                    />
                                </template>
                            </AppTableSearchBar>                            
                             <AppTable
                             :items="users"
                                data-key="user_id"
                                :loading="loadingUsers"
                                scrollable
                                scroll-height="flex"
                                class="p-datatable-sm"
                                striped-rows
                                show-gridlines
                                sort-mode="multiple"
                                size="small"
                            >         
                                <!-- <ProgressSpinner v-if="loadingUsers" style="width: 50px; height: 50px" strokeWidth="8" fill="transparent"
                                    animationDuration=".5s" aria-label="Custom ProgressSpinner" />
                                                -->
                                <Column header="#" style="width: 4rem; text-align: center;"
                                    :pt="{ columnHeaderContent: { class: 'justify-content-center' } }"
                                >
                                    <template #body="{ index }">
                                        {{ first + index + 1 }}
                                    </template>
                                </Column>     
                                <Column field="avatar" header="Avatar">
                                    <template #body="{ data }">
                                        <Avatar
                                            :image="userAvatarImage(data) || undefined"
                                            :label="userAvatarImage(data) ? undefined : userAvatarInitials(data)"
                                            shape="circle"
                                            size="small"
                                        />
                                    </template>
                                </Column>                            
                                <Column field="nama" header="Nama" sortable />
                                <Column field="username" header="Username" sortable />
                                <Column field="email" header="Email" sortable />
                                <Column field="groups" header="Groups" sortable>
                                    <template #body="{ data }">
                                        <Tag
                                            v-for="g in (data.groups || [])"
                                            :key="g.group_id"
                                            :value="g.name"
                                            severity="secondary"
                                            class="mr-1"
                                            :style="{ fontSize: 'var(--fw-font-size-sm)' }"
                                        />
                                    </template>
                                </Column>
                                <Column field="active" header="Status" sortable>
                                    <template #body="{ data }">
                                        <Tag
                                            :severity="data.active ? 'success' : 'secondary'"
                                            :icon="data.active ? 'pi pi-check' : 'pi pi-times'"
                                            :style="{ fontSize: 'var(--fw-font-size-sm)' }"
                                        >
                                            {{ data.active ? 'Aktif' : 'Nonaktif' }}
                                        </Tag>
                                    </template>
                                </Column>
                                <Column header="Aksi" :style="{ width: '6rem', minWidth: '6rem' }">
                                    <template #body="{ data }">
                                        <div class="flex gap-1">
                                            <Button
                                                icon="pi pi-pencil"
                                                text
                                                rounded
                                                size="small"
                                                aria-label="Edit"
                                                :disabled="!can('user_update')"
                                                @click="can('user_update') && openEdit(data)"
                                            />
                                            <Button
                                                icon="pi pi-trash"
                                                text
                                                rounded
                                                size="small"
                                                severity="danger"
                                                aria-label="Hapus"
                                                :disabled="!can('user_delete')"
                                                @click="can('user_delete') && removeUser(data)"
                                            />
                                        </div>
                                    </template>
                                </Column>
                                <template #empty>
                                    <div class="p-3 text-muted">Tidak ada data.</div>
                                </template>
                                <template #footer>
                                    <AppPaginatorBar
                                        :first="first"
                                        :rows="limit"
                                        :total-records="total"
                                        :rows-per-page-options="rowsPerPageValues"
                                        record-label="user"
                                        rows-dropdown-input-id="dev-user-groups-page-size"
                                        @page="onPageChange"
                                    />
                                </template>
                            </AppTable>
                        </div>
                    </template>
                </Panel>
            </TabPanel>

            <TabPanel header="Groups">
                <Panel>
                    <template #header>
                        <span class="font-semibold">Daftar Group</span>
                    </template>

                    <Message v-if="error" severity="error" :closable="false" class="mb-3">
                        {{ error }}
                    </Message>

                    <template v-else>
                        <div class="flex flex-column flex-1 min-h-0">
                            <div class="flex gap-2 flex-wrap mb-3">
                                <Button
                                    label="Refresh"
                                    icon="pi pi-refresh"
                                    severity="secondary"
                                    variant="outlined"
                                    size="small"
                                    @click="loadGroups"
                                />
                                <Button
                                    v-if="can('group_insert')"
                                    label="Tambah Group"
                                    icon="pi pi-plus"
                                    size="small"
                                    @click="openGroupCreate"
                                />
                            </div>
                             <AppTable
                             :items="groups"
                                data-key="group_id"
                                :loading="loadingGroups"
                                scrollable
                                scroll-height="flex"
                                class="p-datatable-sm"
                                striped-rows
                                show-gridlines
                                sort-mode="multiple"
                                size="small"
                            >
                                <Column header="#" style="width: 4rem; text-align: center;"
                                    :pt="{ columnHeaderContent: { class: 'justify-content-center' } }"
                                >
                                    <template #body="{ index }">
                                        {{ index + 1 }}
                                    </template>
                                </Column>
                                <Column field="name" header="Nama" sortable />
                                <Column field="description" header="Deskripsi" sortable>
                                    <template #body="{ data }">
                                        {{ data.description || '—' }}
                                    </template>
                                </Column>
                                <Column field="level" header="Level" sortable>
                                    <template #body="{ data }">
                                        <Tag :value="`Level ${data.level}`" severity="secondary" :style="{ fontSize: 'var(--fw-font-size-sm)' }" />
                                    </template>
                                </Column>
                                <Column field="first_load_module" header="First Load" sortable>
                                    <template #body="{ data }">
                                        <div
                                            v-if="groupFirstLoadLabel(data)"
                                            class="dug-fl-table-cell flex align-items-center gap-2"
                                        >
                                            <AppMenuIcon
                                                v-bind="firstLoadModuleIconProps(
                                                    firstLoadModuleRow(
                                                        data.first_load_module || firstLoadModuleFromMeta(data.meta),
                                                    )?.icon,
                                                )"
                                                class="dug-fl-table-icon shrink-0"
                                            />
                                            <span class="text-color-secondary">{{ groupFirstLoadLabel(data) }}</span>
                                        </div>
                                        <span v-else class="text-color-secondary">—</span>
                                    </template>
                                </Column>
                                <Column field="members" header="Members">
                                    <template #body="{ data }">
                                        <span class="text-color-secondary">
                                            <i class="pi pi-users mr-1"></i>
                                            {{ data.members ?? 0 }} {{ (data.members ?? 0) === 1 ? 'member' : 'members' }}
                                        </span>
                                    </template>
                                </Column>
                                <Column header="Aksi" :style="{ width: '6rem', minWidth: '6rem' }">
                                    <template #body="{ data }">
                                        <div class="flex gap-1">
                                            <Button
                                                icon="pi pi-pencil"
                                                text
                                                rounded
                                                size="small"
                                                aria-label="Edit group"
                                                :disabled="!can('group_update')"
                                                @click="can('group_update') && openGroupEdit(data)"
                                            />
                                            <Button
                                                icon="pi pi-trash"
                                                text
                                                rounded
                                                size="small"
                                                severity="danger"
                                                aria-label="Hapus group"
                                                :disabled="!can('group_delete')"
                                                @click="can('group_delete') && removeGroup(data)"
                                            />
                                        </div>
                                    </template>
                                </Column>
                                <template #empty>
                                    <div class="flex flex-column align-items-center justify-content-center gap-3 p-6 text-color-secondary">
                                        <i class="pi pi-users text-5xl"></i>
                                        <span>Belum ada group. Tambah group untuk mengatur akses user.</span>
                                        <Button
                                            v-if="can('group_insert')"
                                            label="Tambah Group"
                                            icon="pi pi-plus"
                                            @click="openGroupCreate"
                                        />
                                    </div>
                                </template>
                            </AppTable>
                        </div>
                    </template>
                </Panel>
            </TabPanel>
        </TabView>

        <DevUserGroupsEdit
            v-if="showEdit"
            :visible="showEdit"
            :user="editingUser"
            :groups="groups"
            @saved="onSaved"
            @cancelled="showEdit = false"
        />

        <AppModalDialog
            v-model:visible="showGroupEdit"
            variant="primary"
            icon="pi pi-users"
            :title="editingGroup?.group_id ? 'Edit Group' : 'Tambah Group'"
            subtitle="Kelola data group dan modul pembuka awal"
            size="md"
            @hide="editingGroup = null"
        >
            <div v-if="editingGroup" class="flex flex-column gap-3 dug-group-form">
                <div>
                    <label for="dug-gf-name" class="block mb-1 font-medium text-sm">Nama</label>
                    <InputText id="dug-gf-name" v-model="editingGroup.name" class="w-full" size="small" />
                </div>
                <div>
                    <label for="dug-gf-desc" class="block mb-1 font-medium text-sm">Deskripsi</label>
                    <InputText id="dug-gf-desc" v-model="editingGroup.description" class="w-full" size="small" />
                </div>
                <div>
                    <label for="dug-gf-level" class="block mb-1 font-medium text-sm">Level</label>
                    <InputNumber id="dug-gf-level" v-model="editingGroup.level" :min="0" class="w-full" size="small" />
                </div>
                <div>
                    <label for="dug-group-first-load" class="block mb-1 font-medium text-sm">Modul First Load</label>
                    <Select
                        id="dug-group-first-load"
                        v-model="editingGroup.first_load_module"
                        :options="firstLoadModuleOptions"
                        option-label="label"
                        option-value="module_id"
                        placeholder="Pilih modul aktif…"
                        show-clear
                        filter
                        filter-placeholder="Cari modul…"
                        append-to="body"
                        size="small"
                        fluid
                        :loading="loadingFirstLoadModules"
                        :disabled="loadingFirstLoadModules"
                        class="w-full dug-fl-select"
                        @show="loadGroupFirstLoadModules"
                    >
                        <template #value="{ value, placeholder }">
                            <div v-if="value" class="dug-fl-option">
                                <AppMenuIcon
                                    v-bind="firstLoadModuleIconProps(firstLoadModuleRow(value)?.icon)"
                                    class="dug-fl-option__icon shrink-0"
                                />
                                <div class="dug-fl-option__text min-w-0">
                                    <span class="dug-fl-option__name">{{ firstLoadModuleRow(value)?.name || value }}</span>
                                    <span class="dug-fl-option__id">{{ value }}</span>
                                </div>
                            </div>
                            <span v-else class="text-color-secondary">{{ placeholder }}</span>
                        </template>
                        <template #option="{ option }">
                            <div class="dug-fl-option">
                                <AppMenuIcon
                                    v-bind="firstLoadModuleIconProps(option.icon)"
                                    class="dug-fl-option__icon shrink-0"
                                />
                                <div class="dug-fl-option__text min-w-0">
                                    <span class="dug-fl-option__name">{{ option.name }}</span>
                                    <span class="dug-fl-option__id">{{ option.module_id }}</span>
                                </div>
                            </div>
                        </template>
                    </Select>
                    <small class="text-color-secondary block mt-2">
                        Hanya modul aktif. Dibuka otomatis setelah login untuk grup ini (atau level tertinggi saat mode All).
                    </small>
                    <small
                        v-if="!loadingFirstLoadModules && firstLoadModuleOptions.length === 0"
                        class="text-orange-500 block mt-1"
                    >
                        Tidak ada modul aktif terdaftar.
                    </small>
                </div>
            </div>

            <template #footer>
                <Button label="Batal" severity="secondary" outlined size="small" @click="showGroupEdit = false" />
                <Button label="Simpan" size="small" :disabled="!editingGroup?.name?.trim()" @click="saveGroup" />
            </template>
        </AppModalDialog>

        <Dialog
            v-model:visible="showPasswordDialog"
            header="Update Password"
            modal
            :style="{ width: '420px',  fontSize: 'var(--fw-font-size-md)' }"
            :closable="true"
        >
            <div class="flex flex-column gap-3">
                <div>
                    <label class="block mb-1 font-medium">Scope</label>
                    <SelectButton
                        v-model="passwordForm.scope"
                        :options="[
                            { label: 'Username tertentu', value: 'username' },
                            { label: 'Per group', value: 'group' },
                        ]"
                        option-label="label"
                        option-value="value"
                        class="w-full"
                    />
                </div>
                <div v-if="passwordForm.scope === 'group'">
                    <label class="block mb-1 font-medium">Groups</label>
                    <MultiSelect
                        v-model="passwordForm.group_id"
                        :options="groups"
                        option-label="name"
                        option-value="group_id"
                        placeholder="Pilih groups"
                        class="w-full"
                        size="small"
                        display="chip"
                        show-clear
                        :max-selected-labels="3"
                    />
                </div>
                <div v-if="passwordForm.scope === 'username'">
                    <label class="block mb-1 font-medium">Username</label>
                    <InputText
                        v-model="passwordForm.username"
                        placeholder="Masukkan username"
                        class="w-full"
                    />
                </div>
                <div>
                    <label class="block mb-1 font-medium">Password Baru</label>
                    <Password
                        v-model="passwordForm.new_password"
                        :feedback="false"
                        toggle-mask
                        size="small"
                        class="w-full"
                        input-class="w-full"
                    />
                </div>
                <div>
                    <label class="block mb-1 font-medium">Konfirmasi Password</label>
                    <Password
                        v-model="passwordForm.confirm_password"
                        :feedback="false"
                        toggle-mask
                        size="small"
                        class="w-full"
                        input-class="w-full"
                    />
                </div>
                <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" @click="showPasswordDialog = false" />
                <Button
                    label="Update Password"
                    icon="pi pi-key"
                    :loading="passwordLoading"
                    :disabled="passwordLoading"
                    @click="submitPasswordUpdate"
                />
            </template>
        </Dialog>
    </div>
</template>

<style scoped>
.module-dev-user-groups {
    padding: 0;
    font-size: var(--fw-font-size-base);
}

.dug-fl-option {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-width: 0;
    padding: 0.125rem 0;
}

.dug-fl-option__icon {
    width: 1.5rem;
    height: 1.5rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 1rem;
}

.dug-fl-table-icon {
    width: 1.25rem;
    height: 1.25rem;
    font-size: 0.9rem;
}

.dug-fl-option__text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
}

.dug-fl-option__name {
    font-weight: 500;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.dug-fl-option__id {
    font-size: var(--fw-font-size-sm, 0.8125rem);
    color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
    line-height: 1.1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

:deep(.dug-fl-select .p-select-label) {
    display: flex;
    align-items: center;
    min-width: 0;
}
</style>

