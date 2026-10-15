import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { iconSeverityToPrimeflexClass, normalizeIconShape, parseIconField } from '@/utils/iconField';
import { normalizeIconClasses, normalizeMenuIcon } from '@/utils/fwIcons';

/**
 * Cek apakah data modules sudah dalam format tree (nested children)
 * Format baru: [{ code, name, children: [...] }]
 */
export function isTreeFormat(modules) {
    if (!Array.isArray(modules) || modules.length === 0) return false;
    const first = modules[0];
    return first && 'children' in first && Array.isArray(first.children);
}

/**
 * Normalisasi ikon modul/menu (PrimeIcons / Font Awesome / Tabler).
 * Leaf: bullet via CSS; header: ikon dari DB atau default folder.
 */
function getModuleIcon(node) {
    let icon = 'pi pi-fw pi-folder';
    const rawInput = node?.icon;
    const { classNames: stripped } = parseIconField(typeof rawInput === 'string' ? rawInput : String(rawInput ?? ''));
    const raw = normalizeIconClasses(stripped);
    if (raw) {
        if (raw.includes('icon-') && !/\b(ti|pi)\s/i.test(raw)) {
            icon = 'pi pi-fw pi-folder';
        } else {
            icon = raw;
        }
    }
    return normalizeMenuIcon(icon);
}

/**
 * Kelas ikon (ternormalisasi) + warna, severity, bentuk container (plain/circle/rounded).
 *
 * @param {{ icon?: string|null }|null|undefined} nodeOrMod
 * @param {{ menuIconShape?: string }} [options] — bentuk ikon global dari fw_meta (Konfigurasi Tampilan)
 * @returns {{ icon: string, iconShape: string } & { iconStyle?: { color: string }, iconColorClass?: string }}
 */
function getMenuItemIconFields(nodeOrMod, options = {}) {
    const raw = nodeOrMod?.icon;
    const s = typeof raw === 'string' ? raw : raw != null ? String(raw) : '';
    const { classNames, color, severity } = parseIconField(s);
    const icon = getModuleIcon({ ...nodeOrMod, icon: classNames });
    const iconShape = normalizeIconShape(options.menuIconShape ?? 'plain');
    const base = { icon, iconShape };
    if (color) {
        return { ...base, iconStyle: { color } };
    }
    if (severity) {
        const iconColorClass = iconSeverityToPrimeflexClass(severity);
        if (iconColorClass) {
            return { ...base, iconColorClass };
        }
    }
    return base;
}

/**
 * Label tampilan dari token path (`030;Nama` → `Nama`). Tanpa `;` dikembalikan utuh.
 * @param {string|null|undefined} token
 */
export function fwMenuTokenDisplayLabel(token) {
    const parsed = splitMenuPathToken(token);
    const label = String(parsed.label ?? '').trim();
    if (label) {
        return label;
    }
    const sort = String(parsed.sort ?? '').trim();
    if (sort && sort !== '000') {
        return sort;
    }

    return String(token ?? '').trim();
}

/**
 * Label node pohon/menu: selalu teks tanpa nomor urut token.
 */
function getNodeLabel(node) {
    const rawName = node?.name != null ? String(node.name).trim() : '';
    if (rawName) {
        const label = fwMenuTokenDisplayLabel(rawName);
        if (label) {
            return label;
        }
    }
    if (node?.code != null && String(node.code).trim() !== '') {
        return String(node.code).trim();
    }

    return node?.module || node?.description || 'Menu';
}

/** sort_order leaf dari item PanelMenu; non-numerik = 0. */
function panelLeafSortOrder(item) {
    const n = Number(item?.module?.sort_order ?? item?.sort);

    return Number.isFinite(n) ? n : 0;
}

/**
 * Urutan: header (folder) dulu, leaf belakangan.
 * Leaf sesama saudara: sort_order lalu label (selaras sortTree server).
 */
function sortItemsHeaderThenLeaf(items) {
    return [...items].sort((a, b) => {
        const aIsHeader = a.items && a.items.length > 0;
        const bIsHeader = b.items && b.items.length > 0;
        if (aIsHeader && !bIsHeader) return -1;
        if (!aIsHeader && bIsHeader) return 1;
        if (!aIsHeader && !bIsHeader) {
            const sa = panelLeafSortOrder(a);
            const sb = panelLeafSortOrder(b);
            if (sa !== sb) {
                return sa - sb;
            }

            return String(a.label ?? '').localeCompare(String(b.label ?? ''));
        }

        return 0;
    });
}

