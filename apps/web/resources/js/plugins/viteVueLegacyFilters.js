import { VUE_FILTER_NAMES } from '../utils/formatters.js';

const FILTER_SET = new Set(VUE_FILTER_NAMES);

/**
 * Ubah satu ekspresi `value | filterName('arg')` → `filterName(value, 'arg')`.
 * @param {string} expr
 * @returns {string|null} null jika tidak ada pipe filter
 */
function transformPipeExpression(expr) {
    const trimmed = expr.trim();
    const re = /^(.+?)\s*\|\s*(\w+)(?:\((.*)\))?\s*$/s;
    const m = trimmed.match(re);
    if (!m) return null;

    const [, value, filterName, args] = m;
    if (!FILTER_SET.has(filterName)) return null;

    const v = value.trim();
    if (args !== undefined && args !== '') {
        return `${filterName}(${v}, ${args.trim()})`;
    }
    return `${filterName}(${v})`;
}

/**
 * Transform `{{ … | filter }}` dan nilai atribut yang memakai pipe filter.
 * @param {string} chunk
 */
function transformTemplateChunk(chunk) {
    let out = chunk;

    out = out.replace(/\{\{([\s\S]*?)\}\}/g, (full, inner) => {
        const next = transformPipeExpression(inner);
        return next ? `{{ ${next} }}` : full;
    });

    out = out.replace(
        /(:\w+|v-bind:\w+|:\[[\w-]+\])=(["'])([\s\S]*?)\2/g,
        (full, attr, quote, inner) => {
            const next = transformPipeExpression(inner);
            return next ? `${attr}=${quote}${next}${quote}` : full;
        },
    );

    return out;
}

/** Pisahkan blok `<script>` agar tidak ikut ditransform. */
function transformVueSfc(code) {
    const parts = code.split(/(<script\b[\s\S]*?<\/script>)/gi);
    let changed = false;

    const next = parts.map((part, index) => {
        if (index % 2 === 1) return part;
        const transformed = transformTemplateChunk(part);
        if (transformed !== part) changed = true;
        return transformed;
    });

    return changed ? next.join('') : null;
}

/**
 * Plugin Vite: dukung sintaks Vue 2 `{{ x | formatDate('DMY') }}` di file `.vue`.
 */
export function viteVueLegacyFilters() {
    return {
        name: 'vite-vue-legacy-filters',
        enforce: 'pre',
        transform(code, id) {
            if (!id.endsWith('.vue')) return null;
            const next = transformVueSfc(code);
            if (!next) return null;
            return { code: next, map: null };
        },
    };
}
