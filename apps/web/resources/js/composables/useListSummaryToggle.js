import { computed, ref } from 'vue';

/**
 * Toggle kartu ringkasan (KPI) di daftar modul — default tersembunyi.
 * Tombol: "Show Summary" / "Hide Summary" di samping aksi Buat/Tambah.
 */
export function useListSummaryToggle() {
    /** Apakah kartu ringkasan ditampilkan. */
    const showSummary = ref(false);

    /** Label tombol sesuai state. */
    const summaryToggleLabel = computed(() =>
        showSummary.value ? 'Hide Summary' : 'Show Summary',
    );

    /** Ikon tombol sesuai state. */
    const summaryToggleIcon = computed(() =>
        showSummary.value ? 'pi pi-eye-slash' : 'pi pi-chart-bar',
    );

    /** Balik tampilan kartu ringkasan. */
    function toggleSummary() {
        showSummary.value = !showSummary.value;
    }

    return {
        showSummary,
        summaryToggleLabel,
        summaryToggleIcon,
        toggleSummary,
    };
}
