import { labelNodeType, labelResolver, labelRoutingMode } from './eprocWorkflowAdminHelpers.js';

/** Lebar kotak langkah. */
export const WF_NODE_W = 240;
/** Tinggi kotak langkah. */
export const WF_NODE_H = 100;
/** Jarak antar kolom. */
const H_GAP = 64;
/** Jarak antar baris (putaran C). */
const V_GAP = 72;
/** Jumlah langkah per baris sebelum berbelok (bentuk C terbalik). */
export const WF_COLS_PER_ROW = 3;

/** Nada warna kotak menurut jenis langkah. */
export function nodeTone(nodeType: string): string {
    switch (String(nodeType ?? '').toUpperCase()) {
        case 'START':
            return 'start';
        case 'END':
            return 'end';
        case 'APPROVAL':
            return 'approval';
        case 'VERIFICATION':
            return 'verify';
        case 'REVIEW':
            return 'review';
        case 'CONDITION':
            return 'condition';
        case 'ASSIGNMENT':
            return 'assign';
        default:
            return 'plain';
    }
}

/** Teks singkat di garis jalur. */
export function edgeCaption(edge: Record<string, unknown>): string {
    const code = String(edge.decision_code ?? '').trim();
    if (code === 'on_true') return 'Ya';
    if (code === 'on_false') return 'Tidak';
    if (code) return code;
    const raw = edge.condition_json ?? edge.condition;
    const cond = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const field = String(cond.field ?? '').trim();
    if (!field) return '';
    const op = String(cond.operator ?? '').trim();
    const value = cond.value != null ? String(cond.value) : '';
    return `${field} ${op} ${value}`.trim();
}

/** Rank sepanjang jalur: jarak terpanjang dari START. */
export function rankNodes(
    nodes: Array<Record<string, unknown>>,
    edges: Array<Record<string, unknown>>,
): Map<string, number> {
    const ranks = new Map<string, number>();
    const ids: string[] = [];
    for (const n of nodes) {
        const id = n?.id != null ? String(n.id) : '';
        if (!id) continue;
        ids.push(id);
        ranks.set(id, 0);
    }
    for (let i = 0; i < ids.length + 1; i += 1) {
        for (const e of edges) {
            const from = e.from_node_id != null ? String(e.from_node_id) : '';
            const to = e.to_node_id != null ? String(e.to_node_id) : '';
            if (!ranks.has(from) || !ranks.has(to)) continue;
            const next = (ranks.get(from) ?? 0) + 1;
            if (next > (ranks.get(to) ?? 0)) ranks.set(to, next);
        }
    }
    return ranks;
}

/** Urutan spine: rank naik, lalu sort_order / kunci. */
export function orderSpine(
    nodes: Array<Record<string, unknown>>,
    edges: Array<Record<string, unknown>>,
): string[] {
    const ranks = rankNodes(nodes, edges);
    return nodes
        .filter((n) => n?.id != null)
        .map((n) => String(n.id))
        .sort((a, b) => {
            const ra = ranks.get(a) ?? 0;
            const rb = ranks.get(b) ?? 0;
            if (ra !== rb) return ra - rb;
            const na = nodes.find((x) => String(x.id) === a);
            const nb = nodes.find((x) => String(x.id) === b);
            const sa = Number(na?.sort_order ?? 0);
            const sb = Number(nb?.sort_order ?? 0);
            if (sa !== sb) return sa - sb;
            return String(na?.node_key ?? '').localeCompare(String(nb?.node_key ?? ''));
        });
}

/**
 * Posisi C terbalik: baris genap kiri→kanan, baris ganjil kanan→kiri
 * (START di kiri atas, lalu putar seperti huruf ⊃).
 */
export function placeReversedC(
    orderedIds: string[],
    colsPerRow = WF_COLS_PER_ROW,
): Map<string, { x: number; y: number; row: number; col: number }> {
    const cols = Math.max(1, colsPerRow);
    const pos = new Map<string, { x: number; y: number; row: number; col: number }>();
    orderedIds.forEach((id, i) => {
        const row = Math.floor(i / cols);
        const idxInRow = i % cols;
        /** Baris ganjil dibalik agar ujung kanan menyambung turun lalu ke kiri. */
        const col = row % 2 === 0 ? idxInRow : cols - 1 - idxInRow;
        pos.set(id, {
            x: col * (WF_NODE_W + H_GAP),
            y: row * (WF_NODE_H + V_GAP),
            row,
            col,
        });
    });
    return pos;
}

/** Pilih handle sumber/tujuan menurut arah relatif dua kotak. */
export function pickHandles(
    from: { x: number; y: number },
    to: { x: number; y: number },
): { sourceHandle: string; targetHandle: string } {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (Math.abs(dy) >= Math.abs(dx) && dy !== 0) {
        if (dy > 0) return { sourceHandle: 'out-bottom', targetHandle: 'in-top' };
        return { sourceHandle: 'out-top', targetHandle: 'in-bottom' };
    }
    if (dx >= 0) return { sourceHandle: 'out-right', targetHandle: 'in-left' };
    return { sourceHandle: 'out-left', targetHandle: 'in-right' };
}

/**
 * Bangun nodes + edges Vue Flow (tata letak C terbalik) dari langkah/jalur versi kerja.
 */
export function buildWorkflowFlowGraph(
    rawNodes: Array<Record<string, unknown>>,
    rawEdges: Array<Record<string, unknown>>,
    colsPerRow = WF_COLS_PER_ROW,
): { nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>> } {
    const list = Array.isArray(rawNodes) ? rawNodes : [];
    const links = Array.isArray(rawEdges) ? rawEdges : [];
    if (!list.length) return { nodes: [], edges: [] };

    const ordered = orderSpine(list, links);
    const pos = placeReversedC(ordered, colsPerRow);

    const nodes = list
        .filter((n) => n?.id != null)
        .map((n) => {
            const id = String(n.id);
            const type = String(n.node_type ?? '');
            const p = pos.get(id) || { x: 0, y: 0 };
            return {
                id,
                type: 'wf',
                position: { x: p.x, y: p.y },
                data: {
                    label: String(n.label ?? n.node_key ?? 'Langkah'),
                    node_key: String(n.node_key ?? ''),
                    node_type: type,
                    typeLabel: labelNodeType(type),
                    resolverLabel: labelResolver(n.resolver_type as string | null),
                    routingLabel: labelRoutingMode(String(n.routing_mode ?? '')),
                    tone: nodeTone(type),
                    row: n,
                },
            };
        });

    const edges = links
        .filter((e) => e.from_node_id != null && e.to_node_id != null)
        .map((e) => {
            const source = String(e.from_node_id);
            const target = String(e.to_node_id);
            const from = pos.get(source) || { x: 0, y: 0 };
            const to = pos.get(target) || { x: 0, y: 0 };
            const handles = pickHandles(from, to);
            return {
                id: e.id != null ? String(e.id) : `e-${source}-${target}`,
                source,
                target,
                sourceHandle: handles.sourceHandle,
                targetHandle: handles.targetHandle,
                label: edgeCaption(e),
                type: 'smoothstep',
                data: { row: e },
            };
        });

    return { nodes, edges };
}
