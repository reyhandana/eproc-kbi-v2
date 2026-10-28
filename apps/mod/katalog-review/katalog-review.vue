<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppModalDialog from '@/components/ui/AppModalDialog.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './katalog-review.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'katalog-review';

/** Payload array dari respons list. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Dispatcher + toast. */
const { module } = useApi();
/** Konteks jabatan aktif. */
const {
    jabatanOptions,
    activeUserJabatanId,
    workContextError,
    needsJabatanPicker,
    withWorkContext,
    loadJabatanOptions,
    setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
/** Opsi Select jabatan. */
const jabatanSelect = computed(() =>
    jabatanOptions.value.map((j) => ({
        label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
        value: String(j.user_jabatan_id),
    })),
);
/** Filter jabatan + reload. */
const jabatanFilter = computed({
    get: () => activeUserJabatanId.value,
    set: (v) => {
        setActiveUserJabatanId(v);
        void loadList();
    },
});
/** API modul dengan user_jabatan_id. */
function api(option, action, data = {}) {
    return module(MODULE_ID, option, action, withWorkContext(data));
}
const toast = useToast();
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();

/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id || !Array.isArray(nodes)) return null;
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (String(node.module_id ?? '') === id) return node;
        const found = findAuthModuleById(node.children, moduleId);
        if (found) return found;
    }
    return null;
}

/** Baris metadata modul ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul dari fw_modules.name. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Review Katalog');
/** Subjudul dari fw_modules.description. */
const moduleSubtitle = computed(
    () => String(fwModule.value?.description ?? '').trim() || 'Antrian peninjauan item katalog sebelum dipublikasikan.',
);
/** Grup menu breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat tabel. */
const loading = ref(false);
/** Baris antrian review. */
const rows = ref([]);
/** Total baris. */
const total = ref(0);
/** Halaman aktif. */
const page = ref(1);
/** Ukuran halaman. */
const limit = ref(25);
/** Kata kunci input. */
const keyword = ref('');
/** Kata kunci diterapkan. */
const appliedKeyword = ref('');
/** Dialog catatan terbuka. */
const rejectDialogVisible = ref(false);
/** Jenis keputusan: reject | return. */
const rejectMode = ref('reject');
/** Baris yang sedang diputuskan. */
const rejectRow = ref(null);
/** Catatan wajib tolak/kembalikan. */
const rejectCatatan = ref('');
/** Galat dialog keputusan. */
const rejectError = ref('');
/** Sedang mengirim keputusan. */
const deciding = ref(false);

/** Muat antrian menunggu review. */
async function loadList() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await api('item', 'list', {
            page: page.value,
            limit: limit.value,
            keyword: appliedKeyword.value,
            status: 'pending_review',
        });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? 0);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        rows.value = [];
        total.value = 0;
    } finally {
        loading.value = false;
    }
}

/** Terapkan pencarian. */
function applySearch() {
    appliedKeyword.value = String(keyword.value ?? '').trim();
    page.value = 1;
    void loadList();
}

/** Offset baris pertama untuk paginator (0-based). */
const first = computed(() => (page.value - 1) * limit.value);

/** Ganti halaman. */
function onPage(event) {
    page.value = (event.page ?? 0) + 1;
    if (event.rows) limit.value = event.rows;
    void loadList();
}

/** Setujui item tanpa dialog. */
async function handleApprove(row) {
    const id = String(row?.katalog_item_id ?? '').trim();
    if (!id) return;
    deciding.value = true;
    try {
        const res = await api('item', 'approve', { katalog_item_id: id });
        toast.success(res.message || 'Item disetujui.');
        await loadList();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        deciding.value = false;
    }
}

/** Buka dialog tolak atau kembalikan. */
function openRejectDialog(row, mode) {
    rejectRow.value = row;
    rejectMode.value = mode;
    rejectCatatan.value = '';
    rejectError.value = '';
    rejectDialogVisible.value = true;
}

/** Kirim tolak/kembalikan dengan catatan. */
async function submitReject() {
    rejectError.value = '';
    const catatan = String(rejectCatatan.value ?? '').trim();
    if (!catatan) {
        rejectError.value = 'Alasan penolakan atau pengembalian wajib diisi.';
        return;
    }
    const id = String(rejectRow.value?.katalog_item_id ?? '').trim();
    if (!id) return;
    deciding.value = true;
    try {
        const action = rejectMode.value === 'return' ? 'return' : 'reject';
        const res = await api('item', action, {
            katalog_item_id: id,
            catatan,
        });
        toast.success(res.message || 'Keputusan review tersimpan.');
        rejectDialogVisible.value = false;
        await loadList();
    } catch (e) {
        rejectError.value = formatUserFacingError(e);
    } finally {
        deciding.value = false;
    }
}

