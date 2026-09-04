<script>
import { Fragment, computed, h, inject } from 'vue';
import { patchDataTableColumnVNodes } from '@/utils/patchDataTableColumns';

/**
 * Render kolom Column dari slot induk AppTable (bukan slot ter-nest).
 * PrimeVue mendaftarkan Column lewat inject $columns saat mount — vnode harus tetap Column asli.
 */
export default {
    name: 'AppTableColumnSlot',
    props: {
        /** Objek slot dari AppTable (useSlots) — wajib agar Column dari modul ter-resolve. */
        forwardSlots: {
            type: Object,
            required: true,
        },
    },
    setup(props) {
        const tableSortEnabled = inject('fwTableSortEnabled', null);

        const sortEnabled = computed(() => {
            if (tableSortEnabled == null) {
                return false;
            }
            return typeof tableSortEnabled === 'object' && 'value' in tableSortEnabled
                ? Boolean(tableSortEnabled.value)
                : Boolean(tableSortEnabled);
        });

        return () => {
            const raw = props.forwardSlots.default?.() ?? [];
            const patched = patchDataTableColumnVNodes(raw, sortEnabled.value);
            if (patched.length === 0) {
                return null;
            }
            if (patched.length === 1) {
                return patched[0];
            }
            return h(Fragment, null, patched);
        };
    },
};
</script>
