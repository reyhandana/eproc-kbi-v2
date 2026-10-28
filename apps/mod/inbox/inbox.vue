<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useBeritaView } from '@/composables/useBeritaView';
import { useAuthStore } from '@/stores/auth';
import InboxListView from './components/InboxListView.vue';
import './inbox.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'inbox';

/** Sesi login untuk judul modul. */
const auth = useAuthStore();
const { openBeritaView } = useBeritaView(MODULE_ID);
/** Konteks jabatan aktif (internal); penyedia tanpa jabatan tetap buka daftar. */
const {
    jabatanOptions,
    activeUserJabatanId,
    workContextError,
    workContextReady,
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
/** Siap tampilkan daftar (punya jabatan atau vendor tanpa penempatan). */
const listReady = ref(false);

/** Muat ulang setelah pengelola menerbitkan atau mengubah tulisan. */
function onSaved() {
    void listRef.value?.reload();
}

/** Ganti jabatan aktif. */
function onJabatanChange(id) {
    setActiveUserJabatanId(id);
    void listRef.value?.reload();
}

onMounted(async () => {
    window.addEventListener('fw:berita-saved', onSaved);
    const ok = await loadJabatanOptions();
    if (ok) {
        listReady.value = true;
        return;
    }
    // Penyedia tanpa jabatan: tetap buka daftar; server memakai vendor_user.
    if (jabatanOptions.value.length === 0) {
        listReady.value = true;
        return;
    }
    pageError.value = workContextError.value || 'Pilih jabatan aktif untuk membuka kotak masuk.';
    listReady.value = needsJabatanPicker.value;
});
onUnmounted(() => window.removeEventListener('fw:berita-saved', onSaved));
</script>

<template>
    <div class="module-inbox">
        <AppPageAlert v-if="pageError" class="mb-2" @close="pageError = ''">{{ pageError }}</AppPageAlert>
        <InboxListView
            v-if="listReady || workContextReady"
            ref="listRef"
            :module-id="MODULE_ID"
            :module-title="moduleTitle"
            :module-subtitle="moduleSubtitle"
            :breadcrumb-group="breadcrumbGroup"
            :with-work-context="withWorkContext"
            :needs-jabatan-picker="needsJabatanPicker"
            :jabatan-select="jabatanSelect"
            :active-user-jabatan-id="activeUserJabatanId"
            @view="openBeritaView"
            @error="(message) => (pageError = message)"
            @jabatan-change="onJabatanChange"
        />
    </div>
</template>
