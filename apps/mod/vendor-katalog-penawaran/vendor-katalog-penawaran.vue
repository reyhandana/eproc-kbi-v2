<script setup>
import Message from 'primevue/message';
import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import './vendor-katalog-penawaran.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-katalog-penawaran';

/** Sesi login untuk metadata modul. */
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Penawaran Katalog');
/** Subjudul dari fw_modules.description. */
const moduleSubtitle = computed(
    () => String(fwModule.value?.description ?? '').trim() || 'Inbox permintaan penawaran katalog untuk penyedia.',
);
</script>

<template>
    <div class="module-vendor-katalog-penawaran">
        <div class="ek-page">
            <header class="ek-page-header">
                <h1 class="ek-title">{{ moduleTitle }}</h1>
                <p v-if="moduleSubtitle" class="ek-subtitle">{{ moduleSubtitle }}</p>
            </header>
            <Message severity="info" :closable="false">
                Modul ini sudah terdaftar di menu. Antarmuka lengkap menyusul setelah skema data e-katalog diterapkan.
            </Message>
        </div>
    </div>
</template>
