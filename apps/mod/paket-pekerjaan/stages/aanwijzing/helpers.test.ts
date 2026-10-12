import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AW_MSG, assertAanwijzingTerbuka } from './helpers.js';

describe('assertAanwijzingTerbuka', () => {
    it('menolak aanwijzing selesai, mengizinkan lainnya', () => {
        assert.throws(() => assertAanwijzingTerbuka('selesai'), new RegExp(AW_MSG.SELESAI));
        assert.doesNotThrow(() => assertAanwijzingTerbuka('dijadwalkan'));
        assert.doesNotThrow(() => assertAanwijzingTerbuka('berlangsung'));
    });
});
