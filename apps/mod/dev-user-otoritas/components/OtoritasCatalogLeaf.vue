<script setup>
/**
 * Baris daun katalog otoritas: kartu modul + daftar action.
 */
defineProps({
    /** Item PanelMenu daun (module_id, icon, …). */
    item: { type: Object, required: true },
    /** Label tampilan dari slot PanelMenu. */
    label: { type: String, default: '' },
    /** Props label dari slot PanelMenu. */
    labelProps: { type: Object, default: null },
    /** Action yang ditampilkan sesuai filter tampilan. */
    visibleActions: { type: Array, default: () => [] },
    /** Centang penuh / module-only. */
    moduleChecked: { type: Boolean, default: false },
    /** Indeterminate checkbox induk. */
    indeterminate: { type: Boolean, default: false },
    /** Aria-label checkbox modul. */
    moduleAriaLabel: { type: String, default: '' },
    /** Jumlah action di katalog. */
    actionCount: { type: Number, default: 0 },
    /** Modul onmenu=0. */
    offMenu: { type: Boolean, default: false },
    /** Cek apakah action tercentang. */
    isActionSelected: { type: Function, required: true },
});

const emit = defineEmits(['update:moduleChecked', 'toggle-action']);
</script>

<template>
    <div class="duo-mod" :class="{ 'duo-mod--checked': moduleChecked || indeterminate }">
        <div class="duo-mod__head" @click.stop>
            <Checkbox
                binary
                size="small"
                class="duo-mod__check"
                :model-value="moduleChecked"
                :indeterminate="indeterminate"
                :aria-label="moduleAriaLabel"
                @update:model-value="emit('update:moduleChecked', $event)"
            />
            <span
                v-if="item.icon"
                :class="[item.icon, item.iconColorClass].filter(Boolean)"
                class="duo-mod__icon"
                :style="item.iconStyle"
                aria-hidden="true"
            />
            <div class="duo-mod__text min-w-0">
                <span v-bind="labelProps" class="duo-mod__title">{{ label }}</span>
                <span class="duo-mod__id">{{ item.module_id }}</span>
            </div>
            <span class="duo-mod__count">{{ actionCount }} action</span>
            <Tag
                v-if="offMenu"
                value="Tanpa menu"
                severity="secondary"
                class="duo-mod__tag"
            />
        </div>

        <div v-if="visibleActions.length" class="duo-mod__body" @click.stop>
            <label
                v-for="action in visibleActions"
                :key="item.module_id + ':' + action.action_id"
                class="duo-action"
            >
                <Checkbox
                    binary
                    size="small"
                    class="duo-action__check"
                    :model-value="isActionSelected(item.module_id, action)"
                    :aria-label="'Action ' + action.action_id"
                    @update:model-value="emit('toggle-action', action, $event)"
                />
                <code class="duo-action__id">{{ action.action_id }}</code>
                <span class="duo-action__desc">
                    {{ action.description || '—' }}
                    <i
                        v-if="action.log"
                        class="pi pi-file-edit duo-action__log"
                        title="Action ini dicatat di log"
                        aria-hidden="true"
                    />
                </span>
            </label>
        </div>
    </div>
</template>
