/** Lebar kotak unit di kanvas. */
export const NODE_W = 200;
/** Tinggi kotak unit di kanvas. */
export const NODE_H = 72;
/** Jarak horizontal antar saudara. */
const H_GAP = 28;
/** Jarak vertikal antar jenjang. */
const V_GAP = 88;

/**
 * Bangun nodes + edges Vue Flow dari daftar flat organisasi (top-down org chart).
 * @param {Array<object>} flat Baris `organisasi` dengan parent_id.
 * @param {string|null} selectedId organisasi_id terpilih (highlight).
 */
export function buildOrgFlowGraph(flat, selectedId = null) {
  const rows = Array.isArray(flat) ? flat : [];
  if (!rows.length) return { nodes: [], edges: [] };

  /** Indeks baris per id. */
  const byId = new Map();
  /** Anak langsung per parent. */
  const childrenOf = new Map();
  for (const row of rows) {
    const id = row?.organisasi_id != null ? String(row.organisasi_id) : '';
    if (!id) continue;
    byId.set(id, row);
    childrenOf.set(id, []);
  }
  /** Akar hutan (tanpa parent valid). */
  const roots = [];
  for (const row of rows) {
    const id = row?.organisasi_id != null ? String(row.organisasi_id) : '';
    if (!id || !byId.has(id)) continue;
    const pid = row.parent_id != null ? String(row.parent_id) : '';
    if (pid && pid !== id && byId.has(pid)) {
      childrenOf.get(pid).push(id);
    } else {
      roots.push(id);
    }
  }

  /** Posisi x/y per id. */
  const pos = new Map();

  /**
   * Letakkan subtree; mengembalikan lebar yang dipakai.
   * @param {string} id
   * @param {number} depth
   * @param {number} xLeft
   */
  function place(id, depth, xLeft) {
    const kids = childrenOf.get(id) || [];
    const y = depth * (NODE_H + V_GAP);
    if (!kids.length) {
      pos.set(id, { x: xLeft, y });
      return NODE_W;
    }
    let cursor = xLeft;
    const widths = [];
    for (const kid of kids) {
      const w = place(kid, depth + 1, cursor);
      widths.push(w);
      cursor += w + H_GAP;
    }
    const span = cursor - xLeft - H_GAP;
    const first = pos.get(kids[0]);
    const last = pos.get(kids[kids.length - 1]);
    const centerX =
      first && last
        ? (first.x + last.x + NODE_W) / 2 - NODE_W / 2
        : xLeft;
    pos.set(id, { x: Math.max(xLeft, centerX), y });
    return Math.max(NODE_W, span);
  }

  let forestLeft = 0;
  for (const rootId of roots) {
    const w = place(rootId, 0, forestLeft);
    forestLeft += w + H_GAP * 2;
  }

  const selected = selectedId != null ? String(selectedId) : '';
  /** Kotak Vue Flow. */
  const nodes = [];
  for (const [id, row] of byId) {
    const p = pos.get(id) || { x: 0, y: 0 };
    nodes.push({
      id,
      type: 'org',
      position: p,
      data: {
        kode: row.organisasi_kode || '',
        nama: row.organisasi_nama || row.organisasi_kode || 'Unit',
        singkat: row.organisasi_nama_singkat || '',
        selected: id === selected,
        row,
      },
    });
  }

  /** Garis induk → anak. */
  const edges = [];
  for (const [pid, kids] of childrenOf) {
    for (const cid of kids) {
      edges.push({
        id: `e-${pid}-${cid}`,
        source: pid,
        target: cid,
        sourceHandle: 'out-bottom',
        targetHandle: 'in-top',
        type: 'smoothstep',
      });
    }
  }

  return { nodes, edges };
}