/**
 * Konversi tree format baru ke PanelMenu model (rekursif)
 * Format: { key, label, icon, items?, command?, url?, class? }
 */
function getOpenAsModal(mod) {
    const onview = (mod?.onview ?? 'tabpanel')?.toString?.() ?? 'tabpanel';
    return onview === 'modal';
}

/**
 * Satu token path (antara `/`): `{nomor};{label};{icon}` — hanya label wajib.
 * Tanpa `;`: seluruh token = label, sort `000`, tanpa ikon.
 * Satu `;`: nomor;label. Dua `;` pertama: nomor;label;icon (ikon PrimeIcons / Font Awesome).
 */
export function splitMenuPathToken(token) {
    const t = String(token ?? '').trim();
    if (!t) {
        return { sort: '000', label: '', icon: null };
    }
    const i1 = t.indexOf(';');
    if (i1 === -1) {
        return { sort: '000', label: t, icon: null };
    }
    const sortPart = t.slice(0, i1).trim();
    const rest = t.slice(i1 + 1);
    const i2 = rest.indexOf(';');
    if (i2 === -1) {
        return { sort: sortPart || '000', label: rest.trim(), icon: null };
    }

    const labelPart = rest.slice(0, i2).trim();
    const iconPart = rest.slice(i2 + 1).trim();

    return {
        sort: sortPart || '000',
        label: labelPart,
        icon: iconPart || null,
    };
}

/**
 * Patch pohon boot/sidebar dari baris fw_modules: `name` = label, `code` = nomor token.
 * Kolom DB `name` boleh tetap `030;Label`; node menu tidak boleh menampilkan token mentah.
 * @param {Record<string, unknown>|null|undefined} row
 */
export function bootModuleSidebarFields(row) {
    if (!row?.module_id) {
        return null;
    }
    const parsed = splitMenuPathToken(row.name);
    const label = String(parsed.label ?? '').trim();
    const sortRaw = String(parsed.sort ?? '').trim();
    const code = sortRaw && sortRaw !== '000' ? sortRaw : null;
    const name = label || code || String(row.name ?? '').trim();

    return {
        module: row.module,
        name,
        code,
        description: row.description,
        menu: row.menu,
        icon: row.icon,
        onview: row.onview,
        sort_order: row.sort_order,
        active: row.active,
        onmenu: row.onmenu,
        meta: row.meta,
    };
}

/**
 * Parse menu string "001;Dashboard/" atau "010;Dev;Ops/020;Sub/"
 * menjadi array path: [{ sort, label }, ...]
 */
export function parseMenuPath(menuStr) {
    if (!menuStr || typeof menuStr !== 'string') {
        return [];
    }

    return menuStr
        .split('/')
        .filter(Boolean)
        .map((seg) => splitMenuPathToken(seg));
}

/**
 * Path menu utuh per baris fw_modules — sama logika PHP ModuleDispatcherController::buildMenuTree:
 * `menu + '/' + name`, pisah `//`, lalu segmen terakhir parent path jadi leaf bila tidak ada `//`.
 * Wajib dipakai saat memfilter modul per folder; `parseMenuPath(mod.menu)` saja memotong leaf
 * bila leaf hanya ada di kolom `name`.
 *
 * @param {{ menu?: string|null, name?: string|null }} mod
 * @returns {{ sort: string, label: string, icon: string|null }[]}
 */
export function parseFwModuleMenuPathSegments(mod) {
    if (!mod || typeof mod !== 'object') {
        return [];
    }
    const row = `${mod.menu ?? ''}/${mod.name ?? ''}`;
    const parts = row.split('//');
    let parentPath = parts[0] ?? '';
    let lastMenu = parts.length > 1 ? parts[1] : null;
    if (lastMenu != null && String(lastMenu).trim() === '') {
        lastMenu = null;
    }
    let levels = parentPath.split('/').filter(Boolean);
    if (lastMenu === null && levels.length > 0) {
        lastMenu = levels.pop() ?? null;
    }
    const folderSegs = levels.map((level) => splitMenuPathToken(level));
    if (lastMenu != null && String(lastMenu).trim() !== '') {
        return [...folderSegs, splitMenuPathToken(lastMenu)];
    }

    return folderSegs;
}

function segmentToFwMenuToken(seg) {
    const sRaw = String(seg?.sort ?? '').trim();
    const sortIsDefault = !sRaw || sRaw === '000';
    const s = sortIsDefault ? '' : sRaw;
    const l = String(seg?.label ?? '').trim();
    const ic = String(seg?.icon ?? '').trim();
    if (!l) {
        return '';
    }
    if (!ic) {
        return s ? `${s};${l}` : l;
    }

    return s ? `${s};${l};${ic}` : `;${l};${ic}`;
}

