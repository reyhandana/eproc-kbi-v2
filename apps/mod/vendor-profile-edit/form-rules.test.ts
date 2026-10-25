import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

describe('form profil penyedia', () => {
    it('menolak simpan lengkap bila identitas kosong', () => {
        const msg = validateForSave({ perorangan: false }, 'lengkap');
        assert.equal(typeof msg, 'string');
        assert.ok(msg);
    });

    it('menghitung kelengkapan 0 bila kosong', () => {
        const out = evaluateForm({ perorangan: true });
        assert.equal(out.percent, 0);
        assert.ok(out.sections.length > 0);
    });
});
