import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { SESSION_GROUP_ALL } from '@/utils/fwStartupModule';
import {
    filterSelectableUserGroups,
    resolveActiveGroupDisplayName,
} from '@/utils/fwUniversalGroups';

/** Grup yang boleh dipilih untuk sesi aktif (tanpa grup universal semua akun). */
export function useSelectableUserGroups() {
    const auth = useAuthStore();

    const selectableGroups = computed(() => filterSelectableUserGroups(auth.groups));

    const showGroupSwitcher = computed(() => selectableGroups.value.length > 1);

    const activeGroupDisplayName = computed(() =>
        resolveActiveGroupDisplayName(auth.groups, auth.active_group_id),
    );

    const groupSelectOptions = computed(() => {
        const rows = selectableGroups.value.map((g) => ({
            label: (g.name && String(g.name).trim()) || g.group_id,
            value: g.group_id,
        }));
        if (selectableGroups.value.length < 2) {
            return rows;
        }
        return [{ label: 'All - Semua', value: SESSION_GROUP_ALL }, ...rows];
    });

    return {
        selectableGroups,
        showGroupSwitcher,
        activeGroupDisplayName,
        groupSelectOptions,
    };
}
