import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateLoginCredentials } from './loginSchema.js';

describe('validateLoginCredentials', () => {
    it('menerima username/password di root body', () => {
        const r = validateLoginCredentials({ username: ' u1 ', password: 'secret' });
        assert.equal(r.ok, true);
        if (r.ok) {
            assert.deepEqual(r.data, { username: 'u1', password: 'secret' });
        }
    });

    it('menerima kredensial di field data (objek)', () => {
        const r = validateLoginCredentials({
            data: { username: 'x', password: 'y' },
        });
        assert.equal(r.ok, true);
        if (r.ok) {
            assert.deepEqual(r.data, { username: 'x', password: 'y' });
        }
    });

    it('menolak username kosong', () => {
        const r = validateLoginCredentials({ username: '  ', password: 'x' });
        assert.equal(r.ok, false);
    });

    it('menolak password kosong', () => {
        const r = validateLoginCredentials({ username: 'a', password: '' });
        assert.equal(r.ok, false);
    });

    it('menolak username terlalu panjang', () => {
        const r = validateLoginCredentials({ username: 'a'.repeat(129), password: 'x' });
        assert.equal(r.ok, false);
    });
});
