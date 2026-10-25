<script setup>
import { computed } from 'vue';

const props = defineProps({
    /** Kode status tiket. */
    status: { type: String, default: '' },
});

/** Label, ikon, dan nada warna per status. */
const MAP = {
    draft: { label: 'Draf', icon: 'pi pi-pencil', tone: 'inactive' },
    terbuka: { label: 'Terbuka', icon: 'pi pi-inbox', tone: 'info' },
    diproses: { label: 'Diproses', icon: 'pi pi-cog', tone: 'warn' },
    menunggu_vendor: { label: 'Menunggu penyedia', icon: 'pi pi-user', tone: 'warn' },
    menunggu_pengadaan: { label: 'Menunggu pengadaan', icon: 'pi pi-building', tone: 'info' },
    selesai: { label: 'Selesai', icon: 'pi pi-check-circle', tone: 'active' },
    ditutup: { label: 'Ditutup', icon: 'pi pi-lock', tone: 'inactive' },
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
