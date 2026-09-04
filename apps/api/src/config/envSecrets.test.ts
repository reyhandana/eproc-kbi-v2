import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertJwtSecretNotPlaceholder, isPlaceholderSecret } from './envSecrets.js';

describe('envSecrets', () => {
    it('mendeteksi placeholder dari .env.example', () => {
        assert.equal(isPlaceholderSecret('change-me-to-a-long-random-secret-at-least-32-chars'), true);
        assert.equal(isPlaceholderSecret('ganti-dengan-secret-minimal-32-karakter'), true);
    });

    it('menerima secret acak di production', () => {
        const secret = 'a'.repeat(32);
        assert.doesNotThrow(() => assertJwtSecretNotPlaceholder(secret, 'production'));
    });

    it('menolak placeholder di production', () => {
        assert.throws(
            () => assertJwtSecretNotPlaceholder('change-me-' + 'x'.repeat(40), 'production'),
            /placeholder/,
        );
    });

    it('hanya memperingatkan di development', () => {
        assert.doesNotThrow(() =>
            assertJwtSecretNotPlaceholder('change-me-to-a-long-random-secret-at-least-32-chars', 'development'),
        );
    });
});
