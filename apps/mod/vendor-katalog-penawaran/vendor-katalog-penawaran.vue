<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppModalDialog from '@/components/ui/AppModalDialog.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './vendor-katalog-penawaran.css';

/** ID modul. */
const MODULE_ID = 'vendor-katalog-penawaran';

/** Label status undangan. */
const VENDOR_STATUS_LABEL = {
    diundang: 'Diundang',
    ditawarkan: 'Ditawarkan',
    revisi: 'Revisi',
    terpilih: 'Terpilih',
    tidak_terpilih: 'Tidak terpilih',
    ditolak_vendor: 'Ditolak',
    tidak_menjawab: 'Tidak menjawab',
};

/** Label status header. */
const HDR_LABEL = {
    draft: 'Draf',
    dibuka: 'Dibuka',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    batal: 'Dibatalkan',
    kedaluwarsa: 'Kedaluwarsa',
};

/** Unwrap list. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Dispatcher. */
const { module } = useApi();
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const auth = useAuthStore();

/** Cari modul boot. */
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

/** Metadata. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Penawaran Katalog');
/** Subjudul. */
const moduleSubtitle = computed(
    () => String(fwModule.value?.description ?? '').trim() || 'Inbox undangan penawaran katalog.',
);
/** Breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Error. */
const pageError = ref('');
/** Loading. */
const loading = ref(false);
/** Rows. */
const rows = ref([]);
/** Total. */
const total = ref(0);
/** Page. */
const page = ref(1);
/** Limit. */
const limit = ref(25);
/** Keyword. */
const keyword = ref('');
/** Applied keyword. */
const appliedKeyword = ref('');

/** Dialog jawab. */
const respondVisible = ref(false);
/** Detail untuk dialog. */
const respondDetail = ref(null);
/** Harga per item_id. */
const respondHarga = ref({});
/** Catatan jawaban. */
const respondCatatan = ref('');
/** Error dialog. */
const respondError = ref('');
/** Saving. */
const responding = ref(false);

