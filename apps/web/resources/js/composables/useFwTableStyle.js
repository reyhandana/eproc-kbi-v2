import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useAuthStore } from '@/stores/auth';
import { tableStyleFromAuthConfig } from '@/utils/fwTableAppearance';

/**
 * Style default AppTable dari boot / konfigurasi tampilan.
 */
export function useFwTableStyle() {
    const auth = useAuthStore();
    const { config } = storeToRefs(auth);

    const tableStyle = computed(() => tableStyleFromAuthConfig(config.value));

    return { tableStyle };
}
