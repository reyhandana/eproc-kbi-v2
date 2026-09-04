import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { laravelDecryptString, laravelEncryptString } from './laravelCrypt.js';

describe('laravelCrypt', () => {
    it('roundtrip string acak', () => {
        const key = randomBytes(32);
        const plain = '{"sum":7,"expires":9999999999}';
        const enc = laravelEncryptString(plain, key);
        const dec = laravelDecryptString(enc, key);
        assert.equal(dec, plain);
    });

    it('gagal jika ciphertext diubah', () => {
        const key = randomBytes(32);
        const enc = laravelEncryptString('hello', key);
        const chars = [...enc];
        const i = Math.max(0, chars.length - 4);
        chars[i] = chars[i] === 'A' ? 'B' : 'A';
        assert.throws(() => laravelDecryptString(chars.join(''), key));
    });
});
