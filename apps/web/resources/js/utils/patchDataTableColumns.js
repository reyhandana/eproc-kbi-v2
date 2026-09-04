import { cloneVNode, Comment, Fragment, Text, isVNode } from 'vue';
import PrimeColumn from 'primevue/column';

/**
 * @param {import('vue').VNode[]} vnodes
 * @returns {import('vue').VNode[]}
 */
function flattenVNodes(vnodes) {
    const result = [];
    if (!Array.isArray(vnodes)) {
        return result;
    }
    for (const vnode of vnodes) {
        if (!vnode || typeof vnode !== 'object') {
            continue;
        }
        if (vnode.type === Comment) {
            continue;
        }
        if (vnode.type === Text) {
            continue;
        }
        if (vnode.type === Fragment && Array.isArray(vnode.children)) {
            result.push(...flattenVNodes(vnode.children));
            continue;
        }
        result.push(vnode);
    }
    return result;
}

/**
 * @param {import('vue').VNode} vnode
 * @returns {boolean}
 */
function isPrimeColumnVnode(vnode) {
    if (!isVNode(vnode)) {
        return false;
    }
    const t = vnode.type;
    if (t === PrimeColumn) {
        return true;
    }
    if (typeof t === 'object' && t !== null) {
        const name = t.name ?? t.__name;
        return name === 'Column';
    }
    return false;
}

/**
 * Terapkan sortable pada Column children sesuai konfigurasi global (PrimeVue: sortable wajib di Column).
 *
 * @param {import('vue').VNode[]} vnodes
 * @param {boolean} sortEnabled
 * @returns {import('vue').VNode[]}
 */
export function patchDataTableColumnVNodes(vnodes, sortEnabled) {
    return flattenVNodes(vnodes).map((vnode) => {
        if (!isPrimeColumnVnode(vnode)) {
            return vnode;
        }

        const props = vnode.props ?? {};
        const field = props.field;
        let nextSortable = props.sortable;

        if (!sortEnabled) {
            nextSortable = false;
        } else if (props.sortable === false || props.sortable === 'false') {
            nextSortable = false;
        } else if (props.sortable === true || props.sortable === '') {
            nextSortable = true;
        } else if (field != null && String(field) !== '') {
            nextSortable = true;
        } else {
            nextSortable = false;
        }

        if (nextSortable === props.sortable) {
            return vnode;
        }

        return cloneVNode(vnode, { sortable: nextSortable });
    });
}
