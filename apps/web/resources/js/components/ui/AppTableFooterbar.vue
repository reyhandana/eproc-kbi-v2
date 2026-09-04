<script setup>
defineOptions({
    name: 'AppTableFooterbar',
});
</script>

<template>
    <div class="app-table-footerbar-inner flex flex-wrap gap-2 align-items-center justify-content-between">
        <slot />
    </div>
</template>
