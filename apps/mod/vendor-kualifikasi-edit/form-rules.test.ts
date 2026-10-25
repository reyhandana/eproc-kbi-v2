import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm } from './form-rules.js';

describe('form kualifikasi', () => {
    it('menyembunyikan bagian badan usaha untuk perorangan', () => {
        const out = evaluateForm({ perorangan: true });
        const keys = out.sections.map((s) => s.key);
        assert.equal(keys.includes('nib'), false);
        assert.equal(keys.includes('akta'), false);
        assert.equal(keys.includes('manajerial'), false);
    });
});
