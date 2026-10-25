import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    clampVendorIds,
    isVendorInviteSingle,
    isVendorInviteTender,
    resolveVendorInviteMode,
} from './vendorMetodeRules.js';

describe('resolveVendorInviteMode', () => {
    it('penunjukan → single', () => {
        assert.equal(resolveVendorInviteMode('penunjukan-langsung'), 'single');
        assert.ok(isVendorInviteSingle(resolveVendorInviteMode('Penunjukan Langsung')));
    });

    it('tender terbuka → tender', () => {
        assert.equal(resolveVendorInviteMode('tender'), 'tender');
        assert.ok(isVendorInviteTender(resolveVendorInviteMode('tender')));
    });

    it('tender-terbatas / pengadaan-langsung → multi', () => {
        assert.equal(resolveVendorInviteMode('tender-terbatas'), 'multi');
        assert.equal(resolveVendorInviteMode('pengadaan-langsung'), 'multi');
    });
});

describe('clampVendorIds', () => {
    it('single hanya satu id', () => {
        assert.deepEqual(clampVendorIds(['a', 'b'], 'single'), ['a']);
        assert.deepEqual(clampVendorIds(['a', 'b'], 'multi'), ['a', 'b']);
    });
});
