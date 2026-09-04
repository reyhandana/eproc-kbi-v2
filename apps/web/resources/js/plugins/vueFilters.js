import { vueFilters, VUE_FILTER_NAMES } from '@/utils/formatters.js';

export { VUE_FILTER_NAMES };

/**
 * Registrasi formatter sebagai globalProperties agar template bisa memanggil
 * `formatDate(x, 'DMY')` tanpa import (setelah transform `|` dari Vite).
 */
export function installVueFilters(app) {
    app.config.globalProperties.$filters = vueFilters;

    for (const [name, fn] of Object.entries(vueFilters)) {
        app.config.globalProperties[name] = fn;
    }
}
