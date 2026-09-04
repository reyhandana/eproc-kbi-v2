import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDbExplorerSensitiveMode } from './devDbExplorerSensitiveMode.js';

test('global encrypt always encrypted', () => {
    assert.equal(
        resolveDbExplorerSensitiveMode({ globalEncrypt: true, strictRequired: false, hasKey: false }),
        'encrypted',
    );
});

test('strict without key returns error', () => {
    assert.equal(
        resolveDbExplorerSensitiveMode({ globalEncrypt: false, strictRequired: true, hasKey: false }),
        'error',
    );
});

test('key available uses encrypted when not strict-required', () => {
    assert.equal(
        resolveDbExplorerSensitiveMode({ globalEncrypt: false, strictRequired: false, hasKey: true }),
        'encrypted',
    );
});

test('default without key uses plain', () => {
    assert.equal(
        resolveDbExplorerSensitiveMode({ globalEncrypt: false, strictRequired: false, hasKey: false }),
        'plain',
    );
});
