import { useAuthStore } from '@/stores/auth';
import { crc32 } from '@/utils/crypto';

export function useRbac(moduleId) {
    const auth = useAuthStore();

    function can(actionId) {
        const key = `${moduleId}:${actionId}`;
        const hash = crc32(key);
        return auth.permissions.includes(hash);
    }

    function canModule(mid) {
        return auth.modules.some((m) => m.module_id === mid);
    }

    return { can, canModule };
}