/** Muat inbox. */
async function loadList() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'penawaran', 'list', {
            page: page.value,
            limit: limit.value,
            keyword: appliedKeyword.value,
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

/** Cari. */
function applySearch() {
    appliedKeyword.value = String(keyword.value ?? '').trim();
    page.value = 1;
    void loadList();
}

/** Offset. */
const first = computed(() => (page.value - 1) * limit.value);

/** Paginator. */
function onPage(event) {
    page.value = (event.page ?? 0) + 1;
    if (event.rows) limit.value = event.rows;
    void loadList();
}

/** Boleh jawab baris. */
function canRespondRow(row) {
    const hs = String(row?.katalog_penawaran_status ?? '');
    const vs = String(row?.katalog_penawaran_vendor_status ?? '');
    return (hs === 'dibuka' || hs === 'evaluasi') && (vs === 'diundang' || vs === 'revisi');
}

/** Buka dialog jawab. */
async function openRespond(row) {
    respondError.value = '';
    respondCatatan.value = '';
    respondHarga.value = {};
    respondDetail.value = null;
    respondVisible.value = true;
    responding.value = true;
    try {
        const res = await module(MODULE_ID, 'penawaran', 'get', {
            katalog_penawaran_id: row.katalog_penawaran_id,
        });
        const detail = res.result?.result ?? res.result;
        respondDetail.value = detail;
        const harga = {};
        for (const it of detail?.items ?? []) {
            harga[it.katalog_penawaran_item_id] = null;
        }
        for (const vi of detail?.vendor_items ?? []) {
            harga[vi.katalog_penawaran_item_id] = Number(vi.katalog_penawaran_vendor_item_harga);
        }
        respondHarga.value = harga;
    } catch (e) {
        respondError.value = formatUserFacingError(e);
    } finally {
        responding.value = false;
    }
}

/** Kirim harga. */
async function submitRespond() {
    respondError.value = '';
    const items = (respondDetail.value?.items ?? []).map((it) => ({
        katalog_penawaran_item_id: it.katalog_penawaran_item_id,
        harga: respondHarga.value[it.katalog_penawaran_item_id],
        qty: it.katalog_penawaran_item_qty,
    }));
    for (const it of items) {
        if (it.harga == null || !Number.isFinite(Number(it.harga)) || Number(it.harga) < 0) {
            respondError.value = 'Isi harga untuk setiap baris kebutuhan.';
            return;
        }
    }
    responding.value = true;
    try {
        const res = await module(MODULE_ID, 'penawaran', 'respond', {
            katalog_penawaran_id: respondDetail.value.katalog_penawaran_id,
            items,
            catatan: respondCatatan.value,
        });
        toast.success(res.message || 'Penawaran terkirim.');
        respondVisible.value = false;
        await loadList();
    } catch (e) {
        respondError.value = formatUserFacingError(e);
    } finally {
        responding.value = false;
    }
}

/** Tolak undangan. */
async function submitReject() {
    respondError.value = '';
    responding.value = true;
    try {
        const res = await module(MODULE_ID, 'penawaran', 'reject', {
            katalog_penawaran_id: respondDetail.value.katalog_penawaran_id,
            catatan: respondCatatan.value,
        });
        toast.success(res.message || 'Undangan ditolak.');
        respondVisible.value = false;
        await loadList();
    } catch (e) {
        respondError.value = formatUserFacingError(e);
    } finally {
        responding.value = false;
    }
}

onMounted(() => {
    void loadList();
});
</script>

<template>
    <div class="module-vendor-katalog-penawaran">
        <div class="ek-page">
            <nav v-if="breadcrumbGroup" class="ek-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home ek-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="ek-crumb-sep">›</span>
                <span class="ek-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header>
                <h1 class="ek-title">{{ moduleTitle }}</h1>
                <p v-if="moduleSubtitle" class="ek-subtitle">{{ moduleSubtitle }}</p>
            </header>

            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

            <section class="ek-card ek-filter">
                <IconField class="ek-search">
                    <InputIcon class="pi pi-search" />
                    <InputText
                        v-model="keyword"
                        size="small"
                        class="w-full"
                        placeholder="Cari kode atau judul…"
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

            <section class="ek-card">
                <DataTable :value="rows" :loading="loading" data-key="katalog_penawaran_vendor_id" size="small" striped-rows lazy>
                    <Column header="Penawaran" style="min-width: 14rem">
                        <template #body="{ data }">
                            <div class="ek-strong">{{ data.katalog_penawaran_kode }}</div>
                            <div class="ek-sub">{{ data.katalog_penawaran_judul }}</div>
                        </template>
                    </Column>
                    <Column header="Status RFQ" style="width: 8rem">
                        <template #body="{ data }">
                            <Tag :value="HDR_LABEL[data.katalog_penawaran_status] || data.katalog_penawaran_status" />
                        </template>
                    </Column>
                    <Column header="Status Anda" style="width: 9rem">
                        <template #body="{ data }">
                            <Tag
                                :value="
                                    VENDOR_STATUS_LABEL[data.katalog_penawaran_vendor_status] ||
                                    data.katalog_penawaran_vendor_status
                                "
                                :severity="
                                    data.katalog_penawaran_vendor_status === 'terpilih'
                                        ? 'success'
                                        : data.katalog_penawaran_vendor_status === 'revisi' ||
                                            data.katalog_penawaran_vendor_status === 'diundang'
                                          ? 'warn'
                                          : 'secondary'
                                "
                            />
                        </template>
                    </Column>
                    <Column header="Total" style="width: 8rem">
                        <template #body="{ data }">
                            {{
                                data.katalog_penawaran_vendor_total != null
                                    ? formatRupiah(data.katalog_penawaran_vendor_total)
                                    : '—'
                            }}
                        </template>
                    </Column>
                    <Column header="Butuh" style="width: 8rem">
                        <template #body="{ data }">
                            {{
                                data.katalog_penawaran_tanggal_butuh
                                    ? formatDate(data.katalog_penawaran_tanggal_butuh, 'DM3Y')
                                    : '—'
                            }}
                        </template>
                    </Column>
                    <Column header="Aksi" style="width: 7rem">
                        <template #body="{ data }">
                            <Button
                                v-if="canRespondRow(data)"
                                label="Jawab"
                                size="small"
                                @click="openRespond(data)"
                            />
                            <Button
                                v-else
                                icon="pi pi-eye"
                                text
                                rounded
                                size="small"
                                aria-label="Lihat"
                                @click="openRespond(data)"
                            />
                        </template>
                    </Column>
                    <template #empty>
                        <p class="ek-empty">Belum ada undangan penawaran.</p>
                    </template>
                </DataTable>
                <footer v-if="total > 0" class="ek-pager">
                    <AppPaginatorBar
                        :first="first"
                        :rows="limit"
                        :total-records="total"
                        record-label="undangan"
                        @page="onPage"
                    />
                </footer>
            </section>
        </div>

        <AppModalDialog
            v-model:visible="respondVisible"
            title="Jawab penawaran"
            subtitle="Isi harga per baris kebutuhan"
            variant="primary"
            size="form"
            icon="pi pi-pencil"
            maximizable
        >
            <Message v-if="respondError" severity="error" :closable="false">{{ respondError }}</Message>
            <div v-if="respondDetail">
                <p class="ek-dialog-meta">
                    <strong>{{ respondDetail.katalog_penawaran_kode }}</strong>
                    — {{ respondDetail.katalog_penawaran_judul }}
                </p>
                <div
                    v-for="it in respondDetail.items || []"
                    :key="it.katalog_penawaran_item_id"
                    class="ek-line"
                >
                    <label class="ek-label">
                        {{ it.katalog_penawaran_item_nama }}
                        <span class="ek-muted">
                            ({{ it.katalog_penawaran_item_qty }} {{ it.katalog_penawaran_item_satuan || 'unit' }})
                        </span>
                    </label>
                    <InputNumber
                        v-model="respondHarga[it.katalog_penawaran_item_id]"
                        :min="0"
                        mode="currency"
                        currency="IDR"
                        locale="id-ID"
                        size="small"
                        class="w-full"
                        :disabled="!respondDetail.can_respond"
                    />
                </div>
                <label class="ek-label" for="vkp-catatan">Catatan</label>
                <Textarea
                    id="vkp-catatan"
                    v-model="respondCatatan"
                    rows="2"
                    class="w-full"
                    :disabled="!respondDetail.can_respond"
                />
            </div>
            <template #footer>
                <Button label="Tutup" severity="secondary" outlined size="small" @click="respondVisible = false" />
                <template v-if="respondDetail?.can_respond">
                    <Button
                        label="Tolak undangan"
                        severity="danger"
                        outlined
                        size="small"
                        :loading="responding"
                        @click="submitReject"
                    />
                    <Button label="Kirim harga" size="small" :loading="responding" @click="submitRespond" />
                </template>
            </template>
        </AppModalDialog>
    </div>
</template>
