<script setup>
import { computed } from 'vue';

const props = defineProps({
    /** Kode status tulisan: draf, terbit, arsip. */
    status: { type: String, default: '' },
});

/** Label, ikon, dan nada warna per status. */
const MAP = {
    draf: { label: 'Draf', icon: 'pi pi-pencil', tone: 'warn' },
    terbit: { label: 'Terbit', icon: 'pi pi-check-circle', tone: 'active' },
    arsip: { label: 'Arsip', icon: 'pi pi-inbox', tone: 'inactive' },
};

/** Tampilan status yang sedang dirender. */
const meta = computed(() => MAP[props.status] ?? { label: props.status || '—', icon: 'pi pi-circle', tone: 'inactive' });
</script>

<template>
    <span class="drc-status-tag" :class="'drc-status-tag--' + meta.tone">
        <i :class="meta.icon" aria-hidden="true"></i>
        {{ meta.label }}
    </span>
</template>
