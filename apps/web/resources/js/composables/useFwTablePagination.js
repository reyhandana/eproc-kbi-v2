import { computed, ref } from 'vue';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import { FW_TABLE_ROWS_PER_PAGE_OPTIONS } from '@/utils/fwTableAppearance';

/**
 * State paginasi server-side dengan default dari Konfigurasi Tampilan.
 * Modul baru: `const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination()`
 */
export function useFwTablePagination() {
    const { tableStyle } = useFwTableStyle();
    const defaultRows = tableStyle.value.pageSizeDefault ?? 25;
    const first = ref(0);
    const limit = ref(defaultRows);

    const rowsPerPageOptions = FW_TABLE_ROWS_PER_PAGE_OPTIONS;

    /** Sinkron event AppPaginatorBar → first + limit. */
    function onPaginatorPage(event) {
        first.value = event.first ?? 0;
        if (event.rows != null) {
            limit.value = event.rows;
        }
    }

    const paginatorVariant = computed(() => tableStyle.value.paginatorVariant ?? 'full');

    return {
        first,
        limit,
        rowsPerPageOptions,
        onPaginatorPage,
        paginatorVariant,
    };
}
