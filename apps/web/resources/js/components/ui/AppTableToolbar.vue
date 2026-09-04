<script setup>
defineOptions({
    name: 'AppTableToolbar',
});
</script>

<template>
    <div class="app-table-toolbar-inner flex flex-wrap gap-2 align-items-center">
        <slot />
    </div>
</template>
