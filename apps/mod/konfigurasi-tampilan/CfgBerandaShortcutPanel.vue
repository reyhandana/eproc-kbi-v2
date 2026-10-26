<script setup>
import { computed, onMounted, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { formatUserFacingError } from '@/utils/userErrors';
import AppIconPicker from '@/components/ui/AppIconPicker.vue';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';

const props = defineProps({
    /** Izin kelola shortcut (shortcut_insert/update/delete). */
    canManage: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['changed']);

const MODULE_ID = 'konfigurasi-tampilan';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const swal = useSwal();

/** Payload `result` API: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Status muat daftar. */
const loading = ref(false);
/** Error halaman panel. */
const error = ref('');
/** Baris shortcut. */
const rows = ref([]);
/** Picklist modul aktif. */
const modulePicklist = ref([]);

/** Dialog form tampil. */
const dialogVisible = ref(false);
/** Mode dialog: create | edit. */
const dialogMode = ref('create');
/** Status simpan form. */
const dialogSaving = ref(false);

/** Opsi jenis shortcut. */
const jenisOptions = [
    { label: 'Buka modul', value: 'module' },
    { label: 'Buka tautan', value: 'link' },
];

/** State form shortcut. */
const form = ref({
    shortcut_id: null,
    shortcut_jenis: 'module',
    shortcut_name: '',
    shortcut_icon: 'pi pi-box',
    shortcut_color: '#2563eb',
    shortcut_data: '',
    module_id: null,
    sort_order: 0,
    active: true,
});

/** Boleh tambah shortcut. */
const canInsert = computed(() => props.canManage && can('shortcut_insert'));
/** Boleh ubah shortcut. */
const canUpdate = computed(() => props.canManage && can('shortcut_update'));
/** Boleh hapus shortcut. */
const canDelete = computed(() => props.canManage && can('shortcut_delete'));

/** Form menampilkan field URL (jenis link). */
const isLinkJenis = computed(() => form.value.shortcut_jenis === 'link');

/** Muat picklist modul untuk Select. */
async function loadModulePicklist() {
    try {
        const res = await module(MODULE_ID, 'picklist', 'modules', {});
        modulePicklist.value = unwrapList(res.result);
    } catch {
        modulePicklist.value = [];
    }
}

/** Muat semua shortcut (admin). */
async function loadList() {
    if (!can('shortcut_list')) {
        rows.value = [];
        return;
    }
    loading.value = true;
    error.value = '';
    try {
        const res = await module(MODULE_ID, 'shortcut', 'list', {});
        rows.value = unwrapList(res.result);
        emit('changed', rows.value);
    } catch (e) {
        error.value = formatUserFacingError(e);
        rows.value = [];
    } finally {
        loading.value = false;
    }
}

/** Reset form ke nilai awal. */
function resetForm() {
    form.value = {
        shortcut_id: null,
        shortcut_jenis: 'module',
        shortcut_name: '',
        shortcut_icon: 'pi pi-box',
        shortcut_color: '#2563eb',
        shortcut_data: '',
        module_id: null,
        sort_order: rows.value.length * 10,
        active: true,
    };
}

/** Buka dialog tambah. */
function openCreate() {
    dialogMode.value = 'create';
    resetForm();
    dialogVisible.value = true;
}

/** Buka dialog edit dari baris. */
function openEdit(row) {
    dialogMode.value = 'edit';
    form.value = {
        shortcut_id: row.shortcut_id,
        shortcut_jenis: row.shortcut_jenis ?? 'module',
        shortcut_name: row.shortcut_name ?? '',
        shortcut_icon: row.shortcut_icon ?? 'pi pi-box',
        shortcut_color: row.shortcut_color ?? '#2563eb',
        shortcut_data: row.shortcut_data ?? '',
        module_id: row.module_id ?? null,
        sort_order: Number(row.sort_order ?? 0),
        active: Number(row.active) !== 0,
    };
    dialogVisible.value = true;
}

/** Simpan form (insert/update). */
async function saveForm() {
    dialogSaving.value = true;
    try {
        const payload = {
            shortcut_id: form.value.shortcut_id,
            shortcut_jenis: form.value.shortcut_jenis,
            shortcut_name: form.value.shortcut_name,
            shortcut_icon: form.value.shortcut_icon,
            shortcut_color: form.value.shortcut_color,
            shortcut_data: form.value.shortcut_data,
            module_id: form.value.module_id,
            sort_order: form.value.sort_order,
            active: form.value.active ? 1 : 0,
        };
        const action = dialogMode.value === 'edit' ? 'update' : 'insert';
        const res = await module(MODULE_ID, 'shortcut', action, payload);
        toast.success(res.message || 'Shortcut disimpan');
        dialogVisible.value = false;
        await loadList();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        dialogSaving.value = false;
    }
}

/** Hapus shortcut setelah konfirmasi. */
async function removeRow(row) {
    const ok = await swal.confirmDelete(`Hapus shortcut "${row.shortcut_name}"?`);
    if (!ok) {
        return;
    }
    try {
        const res = await module(MODULE_ID, 'shortcut', 'delete', { shortcut_id: row.shortcut_id });
        toast.success(res.message || 'Shortcut dihapus');
        await loadList();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Label jenis untuk kolom tabel. */
function jenisLabel(jenis) {
    return jenis === 'link' ? 'Tautan' : 'Modul';
}

onMounted(() => {
    void loadModulePicklist();
    void loadList();
});
</script>

<template>
    <div class="cfg-beranda-shortcut min-w-0 w-full">
        <AppPageAlert v-if="error" severity="error" class="mb-3" :message="error" />

        <div class="flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <p class="m-0 text-xs text-color-secondary">
                Atur pintasan di beranda. Shortcut modul hanya tampil bagi pengguna yang punya akses modul tersebut.
            </p>
            <Button
                v-if="canInsert"
                label="Tambah shortcut"
                icon="pi pi-plus"
                size="small"
                @click="openCreate"
            />
        </div>

        <DataTable
            :value="rows"
            :loading="loading"
            data-key="shortcut_id"
            size="small"
            striped-rows
        >
            <template #empty>
                <span class="text-sm text-color-secondary">Belum ada shortcut.</span>
            </template>
            <Column header="No." style="width: 3.5rem">
                <template #body="{ index }">{{ index + 1 }}</template>
            </Column>
            <Column header="" style="width: 3rem">
                <template #body="{ data }">
                    <span
                        class="inline-flex align-items-center justify-content-center w-2rem h-2rem border-round bg-primary-50 text-primary"
                    >
                        <AppMenuIcon :icon="data.shortcut_icon || 'pi pi-box'" />
                    </span>
                </template>
            </Column>
            <Column field="shortcut_name" header="Nama" />
            <Column header="Jenis" style="width: 6rem">
                <template #body="{ data }">
                    <Tag :value="jenisLabel(data.shortcut_jenis)" severity="secondary" class="text-xs" />
                </template>
            </Column>
            <Column header="Tujuan">
                <template #body="{ data }">
                    <span v-if="data.shortcut_jenis === 'module'" class="text-sm">{{ data.module_id || '—' }}</span>
                    <span v-else class="text-sm text-color-secondary">{{ data.shortcut_data || '—' }}</span>
                </template>
            </Column>
            <Column field="sort_order" header="Urut" style="width: 4rem" />
            <Column header="Aktif" style="width: 4.5rem">
                <template #body="{ data }">
                    <Tag
                        :value="Number(data.active) !== 0 ? 'Ya' : 'Tidak'"
                        :severity="Number(data.active) !== 0 ? 'success' : 'secondary'"
                        class="text-xs"
                    />
                </template>
            </Column>
            <Column v-if="canUpdate || canDelete" header="Aksi" style="width: 6rem">
                <template #body="{ data }">
                    <div class="flex align-items-center gap-1">
                        <Button
                            v-if="canUpdate"
                            icon="pi pi-pencil"
                            text
                            rounded
                            size="small"
                            severity="secondary"
                            aria-label="Ubah shortcut"
                            @click="openEdit(data)"
                        />
                        <Button
                            v-if="canDelete"
                            icon="pi pi-trash"
                            text
                            rounded
                            size="small"
                            severity="danger"
                            aria-label="Hapus shortcut"
                            @click="removeRow(data)"
                        />
                    </div>
                </template>
            </Column>
        </DataTable>

        <AppModalDialog
            v-model:visible="dialogVisible"
            :title="dialogMode === 'edit' ? 'Ubah shortcut' : 'Tambah shortcut'"
            subtitle="Pintasan beranda"
            variant="primary"
            icon="pi pi-th-large"
            size="form"
        >
            <div class="konfigurasi-tampilan-form flex flex-col gap-3 w-full min-w-0">
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div class="flex flex-col gap-2">
                        <label for="sc-jenis" class="font-medium text-sm m-0">Jenis <span class="text-red-500">*</span></label>
                        <Select
                            id="sc-jenis"
                            v-model="form.shortcut_jenis"
                            :options="jenisOptions"
                            option-label="label"
                            option-value="value"
                            size="small"
                            fluid
                            append-to="body"
                        />
                    </div>
                    <div class="flex flex-col gap-2">
                        <label for="sc-urut" class="font-medium text-sm m-0">Urutan</label>
                        <InputNumber id="sc-urut" v-model="form.sort_order" size="small" fluid :min="0" />
                    </div>
                </div>
                <div class="flex flex-col gap-2">
                    <label for="sc-nama" class="font-medium text-sm m-0">Nama <span class="text-red-500">*</span></label>
                    <InputText id="sc-nama" v-model="form.shortcut_name" size="small" fluid />
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <AppIconPicker v-model="form.shortcut_icon" label="Ikon" />
                    <div class="flex flex-col gap-2">
                        <label for="sc-warna" class="font-medium text-sm m-0">Warna aksen</label>
                        <InputText id="sc-warna" v-model="form.shortcut_color" size="small" fluid placeholder="#2563eb" />
                    </div>
                </div>
                <div v-if="!isLinkJenis" class="flex flex-col gap-2">
                    <label for="sc-modul" class="font-medium text-sm m-0">Modul <span class="text-red-500">*</span></label>
                    <Select
                        id="sc-modul"
                        v-model="form.module_id"
                        :options="modulePicklist"
                        option-label="label"
                        option-value="module_id"
                        filter
                        size="small"
                        fluid
                        append-to="body"
                        placeholder="Pilih modul"
                    />
                </div>
                <div v-else class="flex flex-col gap-2">
                    <label for="sc-url" class="font-medium text-sm m-0">URL tautan <span class="text-red-500">*</span></label>
                    <InputText id="sc-url" v-model="form.shortcut_data" size="small" fluid placeholder="https://…" />
                </div>
                <div class="flex align-items-center gap-2">
                    <ToggleSwitch v-model="form.active" input-id="sc-aktif" />
                    <label for="sc-aktif" class="font-medium text-sm m-0">Aktif</label>
                </div>
            </div>
            <template #footer>
                <Button
                    label="Batal"
                    severity="secondary"
                    outlined
                    size="small"
                    :disabled="dialogSaving"
                    @click="dialogVisible = false"
                />
                <Button label="Simpan" icon="pi pi-check" size="small" :loading="dialogSaving" @click="saveForm" />
            </template>
        </AppModalDialog>
    </div>
</template>