/**
 * Susun ulang kolom menu + name dari path segmen utuh (mirror baris menu+'/'+name di PHP).
 */
export function fwModulePathSegmentsToMenuAndName(nextSegments) {
    if (!Array.isArray(nextSegments) || nextSegments.length === 0) {
        return null;
    }
    const tokens = nextSegments.map(segmentToFwMenuToken).filter((t) => String(t).trim() !== '');
    if (tokens.length === 0) {
        return null;
    }
    if (tokens.length === 1) {
        return { menu: '', name: tokens[0] };
    }
    const name = tokens[tokens.length - 1];
    const menu = `${tokens.slice(0, -1).join('/')}/`;

    return { menu, name };
}

/** Susun kembali string kolom `menu` dari segmen { sort, label, icon? }. */
export function serializeMenuPath(segments) {
    if (!Array.isArray(segments) || segments.length === 0) {
        return '';
    }

    return `${segments.map((x) => segmentToFwMenuToken(x)).filter(Boolean).join('/')}/`;
}

/**
 * Cocokkan prefix path menu (hitung modul di folder / bulk rename).
 *
 * Identitas folder mengikuti PHP `buildMenuTree`: node digabung hanya dengan `name`, **bukan** `code`.
 * Jadi `010;Developer/…` dan `950;Developer/…` sama di level "Developer"; kode urut tidak dipakai di sini.
 *
 * Yang dibandingkan: **rantai label per kedalaman** (trim), urutan penuh — bukan substring.
 * Contoh: `010;Sample/020;Customer Order/` ≠ `010;Developer/030;Sample/` meski keduanya mengandung teks "Sample".
 */
export function menuSegmentsPrefixMatch(pathSegs, prefixSegs) {
    if (!prefixSegs?.length || !pathSegs?.length || pathSegs.length < prefixSegs.length) {
        return false;
    }
    for (let i = 0; i < prefixSegs.length; i++) {
        const a = pathSegs[i];
        const b = prefixSegs[i];
        if (String(a?.label ?? '').trim() !== String(b?.label ?? '').trim()) {
            return false;
        }
    }

    return true;
}

/** Tampilan satu segmen seperti di DB: "023;Label;dengan;semicolon" */
export function menuPathSegmentDisplay(seg) {
    if (!seg || typeof seg !== 'object') {
        return '';
    }
    if (seg.displayText != null && String(seg.displayText).trim() !== '') {
        return String(seg.displayText).trim();
    }
    const s = String(seg.sort ?? '').trim();
    const l = String(seg.label ?? '').trim();
    if (s && s !== '000') {
        return l ? `${s};${l}` : s;
    }

    return l || '';
}

/**
 * Cocokkan modul dengan kata kunci pratinjau/pencarian menu.
 *
 * - Path dari `parseFwModuleMenuPathSegments` (menu + name, sama PHP): tiap segmen punya display & label.
 * - Kata kunci dipisah spasi: **setiap token** harus muncul di salah satu haystack (display segmen, label,
 *   module_id, module, name, description, atau baris menu/name mentah) — bukan sekadar `menu.includes(q)` tunggal.
 *   Contoh: "developer sample" mengenai modul di bawah Developer → Sample, bukan hanya "Sample" di akar.
 *
 * @param {{ menu?: string|null, name?: string|null, module_id?: string, module?: string, description?: string }} mod
 */
export function fwModuleMatchesMenuPreviewKeyword(mod, rawKeyword) {
    const k = String(rawKeyword ?? '').trim().toLowerCase();
    if (!k) {
        return true;
    }
    const tokens = k.split(/\s+/).filter(Boolean);
    const segs = parseFwModuleMenuPathSegments(mod);
    const disp = segs.map((s) => menuPathSegmentDisplay(s).toLowerCase());
    const labels = segs.map((s) => String(s.label ?? '').trim().toLowerCase()).filter(Boolean);
    const icons = segs.map((s) => String(s.icon ?? '').trim().toLowerCase()).filter(Boolean);
    const modFields = [mod.module_id, mod.module, mod.name, mod.description].map((x) => String(x ?? '').toLowerCase());
    const menuNameRow = `${String(mod.menu ?? '').toLowerCase()}/${String(mod.name ?? '').toLowerCase()}`;
    const haystacks = [...disp, ...labels, ...icons, ...modFields, menuNameRow];

    return tokens.every((token) => haystacks.some((h) => h.includes(token)));
}

