/**
 * Perhitungan nomor dan jalur katalog item.
 * Dipakai master-item dan picklist transaksi; bukan logika satu modul.
 */

/** Jenis baris katalog: kelompok (folder) atau item yang bisa dipilih di transaksi. */
export type ItemTipe = 'kelompok' | 'item';

/** Acuan simpul untuk nomor, siklus, dan filter. */
export type ItemNodeRef = {
    item_id: string;
    parent_item_id: string | null;
    item_urut: number;
    item_nama: string;
    item_kode: string;
    jenis_pengadaan_id?: string | null;
    jenis_pengadaan_nama?: string | null;
    item_satuan?: string | null;
    item_nomor?: string;
    item_jalur?: string;
};

/** Simpul TreeTable: data baris + anak. */
export type ItemTreeNode<T> = {
    key: string;
    data: T & { item_nomor: string };
    children: ItemTreeNode<T>[];
};

/** Induk kosong atau tidak valid menjadi null. */
export function parentKey(row: { parent_item_id?: unknown }): string | null {
    if (row.parent_item_id == null) return null;
    const id = String(row.parent_item_id).trim();
    return id === '' ? null : id;
}

/** Urutan saudara: nomor urut, lalu nama, lalu kode. */
export function siblingRank(a: ItemNodeRef, b: ItemNodeRef): number {
    const urut = Number(a.item_urut ?? 0) - Number(b.item_urut ?? 0);
    if (urut !== 0) return urut;
    const nama = String(a.item_nama ?? '').localeCompare(String(b.item_nama ?? ''), 'id');
    if (nama !== 0) return nama;
    return String(a.item_kode ?? '').localeCompare(String(b.item_kode ?? ''), 'id');
}

/** Bandingkan nomor tampilan 1, 1.1, 1.2, 1.10, 2. */
export function compareNomor(a: string, b: string): number {
    const pa = String(a ?? '').split('.').map((part) => Number(part));
    const pb = String(b ?? '').split('.').map((part) => Number(part));
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i += 1) {
        const da = Number.isFinite(pa[i]) ? pa[i] : -1;
        const db = Number.isFinite(pb[i]) ? pb[i] : -1;
        if (da !== db) return da - db;
    }
    return 0;
}

/** Urutan tampilan jenis yang sudah dipakai produk. Jenis lain mengikuti di belakang, menurut nama. */
const JENIS_NAMA_AWAL = ['Barang', 'Pekerjaan Konstruksi', 'Jasa Lainnya', 'Jasa Konsultansi'];

/** Bandingkan nama jenis: empat jenis baku dulu, sisanya alfabet. */
export function compareJenisNama(a: string, b: string): number {
    const rank = (name: string) => {
        const index = JENIS_NAMA_AWAL.indexOf(String(name ?? '').trim());
        return index === -1 ? 50 : index;
    };
    const delta = rank(a) - rank(b);
    if (delta !== 0) return delta;
    return String(a ?? '').localeCompare(String(b ?? ''), 'id');
}

/** Peta id → nomor 1 / 1.1 / 1.1.1 dari seluruh pohon (bukan dari hasil filter). */
export function buildItemNomorMap(
    rows: ItemNodeRef[],
    jenisOrder?: Array<{ jenis_pengadaan_id: string }>,
): Map<string, string> {
    const ids = new Set(rows.map((row) => String(row.item_id)));
    const byParent = new Map<string, ItemNodeRef[]>();
    for (const row of rows) {
        const pid = parentKey(row);
        const key = pid && ids.has(pid) ? pid : '';
        const list = byParent.get(key) ?? [];
        list.push(row);
        byParent.set(key, list);
    }
    for (const list of byParent.values()) {
        list.sort(siblingRank);
    }
    const nomor = new Map<string, string>();
    const jenisIndex = new Map((jenisOrder ?? []).map((jenis, index) => [String(jenis.jenis_pengadaan_id), String(index + 1)]));
    const walk = (key: string, prefix: string) => {
        const kids = byParent.get(key) ?? [];
        if (key === '' && jenisIndex.size > 0) {
            const buckets = new Map<string, ItemNodeRef[]>();
            for (const row of kids) {
                const jenisId = String(row.jenis_pengadaan_id ?? '');
                const bucket = jenisIndex.has(jenisId) ? jenisId : '';
                const list = buckets.get(bucket) ?? [];
                list.push(row);
                buckets.set(bucket, list);
            }
            const ordered = [
                ...(jenisOrder ?? []).map((jenis) => String(jenis.jenis_pengadaan_id)).filter((id) => buckets.has(id)),
                ...(buckets.has('') ? [''] : []),
            ];
            for (const jenisId of ordered) {
                const jenisPrefix = jenisIndex.get(jenisId) ?? '';
                (buckets.get(jenisId) ?? []).forEach((row, index) => {
                    const id = String(row.item_id);
                    const local = String(index + 1);
                    const label = jenisPrefix ? `${jenisPrefix}.${local}` : local;
                    nomor.set(id, label);
                    walk(id, label);
                });
            }
            return;
        }
        kids.forEach((row, index) => {
            const id = String(row.item_id);
            const label = prefix ? `${prefix}.${index + 1}` : String(index + 1);
            nomor.set(id, label);
            walk(id, label);
        });
    };
    walk('', '');
    return nomor;
}

