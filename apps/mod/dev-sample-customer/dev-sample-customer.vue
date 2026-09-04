<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';

const props = defineProps({
    payload: { type: Object, default: null },
});

const { module } = useApi();
const { can } = useRbac('dev-sample-customer');
const toast = useToast();

const MODULE_ID = 'dev-sample-customer';

/** Handler PHP { result: x } dibungkus lagi oleh ApiResponse → result API = { result: x } */
function unwrapNestedResult(res) {
    const top = res?.result;
    if (top !== null && typeof top === 'object' && !Array.isArray(top) && Object.prototype.hasOwnProperty.call(top, 'result')) {
        return top.result;
    }
    return top;
}

const statusOptions = [
    { label: 'ACTIVE', value: 'ACTIVE' },
    { label: 'INACTIVE', value: 'INACTIVE' },
    { label: 'PROSPECT', value: 'PROSPECT' },
    { label: 'BLOCKED', value: 'BLOCKED' },
];

const ratingOptions = [
    { label: '(tanpa rating)', value: null },
    { label: '1', value: 1 },
    { label: '2', value: 2 },
    { label: '3', value: 3 },
    { label: '4', value: 4 },
    { label: '5', value: 5 },
];

const loading = ref(false);
const saving = ref(false);
const customerPicklist = ref([]);
const customerPicklistLoading = ref(false);
let picklistTimer = null;

const form = reactive({
    id: null,
    code: '',
    name: '',
    company: '',
    country: '',
    city: '',
    representative: '',
    email: '',
    phone: '',
    status: 'ACTIVE',
    verified: false,
    date_added: null,
    last_order_date: null,
    total_spent: 0,
    avatar_url: '',
    notes: '',
    rating: null,
    created_at: '',
    updated_at: '',
});

const selectedCustomer = ref(null);
const isEdit = computed(() => form.id != null && form.id > 0);

function parseIncomingDate(val) {
    if (val == null || val === '') {
        return null;
    }
    if (val instanceof Date) {
        return val;
    }
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
}

function formatApiDate(d) {
    if (d == null || d === '') {
        return null;
    }
    const x = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(x.getTime())) {
        return null;
    }
    return x.toISOString().slice(0, 10);
}

function resetFormNew() {
    form.id = null;
    form.code = '';
    form.name = '';
    form.company = '';
    form.country = '';
    form.city = '';
    form.representative = '';
    form.email = '';
    form.phone = '';
    form.status = 'ACTIVE';
    form.verified = false;
    form.date_added = new Date();
    form.last_order_date = null;
    form.total_spent = 0;
    form.avatar_url = '';
    form.notes = '';
    form.rating = null;
    form.created_at = '';
    form.updated_at = '';
    selectedCustomer.value = null;
}

function applyCustomerResult(row) {
    form.id = row.id;
    form.code = row.code ?? '';
    form.name = row.name ?? '';
    form.company = row.company ?? '';
    form.country = row.country ?? '';
    form.city = row.city ?? '';
    form.representative = row.representative ?? '';
    form.email = row.email ?? '';
    form.phone = row.phone ?? '';
    form.status = row.status ?? 'ACTIVE';
    form.verified = !!row.verified;
    form.date_added = parseIncomingDate(row.date_added);
    form.last_order_date = parseIncomingDate(row.last_order_date);
    form.total_spent = row.total_spent != null ? Number(row.total_spent) : 0;
    form.avatar_url = row.avatar_url ?? '';
    form.notes = row.notes ?? '';
    form.rating = row.rating != null ? Number(row.rating) : null;
    form.created_at = row.created_at ?? '';
    form.updated_at = row.updated_at ?? '';
}

async function loadCustomer(id) {
    if (!can('customer_get')) {
        return;
    }
    const cid = Number(id);
    if (!cid || cid <= 0) {
        return;
    }
    loading.value = true;
    try {
        const res = await module(MODULE_ID, 'customer', 'get', { id: cid });
        const row = unwrapNestedResult(res);
        if (row && typeof row === 'object' && !Array.isArray(row)) {
            applyCustomerResult(row);
            selectedCustomer.value = {
                id: row.id,
                code: row.code,
                name: row.name,
                company: row.company,
                label: row.company ? `${row.code} — ${row.name} (${row.company})` : `${row.code} — ${row.name}`,
            };
        }
    } catch (e) {
        toast.error(e?.message || 'Gagal memuat pelanggan');
    } finally {
        loading.value = false;
    }
}

