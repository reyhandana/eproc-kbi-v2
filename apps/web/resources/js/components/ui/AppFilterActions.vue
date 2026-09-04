<script setup>
/**
 * Tombol aksi standar footer panel filter — Terapkan & Reset (tutup lewat header panel).
 */
import Button from 'primevue/button';

const emit = defineEmits(['apply', 'reset']);

/** Terapkan filter ke daftar modul pemanggil. */
function onApply() {
    emit('apply');
}

/** Reset filter panel ke default. */
function onReset() {
    emit('reset');
}
</script>

<template>
    <div class="fw-filter-actions flex flex-wrap gap-2 w-full">
        <Button label="Terapkan" icon="pi pi-check" size="small" class="flex-1" @click="onApply" />
        <Button
            label="Reset"
            icon="pi pi-refresh"
            size="small"
            severity="secondary"
            variant="outlined"
            class="flex-1"
            @click="onReset"
        />
    </div>
</template>