/** Salin baris dengan nomor stabil dari pohon lengkap. Bila urutan jenis diisi, akar memakai awalan jenis (1.1, 2.1). */
export function withItemNomor<T extends ItemNodeRef>(
    rows: T[],
    jenisOrder?: Array<{ jenis_pengadaan_id: string }>,
): Array<T & { item_nomor: string }> {
    const nomor = buildItemNomorMap(rows, jenisOrder);
    return rows.map((row) => ({
        ...row,
        item_nomor: nomor.get(String(row.item_id)) ?? '',
    }));
}

/** Id keturunan, tidak termasuk simpul itu sendiri. */
export function descendantIds(rows: ItemNodeRef[], itemId: string): Set<string> {
    const children = new Map<string, string[]>();
    for (const row of rows) {
        const pid = parentKey(row);
        if (!pid) continue;
        const list = children.get(pid) ?? [];
        list.push(String(row.item_id));
        children.set(pid, list);
    }
    const out = new Set<string>();
    const stack = [...(children.get(itemId) ?? [])];
    while (stack.length > 0) {
        const cur = stack.pop();
        if (!cur || out.has(cur)) continue;
        out.add(cur);
        for (const child of children.get(cur) ?? []) stack.push(child);
    }
    return out;
}

/** Induk menunjuk diri sendiri atau ke bawah cabangnya. */
export function parentCreatesCycle(rows: ItemNodeRef[], itemId: string | null, parentId: string | null): boolean {
    if (!parentId) return false;
    if (itemId && parentId === itemId) return true;
    if (!itemId) return false;
    return descendantIds(rows, itemId).has(parentId);
}

/** Pertahankan baris yang lolos plus seluruh leluhurnya agar pohon tetap tersambung. */
export function keepWithAncestors<T extends ItemNodeRef>(rows: T[], match: (row: T) => boolean): T[] {
    const byId = new Map(rows.map((row) => [String(row.item_id), row]));
    const keep = new Set<string>();
    for (const row of rows) {
        if (!match(row)) continue;
        let cur: T | undefined = row;
        const guard = new Set<string>();
        while (cur && !guard.has(String(cur.item_id))) {
            const id = String(cur.item_id);
            guard.add(id);
            keep.add(id);
            const pid = parentKey(cur);
            cur = pid ? byId.get(pid) : undefined;
        }
    }
    return rows.filter((row) => keep.has(String(row.item_id)));
}

/** Nomor seperti 1 atau 1.1.1 (bukan teks bebas). */
function isNomorKeyword(keyword: string): boolean {
    return /^\d+(\.\d+)*$/.test(keyword);
}

/** Cocokkan nomor persis atau cabang di bawahnya (1.1 mencakup 1.1.1, bukan 1.10). */
function nomorHit(nomor: string, keyword: string): boolean {
    if (!isNomorKeyword(keyword)) return false;
    return nomor === keyword || nomor.startsWith(`${keyword}.`);
}

/** Saring jenis dan kata kunci tanpa mengubah nomor yang sudah dihitung. */
export function filterItemRows<T extends ItemNodeRef>(
    rows: T[],
    opts: { jenisId?: string | null; keyword?: string } = {},
): T[] {
    const jenisId = String(opts.jenisId ?? '').trim();
    let list = rows;
    if (jenisId !== '') {
        list = keepWithAncestors(rows, (row) => String(row.jenis_pengadaan_id ?? '') === jenisId);
    }
    const keyword = String(opts.keyword ?? '').trim().toLowerCase();
    if (keyword === '') return list;
    return keepWithAncestors(list, (row) => matchItemKeyword(row, keyword));
}

/** Susun TreeTable. Nomor yang sudah ada tidak dihitung ulang (supaya filter tidak mengubah 2 menjadi 1). */
export function buildItemTree<T extends ItemNodeRef>(rows: T[]): ItemTreeNode<T>[] {
    const numbered = rows.some((row) => !String(row.item_nomor ?? '').trim())
        ? withItemNomor(rows)
        : rows.map((row) => ({ ...row, item_nomor: String(row.item_nomor ?? '') }));
    const byId = new Map<string, ItemTreeNode<T>>();
    for (const row of numbered) {
        const id = String(row.item_id);
        byId.set(id, { key: id, data: row, children: [] });
    }
    const roots: ItemTreeNode<T>[] = [];
    for (const row of numbered) {
        const id = String(row.item_id);
        const node = byId.get(id);
        if (!node) continue;
        const pid = parentKey(row);
        if (pid && pid !== id && byId.has(pid)) {
            byId.get(pid)?.children.push(node);
        } else {
            roots.push(node);
        }
    }
    const sortNodes = (nodes: ItemTreeNode<T>[]) => {
        nodes.sort((a, b) => compareNomor(a.data.item_nomor, b.data.item_nomor) || siblingRank(a.data, b.data));
        for (const node of nodes) sortNodes(node.children);
    };
    sortNodes(roots);
    return roots;
}

