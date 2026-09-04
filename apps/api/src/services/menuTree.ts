/**
 * Bangun dan urutkan pohon menu dari baris modul boot (flat → tree).
 */

export type MenuRow = {
    menu: string;
    name: string;
    module_id: string;
    /** Opaque ID untuk URL dispatcher (stabil). */
    slug?: string | null;
    module: string;
    description: string | null;
    icon: string | null;
    active: number;
    onmenu: number;
    onview: string | null;
    sort_order: number;
    meta: unknown;
};

type TreeNode = {
    code: string | null;
    name: string;
    icon?: string | null;
    path_segment_icon?: string;
    module_id?: string;
    /** Opaque ID untuk URL dispatcher — dipakai useApi. */
    slug?: string | null;
    module?: string;
    description?: string | null;
    menu?: string;
    active?: number;
    onmenu?: number;
    onview?: string | null;
    sort_order?: number;
    meta?: unknown;
    children: TreeNode[];
};

function parseFwMenuPathToken(token: string): [string | null, string, string | null] {
    const t = token.trim();
    if (t === '') {
        return [null, '', null];
    }
    const parts = t.split(';');
    const n = parts.length;
    if (n === 1) {
        return [null, parts[0] ?? '', null];
    }
    if (n === 2) {
        const code = parts[0] !== '' ? parts[0]! : null;
        const name = parts[1] ?? '';

        return [code, name, null];
    }
    const code = parts[0] !== '' ? parts[0]! : null;
    const name = parts[1] ?? '';
    const segIcon = parts[2] !== undefined && String(parts[2]).trim() !== '' ? String(parts[2]).trim() : null;

    return [code, name, segIcon];
}

export function buildMenuTree(data: MenuRow[]): TreeNode[] {
    const tree: TreeNode[] = [];

    for (const dt of data) {
        const row = `${dt.menu}/${dt.name}`;
        const pathParts = row.split('//');
        const parentPath = pathParts[0] ?? '';
        let lastMenu = pathParts.length > 1 ? pathParts[1] : null;
        if (lastMenu !== null && String(lastMenu).trim() === '') {
            lastMenu = null;
        }

        const levels = parentPath.split('/').filter((x) => x.length > 0);

        if (lastMenu === null && levels.length > 0) {
            lastMenu = levels.pop() ?? null;
        }

        let current: TreeNode[] = tree;

        for (const level of levels) {
            const [code, name, segIcon] = parseFwMenuPathToken(level);

            let foundIndex: number | null = null;
            for (let i = 0; i < current.length; i++) {
                if (current[i]?.name === name) {
                    foundIndex = i;
                    break;
                }
            }

            if (foundIndex === null) {
                const folderNode: TreeNode = {
                    code,
                    name,
                    icon: segIcon ?? dt.icon,
                    children: [],
                };
                if (segIcon !== null && segIcon !== '') {
                    folderNode.path_segment_icon = segIcon;
                }
                current.push(folderNode);
                foundIndex = current.length - 1;
            } else if (segIcon !== null && segIcon !== '') {
                const node = current[foundIndex];
                if (node) {
                    node.icon = segIcon;
                    node.path_segment_icon = segIcon;
                }
            }

            const idx = foundIndex ?? 0;
            current = current[idx]!.children;
        }

        if (lastMenu) {
            const [code, nameRaw, segIcon] = parseFwMenuPathToken(lastMenu);
            const name = nameRaw !== '' ? nameRaw : code ?? lastMenu;
            const leafIcon = segIcon ?? dt.icon;

            let exists = false;
            for (const node of current) {
                if (node.name === name) {
                    exists = true;
                    break;
                }
            }

            if (!exists) {
                current.push({
                    code,
                    name,
                    module_id: dt.module_id,
                    slug: dt.slug ?? null,
                    module: dt.module,
                    description: dt.description,
                    menu: dt.menu,
                    icon: leafIcon,
                    active: dt.active,
                    onmenu: dt.onmenu,
                    onview: dt.onview,
                    sort_order: dt.sort_order,
                    meta: dt.meta,
                    children: [],
                });
            }
        }
    }

    return tree;
}

/** Nomor token path folder; kosong → paling bawah. */
function folderPathCode(node: TreeNode): number {
    const raw = node.code !== undefined && node.code !== null && node.code !== '' ? Number.parseInt(String(node.code), 10) : 999_999;

    return Number.isFinite(raw) ? raw : 999_999;
}

/** Bandingkan dua folder: nomor token path, lalu nama. */
function compareFolderNodes(a: TreeNode, b: TreeNode): number {
    const codeA = folderPathCode(a);
    const codeB = folderPathCode(b);
    if (codeA === codeB) {
        return String(a.name ?? '').localeCompare(String(b.name ?? ''));
    }

    return codeA - codeB;
}

/** Nilai sort_order leaf; non-numerik dihitung 0. */
function leafSortOrder(node: TreeNode): number {
    const n = Number(node.sort_order);

    return Number.isFinite(n) ? n : 0;
}

/** Bandingkan dua leaf: sort_order kolom DB, lalu nama/label. */
function compareLeafNodes(a: TreeNode, b: TreeNode): number {
    const sa = leafSortOrder(a);
    const sb = leafSortOrder(b);
    if (sa !== sb) {
        return sa - sb;
    }

    return String(a.name ?? '').localeCompare(String(b.name ?? ''));
}

/** Urutkan pohon in-place: folder (nomor path), leaf (sort_order lalu nama). */
export function sortTree(nodes: TreeNode[]): void {
    nodes.sort((a, b) => {
        const aHasChild = a.children.length > 0;
        const bHasChild = b.children.length > 0;

        if (aHasChild && !bHasChild) {
            return -1;
        }
        if (!aHasChild && bHasChild) {
            return 1;
        }
        if (aHasChild && bHasChild) {
            return compareFolderNodes(a, b);
        }

        return compareLeafNodes(a, b);
    });

    for (const node of nodes) {
        if (node.children.length > 0) {
            sortTree(node.children);
        }
    }
}

export function menuRowsToTreePayload(rows: Record<string, unknown>[]): TreeNode[] {
    const asMenu = rows as unknown as MenuRow[];
    const tree = buildMenuTree(asMenu);
    sortTree(tree);

    return tree as unknown as TreeNode[];
}
