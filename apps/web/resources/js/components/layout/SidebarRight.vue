<script setup>
</script>

<template>
    <aside class="fw-sidebar-right">
        <div class="fw-widget">
            <div class="fw-widget-title">Activity</div>
            <div class="fw-widget-body">
                <p>Slot untuk widget tambahan (grafik, log singkat, dsb).</p>
            </div>
        </div>
    </aside>
</template>

<style scoped>
.fw-sidebar-right {
    min-height: 0;
    height: 100%;
    overflow-y: auto;
    background: var(--fw-bg2, #020617);
    border-left: 1px solid var(--fw-border, rgba(148, 163, 184, 0.35));
    padding: 10px 10px;
}

.fw-widget {
    background: var(--fw-bg, #020617);
    border-radius: 10px;
    border: 1px solid var(--fw-border, rgba(148, 163, 184, 0.45));
    padding: 10px 12px;
    font-size: 12px;
    color: var(--fw-text-muted, #9ca3af);
}

.fw-widget-title {
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 6px;
    color: var(--fw-text, #e5e7eb);
}
</style>

