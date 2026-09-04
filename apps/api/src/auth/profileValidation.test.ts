import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateProfileBody } from './profileValidation.js';

describe('validateProfileBody', () => {
    it('menerima nama dan email', () => {
        const r = validateProfileBody({ nama: ' A ', email: 'a@b.co' });
        assert.equal(r.ok, true);
        if (r.ok) {
            assert.equal(r.patch.nama, ' A ');
            assert.equal(r.patch.email, 'a@b.co');
        }
    });

    it('email kosong menjadi null', () => {
        const r = validateProfileBody({ email: '   ' });
        assert.equal(r.ok, true);
        if (r.ok) {
            assert.equal(r.patch.email, null);
        }
    });

    it('ganti password: wajib konfirmasi cocok', () => {
        const r = validateProfileBody({
            current_password: 'old',
            new_password: 'secret',
            new_password_confirmation: 'other',
        });
        assert.equal(r.ok, false);
        if (!r.ok) {
            assert.match(r.message, /Konfirmasi/);
        }
    });

    it('ganti password: minimal 6 karakter', () => {
        const r = validateProfileBody({
            current_password: 'old',
            new_password: '12345',
            new_password_confirmation: '12345',
        });
        assert.equal(r.ok, false);
    });
});
