<script setup>
import { computed, inject, useAttrs, useSlots } from 'vue';

defineOptions({ inheritAttrs: false });

const props = defineProps({
    sortable: {
        type: [Boolean, String],
        default: undefined,
    },
});

const attrs = useAttrs();
const slots = useSlots();
const tableSortEnabled = inject('fwTableSortEnabled', null);

/** Sortable efektif: konfigurasi global + field + override per kolom. */
const effectiveSortable = computed(() => {
    const inAppTable = tableSortEnabled != null;
    const globalOn =
        inAppTable &&
        (typeof tableSortEnabled === 'object' && 'value' in tableSortEnabled
            ? Boolean(tableSortEnabled.value)
            : Boolean(tableSortEnabled));

    if (props.sortable === false) {
        return false;
    }
    if (props.sortable === true || props.sortable === '') {
        return inAppTable ? globalOn : true;
    }

    if (inAppTable) {
        if (!globalOn) {
            return false;
        }
        return Boolean(attrs.field);
    }

    return false;
});
</script>

<template>
    <Column v-bind="attrs" :sortable="effectiveSortable">
        <template v-for="(_, name) in slots" :key="name" #[name]="scope">
            <slot :name="name" v-bind="scope || {}" />
        </template>
    </Column>
</template>
