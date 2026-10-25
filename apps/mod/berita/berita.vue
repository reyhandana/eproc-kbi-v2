<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useBeritaEntry } from '@/composables/useBeritaEntry';
import { useBeritaView } from '@/composables/useBeritaView';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import BeritaListView from './components/BeritaListView.vue';
import './berita.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'berita';

/** Dispatcher, toast, konfirmasi, dan pembuka tab. */
const { module } = useApi();
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openBeritaCreate, openBeritaEdit } = useBeritaEntry(MODULE_ID);
const { openBeritaView } = useBeritaView(MODULE_ID);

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
/** Judul halaman dari nama modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Berita & Pengumuman');
/** Subjudul dari deskripsi modul. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Pesan gagal muat halaman. */
const pageError = ref('');
/** Daftar, agar bisa dimuat ulang tanpa remount. */
const listRef = ref(null);

/** Hapus tulisan setelah konfirmasi. */
async function handleDelete(row) {
    const ok = await confirmDelete('Hapus berita?', `Tulisan "${row.berita_judul}" akan dihapus.`);
    if (!ok) return;
    try {
        const res = await module(MODULE_ID, 'berita', 'delete', { berita_id: row.berita_id });
        toast.success(res.message || 'Berita dihapus.');
        await listRef.value?.reload();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Muat ulang daftar setelah form menyimpan. */
function onSaved() {
    void listRef.value?.reload();
}

onMounted(() => window.addEventListener('fw:berita-saved', onSaved));
onUnmounted(() => window.removeEventListener('fw:berita-saved', onSaved));
</script>

<template>
    <div class="module-berita">
        <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
        <BeritaListView
            ref="listRef"
            :module-id="MODULE_ID"
            :module-title="moduleTitle"
            :module-subtitle="moduleSubtitle"
            :breadcrumb-group="breadcrumbGroup"
            @add="openBeritaCreate()"
            @view="openBeritaView"
            @edit="openBeritaEdit"
            @delete="handleDelete"
            @error="(message) => (pageError = message)"
        />
    </div>
</template>
