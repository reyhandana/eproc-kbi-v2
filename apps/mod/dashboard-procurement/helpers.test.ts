/**
 * Tes helper deep-link & label dashboard-procurement.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepLinkForTipeDokumen, labelTipeDokumen, num } from './helpers.js';

describe('deepLinkForTipeDokumen', () => {
    it('memetakan request ke /m/request', () => {
        assert.equal(deepLinkForTipeDokumen('request'), '/m/request');
    });
    it('memetakan bast ke contract-bast dan kontrak ke penutupan', () => {
        assert.equal(deepLinkForTipeDokumen('bast'), '/m/contract-bast');
        assert.equal(deepLinkForTipeDokumen('kontrak'), '/m/contract-closure');
    });
    it('fallback ke modul sendiri', () => {
        assert.equal(deepLinkForTipeDokumen('unknown_x'), '/m/dashboard-procurement');
    });
});

describe('labelTipeDokumen / num', () => {
    it('mengganti underscore', () => {
        assert.equal(labelTipeDokumen('vendor_blacklist'), 'vendor blacklist');
    });
    it('num membaca count', () => {
        assert.equal(num({ c: '3' }), 3);
        assert.equal(num(undefined), 0);
    });
});
