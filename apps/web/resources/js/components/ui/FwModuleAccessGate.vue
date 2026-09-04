<script setup>
import { useFwModuleAccess } from '@/composables/useFwModuleAccess';
import Message from 'primevue/message';

defineOptions({ inheritAttrs: false });

const props = defineProps({
    /** Pengidentifik modul FW (sama dengan useRbac). */
    moduleId: { type: String, required: true },
    /** Action RBAC yang diterima (salah satu). */
    actions: { type: Array, default: () => ['data_list'] },
    /** Payload deep-link dari MainContainer / openModule (opsional). */
    payload: { type: [Object, String, Number, Boolean], default: null },
});

const { accessOk } = useFwModuleAccess(props.moduleId, { actions: props.actions });
</script>

<template>
    <!--
      min-h-0 + overflow-hidden wajib: tanpa itu flex item min-height:auto
      mengikuti tinggi konten → modul overflow ke bawah viewport dan
      footer shell modul tertutup footer aplikasi (.fw-footer).
    -->
    <div
        class="fw-module-access-gate min-w-0 min-h-0 flex flex-column flex-1 overflow-hidden"
        v-bind="$attrs"
    >
        <Message v-if="!accessOk" severity="warn" :closable="false">
            Anda tidak memiliki akses ke modul ini.
        </Message>
        <slot v-else :payload="payload" />
    </div>
</template>

<style scoped>
/* Anak slot (root modul shell) mengisi tinggi gate, bukan tumbuh melebihi viewport. */
.fw-module-access-gate > :deep(*) {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
}
</style>
