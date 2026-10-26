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
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useAuthStore } from '@/stores/auth';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { formatUserFacingError } from '@/utils/userErrors';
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
const pageTitle = computed(() => fwModule.value?.name || 'Pengaturan Demo');
/** Subjudul dari fw_modules. */
const pageSubtitle = computed(
    () =>
        fwModule.value?.description ||
        'Daftar user yang dapat dipilih akun demo untuk impersonasi.',
);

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
        <div class="fd-page">
            <AppPageAlert v-if="pageError" :message="pageError" @retry="loadList" />

            <div class="fd-card">
                <div class="fd-toolbar">
                    <div>
                        <h1 class="fd-title">{{ pageTitle }}</h1>
                        <p class="fd-sub">{{ pageSubtitle }}</p>
                    </div>
                    <Button
                        v-if="can('persona_insert')"
                        label="Tambah persona"
                        icon="pi pi-plus"
                        size="small"
                        @click="openAdd"
                    />
                </div>
            </div>

            <Message severity="info" :closable="false" class="text-sm">
                Akun login <strong>demo</strong> tidak punya menu. Persona di bawah muncul di menu
                profil akun demo (pojok kanan atas) saat <code>FW_DEMO_MODE=true</code>.
            </Message>

            <div class="fd-card">
                <div class="fd-toolbar mb-3">
                    <div class="fd-toolbar-left">
                        <IconField>
                            <InputIcon class="pi pi-search" />
                            <InputText
                                v-model="keyword"
                                size="small"
                                placeholder="Cari nama / username…"
                                class="w-16rem"
                                @keydown.enter="applySearch"
                            />
                        </IconField>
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
                    </div>
                </div>

                <div class="fd-table-scroll">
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
                        @page="onPage"
                    >
                        <template #empty>
                            <div class="text-center text-sm py-4" style="color: var(--fd-muted)">
                                Belum ada persona. Tambahkan user yang akan dipakai demo.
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
                                <div class="flex gap-1">
                                    <Button
                                        v-if="can('persona_update')"
                                        :icon="Number(data.active) === 1 ? 'pi pi-eye-slash' : 'pi pi-eye'"
                                        size="small"
                                        text
                                        rounded
                                        :aria-label="Number(data.active) === 1 ? 'Nonaktifkan' : 'Aktifkan'"
                                        @click="toggleActive(data)"
                                    />
                                    <Button
                                        v-if="can('persona_delete')"
                                        icon="pi pi-trash"
                                        size="small"
                                        text
                                        rounded
                                        severity="danger"
                                        aria-label="Hapus"
                                        @click="removePersona(data)"
                                    />
                                </div>
                            </template>
                        </Column>
                    </DataTable>
                </div>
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
