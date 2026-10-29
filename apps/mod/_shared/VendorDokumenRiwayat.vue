<script setup>
import { computed } from 'vue';
import { useUtils } from '@/composables/useUtils';
import { keputusanLabel } from './eprocVendorDokumenUi.js';

const props = defineProps({
    /** Baris vendor_dokumen_review untuk penyedia ini. */
    reviews: { type: Array, default: () => [] },
    /** Versi yang riwayatnya ditampilkan. */
    dokumenId: { type: String, default: '' },
    /** Judul panel, misalnya nama jenis. */
    judul: { type: String, default: '' },
});

const { formatDate } = useUtils();

/** Riwayat versi yang sedang dipilih, terbaru di atas. */
const rows = computed(() => (props.reviews ?? []).filter((r) => r.vendor_dokumen_id === props.dokumenId));

/** Waktu keputusan untuk pembaca. */
function waktu(v) {
    return v ? formatDate(v, 'HARI_DMY_JAM') : '';
}
</script>

<template>
    <div v-if="dokumenId" class="vdr">
        <p class="vdr-title">{{ judul || 'Riwayat tinjauan' }}</p>
        <p v-if="!rows.length" class="vdr-empty">Belum ada riwayat tinjauan.</p>
        <ul v-else class="vdr-list">
            <li v-for="rev in rows" :key="rev.vendor_dokumen_review_id">
                <span class="vdr-decision">{{ keputusanLabel(rev.keputusan) }}</span>
                <span class="vdr-who">{{ rev.reviewer_nama || 'Petugas' }}</span>
                <span class="vdr-when">{{ waktu(rev.decided_at) }}</span>
                <q v-if="rev.catatan" class="vdr-note">{{ rev.catatan }}</q>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.vdr {
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--fw-border, var(--p-content-border-color));
}
.vdr-title,
.vdr-decision,
.vdr-who,
.vdr-note {
    font-weight: 400;
}
.vdr-title {
    margin: 0 0 0.5rem;
    font-size: 0.85rem;
    color: var(--fw-text, var(--p-text-color));
}
.vdr-empty,
.vdr-who,
.vdr-when {
    color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
    font-size: 0.85rem;
}
.vdr-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}
.vdr-list li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 0.75rem;
    align-items: baseline;
    font-size: 0.85rem;
}
.vdr-note {
    flex-basis: 100%;
    margin: 0;
    padding: 0.35rem 0.5rem;
    background: var(--p-content-hover-background, var(--fw-bg, #f4f4f5));
    border-radius: 0.4rem;
}
</style>
