import { useAuthStore } from '@/stores/auth';
import { crc32 } from '@/utils/crypto';

export function useRbac(moduleId) {
    const auth = useAuthStore();

    function can(actionId) {
        const key = `${moduleId}:${actionId}`;
        const hash = crc32(key);
        return auth.permissions.includes(hash);
    }

    /** Telusuri pohon modul boot (folder → anak) mencari module_id yang diizinkan. */
    function hasModuleNode(nodes, mid) {
        if (!Array.isArray(nodes)) return false;
        return nodes.some((n) => n?.module_id === mid || hasModuleNode(n?.children, mid));
    }

    function canModule(mid) {
        return hasModuleNode(auth.modules, mid);
    }

    return { can, canModule };
}

