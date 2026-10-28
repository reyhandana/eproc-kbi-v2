<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useBeritaView } from '@/composables/useBeritaView';
import { useAuthStore } from '@/stores/auth';
import InboxListView from './components/InboxListView.vue';
import './inbox.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'inbox';

/** Sesi login untuk judul modul. */
const auth = useAuthStore();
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kotak Masuk');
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

/** Muat ulang setelah pengelola menerbitkan atau mengubah tulisan. */
function onSaved() {
    void listRef.value?.reload();
}

onMounted(() => {
    window.addEventListener('fw:berita-saved', onSaved);
});
onUnmounted(() => window.removeEventListener('fw:berita-saved', onSaved));
</script>

<template>
    <div class="module-inbox">
        <AppPageAlert v-if="pageError" class="mb-2" @close="pageError = ''">{{ pageError }}</AppPageAlert>
        <InboxListView
            ref="listRef"
            :module-id="MODULE_ID"
            :module-title="moduleTitle"
            :module-subtitle="moduleSubtitle"
            :breadcrumb-group="breadcrumbGroup"
            @view="openBeritaView"
            @error="(message) => (pageError = message)"
        />
    </div>
</template>
