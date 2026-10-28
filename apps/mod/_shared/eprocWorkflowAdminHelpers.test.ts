import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    normalizeWorkflowKey,
    parseDefinitionPayload,
    parseEdgePayload,
    parseNodePayload,
    planNodeReorder,
    requireWorkflowKey,
    validateGraphForPublish,
    WF_ADMIN_MSG,
} from './eprocWorkflowAdminHelpers.js';

describe('normalizeWorkflowKey', () => {
    it('uppercases and replaces separators', () => {
        assert.equal(normalizeWorkflowKey('purchase-request approval'), 'PURCHASE_REQUEST_APPROVAL');
    });
});

describe('requireWorkflowKey', () => {
    it('rejects empty', () => {
        assert.throws(() => requireWorkflowKey(''), { message: new RegExp(WF_ADMIN_MSG.KEY_REQUIRED) });
    });
});

describe('parseDefinitionPayload', () => {
    it('accepts valid catalog row', () => {
        const p = parseDefinitionPayload({
            workflow_key: 'purchase_request_approval',
            name: 'Persetujuan PR',
            module_key: 'PROCUREMENT',
            is_enabled: 1,
        });
        assert.equal(p.workflow_key, 'PURCHASE_REQUEST_APPROVAL');
        assert.equal(p.module_key, 'PROCUREMENT');
    });

    it('rejects unknown module', () => {
        assert.throws(
            () =>
                parseDefinitionPayload({
                    workflow_key: 'X',
                    name: 'X',
                    module_key: 'UNKNOWN',
                }),
            { message: new RegExp(WF_ADMIN_MSG.MODULE_INVALID) },
        );
    });
});

describe('parseNodePayload', () => {
    it('requires resolver on approval', () => {
        assert.throws(
            () =>
                parseNodePayload({
                    node_key: 'UNIT_HEAD',
                    node_type: 'APPROVAL',
                    label: 'Kepala Unit',
                }),
            { message: new RegExp(WF_ADMIN_MSG.RESOLVER_INVALID) },
        );
    });

    it('parses approval with assignment and adhoc', () => {
        const p = parseNodePayload({
            node_key: 'unit_head',
            node_type: 'APPROVAL',
            label: 'Kepala Unit',
            resolver_type: 'ORIGIN_ORG_HEAD',
            routing_mode: 'HYBRID',
            adhoc_actions: ['REQUEST_REVIEW'],
        });
        assert.equal(p.node_key, 'UNIT_HEAD');
        assert.equal(p.resolver_type, 'ORIGIN_ORG_HEAD');
        assert.equal(p.allow_override, 1);
        assert.deepEqual(p.adhoc_actions, ['REQUEST_REVIEW']);
    });

    it('allows start without resolver', () => {
        const p = parseNodePayload({ node_key: 'START', node_type: 'START', label: 'Mulai' });
        assert.equal(p.resolver_type, null);
    });
});

describe('parseEdgePayload', () => {
    it('rejects same endpoints', () => {
        assert.throws(() => parseEdgePayload({ from_node_id: 'a', to_node_id: 'a' }), {
            message: new RegExp(WF_ADMIN_MSG.EDGE_SAME),
        });
    });
});

describe('planNodeReorder', () => {
    it('accepts permutation', () => {
        assert.deepEqual(planNodeReorder(['a', 'b', 'c'], ['c', 'a', 'b']), ['c', 'a', 'b']);
    });

    it('rejects missing id', () => {
        assert.throws(() => planNodeReorder(['a', 'b'], ['a', 'x']), {
            message: new RegExp(WF_ADMIN_MSG.PATH_BROKEN),
        });
    });
});

describe('validateGraphForPublish', () => {
    it('requires start and end', () => {
        const errs = validateGraphForPublish([{ id: '1', node_key: 'A', node_type: 'APPROVAL', resolver_type: 'USER' }], []);
        assert.ok(errs.includes(WF_ADMIN_MSG.START_END_REQUIRED));
    });

    it('requires assignment on approval', () => {
        const errs = validateGraphForPublish(
            [
                { id: 's', node_key: 'START', node_type: 'START' },
                { id: 'a', node_key: 'A', node_type: 'APPROVAL' },
                { id: 'e', node_key: 'END', node_type: 'END' },
            ],
            [
                { from_node_id: 's', to_node_id: 'a' },
                { from_node_id: 'a', to_node_id: 'e' },
            ],
        );
        assert.ok(errs.includes(WF_ADMIN_MSG.TASK_ASSIGNMENT));
    });

    it('accepts connected sequential path', () => {
        const errs = validateGraphForPublish(
            [
                { id: 's', node_key: 'START', node_type: 'START' },
                { id: 'a', node_key: 'A', node_type: 'APPROVAL', resolver_type: 'ORIGIN_ORG_HEAD' },
                { id: 'e', node_key: 'END', node_type: 'END' },
            ],
            [
                { from_node_id: 's', to_node_id: 'a' },
                { from_node_id: 'a', to_node_id: 'e' },
            ],
        );
        assert.deepEqual(errs, []);
    });

    it('rejects unreachable node', () => {
        const errs = validateGraphForPublish(
            [
                { id: 's', node_key: 'START', node_type: 'START' },
                { id: 'a', node_key: 'A', node_type: 'APPROVAL', resolver_type: 'USER' },
                { id: 'x', node_key: 'X', node_type: 'REVIEW', resolver_type: 'USER' },
                { id: 'e', node_key: 'END', node_type: 'END' },
            ],
            [
                { from_node_id: 's', to_node_id: 'a' },
                { from_node_id: 'a', to_node_id: 'e' },
            ],
        );
        assert.ok(errs.includes(WF_ADMIN_MSG.PATH_BROKEN));
    });
});
