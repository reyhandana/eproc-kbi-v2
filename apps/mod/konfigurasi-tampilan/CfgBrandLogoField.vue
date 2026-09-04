<script setup>
import { computed, ref } from 'vue';
import FileUpload from 'primevue/fileupload';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { brandFaviconSrc, brandLoginBgSrc, brandLogoSrc } from '@/utils/fwBranding';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';

const props = defineProps({
    /** Slot aset: app | app-short | login | favicon | login-bg. */
    slotName: {
        type: String,
        required: true,
        validator: (v) =>
            v === 'app' || v === 'app-short' || v === 'login' || v === 'favicon' || v === 'login-bg',
    },
    /** Judul field. */
    title: {
        type: String,
        required: true,
    },
    /** Petunjuk singkat. */
    hint: {
        type: String,
        default: '',
    },
    /** Path aset saat ini dari fw_meta. */
    logoPath: {
        type: String,
        default: '',
    },
    /** Lebar pratinjau. */
    previewWidth: {
        type: String,
        default: '40px',
    },
    /** Tinggi pratinjau. */
    previewHeight: {
        type: String,
        default: '40px',
    },
    /** Izin unggah / hapus. */
    canManage: {
        type: Boolean,
        default: false,
    },
    /** Cache-bust URL pratinjau. */
    cacheKey: {
        type: [String, Number],
        default: '',
    },
});

const emit = defineEmits(['uploaded', 'deleted']);

const MODULE_ID = 'konfigurasi-tampilan';

const { module } = useApi();
const toast = useToast();

/** Ref widget FileUpload. */
const uploadRef = ref(null);
/** Status unggah / hapus. */
const busy = ref(false);
/** Nama berkas terpilih (belum diunggah). */
const selectedName = ref('');

/** Konfigurasi accept / label per slot. */
const slotUi = computed(() => {
    if (props.slotName === 'favicon') {
        return {
            accept: 'image/png,image/x-icon,image/webp,.png,.ico,.webp',
            chooseLabel: 'Pilih favicon',
            formatHint: 'PNG, ICO, atau WebP · maks. 256 KB',
            removeLabel: 'Hapus favicon',
        };
    }
    if (props.slotName === 'login-bg') {
        return {
            accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
            chooseLabel: 'Pilih gambar',
            formatHint: 'JPEG, WebP, atau PNG · maks. 2 MB',
            removeLabel: 'Hapus latar',
        };
    }
    return {
        accept: 'image/png,.png',
        chooseLabel: 'Pilih PNG',
        formatHint: 'Format PNG · maks. 512 KB',
        removeLabel: 'Hapus logo',
    };
});

/** URL pratinjau sesuai slot. */
const previewSrc = computed(() => {
    if (!props.logoPath) {
        return '';
    }
    const key = props.cacheKey || props.logoPath;
    if (props.slotName === 'favicon') {
        return brandFaviconSrc(key);
    }
    if (props.slotName === 'login-bg') {
        return brandLoginBgSrc(key);
    }
    return brandLogoSrc(props.slotName, key);
});

/** Baca file ke base64 lalu kirim ke API. */
async function onFileSelect(event) {
    const file = event.files?.[0];
    if (!file) {
        return;
    }
    selectedName.value = file.name;
    busy.value = true;
    try {
        const fileBase64 = await readFileAsDataUrl(file);
        const res = await module(MODULE_ID, 'brand', 'upload', {
            slot: props.slotName,
            file_base64: fileBase64,
        });
        const payload = res.result?.result ?? res.result ?? {};
        toast.success(res.message ?? 'Berkas berhasil diunggah');
        uploadRef.value?.clear?.();
        selectedName.value = '';
        emit('uploaded', payload);
    } catch (e) {
        toast.error(e?.message ?? 'Gagal mengunggah berkas');
        uploadRef.value?.clear?.();
        selectedName.value = '';
    } finally {
        busy.value = false;
    }
}

/** Hapus aset yang sudah tersimpan. */
async function removeLogo() {
    if (!props.logoPath || busy.value) {
        return;
    }
    busy.value = true;
    try {
        const res = await module(MODULE_ID, 'brand', 'delete', { slot: props.slotName });
        const payload = res.result?.result ?? res.result ?? {};
        toast.success(res.message ?? 'Berkas dihapus');
        emit('deleted', payload);
    } catch (e) {
        toast.error(e?.message ?? 'Gagal menghapus berkas');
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
    <div class="cfg-brand-logo-field flex flex-col gap-3 rounded-lg border border-surface-border p-3">
        <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0">
                <h3 class="m-0 text-sm font-semibold">{{ title }}</h3>
                <p v-if="hint" class="m-0 mt-1 text-xs text-color-secondary">{{ hint }}</p>
                <p class="m-0 mt-1 text-xs text-color-secondary">
                    {{ slotUi.formatHint }} · disimpan di
                    <code class="text-xs">data/app/public/photo</code>
                </p>
            </div>
            <Button
                v-if="canManage && logoPath"
                :label="slotUi.removeLabel"
                icon="pi pi-trash"
                severity="danger"
                variant="outlined"
                size="small"
                :loading="busy"
                @click="removeLogo"
            />
        </div>

        <div class="flex flex-wrap items-center gap-4">
            <div
                class="cfg-brand-logo-field__preview flex items-center justify-center rounded-lg border border-dashed border-surface-border bg-surface-50 dark:bg-surface-900 p-3 overflow-hidden"
                :class="{ 'w-full max-w-sm min-h-[6rem]': slotName === 'login-bg' }"
            >
                <template v-if="slotName === 'app' || slotName === 'app-short' || slotName === 'login'">
                    <AppBrandLogo
                        :variant="slotName"
                        :logo-path="logoPath"
                        :width="previewWidth"
                        :height="previewHeight"
                        :cache-key="cacheKey"
                    >
                        <template #fallback>
                            <span
                                class="inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-violet-500 text-xs font-bold text-white"
                                :style="{
                                    width: previewWidth,
                                    height: previewHeight,
                                    minWidth: previewWidth,
                                    minHeight: previewHeight,
                                }"
                            >
                                {{ slotName === 'app' ? 'FW' : slotName === 'app-short' ? 'F' : 'LOGO' }}
                            </span>
                        </template>
                    </AppBrandLogo>
                </template>
                <img
                    v-else-if="previewSrc"
                    :src="previewSrc"
                    alt=""
                    class="max-h-24 max-w-full object-contain"
                    :class="{ 'w-full max-h-36 object-cover': slotName === 'login-bg' }"
                />
                <span v-else class="text-xs text-color-secondary">
                    {{ slotName === 'favicon' ? 'Belum ada favicon' : 'Belum ada gambar latar' }}
                </span>
            </div>

            <div v-if="canManage" class="min-w-[14rem] flex-1">
                <FileUpload
                    ref="uploadRef"
                    mode="basic"
                    custom-upload
                    :auto="true"
                    :accept="slotUi.accept"
                    :choose-label="slotUi.chooseLabel"
                    :disabled="busy"
                    class="w-full"
                    @select="onFileSelect"
                />
                <p v-if="selectedName" class="m-0 mt-2 text-xs text-color-secondary">
                    Mengunggah: {{ selectedName }}
                </p>
                <p v-else-if="logoPath" class="m-0 mt-2 text-xs text-color-secondary break-all">
                    {{ logoPath }}
                </p>
            </div>
        </div>
    </div>
</template>

<style scoped>
.cfg-brand-logo-field code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
</style>