async function onPicklistFilter(ev) {
    if (!can('customer_list')) {
        return;
    }
    const q = (ev?.value ?? '').trim();
    customerPicklistLoading.value = true;
    try {
        const res = await module(MODULE_ID, 'customer', 'list', { keyword: q, limit: 200 });
        const list = unwrapNestedResult(res);
        customerPicklist.value = Array.isArray(list) ? list : [];
    } catch {
        customerPicklist.value = [];
    } finally {
        customerPicklistLoading.value = false;
    }
}

function schedulePicklistFilter(ev) {
    clearTimeout(picklistTimer);
    picklistTimer = setTimeout(() => onPicklistFilter(ev), 300);
}

async function save() {
    if (!form.name?.trim()) {
        toast.warning('Nama pelanggan wajib diisi');
        return;
    }
    const base = {
        name: form.name.trim(),
        company: form.company?.trim() ?? '',
        country: form.country?.trim() ?? '',
        city: form.city?.trim() ?? '',
        representative: form.representative?.trim() ?? '',
        email: form.email?.trim() ?? '',
        phone: form.phone?.trim() ?? '',
        status: form.status,
        verified: form.verified,
        date_added: formatApiDate(form.date_added),
        last_order_date: formatApiDate(form.last_order_date),
        total_spent: form.total_spent ?? 0,
        avatar_url: form.avatar_url?.trim() ?? '',
        notes: form.notes?.trim() ?? '',
        rating: form.rating,
    };
    saving.value = true;
    try {
        if (isEdit.value) {
            if (!can('customer_update')) {
                toast.warning('Tidak ada izin simpan');
                return;
            }
            await module(MODULE_ID, 'customer', 'update', { id: form.id, ...base });
            toast.success('Pelanggan diperbarui');
        } else {
            if (!can('customer_insert')) {
                toast.warning('Tidak ada izin tambah');
                return;
            }
            const res = await module(MODULE_ID, 'customer', 'insert', {
                code: form.code?.trim() ?? '',
                ...base,
            });
            const created = unwrapNestedResult(res);
            const newId = created?.id;
            if (newId) {
                await loadCustomer(newId);
            }
            toast.success('Pelanggan ditambahkan');
        }
    } catch (e) {
        toast.error(e?.message || 'Gagal menyimpan');
    } finally {
        saving.value = false;
    }
}

// Hanya pantau id — jangan pantau seluruh objek: loadCustomer() mengganti selectedCustomer
// dengan objek baru sehingga watcher objek penuh memicu lagi tanpa henti.
watch(
    () => selectedCustomer.value?.id,
    (id) => {
        if (id != null && id !== '') {
            loadCustomer(id);
        }
    },
);

watch(
    /** props.payload adalah parameter yang di parsing dari modul pemanggil (misal dari button di dev-sample-main)*/
    () => props.payload,
    (p) => {
        //console.log('props.payload', p);
        const cid = p?.cid ?? p?.id;
        if (cid) {
            loadCustomer(cid);
        }
    },
    { immediate: true },
);

onMounted(() => {
    if (!isEdit.value && !props.payload?.customerId && !props.payload?.id) {
        resetFormNew();
    }
    if (can('customer_list')) {
        onPicklistFilter({ value: '' });
    }
});
</script>

