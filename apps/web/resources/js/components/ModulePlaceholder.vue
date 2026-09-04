<template>
    <div class="fw-module-placeholder">
        <p class="fw-module-placeholder-text">Modul belum tersedia</p>
        <p class="fw-module-placeholder-hint">File Vue untuk modul ini belum ada.</p>
    </div>
</template>

<script setup>
</script>

<style scoped>
.fw-module-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 200px;
    padding: 24px;
    text-align: center;
    color: var(--fw-text-muted, #94a3b8);
}

.fw-module-placeholder-text {
    font-size: 1rem;
    font-weight: 500;
    color: var(--fw-text, #e2e8f0);
    margin: 0 0 8px;
}

.fw-module-placeholder-hint {
    font-size: 0.8125rem;
    margin: 0;
    max-width: 280px;
}
</style>