/**
 * Segmen path agar selaras dengan parseMenuPath() untuk folder header (pratinjau code-module).
 *
 * @param {{ code?: string|null, name?: string|null, pathSegmentIcon?: string|null, path_segment_icon?: string|null }} node
 * @returns {{ sort: string, label: string, icon: string|null, displayText: string }}
 */
export function treePathSegmentFromFolderNode(node) {
    const codeRaw = node?.code != null && String(node.code).trim() !== '' ? String(node.code).trim() : '';
    const nameRaw = node?.name != null && String(node.name).trim() !== '' ? String(node.name).trim() : '';
    const rawPathIcon = node?.pathSegmentIcon ?? node?.path_segment_icon;
    const iconRaw =
        rawPathIcon != null && String(rawPathIcon).trim() !== '' ? String(rawPathIcon).trim() : null;
    let sort;
    let label;
    if (nameRaw !== '') {
        sort = codeRaw || '000';
        label = nameRaw;
    } else if (codeRaw !== '') {
        sort = '000';
        label = codeRaw;
    } else {
        sort = '000';
        label = '';
    }
    const base = { sort, label, icon: iconRaw };

    return { ...base, displayText: menuPathSegmentDisplay(base) };
}

function treeLeafClass(node, activeId, onlySidebarVisible) {
    const muted =
        !onlySidebarVisible && (Number(node.active) === 0 || Number(node.onmenu) === 0);
    return [
        'fw-menuitem-leaf',
        muted ? 'code-module-menu-preview-muted' : undefined,
        activeId === node.module_id ? 'fw-menuitem-active' : undefined,
    ]
        .filter(Boolean)
        .join(' ');
}

function buildTreeLeafMod(node) {
    return {
        module_id: node.module_id,
        module: node.module,
        name: node.name,
        description: node.description,
        menu: node.menu,
        icon: node.icon,
        onview: node.onview,
        active: node.active,
        onmenu: node.onmenu,
        sort_order: node.sort_order,
        meta: node.meta,
    };
}

/**
 * Mirror PHP ModuleDispatcherController::buildMenuTree — susunan sama dengan boot `/api/fw/boot`.
 *
 * @param {object[]} data baris fw_modules (menu, name, module_id, …)
 * @returns {object[]} pohon { code, name, icon?, children, module_id?, … }
 */
