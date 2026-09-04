<script setup>
/**
 * Baris opsi picklist modul (ikon + nama + module_id) — First Load group/user.
 */
import { computed } from 'vue';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import { iconSeverityToPrimeflexClass, parseIconField } from '@/utils/iconField';

const props = defineProps({
    /** Baris picklist dari API (module_id, name, description, icon). */
    row: { type: Object, default: null },
    /** Fallback module_id bila row belum dimuat. */
    moduleId: { type: String, default: '' },
    /** Tampilan ringkas untuk kolom tabel (tanpa subteks module_id). */
    compact: { type: Boolean, default: false },
});

/** Nama utama modul untuk tampilan. */
const displayName = computed(() => {
    const fromRow = String(props.row?.name || '').trim();
    if (fromRow) {
        return fromRow;
    }
    const id = String(props.row?.module_id || props.moduleId || '').trim();
    return id || '—';
});

/** Subteks module_id (selalu di dropdown; disembunyikan di mode compact). */
const subtitle = computed(() => {
    if (props.compact) {
        return '';
    }
    return String(props.row?.module_id || props.moduleId || '').trim();
});

/** Props ikon menu dari string fw_modules.icon. */
const iconProps = computed(() => {
    const { classNames, color, severity } = parseIconField(props.row?.icon ?? '');
    return {
        icon: classNames,
        iconStyle: color ? { color } : null,
        iconColorClass: severity ? iconSeverityToPrimeflexClass(severity) : '',
    };
});

/** Ada kelas ikon valid dari DB. */
const hasIcon = computed(() => Boolean(String(iconProps.value.icon || '').trim()));
</script>

<template>
    <div class="ugm-fl-option" :class="{ 'ugm-fl-option--compact': compact }">
        <span class="ugm-fl-option__icon-slot shrink-0" aria-hidden="true">
            <AppMenuIcon
                v-if="hasIcon"
                :icon="iconProps.icon"
                :icon-style="iconProps.iconStyle"
                :icon-color-class="iconProps.iconColorClass"
                class="ugm-fl-option__icon"
            />
        </span>
        <div class="ugm-fl-option__text min-w-0">
            <span class="ugm-fl-option__name">{{ displayName }}</span>
            <span v-if="subtitle" class="ugm-fl-option__id">{{ subtitle }}</span>
        </div>
    </div>
</template>

<style scoped>
.ugm-fl-option {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    min-width: 0;
    width: 100%;
    padding: 0.125rem 0;
}

.ugm-fl-option__icon-slot {
    width: 1.5rem;
    height: 1.5rem;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 0.05rem;
}

.ugm-fl-option__icon {
    font-size: 1rem;
    line-height: 1;
    color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.ugm-fl-option--compact .ugm-fl-option__icon-slot {
    width: 1.25rem;
    height: 1.25rem;
}

.ugm-fl-option--compact .ugm-fl-option__icon {
    font-size: 0.9rem;
}

.ugm-fl-option__text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
    flex: 1;
}

.ugm-fl-option__name {
    font-weight: 600;
    font-size: var(--fw-font-size-md, 0.875rem);
    line-height: 1.25;
    color: var(--fw-text, var(--p-text-color, #0f172a));
}

.ugm-fl-option__id {
    font-size: var(--fw-font-size-sm, 0.8125rem);
    font-weight: 400;
    line-height: 1.15;
    color: var(--p-text-muted-color, var(--fw-text-muted, #6b7280));
}
</style>
