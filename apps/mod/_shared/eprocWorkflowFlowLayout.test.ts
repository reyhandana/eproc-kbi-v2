import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    buildWorkflowFlowGraph,
    edgeCaption,
    nodeTone,
    orderSpine,
    pickHandles,
    placeReversedC,
    rankNodes,
    WF_COLS_PER_ROW,
    WF_NODE_W,
} from './eprocWorkflowFlowLayout.js';

describe('nodeTone', () => {
    it('maps known types', () => {
        assert.equal(nodeTone('START'), 'start');
        assert.equal(nodeTone('CONDITION'), 'condition');
        assert.equal(nodeTone('APPROVAL'), 'approval');
    });
});

describe('edgeCaption', () => {
    it('maps condition branch codes to Indonesian labels', () => {
        assert.equal(edgeCaption({ decision_code: 'on_true', condition_json: { field: 'amount' } }), 'Ya');
        assert.equal(edgeCaption({ decision_code: 'on_false' }), 'Tidak');
        assert.equal(edgeCaption({ decision_code: 'APPROVE' }), 'APPROVE');
    });

    it('falls back to condition', () => {
        assert.equal(edgeCaption({ condition_json: { field: 'amount', operator: 'gte', value: 500 } }), 'amount gte 500');
    });
});

describe('rankNodes', () => {
    it('places START then successors left to right', () => {
        const ranks = rankNodes(
            [
                { id: 's', node_type: 'START' },
                { id: 'a', node_type: 'APPROVAL' },
                { id: 'e', node_type: 'END' },
            ],
            [
                { from_node_id: 's', to_node_id: 'a' },
                { from_node_id: 'a', to_node_id: 'e' },
            ],
        );
        assert.equal(ranks.get('s'), 0);
        assert.equal(ranks.get('a'), 1);
        assert.equal(ranks.get('e'), 2);
    });
});

describe('placeReversedC', () => {
    it('row0 left-to-right then row1 right-to-left', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        const pos = placeReversedC(ids, 4);
        assert.equal(pos.get('a')?.col, 0);
        assert.equal(pos.get('d')?.col, 3);
        assert.equal(pos.get('d')?.row, 0);
        assert.equal(pos.get('e')?.col, 3);
        assert.equal(pos.get('e')?.row, 1);
        assert.equal(pos.get('h')?.col, 0);
        assert.equal(pos.get('h')?.row, 1);
    });
});

describe('pickHandles', () => {
    it('picks horizontal and vertical ports', () => {
        assert.deepEqual(pickHandles({ x: 0, y: 0 }, { x: 100, y: 0 }), {
            sourceHandle: 'out-right',
            targetHandle: 'in-left',
        });
        assert.deepEqual(pickHandles({ x: 100, y: 0 }, { x: 0, y: 0 }), {
            sourceHandle: 'out-left',
            targetHandle: 'in-right',
        });
        assert.deepEqual(pickHandles({ x: 0, y: 0 }, { x: 0, y: 100 }), {
            sourceHandle: 'out-bottom',
            targetHandle: 'in-top',
        });
    });
});

describe('buildWorkflowFlowGraph', () => {
    it('returns empty graph', () => {
        const g = buildWorkflowFlowGraph([], []);
        assert.deepEqual(g, { nodes: [], edges: [] });
    });

    it('lays out short path on first row left-to-right', () => {
        const g = buildWorkflowFlowGraph(
            [
                { id: 's', node_type: 'START', node_key: 'START', label: 'Mulai', sort_order: 1 },
                {
                    id: 'a',
                    node_type: 'APPROVAL',
                    node_key: 'UNIT',
                    label: 'Unit',
                    sort_order: 2,
                    resolver_type: 'ORIGIN_ORG_HEAD',
                    routing_mode: 'AUTO',
                },
                { id: 'e', node_type: 'END', node_key: 'END', label: 'Selesai', sort_order: 3 },
            ],
            [
                { id: 'e1', from_node_id: 's', to_node_id: 'a' },
                { id: 'e2', from_node_id: 'a', to_node_id: 'e', decision_code: 'APPROVE' },
            ],
        );
        const xs = Object.fromEntries(g.nodes.map((n) => [n.id, (n.position as { x: number }).x]));
        assert.equal(xs.s, 0);
        assert.equal(xs.a, WF_NODE_W + 64);
        assert.equal(xs.e, (WF_NODE_W + 64) * 2);
        assert.equal(g.edges[1]?.label, 'APPROVE');
        assert.equal((g.nodes.find((n) => n.id === 'a')?.data as { typeLabel: string }).typeLabel, 'Persetujuan');
        assert.equal(orderSpine(
            [
                { id: 's', node_type: 'START', sort_order: 1 },
                { id: 'a', node_type: 'APPROVAL', sort_order: 2 },
                { id: 'e', node_type: 'END', sort_order: 3 },
            ],
            [
                { from_node_id: 's', to_node_id: 'a' },
                { from_node_id: 'a', to_node_id: 'e' },
            ],
        ).join(','), 's,a,e');
        assert.equal(WF_COLS_PER_ROW, 3);
    });

    it('wraps to second row right-to-left after colsPerRow', () => {
        const nodes = Array.from({ length: 4 }, (_, i) => ({
            id: `n${i}`,
            node_type: i === 0 ? 'START' : i === 3 ? 'END' : 'APPROVAL',
            node_key: `K${i}`,
            label: `L${i}`,
            sort_order: i + 1,
        }));
        const edges = [
            { from_node_id: 'n0', to_node_id: 'n1' },
            { from_node_id: 'n1', to_node_id: 'n2' },
            { from_node_id: 'n2', to_node_id: 'n3' },
        ];
        const g = buildWorkflowFlowGraph(nodes, edges, 3);
        const pos = Object.fromEntries(
            g.nodes.map((n) => [n.id, n.position as { x: number; y: number }]),
        );
        assert.equal(pos.n0.y, 0);
        assert.equal(pos.n2.x, (WF_NODE_W + 64) * 2);
        assert.ok(pos.n3.y > pos.n2.y);
        assert.equal(pos.n3.x, pos.n2.x);
        const wrap = g.edges.find((e) => e.source === 'n2' && e.target === 'n3');
        assert.equal(wrap?.sourceHandle, 'out-bottom');
        assert.equal(wrap?.targetHandle, 'in-top');
    });
});