/** Kunci TreeTable yang punya anak, supaya cabang terbuka saat daftar dimuat. */
export function expandedKeysOf<T>(nodes: ItemTreeNode<T>[]): Record<string, boolean> {
    const keys: Record<string, boolean> = {};
    const walk = (list: ItemTreeNode<T>[]) => {
        for (const node of list) {
            if (node.children.length > 0) {
                keys[node.key] = true;
                walk(node.children);
            }
        }
    };
    walk(nodes);
    return keys;
}

/** Urutan berikutnya di antara saudara (1 bila belum ada). */
export function nextSiblingUrut(rows: ItemNodeRef[], parentId: string | null): number {
    let max = 0;
    let any = false;
    for (const row of rows) {
        const pid = parentKey(row);
        const same = parentId == null ? pid == null : pid === parentId;
        if (!same) continue;
        any = true;
        max = Math.max(max, Number(row.item_urut ?? 0));
    }
    if (!any) return 1;
    return max + 1;
}

/** Nama leluhur dari atas ke induk langsung, dipisah ›. */
function jalurLeluhur(byId: Map<string, ItemNodeRef>, row: { parent_item_id?: unknown }): string {
    const names: string[] = [];
    let pid = parentKey(row);
    const guard = new Set<string>();
    while (pid && !guard.has(pid)) {
        guard.add(pid);
        const parent = byId.get(pid);
        if (!parent) break;
        const nama = String(parent.item_nama ?? '').trim();
        if (nama) names.unshift(nama);
        pid = parentKey(parent);
    }
    return names.join(' › ');
}

/**
 * Tempel nomor stabil dan jalur leluhur.
 * `refs` adalah pohon lengkap; `rows` boleh subset (hasil saring jenis/kata kunci).
 */
export function stampItemTreeRows<T extends Record<string, unknown>>(
    rows: T[],
    refs: ItemNodeRef[],
    jenisOrder?: Array<{ jenis_pengadaan_id: string }>,
): Array<T & { item_nomor: string; item_jalur: string }> {
    const merged = new Map<string, ItemNodeRef>();
    for (const ref of refs) {
        merged.set(String(ref.item_id), ref);
    }
    for (const row of rows) {
        const id = String(row.item_id ?? '').trim();
        if (id === '' || merged.has(id)) continue;
        merged.set(id, {
            item_id: id,
            parent_item_id: parentKey(row),
            item_urut: Number(row.item_urut ?? 0),
            item_nama: String(row.item_nama ?? ''),
            item_kode: String(row.item_kode ?? ''),
        });
    }
    const numbered = withItemNomor([...merged.values()], jenisOrder);
    const byId = new Map(numbered.map((row) => [String(row.item_id), row]));
    return rows.map((row) => {
        const id = String(row.item_id ?? '');
        const self = byId.get(id);
        return {
            ...row,
            item_nomor: self?.item_nomor ?? '',
            item_jalur: jalurLeluhur(byId, self ?? row),
        };
    });
}

/** Label Select: "1.1.1 Nama", atau "kode — nama" bila pohon belum ada. */
export function itemPicklistLabel(row: { item_nomor?: unknown; item_nama?: unknown; item_kode?: unknown }): string {
    const nomor = String(row.item_nomor ?? '').trim();
    const nama = String(row.item_nama ?? '').trim();
    const kode = String(row.item_kode ?? '').trim();
    if (nomor && nama) return `${nomor} ${nama}`;
    if (kode && nama) return `${kode} — ${nama}`;
    return nama || kode;
}

/** Cocokkan kata kunci pada nomor, jalur, nama, kode, atau satuan. */
export function matchItemKeyword(
    row: { item_nomor?: unknown; item_jalur?: unknown; item_nama?: unknown; item_kode?: unknown; item_satuan?: unknown; jenis_pengadaan_nama?: unknown },
    keyword: string,
): boolean {
    const kw = String(keyword ?? '').trim().toLowerCase();
    if (kw === '') return true;
    if (nomorHit(String(row.item_nomor ?? ''), kw)) return true;
    // Nomor tidak ikut teks bebas: "1.1" tidak boleh mengenai "1.10".
    const blob = [row.item_jalur, row.item_nama, row.item_kode, row.item_satuan, row.jenis_pengadaan_nama]
        .map((value) => String(value ?? '').toLowerCase())
        .join(' ');
    return blob.includes(kw);
}
