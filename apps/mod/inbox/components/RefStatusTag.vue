<script setup>
import { computed } from 'vue';

const props = defineProps({
    /** Kode asal: publik, untuk_anda, atau keduanya. */
    sumber: { type: String, default: '' },
});

/** Label, ikon, dan nada warna per asal tulisan. */
const MAP = {
    publik: { label: 'Publik', icon: 'pi pi-globe', tone: 'info' },
    untuk_anda: { label: 'Untuk Anda', icon: 'pi pi-user', tone: 'warn' },
    keduanya: { label: 'Publik dan untuk Anda', icon: 'pi pi-users', tone: 'active' },
};

/** Tampilan asal yang sedang dirender. */
const meta = computed(() => MAP[props.sumber] ?? { label: props.sumber || '—', icon: 'pi pi-circle', tone: 'inactive' });
</script>

<template>
    <span class="drc-status-tag" :class="'drc-status-tag--' + meta.tone">
        <i :class="meta.icon" aria-hidden="true"></i>
        {{ meta.label }}
    </span>
</template>
