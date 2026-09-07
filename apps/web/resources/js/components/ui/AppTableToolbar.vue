<script setup>
defineOptions({
    name: 'AppTableToolbar',
});
</script>

<template>
    <!-- flex-1 + w-full agar isi toolbar (mis. AppTableSearchBar) memenuhi lebar dan aksi bisa mepet kanan -->
    <div class="app-table-toolbar-inner flex flex-wrap gap-2 align-items-center flex-1 w-full min-w-0">
        <slot />
    </div>
</template>
