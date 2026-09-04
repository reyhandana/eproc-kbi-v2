<script setup>
/**
 * Daftar notifikasi sistem — UI utama ada di panel lonceng AppHeader.
 */
import { onMounted, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Tag from 'primevue/tag';

const MODULE_ID = 'fw-notifikasi';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatDateTime } = useUtils();

/** Baris notifikasi dari API. */
const rows = ref([]);
/** Flag muat ulang daftar. */
const loading = ref(false);
/** Halaman paginasi server. */
const page = ref(1);
/** Ukuran halaman. */
const limit = ref(20);
/** Total baris server. */
const total = ref(0);

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Muat daftar notifikasi halaman aktif. */
async function loadList() {
    if (!can('data_list')) return;
    loading.value = true;
    try {
        const res = await module(MODULE_ID, 'data', 'list', { page: page.value, limit: limit.value });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? res.result?.total ?? 0);
    } catch (e) {
        toast.error(e?.response?.data?.message || e.message || 'Gagal memuat notifikasi');
    } finally {
        loading.value = false;
    }
}

/** Tandai semua notifikasi sebagai dibaca. */
async function markAllRead() {
    if (!can('data_mark_all_read')) return;
    try {
        await module(MODULE_ID, 'data', 'mark_all_read', {});
        toast.success('Semua notifikasi ditandai dibaca');
        await loadList();
    } catch (e) {
        toast.error(e?.response?.data?.message || e.message || 'Gagal menandai dibaca');
    }
}

onMounted(() => {
    void loadList();
});
</script>

<template>
    <div class="module-fw-notifikasi font-size-md" style="font-size: var(--fw-font-size-md)">
        <Card>
            <template #title>
                <span class="inline-flex align-items-center gap-2">
                    <i class="pi pi-bell" aria-hidden="true" />
                    Notifikasi
                </span>
            </template>
            <template #subtitle>
                Panel lonceng di header menampilkan notifikasi terbaru; halaman ini untuk daftar lengkap.
            </template>
            <template #content>
                <div v-if="!can('data_list')" class="text-color-secondary p-3">
                    Anda tidak memiliki izin melihat notifikasi.
                </div>
                <template v-else>
                    <div class="flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
                        <span class="text-color-secondary text-sm">{{ total }} notifikasi</span>
                        <Button
                            v-if="can('data_mark_all_read')"
                            label="Tandai semua dibaca"
                            icon="pi pi-check"
                            size="small"
                            severity="secondary"
                            @click="markAllRead"
                        />
                    </div>
                    <div v-if="loading" class="text-center p-4 text-color-secondary">
                        <i class="pi pi-spin pi-spinner mr-2" aria-hidden="true" />
                        Memuat…
                    </div>
                    <ul v-else-if="rows.length" class="list-none m-0 p-0 flex flex-column gap-2">
                        <li
                            v-for="row in rows"
                            :key="row.id"
                            class="border-1 surface-border border-round p-3"
                            :class="{ 'surface-100': !row.read_at }"
                        >
                            <div class="flex align-items-start justify-content-between gap-2 mb-1">
                                <span class="font-medium">{{ row.judul }}</span>
                                <Tag
                                    v-if="!row.read_at"
                                    value="Baru"
                                    severity="info"
                                    class="text-xs shrink-0"
                                />
                            </div>
                            <p v-if="row.pesan" class="m-0 mb-2 text-sm text-color-secondary">{{ row.pesan }}</p>
                            <div class="flex align-items-center gap-2 text-xs text-color-secondary flex-wrap">
                                <Tag v-if="row.jenis" :value="row.jenis" severity="secondary" class="text-xs" />
                                <span>{{ formatDateTime(row.created_at) }}</span>
                            </div>
                        </li>
                    </ul>
                    <div v-else class="text-center p-4 text-color-secondary">
                        Belum ada notifikasi.
                    </div>
                </template>
            </template>
        </Card>
    </div>
</template>
