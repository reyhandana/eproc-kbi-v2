<script setup>
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import FileUpload from 'primevue/fileupload';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useSwal } from '@/composables/useSwal';
import { resolveLoginMediaPreviewUrl } from '@/utils/previewUrl';

const props = defineProps({
    /** Daftar media dari API (name, path, type). */
    items: {
        type: Array,
        default: () => [],
    },
    /** Izin unggah / hapus. */
    canManage: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['changed']);

const MODULE_ID = 'konfigurasi-tampilan';

const { module } = useApi();
const toast = useToast();
const swal = useSwal();

/** Ref widget FileUpload. */
const uploadRef = ref(null);
/** Status unggah / hapus. */
const busy = ref(false);
/** Nama berkas terpilih (belum diunggah). */
const selectedName = ref('');
/** Cache-bust pratinjau thumbnail. */
const cacheKey = ref(Date.now());

/** Ekstensi yang diizinkan untuk unggahan. */
const ACCEPT_TYPES =
    'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm';

/** Daftar media dengan URL pratinjau. */
const mediaRows = computed(() =>
    (props.items ?? []).map((row) => ({
        ...row,
        url: resolveLoginMediaPreviewUrl(row.name, cacheKey.value),
    })),
);

/** Terapkan daftar baru dari respons unggah/hapus. */
function applyItemsPayload(payload) {
    const items = Array.isArray(payload?.items) ? payload.items : [];
    cacheKey.value = Date.now();
    emit('changed', items);
}

/** Baca file ke base64 lalu kirim ke API. */
async function onFileSelect(event) {
    const file = event.files?.[0];
    if (!file) {
        return;
    }
    const lower = file.name.toLowerCase();
    const okExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm'].some((ext) =>
        lower.endsWith(ext),
    );
    if (!okExt) {
        toast.warning('Format tidak didukung. Gunakan JPG, PNG, WebP, GIF, MP4, atau WebM.');
        uploadRef.value?.clear?.();
        selectedName.value = '';
        return;
    }
    selectedName.value = file.name;
    busy.value = true;
    try {
        const fileBase64 = await readFileAsDataUrl(file);
        const res = await module(MODULE_ID, 'login_media', 'upload', {
            file_name: file.name,
            file_base64: fileBase64,
        });
        const payload = res.result?.result ?? res.result ?? {};
        toast.success(res.message ?? 'Media berhasil diunggah');
        uploadRef.value?.clear?.();
        selectedName.value = '';
        applyItemsPayload(payload);
    } catch (e) {
        toast.error(e?.message ?? 'Gagal mengunggah media');
        uploadRef.value?.clear?.();
        selectedName.value = '';
    } finally {
        busy.value = false;
    }
}

/** Hapus satu berkas media. */
async function removeMedia(row) {
    if (!row?.name || busy.value) {
        return;
    }
    const ok = await swal.confirm(`Hapus "${row.name}" dari latar login?`);
    if (!ok) {
        return;
    }
    busy.value = true;
    try {
        const res = await module(MODULE_ID, 'login_media', 'delete', { file_name: row.name });
        const payload = res.result?.result ?? res.result ?? {};
        toast.success(res.message ?? 'Media dihapus');
        applyItemsPayload(payload);
    } catch (e) {
        toast.error(e?.message ?? 'Gagal menghapus media');
    } finally {
        busy.value = false;
    }
}

/** Baca File sebagai data URL untuk API base64. */
function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.readAsDataURL(file);
    });
}
</script>

<template>
    <div class="cfg-login-media flex flex-col gap-4">
        <Message severity="info" variant="simple" size="small" class="w-full">
            Unggah beberapa gambar atau video untuk slideshow halaman masuk. Latar tunggal di tab Branding tetap
            terpisah. Ilustrasi bawaan halaman masuk dipakai bila daftar ini kosong.
        </Message>

        <div v-if="canManage" class="flex flex-wrap items-center gap-3">
            <FileUpload
                ref="uploadRef"
                mode="basic"
                custom-upload
                :auto="true"
                :accept="ACCEPT_TYPES"
                choose-label="Tambah gambar / video"
                :disabled="busy"
                @select="onFileSelect"
            />
            <span v-if="selectedName" class="text-xs text-color-secondary">Mengunggah: {{ selectedName }}</span>
        </div>

        <div v-if="!mediaRows.length" class="rounded-lg border border-dashed border-surface-border p-6 text-center">
            <i class="pi pi-images text-3xl text-color-secondary mb-2" aria-hidden="true" />
            <p class="m-0 text-sm text-color-secondary">Belum ada media latar tambahan.</p>
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            <div
                v-for="row in mediaRows"
                :key="row.name"
                class="cfg-login-media__card flex flex-col gap-2 rounded-lg border border-surface-border overflow-hidden"
            >
                <div class="cfg-login-media__preview relative aspect-video bg-surface-100 dark:bg-surface-900">
                    <video
                        v-if="row.type === 'video'"
                        :src="row.url"
                        class="h-full w-full object-cover"
                        muted
                        playsinline
                        preload="metadata"
                    />
                    <img
                        v-else
                        :src="row.url"
                        :alt="row.name"
                        class="h-full w-full object-cover"
                        loading="lazy"
                    />
                    <Tag
                        :value="row.type === 'video' ? 'Video' : 'Gambar'"
                        severity="secondary"
                        class="absolute top-2 left-2 text-xs"
                    />
                </div>
                <div class="flex items-center justify-between gap-2 px-3 pb-3 min-w-0">
                    <span class="text-xs text-color-secondary truncate" :title="row.name">{{ row.name }}</span>
                    <Button
                        v-if="canManage"
                        icon="pi pi-trash"
                        severity="danger"
                        text
                        rounded
                        size="small"
                        aria-label="Hapus media"
                        :disabled="busy"
                        @click="removeMedia(row)"
                    />
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.cfg-login-media__preview {
    min-height: 8rem;
}
</style>