/** Judul dialog keputusan. */
const rejectDialogTitle = computed(() =>
    rejectMode.value === 'return' ? 'Kembalikan ke draf' : 'Tolak item katalog',
);

onMounted(async () => {
    const ok = await loadJabatanOptions();
    if (!ok) {
        pageError.value = workContextError.value || 'Konteks jabatan tidak tersedia.';
        return;
    }
    void loadList();
});
</script>

<template>
    <div class="module-katalog-review">
        <div class="kr-page">
            <nav v-if="breadcrumbGroup" class="kr-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home kr-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="kr-crumb-sep">›</span>
                <span class="kr-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header class="kr-header">
                <div>
                    <h1 class="kr-title">{{ moduleTitle }}</h1>
                </div>
            </header>

            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

                <div v-if="needsJabatanPicker" class="km-jabatan" style="margin-bottom: .75rem; max-width: 22rem;">
                    <label for="wc-jabatan" style="display:block;font-size:.75rem;margin-bottom:.25rem;opacity:.8;">Jabatan aktif</label>
                    <Select
                        id="wc-jabatan"
                        v-model="jabatanFilter"
                        :options="jabatanSelect"
                        option-label="label"
                        option-value="value"
                        placeholder="Pilih jabatan…"
                        size="small"
                        class="w-full"
                    />
                </div>

            <section class="kr-card kr-filter">
                <IconField class="kr-search">
                    <InputIcon class="pi pi-search" />
                    <InputText
                        v-model="keyword"
                        size="small"
                        class="w-full"
                        placeholder="Cari vendor, kode, nama…"
                        @keyup.enter="applySearch"
                    />
                </IconField>
                <Button label="Cari" icon="pi pi-search" size="small" @click="applySearch" />
                <Button
                    icon="pi pi-refresh"
                    severity="secondary"
                    outlined
                    size="small"
                    aria-label="Muat ulang"
                    @click="loadList"
                />
            </section>

            <section class="kr-card kr-table-card">
                <div class="kr-table-scroll">
                    <DataTable
                        :value="rows"
                        data-key="katalog_item_id"
                        :loading="loading"
                        size="small"
                    >
                        <Column field="vendor_nama" header="Penyedia" />
                        <Column field="katalog_item_kode" header="Kode" />
                        <Column field="katalog_item_nama" header="Nama" />
                        <Column field="katalog_item_harga" header="Harga">
                            <template #body="{ data }">
                                {{ formatRupiah(data.katalog_item_harga) }}
                            </template>
                        </Column>
                        <Column header="Aksi" style="width: 11rem">
                            <template #body="{ data }">
                                <div class="kr-actions">
                                    <Button
                                        label="Setujui"
                                        icon="pi pi-check"
                                        size="small"
                                        severity="success"
                                        :disabled="deciding"
                                        @click="handleApprove(data)"
                                    />
                                    <Button
                                        label="Tolak"
                                        icon="pi pi-times"
                                        size="small"
                                        severity="danger"
                                        outlined
                                        :disabled="deciding"
                                        @click="openRejectDialog(data, 'reject')"
                                    />
                                    <Button
                                        label="Kembalikan"
                                        icon="pi pi-replay"
                                        size="small"
                                        severity="secondary"
                                        outlined
                                        :disabled="deciding"
                                        @click="openRejectDialog(data, 'return')"
                                    />
                                </div>
                            </template>
                        </Column>
                        <template #empty>
                            <p class="kr-empty">Tidak ada item menunggu review.</p>
                        </template>
                    </DataTable>
                </div>
                <footer class="kr-pager">
                    <AppPaginatorBar
                        :first="first"
                        :rows="limit"
                        :total-records="total"
                        record-label="item"
                        @page="onPage"
                    />
                </footer>
            </section>
        </div>

        <AppModalDialog
            v-model:visible="rejectDialogVisible"
            variant="danger"
            icon="pi pi-comment"
            :title="rejectDialogTitle"
            subtitle="Catatan wajib untuk penyedia"
            size="md"
        >
            <Message v-if="rejectError" severity="error" :closable="false">{{ rejectError }}</Message>
            <label class="kr-dialog-label" for="kr-catatan">Catatan <span class="kr-req">*</span></label>
            <Textarea
                id="kr-catatan"
                v-model="rejectCatatan"
                rows="4"
                class="w-full"
                maxlength="1000"
                placeholder="Jelaskan alasan penolakan atau perbaikan yang diharapkan"
            />
            <template #footer>
                <Button label="Batal" severity="secondary" outlined size="small" @click="rejectDialogVisible = false" />
                <Button
                    :label="rejectMode === 'return' ? 'Kembalikan' : 'Tolak'"
                    size="small"
                    :loading="deciding"
                    @click="submitReject"
                />
            </template>
        </AppModalDialog>
    </div>
</template>
