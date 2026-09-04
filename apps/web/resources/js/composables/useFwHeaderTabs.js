import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useAuthStore } from '@/stores/auth';
import { headerTabsPrefsFromAuthConfig } from '@/utils/fwHeaderTabsAppearance';

/** Preferensi strip tab modul dari konfigurasi tampilan (boot). */
export function useFwHeaderTabs() {
    const auth = useAuthStore();
    const { config } = storeToRefs(auth);

    const headerTabsPrefs = computed(() => headerTabsPrefsFromAuthConfig(config.value));

    const tabsVisible = computed(() => headerTabsPrefs.value.tabsVisible);

    const newTabPosition = computed(() => headerTabsPrefs.value.newTabPosition);

    /** Cache instance modul — hanya jika strip tab tampil. */
    const tabsKeepAlive = computed(() => headerTabsPrefs.value.tabsKeepAlive);

    return { headerTabsPrefs, tabsVisible, newTabPosition, tabsKeepAlive };
}
