import { computed } from 'vue';
import { useRbac } from '@/composables/useRbac';

/**
 * Guard akses modul di shell — minimal satu action RBAC harus lolos (Plan 15).
 * @param {string} moduleId fw_modules.module_id
 * @param {{ actions?: string[] }} [options] daftar action_id; default `data_list`
 */
export function useFwModuleAccess(moduleId, options = {}) {
    const { can, canModule } = useRbac(moduleId);
    const actions = options.actions ?? ['data_list'];

    /** True bila user punya salah satu action pada modul ini. */
    const accessOk = computed(() => actions.some((actionId) => can(actionId)));

    return { can, canModule, accessOk, requiredActions: actions };
}
