<script setup>
/**
 * Form filter daftar user — dipakai di panel filter framework (dev-user-groups).
 */
import { computed } from 'vue';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';

const props = defineProps({
    /** State filter: group_ids, isadmin. */
    modelValue: { type: Object, default: () => ({}) },
    /** Opsi picklist read-only dari modul pemanggil. */
    context: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['update:modelValue', 'apply', 'reset', 'close']);

/** Daftar group RBAC untuk MultiSelect filter. */
const groupOptions = computed(() => props.context?.groupOptions ?? []);

/** Opsi filter admin framework. */
const isadminOptions = computed(() => props.context?.isadminOptions ?? []);

/** Perbarui satu field filter lalu emit ke store. */
function patchField(key, val) {
    emit('update:modelValue', { ...props.modelValue, [key]: val });
}

/** ID group terpilih (default array kosong). */
const selectedGroupIds = computed(() => {
    const ids = props.modelValue?.group_ids;
    return Array.isArray(ids) ? ids : [];
});

/** Perbarui filter group lalu emit ke store. */
function onGroupsChange(val) {
    emit('update:modelValue', {
        ...props.modelValue,
        group_ids: Array.isArray(val) ? val : [],
    });
}
</script>

<template>
    <div class="flex flex-column gap-3">
        <div class="flex flex-column gap-1">
            <label for="dug-filter-groups" class="font-medium text-sm">Group</label>
            <MultiSelect
                id="dug-filter-groups"
                :model-value="selectedGroupIds"
                :options="groupOptions"
                option-label="name"
                option-value="group_id"
                placeholder="Semua group"
                class="w-full"
                size="small"
                display="chip"
                show-clear
                :max-selected-labels="3"
                filter
                filter-placeholder="Cari group…"
                aria-label="Filter user berdasarkan group"
                @update:model-value="onGroupsChange"
            />
            <span class="text-xs text-color-secondary">
                Kosongkan untuk menampilkan user dari semua group.
            </span>
        </div>

        <div class="flex flex-column gap-1">
            <label for="dug-filter-isadmin" class="font-medium text-sm">Hak admin</label>
            <Select
                id="dug-filter-isadmin"
                :model-value="modelValue.isadmin ?? null"
                :options="isadminOptions"
                option-label="label"
                option-value="value"
                placeholder="Semua user"
                class="w-full"
                size="small"
                show-clear
                @update:model-value="patchField('isadmin', $event)"
            />
        </div>
    </div>
</template>
