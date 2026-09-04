import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractLoginCredentials } from './loginCredentials.js';

describe('extractLoginCredentials', () => {
    it('root username/password (seperti Vue tanpa enkripsi)', () => {
        const c = extractLoginCredentials({ username: ' u1 ', password: 'secret' });
        assert.equal(c.username, 'u1');
        assert.equal(c.password, 'secret');
    });

    it('nested data object', () => {
        const c = extractLoginCredentials({
            _t: 1,
            data: { username: 'x', password: 'y' },
        });
        assert.deepEqual(c, { username: 'x', password: 'y' });
    });

    it('data string JSON', () => {
        const c = extractLoginCredentials({
            data: '{"username":"a","password":"b"}',
        });
        assert.deepEqual(c, { username: 'a', password: 'b' });
    });
});
