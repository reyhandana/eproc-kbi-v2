<script setup>
// ── 1. IMPORT ───────────────────────────────────────────
import { ref, onMounted } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import DevModulesEdit from './dev-modulesEdit.vue';

// ── 2. COMPOSABLES ─────────────────────────────────────
const { module } = useApi();
const { can } = useRbac('dev-modules');
const swal = useSwal();
const toast = useToast();

// ── 3. STATE ───────────────────────────────────────────
const loading = ref(false);
const error = ref('');
const items = ref([]);
const total = ref(0);
const page = ref(1);
const limit = ref(10);
const keyword = ref('');
const showEdit = ref(false);
const editingRow = ref(null);

const rowsPerPageOptions = [10, 25, 50, 100];

// ── 4. METHODS ──────────────────────────────────────────
async function load() {
    loading.value = true;
    error.value = '';

    try {
        const res = await module('dev-modules', 'module', 'list', {
            keyword: keyword.value,
            page: page.value,
            limit: limit.value,
        });

        const data = res.result ?? {};
        items.value = Array.isArray(data) ? data : (data.result ?? data.data ?? []);
        total.value = res.total ?? data.total ?? items.value.length;
    } catch (e) {
        error.value = e.message ?? 'Gagal memuat data';
    } finally {
        loading.value = false;
    }
}

function onPage(event) {
    page.value = event.page + 1;
    limit.value = event.rows;
    load();
}

function search() {
    page.value = 1;
    load();
}

function openCreate() {
    editingRow.value = null;
    showEdit.value = true;
}

function openEdit(row) {
    editingRow.value = { ...row };
    showEdit.value = true;
}

async function removeRow(row) {
    if (!can('module_delete')) return;
    const ok = await swal.confirm('Nonaktifkan modul?', `Modul "${row.name}" akan dinonaktifkan.`);
    if (!ok) return;

    try {
        await module('dev-modules', 'module', 'delete', { module_id: row.module_id });
        await load();
        toast.success('Modul dinonaktifkan');
    } catch (e) {
        error.value = e.message ?? 'Gagal menonaktifkan modul';
    }
}

function onSaved() {
    showEdit.value = false;
    toast.success('Modul berhasil disimpan');
    load();
}

// ── 5. LIFECYCLE ───────────────────────────────────────
onMounted(() => load());
</script>

<template>
    <div class="module-dev-modules">
        <Panel>
            <template #header>
                <span class="font-semibold">Manajemen Modul</span>
            </template>

            <Message v-if="error" severity="error" :closable="false" class="mb-3">
                {{ error }}
            </Message>

             <AppTable
             :items="items"
                data-key="module_id"
                :loading="loading"
                scrollable
                scroll-height="flex"
                class="p-datatable-sm"
                striped-rows
                show-gridlines
                paginator
                :rows="limit"
                :rows-per-page-options="rowsPerPageOptions"
                :total-records="total"
                lazy
                :first="(page - 1) * limit"
                @page="onPage"
            >
                <template #header>
                    <div class="flex align-items-center justify-content-between gap-2 flex-wrap">
                        <IconField class="search-field" size="small">
                            <InputIcon class="pi pi-search" />
                            <InputText
                                v-model="keyword"
                                placeholder="Cari module_id / name / module..."
                                class="w-full"
                                @keyup.enter="search"
                            />
                        </IconField>
                        <InputGroup>
                            <InputGroupAddon>
                                <Button icon="pi pi-search" severity="secondary" />
                            </InputGroupAddon>
                            <InputText v-model="keyword" placeholder="Cari module_id / name / module..." />
                            <InputGroupAddon>
                                <Button icon="pi pi-times" severity="secondary" @click="keyword = ''" />
                            </InputGroupAddon>
                        </InputGroup>
                        <div class="flex gap-2">
                            <Button label="Refresh" icon="pi pi-refresh" severity="secondary" variant="outlined" @click="load" />
                            <Button
                                v-if="can('module_update')"
                                label="Tambah Modul"
                                icon="pi pi-plus"
                                @click="openCreate"
                            />
                        </div>
                    </div>
                </template>

                <Column field="module_id" header="module_id" sortable />
                <Column field="module" header="module" sortable />
                <Column field="name" header="Name" sortable />
                <Column field="menu" header="Menu">
                    <template #body="{ data }">
                        <span class="text-overflow-ellipsis" style="max-width: 180px; overflow: hidden; white-space: nowrap;">{{ data.menu }}</span>
                    </template>
                </Column>
                <Column field="icon" header="Icon" />
                <Column field="sort_order" header="Sort" />
                <Column field="active" header="Active">
                    <template #body="{ data }">
                        <Tag :severity="data.active ? 'success' : 'secondary'">
                            {{ data.active ? 'Aktif' : 'Nonaktif' }}
                        </Tag>
                    </template>
                </Column>
                <Column field="onmenu" header="On menu">
                    <template #body="{ data }">
                        {{ data.onmenu ? 'Ya' : 'Tidak' }}
                    </template>
                </Column>
                <Column field="onview" header="Onview" />
                <Column header="Aksi">
                    <template #body="{ data }">
                        <Button
                            v-if="can('module_update')"
                            icon="pi pi-pencil"
                            text
                            rounded
                            size="small"
                            aria-label="Edit"
                            @click="openEdit(data)"
                        />
                        <Button
                            v-if="can('module_delete') && data.active"
                            icon="pi pi-trash"
                            text
                            rounded
                            size="small"
                            severity="danger"
                            aria-label="Nonaktifkan"
                            @click="removeRow(data)"
                        />
                    </template>
                </Column>

                <template #empty>
                    <div class="p-4 text-center text-color-secondary">Tidak ada data.</div>
                </template>

                <template #footer>
                    <span class="text-color-secondary text-sm">Total: {{ total }} modul</span>
                </template>
            </AppTable>
        </Panel>

        <DevModulesEdit
            v-if="showEdit"
            :module="editingRow"
            :visible="showEdit"
            @saved="onSaved"
            @cancelled="showEdit = false"
        />
    </div>
</template>

<style scoped>
.module-dev-modules {
    padding: 0;
    font-size: var(--fw-font-size-md);
}

.search-field {
    min-width: 280px;
}
</style>
