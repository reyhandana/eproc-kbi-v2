<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { ref, computed, onMounted } from 'vue';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import InputNumber from 'primevue/inputnumber';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useAuthStore } from '@/stores/auth';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { formatUserFacingError } from '@/utils/userErrors';
import '../_shared/eprocMasterPage.css';
import './fw-demo.css';

// ── 2. CONSTANTS ────────────────────────────────────────
/** ID modul = folder = RBAC. */
const MODULE_ID = 'fw-demo';

// ── 3. COMPOSABLES ──────────────────────────────────────
// Dispatcher API + RBAC modul ini
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const auth = useAuthStore();
const { confirm: swalConfirm } = useSwal();
const toast = useToast();

// ── 4. STATE ────────────────────────────────────────────
/** Error muat halaman. */
const pageError = ref('');
/** Loading daftar. */
const loading = ref(false);
/** Baris persona. */
const rows = ref([]);
/** Total baris server. */
const total = ref(0);
/** Halaman saat ini. */
const page = ref(1);
/** Baris per halaman. */
const limit = ref(20);
/** Keyword pencarian (input). */
const keyword = ref('');
/** Keyword yang sudah diterapkan ke API. */
const appliedKeyword = ref('');

/** Dialog tambah. */
const showAdd = ref(false);
/** Loading simpan tambah. */
const saving = ref(false);
/** Error di dialog. */
const formError = ref('');
/** Opsi picklist user. */
const userOptions = ref([]);
/** Loading picklist. */
const pickLoading = ref(false);
/** Form tambah persona. */
const form = ref({
    user_id: null,
    label: '',
    sort_order: null,
});

/** Metadata modul dari pohon boot. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari fw_modules. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Pengaturan Demo');
/** Subjudul dari fw_modules. */
const pageSubtitle = computed(() => {
    const d = String(fwModule.value?.description ?? '').trim();
    return d || 'Daftar user yang dapat dipilih akun demo untuk impersonasi.';
});
/** Grup breadcrumb (segmen ke-2 menu). */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
    const match = pageTitle.value.match(/\(([^)]+)\)\s*$/);
    return match ? match[1] : pageTitle.value;
});

// ── 5. HELPERS ──────────────────────────────────────────
/** Cari entri modul di pohon/list boot. */
function findAuthModuleById(nodes, moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id || !Array.isArray(nodes)) return null;
    for (const n of nodes) {
        if (!n || typeof n !== 'object') continue;
        if (String(n.module_id ?? '') === id) return n;
        const found = findAuthModuleById(n.children, moduleId);
        if (found) return found;
    }
    return null;
}

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label tampilan opsi user. */
function userOptionLabel(u) {
    if (!u) return '';
    const nama = String(u.nama ?? '').trim();
    const un = String(u.username ?? '').trim();
    if (nama && un) return `${nama} (@${un})`;
    return nama || un || String(u.user_id ?? '');
}

// ── 6. HANDLERS ─────────────────────────────────────────
/** Muat daftar persona. */
async function loadList() {
    if (!can('persona_list') && !can('data_list')) {
        pageError.value = 'Anda tidak punya izin melihat daftar persona.';
        return;
    }
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'persona', 'list', {
            page: page.value,
            limit: limit.value,
            q: appliedKeyword.value,
        });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? res.result?.total ?? 0);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        rows.value = [];
        total.value = 0;
    } finally {
        loading.value = false;
    }
}

/** Terapkan keyword lalu muat ulang dari halaman 1. */
function applySearch() {
    appliedKeyword.value = String(keyword.value ?? '').trim();
    page.value = 1;
    void loadList();
}

/** Hapus kata kunci lalu muat ulang. */
function clearKeyword() {
    keyword.value = '';
    appliedKeyword.value = '';
    page.value = 1;
    void loadList();
}

/** Muat picklist user untuk dialog. */
async function loadUserPicklist(q = '') {
    if (!can('user_picklist')) return;
    pickLoading.value = true;
    try {
        const res = await module(MODULE_ID, 'user', 'picklist', { q, limit: 100 });
        userOptions.value = unwrapList(res.result);
    } catch {
        userOptions.value = [];
    } finally {
        pickLoading.value = false;
    }
}

/** Buka dialog tambah. */
function openAdd() {
    form.value = { user_id: null, label: '', sort_order: null };
    formError.value = '';
    showAdd.value = true;
    void loadUserPicklist('');
}