<template>
    <div class="module-dev-sample-customer">
        <Card>
            <template #title>
                <span class="flex align-items-center gap-2">
                    <i class="pi pi-user" aria-hidden="true"></i>
                    Form Customer (semua kolom tabel)
                </span>
            </template>
            <template #subtitle>
                <span class="text-color-secondary text-sm">Contoh isian data pelanggan — menu Sample</span>
            </template>
            <template #content>
                <div class="flex flex-column gap-3">
                    <div class="flex flex-wrap align-items-end gap-2">
                        <div class="flex flex-column gap-1" style="min-width: 16rem; flex: 1">
                            <label class="block mb-1 font-medium" for="fw-sc-pick">Muat pelanggan</label>
                            <Select
                                input-id="fw-sc-pick"
                                v-model="selectedCustomer"
                                :options="customerPicklist"
                                option-label="label"
                                filter
                                :loading="customerPicklistLoading"
                                filter-placeholder="Cari kode / nama…"
                                placeholder="Pilih atau cari pelanggan…"
                                class="w-full"
                                size="small"
                                show-clear
                                :virtual-scroller-options="{ itemSize: 36 }"
                                @filter="schedulePicklistFilter"
                            />
                        </div>
                        <Button
                            label="Baru"
                            icon="pi pi-plus"
                            severity="secondary"
                            variant="outlined"
                            size="small"
                            :disabled="loading"
                            @click="resetFormNew"
                        />
                    </div>

                    <Message v-if="loading" severity="info" :closable="false"> Memuat data… </Message>

                    <div class="grid">
                        <div v-if="isEdit" class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-id">ID</label>
                            <InputText id="fw-sc-id" :model-value="String(form.id)" class="w-full" size="small" disabled />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-code">Kode</label>
                            <InputText
                                id="fw-sc-code"
                                v-model="form.code"
                                class="w-full"
                                size="small"
                                :disabled="isEdit"
                                :placeholder="isEdit ? '' : 'Opsional — otomatis jika kosong'"
                            />
                        </div>
                        <div class="col-12 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-name">Nama <span class="text-red-500">*</span></label>
                            <InputText id="fw-sc-name" v-model="form.name" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-co">Perusahaan</label>
                            <InputText id="fw-sc-co" v-model="form.company" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-rep">Perwakilan</label>
                            <InputText id="fw-sc-rep" v-model="form.representative" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-city">Kota</label>
                            <InputText id="fw-sc-city" v-model="form.city" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-ctry">Negara</label>
                            <InputText id="fw-sc-ctry" v-model="form.country" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-email">Email</label>
                            <InputText id="fw-sc-email" v-model="form.email" class="w-full" size="small" type="email" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-phone">Telepon</label>
                            <InputText id="fw-sc-phone" v-model="form.phone" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-st">Status</label>
                            <Select
                                input-id="fw-sc-st"
                                v-model="form.status"
                                :options="statusOptions"
                                option-label="label"
                                option-value="value"
                                class="w-full"
                                size="small"
                                placeholder="Status"
                            />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-rat">Rating</label>
                            <Select
                                input-id="fw-sc-rat"
                                v-model="form.rating"
                                :options="ratingOptions"
                                option-label="label"
                                option-value="value"
                                class="w-full"
                                size="small"
                                placeholder="Rating"
                            />
                        </div>
                        <div class="col-12 md:col-6 flex align-items-center gap-2 pt-2">
                            <ToggleSwitch v-model="form.verified" input-id="fw-sc-ver" />
                            <label for="fw-sc-ver" class="font-medium cursor-pointer">Terverifikasi</label>
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-da">Tanggal bergabung</label>
                            <DatePicker id="fw-sc-da" v-model="form.date_added" date-format="dd/mm/yy" class="w-full" size="small" />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-lod">Terakhir order</label>
                            <DatePicker id="fw-sc-lod" v-model="form.last_order_date" date-format="dd/mm/yy" class="w-full" size="small" show-clear />
                        </div>
                        <div class="col-12 md:col-6 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-ts">Total belanja</label>
                            <InputNumber
                                id="fw-sc-ts"
                                v-model="form.total_spent"
                                input-id="fw-sc-ts-in"
                                class="w-full"
                                :min="0"
                                :max-fraction-digits="2"
                                locale="id-ID"
                                size="small"
                            />
                        </div>
                        <div class="col-12 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-av">URL avatar</label>
                            <InputText id="fw-sc-av" v-model="form.avatar_url" class="w-full" size="small" />
                        </div>
                        <div class="col-12 flex flex-column gap-1">
                            <label class="block mb-1 font-medium" for="fw-sc-notes">Catatan</label>
                            <Textarea id="fw-sc-notes" v-model="form.notes" class="w-full" rows="3" auto-resize />
                        </div>
                        <template v-if="isEdit">
                            <div class="col-12 md:col-6 flex flex-column gap-1">
                                <label class="block mb-1 font-medium" for="fw-sc-ca">created_at</label>
                                <InputText id="fw-sc-ca" :model-value="form.created_at" class="w-full" size="small" disabled />
                            </div>
                            <div class="col-12 md:col-6 flex flex-column gap-1">
                                <label class="block mb-1 font-medium" for="fw-sc-ua">updated_at</label>
                                <InputText id="fw-sc-ua" :model-value="form.updated_at" class="w-full" size="small" disabled />
                            </div>
                        </template>
                    </div>
                </div>
            </template>
            <template #footer>
                <div class="flex justify-content-end gap-2">
                    <Button label="Reset baru" severity="secondary" variant="text" size="small" @click="resetFormNew" />
                    <Button
                        :label="isEdit ? 'Simpan perubahan' : 'Simpan'"
                        icon="pi pi-check"
                        size="small"
                        :loading="saving"
                        :disabled="loading || saving || (!isEdit && !can('customer_insert')) || (isEdit && !can('customer_update'))"
                        @click="save"
                    />
                </div>
            </template>
        </Card>
    </div>
</template>

<style scoped>
.module-dev-sample-customer {
    font-size: var(--fw-font-size-md);
    padding: 0.5rem;
    min-height: 0;
}
</style>