export function flatModulesToFwMenuTree(data) {
    const tree = [];
    if (!Array.isArray(data) || data.length === 0) {
        return tree;
    }

    for (const dt of data) {
        const row = `${dt.menu ?? ''}/${dt.name ?? ''}`;
        const parts = row.split('//');
        const parentPath = parts[0];
        let lastMenu = parts.length > 1 ? parts[1] : null;
        if (lastMenu != null && String(lastMenu).trim() === '') {
            lastMenu = null;
        }
        let levels = parentPath.split('/').filter(Boolean);

        if (lastMenu === null && levels.length > 0) {
            lastMenu = levels.pop();
        }

        let current = tree;

        for (const level of levels) {
            const parsed = splitMenuPathToken(level);
            const code = parsed.sort === '000' ? null : parsed.sort;
            const name = parsed.label || null;
            const segIcon = parsed.icon;

            let foundIndex = null;
            for (let i = 0; i < current.length; i++) {
                if (current[i].name === name) {
                    foundIndex = i;
                    break;
                }
            }

            if (foundIndex === null) {
                current.push({
                    code,
                    name,
                    icon: segIcon ?? dt.icon,
                    ...(segIcon ? { pathSegmentIcon: segIcon } : {}),
                    children: [],
                });
                foundIndex = current.length - 1;
            } else if (segIcon) {
                current[foundIndex].icon = segIcon;
                current[foundIndex].pathSegmentIcon = segIcon;
            }

            current = current[foundIndex].children;
        }

        if (lastMenu) {
            const parsed = splitMenuPathToken(lastMenu);
            const code = parsed.sort !== '000' ? parsed.sort : null;
            let name = parsed.label?.trim() || null;
            name = name || code || String(lastMenu).trim();
            const leafIcon = parsed.icon ?? dt.icon;

            let exists = false;
            for (const n of current) {
                if (n.name === name) {
                    exists = true;
                    break;
                }
            }

            if (!exists) {
                current.push({
                    code,
                    name,
                    module_id: dt.module_id,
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

/** Nomor token path folder; kosong / NaN → paling bawah. */
function fwFolderPathCode(node) {
    const hasCode = Object.prototype.hasOwnProperty.call(node, 'code') && node.code != null && String(node.code) !== '';
    const parsed = hasCode ? parseInt(String(node.code), 10) : 999999;

    return Number.isNaN(parsed) ? 999999 : parsed;
}

/** sort_order leaf; non-numerik = 0. */
function fwLeafSortOrder(node) {
    const n = Number(node.sort_order);

    return Number.isFinite(n) ? n : 0;
}

/** Mirror PHP/server sortTree — mutasi in-place. Folder: nomor path; leaf: sort_order lalu nama. */
export function sortFwMenuTree(nodes) {
    if (!Array.isArray(nodes) || nodes.length === 0) {
        return;
    }

    nodes.sort((a, b) => {
        const aHasChild = a.children && a.children.length > 0;
        const bHasChild = b.children && b.children.length > 0;
        if (aHasChild && !bHasChild) {
            return -1;
        }
        if (!aHasChild && bHasChild) {
            return 1;
        }
        if (aHasChild && bHasChild) {
            const na = fwFolderPathCode(a);
            const nb = fwFolderPathCode(b);
            if (na === nb) {
                return String(a.name ?? '').localeCompare(String(b.name ?? ''));
            }

            return na - nb;
        }

        const sa = fwLeafSortOrder(a);
        const sb = fwLeafSortOrder(b);
        if (sa !== sb) {
            return sa - sb;
        }

        return String(a.name ?? '').localeCompare(String(b.name ?? ''));
    });

    for (const node of nodes) {
        if (node.children && node.children.length > 0) {
            sortFwMenuTree(node.children);
        }
    }
}

function treeToPanelMenu(nodes, openModuleFn, activeModuleId, path = '', options = {}, parentPathSegments = []) {
    if (!Array.isArray(nodes)) return [];

    const onlySidebarVisible = options.onlySidebarVisible !== false;
    const activeId = activeModuleId?.value ?? null;

    const mapped = nodes
        .map((node, idx) => {
            const key = path ? `${path}_${idx}_${node.code}` : `node_${idx}_${node.code}`;
            const label = getNodeLabel(node);
            const iconFields = getMenuItemIconFields(node, options);
            const children = node.children;
            const childParentSegs = [...parentPathSegments, treePathSegmentFromFolderNode(node)];

            if (children && children.length > 0) {
                let items = treeToPanelMenu(children, openModuleFn, activeModuleId, key, options, childParentSegs);
                const visibleItems = items.filter(Boolean);
                const showSelfLeaf =
                    !!node.module_id &&
                    (onlySidebarVisible ? node.active !== 0 && node.onmenu !== 0 : true);
                if (visibleItems.length === 0 && !node.module_id) {
                    return null;
                }
                if (showSelfLeaf) {
                    const mod = buildTreeLeafMod(node);
                    const selfLeaf = {
                        key: `${key}_self`,
                        label: getNodeLabel(node),
                        ...getMenuItemIconFields(node, options),
                        module_id: node.module_id,
                        command: ({ originalEvent, item }) => {
                            originalEvent?.preventDefault?.();
                            const m = item?.module ?? mod;
                            openModuleFn?.(m, getOpenAsModal(m));
                        },
                        url: '#',
                        module: mod,
                        class: treeLeafClass(node, activeId, onlySidebarVisible) || undefined,
                        menuTreeKind: 'leaf',
                    };
                    items = [selfLeaf, ...visibleItems];
                } else if (visibleItems.length === 0) {
                    return null;
                } else {
                    items = visibleItems;
                }
                const singleChild = items[0];
                const isLeaf = singleChild.module_id && singleChild.module_id !== '';
                // Jangan hoist leaf tunggal bila folder sudah eksplisit di path menu (di bawah brand section).
                // Tanpa ini, "Procurement Stage" hilang bila user hanya punya akses ke satu modul tahap.
                if (items.length === 1 && isLeaf && parentPathSegments.length === 0) {
                    if (!singleChild.menuTreeKind) {
                        singleChild.menuTreeKind = 'leaf';
                    }
                    return singleChild;
                }
                return {
                    key,
                    label,
                    ...iconFields,
                    class: 'fw-menuitem-header',
                    items: sortItemsHeaderThenLeaf(items),
                    menuTreeKind: 'header',
                    folderPathSegments: childParentSegs,
                };
            }

            if (node.module_id) {
                const mod = buildTreeLeafMod(node);
                if (onlySidebarVisible && (node.active === 0 || node.onmenu === 0)) {
                    return null;
                }
                const itemClass = treeLeafClass(node, activeId, onlySidebarVisible) || undefined;
                return {
                    key,
                    label,
                    ...iconFields,
                    module_id: node.module_id,
                    command: ({ originalEvent, item }) => {
                        originalEvent?.preventDefault?.();
                        const m = item?.module ?? mod;
                        openModuleFn?.(m, getOpenAsModal(m));
                    },
                    url: '#',
                    module: mod,
                    class: itemClass || undefined,
                    menuTreeKind: 'leaf',
                };
            }

            return null;
        })
        .filter(Boolean);

    return sortItemsHeaderThenLeaf(mapped);
}

/**
 * Konversi tree ke sections: parent level pertama (non-leaf) jadi header/brand
 * Format: [{ header: string, items: PanelMenuItem[] }]
 *
 * @param {{ onlySidebarVisible?: boolean, orphanSectionHeader?: string }} [options]
 *        orphanSectionHeader = judul box untuk modul tanpa grup (root leaf); default 'APLIKASI'
 */
export function treeToMenuSections(nodes, openModuleFn, activeModuleId, options = {}) {
    if (!Array.isArray(nodes)) return [];
    const sections = [];
    const standaloneItems = [];
    const orphanHeader = options.orphanSectionHeader ?? 'APLIKASI';

    for (const node of nodes) {
        const hasChildren = node.children && node.children.length > 0;
        const isLeaf = !!node.module_id;

        if (isLeaf) {
            const items = treeToPanelMenu([node], openModuleFn, activeModuleId, '', options, []);
            standaloneItems.push(...items);
        } else if (hasChildren) {
            const baseSegs = [treePathSegmentFromFolderNode(node)];
            const items = treeToPanelMenu(node.children, openModuleFn, activeModuleId, `sec_${node.code}`, options, baseSegs);
            if (items.length > 0) {
                const label = getNodeLabel(node);
                const pathSegIcon = node.pathSegmentIcon ?? node.path_segment_icon ?? null;
                const brandIcon =
                    pathSegIcon != null && String(pathSegIcon).trim() !== ''
                        ? getMenuItemIconFields({ icon: String(pathSegIcon).trim() }, options)
                        : null;
                /** Metadata untuk tombol gerigi di baris brand (bukan lagi baris PanelMenu). */
                const sectionBrand = {
                    key: `rootbrand_${sections.length}_${String(node.code ?? 'x')}_${String(node.name ?? label ?? '')}`,
                    label,
                    menuTreeKind: 'header',
                    folderPathSegments: [...baseSegs],
                    brandIconClass: brandIcon?.icon ?? null,
                    brandIconStyle: brandIcon?.iconStyle ?? null,
                    brandIconColorClass: brandIcon?.iconColorClass ?? null,
                    brandIconShape: brandIcon?.iconShape ?? 'plain',
                };
                sections.push({ header: label, items, sectionBrand });
            }
        }
    }

    /** Modul tanpa brand/header di akar pohon — selalu di bagian bawah (satu box brand). */
    if (standaloneItems.length > 0) {
        sections.push({ header: orphanHeader, items: standaloneItems, sectionBrand: null });
    }

    return sections;
}

/**
 * Build PanelMenu model dari modules (format lama: flat array)
 *
 * @param {{ onlySidebarVisible?: boolean }} [options] onlySidebarVisible=false → tampilkan semua modul; item non-sidebar diberi kelas tambahan (konsumen bisa style via :deep)
 */
function flatToPanelMenu(modules, openModuleFn, activeModuleId, options = {}) {
    const onlySidebarVisible = options.onlySidebarVisible !== false;
    const filtered = onlySidebarVisible
        ? modules.filter((m) => m.active !== 0 && m.onmenu !== 0)
        : [...modules];
    if (filtered.length === 0) return [];

    const rootMap = new Map();
    const activeId = activeModuleId?.value ?? null;

    function ensureFolder(map, segKey, seg, parentPathSegments) {
        if (!map.has(segKey)) {
            const pathSeg = {
                sort: seg.sort,
                label: seg.label,
                icon: seg.icon ?? null,
                displayText: menuPathSegmentDisplay(seg),
            };
            const pathSegments = [...parentPathSegments, pathSeg];
            map.set(segKey, {
                key: segKey,
                label: seg.label,
                sort: seg.sort,
                items: [],
                children: new Map(),
                pathSegments,
            });
        }

        return map.get(segKey);
    }

    for (const mod of filtered) {
        const path = parseMenuPath(mod.menu);
        if (path.length === 0) {
            rootMap.set(`mod_${mod.module_id}`, {
                key: `mod_${mod.module_id}`,
                label: fwMenuTokenDisplayLabel(mod.name),
                ...getMenuItemIconFields(mod, options),
                sort: mod.sort_order ?? 999,
                module: mod,
                menuTreeKind: 'leaf',
            });
            continue;
        }

        let currentMap = rootMap;
        let parentKey = '';
        let parentPathSegments = [];

        for (let i = 0; i < path.length; i++) {
            const seg = path[i];
            const segKey = parentKey ? `${parentKey}_${seg.sort};${seg.label}` : `${seg.sort};${seg.label}`;
            const isLeaf = i === path.length - 1;

            if (isLeaf && path.length === 1) {
                rootMap.set(`mod_${mod.module_id}`, {
                    key: `mod_${mod.module_id}`,
                    label: fwMenuTokenDisplayLabel(mod.name),
                    ...getMenuItemIconFields(mod, options),
                    sort: mod.sort_order ?? 999,
                    module: mod,
                    menuTreeKind: 'leaf',
                    command: ({ originalEvent, item }) => {
                        originalEvent?.preventDefault?.();
                        const m = item?.module ?? mod;
                        openModuleFn?.(m, getOpenAsModal(m));
                    },
                    url: '#',
                });
                continue;
            }

            if (isLeaf) {
                const folder = ensureFolder(currentMap, segKey, seg, parentPathSegments);
                const item = {
                    key: `mod_${mod.module_id}`,
                    label: fwMenuTokenDisplayLabel(mod.name),
                    ...getMenuItemIconFields(mod, options),
                    sort: mod.sort_order ?? 999,
                    module: mod,
                    menuTreeKind: 'leaf',
                    command: ({ originalEvent, item }) => {
                        originalEvent?.preventDefault?.();
                        const m = item?.module ?? mod;
                        openModuleFn?.(m, getOpenAsModal(m));
                    },
                    url: '#',
                };
                folder.items.push(item);
            } else {
                const folder = ensureFolder(currentMap, segKey, seg, parentPathSegments);
                currentMap = folder.children;
                parentKey = segKey;
                parentPathSegments = folder.pathSegments;
            }
        }
    }

    function flattenToItems(map) {
        const arr = Array.from(map.values());
        arr.sort((a, b) => {
            const sortA = a.sort ?? a.module?.sort_order ?? '999';
            const sortB = b.sort ?? b.module?.sort_order ?? '999';
            return String(sortA).localeCompare(String(sortB));
        });
        const isActive = (key) => activeId && key === `mod_${activeId}`;

        const mapped = arr.map((node) => {
            if (node.module) {
                const mod = node.module;
                const muted =
                    !onlySidebarVisible &&
                    (Number(mod.active) === 0 || Number(mod.onmenu) === 0);
                const itemClass = [
                    'fw-menuitem-leaf',
                    muted ? 'code-module-menu-preview-muted' : undefined,
                    isActive(node.key) ? 'fw-menuitem-active' : undefined,
                ]
                    .filter(Boolean)
                    .join(' ');
                return {
                    key: node.key,
                    label: node.label,
                    icon: node.icon,
                    iconShape: normalizeIconShape(options.menuIconShape ?? node.iconShape ?? 'plain'),
                    ...(node.iconStyle ? { iconStyle: node.iconStyle } : {}),
                    ...(node.iconColorClass ? { iconColorClass: node.iconColorClass } : {}),
                    module_id: node.module?.module_id,
                    command: node.command,
                    url: node.url,
                    module: node.module,
                    class: itemClass || undefined,
                    menuTreeKind: 'leaf',
                };
            }
            const childFolders = node.children?.size ? flattenToItems(node.children) : [];
            const directItems = (node.items || [])
                .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
                .map(({ key, label, icon, iconShape, iconStyle, iconColorClass, command, url, module, menuTreeKind }) => {
                    const muted =
                        !onlySidebarVisible &&
                        module &&
                        (Number(module.active) === 0 || Number(module.onmenu) === 0);
                    const itemClass = [
                        'fw-menuitem-leaf',
                        muted ? 'code-module-menu-preview-muted' : undefined,
                        isActive(key) ? 'fw-menuitem-active' : undefined,
                    ]
                        .filter(Boolean)
                        .join(' ');
                    return {
                        key,
                        label,
                        icon,
                        iconShape: normalizeIconShape(options.menuIconShape ?? iconShape ?? 'plain'),
                        ...(iconStyle ? { iconStyle } : {}),
                        ...(iconColorClass ? { iconColorClass } : {}),
                        module_id: module?.module_id,
                        command,
                        url,
                        module,
                        class: itemClass || undefined,
                        menuTreeKind: menuTreeKind ?? 'leaf',
                    };
                });
            const items = sortItemsHeaderThenLeaf([...childFolders, ...directItems]);
            if (items.length === 0) return null;
            const lastSeg = node.pathSegments?.length ? node.pathSegments[node.pathSegments.length - 1] : null;
            const folderIconFields = getMenuItemIconFields(
                {
                    icon: lastSeg?.icon != null ? String(lastSeg.icon).trim() : null,
                },
                options,
            );
            return {
                key: node.key,
                label: node.label,
                ...folderIconFields,
                class: 'fw-menuitem-header',
                items,
                menuTreeKind: 'header',
                folderPathSegments: node.pathSegments ?? [],
            };
        })
        .filter(Boolean);

        return sortItemsHeaderThenLeaf(mapped);
    }

    return sortItemsHeaderThenLeaf(flattenToItems(rootMap));
}

/**
 * Flat format → sections (group by first path segment)
 */
function flatToMenuSections(modules, openModuleFn, activeModuleId, options = {}) {
    const items = flatToPanelMenu(modules, openModuleFn, activeModuleId, options);
    if (items.length === 0) return [];
    return [{ header: 'MENU', items }];
}

/**
 * Pratinjau menu dari daftar modul flat (mis. hasil API fw_modules), struktur sama dengan sidebar format flat.
 *
 * @param {object[]} flatModules
 * @param {Function} openModuleFn (mod, asModal?) => void
 * @param {import('vue').Ref|import('vue').ComputedRef|null} activeModuleId
 * @param {{ onlySidebarVisible?: boolean }} [options]
 * @returns {{ header: string, items: object[] }[]}
 */
export function buildMenuSectionsFromFlatModules(flatModules, openModuleFn, activeModuleId, options = {}) {
    if (!Array.isArray(flatModules) || flatModules.length === 0) {
        return [];
    }

    return flatToMenuSections(flatModules, openModuleFn, activeModuleId, options);
}

/**
 * Pohon menu seperti boot: flatModulesToFwMenuTree + sortFwMenuTree + treeToMenuSections.
 * Dipakai pratinjau "semua modul" agar leveling sama SidebarLeft.
 */
export function buildMenuSectionsFromFlatFwModules(flatModules, openModuleFn, activeModuleId, options = {}) {
    if (!Array.isArray(flatModules) || flatModules.length === 0) {
        return [];
    }
    const tree = flatModulesToFwMenuTree(flatModules);
    sortFwMenuTree(tree);

    return treeToMenuSections(tree, openModuleFn, activeModuleId, options);
}

/**
 * Sumber yang sama dengan SidebarLeft: tree dari boot atau flat legacy.
 */
export function buildMenuSectionsFromAuthModules(modules, openModuleFn, activeModuleId, options = {}) {
    if (!Array.isArray(modules) || modules.length === 0) {
        return [];
    }
    if (isTreeFormat(modules)) {
        return treeToMenuSections(modules, openModuleFn, activeModuleId, options);
    }

    return flatToMenuSections(modules, openModuleFn, activeModuleId, options);
}

/**
 * Build menu sections dari modules
 * Parent level pertama (non-leaf) jadi header/brand seperti referensi Poseidon
 * Return: { menuSections: [{ header, items }] }
 *
 * @param {Function} openModuleFn - callback saat item diklik
 * @param {import('vue').ComputedRef<string|null>} [activeModuleId] - module_id yang sedang aktif (untuk highlight)
 */
export function useMenuTree(openModuleFn, activeModuleId = null) {
    const auth = useAuthStore();

    /** Bentuk ikon sidebar global — `fw_meta.ui-sidebar-icon-shape`. */
    const menuIconShape = computed(() =>
        normalizeIconShape(auth.config?.ui_sidebar_icon_shape ?? 'plain'),
    );

    const menuSections = computed(() => {
        const modules = auth.modules || [];
        if (modules.length === 0) return [];

        const treeOpts = { onlySidebarVisible: true, menuIconShape: menuIconShape.value };

        if (isTreeFormat(modules)) {
            return treeToMenuSections(modules, openModuleFn, activeModuleId, treeOpts);
        }

        return flatToMenuSections(modules, openModuleFn, activeModuleId, treeOpts);
    });

    /** @deprecated Gunakan menuSections. Tetap ada untuk backward compat. */
    const menuItems = computed(() => {
        const sections = menuSections.value;
        return sections.flatMap((s) => s.items);
    });

    return { menuSections, menuItems, menuIconShape };
}