/** Simpan persona baru. */
async function saveAdd() {
    if (!can('persona_insert')) return;
    const uid = form.value.user_id != null ? String(form.value.user_id).trim() : '';
    if (!uid) {
        formError.value = 'Pilih user terlebih dahulu.';
        return;
    }
    saving.value = true;
    formError.value = '';
    try {
        await module(MODULE_ID, 'persona', 'insert', {
            user_id: uid,
            label: form.value.label,
            sort_order: form.value.sort_order,
        });
        toast.success('Persona ditambahkan');
        showAdd.value = false;
        await loadList();
    } catch (e) {
        formError.value = formatUserFacingError(e);
    } finally {
        saving.value = false;
    }
}

/** Toggle aktif/nonaktif. */
async function toggleActive(row) {
    if (!can('persona_update') || !row) return;
    const next = Number(row.active) === 1 ? 0 : 1;
    try {
        await module(MODULE_ID, 'persona', 'update', {
            persona_id: row.persona_id,
            active: next,
        });
        toast.success(next === 1 ? 'Persona diaktifkan' : 'Persona dinonaktifkan');
        await loadList();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Hapus persona. */
async function removePersona(row) {
    if (!can('persona_delete') || !row) return;
    const ok = await swalConfirm(
        'Hapus persona?',
        `${row.nama || row.username || row.user_id} akan dihapus dari daftar demo.`,
        'Hapus',
    );
    if (!ok) return;
    try {
        await module(MODULE_ID, 'persona', 'delete', { persona_id: row.persona_id });
        toast.success('Persona dihapus');
        await loadList();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Paginasi DataTable lazy. */
function onPage(event) {
    page.value = Math.floor(event.first / event.rows) + 1;
    limit.value = event.rows;
    void loadList();
}

// ── 7. LIFECYCLE ────────────────────────────────────────
onMounted(() => {
    void loadList();
});
</script>

<template>
    <div class="module-fw-demo">
        <div class="eproc-master-page">
            <div class="pl-page">
                <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
                    <i class="pi pi-home" aria-hidden="true" />
                    <template v-if="breadcrumbGroup">
                        <i class="pi pi-angle-right" aria-hidden="true" />
                        <span>{{ breadcrumbGroup }}</span>
                    </template>
                    <span class="pl-crumbs-sep">/</span>
                    <strong>{{ breadcrumbCurrent }}</strong>
                </nav>

                <header class="pl-head">
                    <div class="min-w-0">
                        <h1 class="pl-title">{{ pageTitle }}</h1>
                        <p v-if="pageSubtitle" class="pl-subtitle">{{ pageSubtitle }}</p>
                    </div>
                    <div class="flex flex-wrap align-items-center gap-2">
                        <Button
                            v-if="can('persona_insert')"
                            label="Tambah persona"
                            icon="pi pi-plus"
                            size="small"
                            class="pl-add"
                            @click="openAdd"
                        />
                    </div>
                </header>

                <AppPageAlert v-if="pageError">
                    {{ pageError }}
                    <Button
                        class="mt-2"
                        label="Coba lagi"
                        icon="pi pi-refresh"
                        size="small"
                        severity="secondary"
                        outlined
                        @click="loadList"
                    />
                </AppPageAlert>

                <Message severity="info" :closable="false" class="text-sm">
                    Akun login <strong>demo</strong> tidak punya menu. Persona di bawah muncul di menu
                    profil akun demo (pojok kanan atas) saat <code>FW_DEMO_MODE=true</code>.
                </Message>

                <section class="pl-filters">
                    <div class="pl-search">
                        <i class="pi pi-search" aria-hidden="true" />
                        <input
                            v-model="keyword"
                            type="text"
                            placeholder="Cari nama / username…"
                            aria-label="Cari nama atau username"
                            @keydown.enter="applySearch"
                        >
                        <button
                            v-if="keyword"
                            type="button"
                            class="pl-search-clear"
                            aria-label="Hapus kata kunci"
                            @click="clearKeyword"
                        >
                            <i class="pi pi-times" aria-hidden="true" />
                        </button>
                    </div>
                    <Button
                        icon="pi pi-search"
                        size="small"
                        severity="secondary"
                        outlined
                        aria-label="Cari"
                        @click="applySearch"
                    />
                    <Button
                        icon="pi pi-refresh"
                        size="small"
                        severity="secondary"
                        outlined
                        aria-label="Muat ulang"
                        :loading="loading"
                        @click="loadList"
                    />
                </section>

                <section class="pl-table-card">
                    <div class="pl-table-scroll">
                        <DataTable
                            :value="rows"
                            :loading="loading"
                            data-key="persona_id"
                            size="small"
                            lazy
                            paginator
                            :rows="limit"
                            :total-records="total"
                            :rows-per-page-options="[10, 20, 50]"
                            class="pl-table"
                            striped-rows
                            show-gridlines
                            @page="onPage"
                        >
                            <template #empty>
                                <div class="pl-empty">
                                    <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-users" /></span>
                                    <p>
                                        {{
                                            appliedKeyword
                                                ? 'Tidak ada persona yang cocok.'
                                                : 'Belum ada persona. Tambahkan user yang akan dipakai demo.'
                                        }}
                                    </p>
                                </div>
                            </template>
                            <Column header="User" style="min-width: 14rem">
                                <template #body="{ data }">
                                    <div class="fd-user-cell">
                                        <span class="fd-user-name">{{ data.nama || data.username }}</span>
                                        <span class="fd-user-sub">@{{ data.username }}</span>
                                    </div>
                                </template>
                            </Column>
                            <Column field="label" header="Label menu" style="min-width: 10rem">
                                <template #body="{ data }">
                                    {{ data.label || data.nama || '—' }}
                                </template>
                            </Column>
                            <Column field="sort_order" header="Urutan" style="width: 6rem" />
                            <Column header="Status" style="width: 7rem">
                                <template #body="{ data }">
                                    <Tag
                                        :value="Number(data.active) === 1 ? 'Aktif' : 'Nonaktif'"
                                        :severity="Number(data.active) === 1 ? 'success' : 'secondary'"
                                    />
                                </template>
                            </Column>
                            <Column header="Aksi" style="width: 9rem">
                                <template #body="{ data }">
                                    <div class="pl-actions">
                                        <button
                                            v-if="can('persona_update')"
                                            type="button"
                                            class="pl-icon-btn"
                                            :aria-label="Number(data.active) === 1 ? 'Nonaktifkan' : 'Aktifkan'"
                                            @click="toggleActive(data)"
                                        >
                                            <i
                                                :class="Number(data.active) === 1 ? 'pi pi-eye-slash' : 'pi pi-eye'"
                                                aria-hidden="true"
                                            />
                                        </button>
                                        <button
                                            v-if="can('persona_delete')"
                                            type="button"
                                            class="pl-icon-btn pl-icon-btn--danger"
                                            aria-label="Hapus"
                                            @click="removePersona(data)"
                                        >
                                            <i class="pi pi-trash" aria-hidden="true" />
                                        </button>
                                    </div>
                                </template>
                            </Column>
                        </DataTable>
                    </div>
                </section>
            </div>
        </div>

        <AppModalDialog
            v-model:visible="showAdd"
            variant="primary"
            icon="pi pi-user-plus"
            title="Tambah persona"
            subtitle="Pilih user yang boleh dipilih akun demo"
            size="md"
        >
            <Message v-if="formError" severity="error" :closable="false" class="mb-3">{{ formError }}</Message>
            <div class="flex flex-column gap-3">
                <div class="flex flex-column gap-1">
                    <label for="fd-user">User <span class="text-red-500">*</span></label>
                    <Select
                        id="fd-user"
                        v-model="form.user_id"
                        :options="userOptions"
                        option-label="nama"
                        option-value="user_id"
                        placeholder="Cari user…"
                        filter
                        :filter-fields="['nama', 'username', 'email']"
                        show-clear
                        size="small"
                        :loading="pickLoading"
                        class="w-full"
                    >
                        <template #option="{ option }">
                            <div class="flex flex-column">
                                <span>{{ userOptionLabel(option) }}</span>
                            </div>
                        </template>
                        <template #value="{ value, placeholder }">
                            <span v-if="value">
                                {{
                                    userOptionLabel(userOptions.find((u) => String(u.user_id) === String(value))) ||
                                    value
                                }}
                            </span>
                            <span v-else>{{ placeholder }}</span>
                        </template>
                    </Select>
                </div>
                <div class="flex flex-column gap-1">
                    <label for="fd-label">Label di menu (opsional)</label>
                    <InputText id="fd-label" v-model="form.label" size="small" class="w-full" />
                </div>
                <div class="flex flex-column gap-1">
                    <label for="fd-sort">Urutan</label>
                    <InputNumber id="fd-sort" v-model="form.sort_order" size="small" class="w-full" :min="0" />
                </div>
            </div>
            <template #footer>
                <Button label="Batal" severity="secondary" outlined size="small" @click="showAdd = false" />
                <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveAdd" />
            </template>
        </AppModalDialog>
    </div>
</template>
