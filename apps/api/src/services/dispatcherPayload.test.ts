import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FwIntegraConfig } from '../config/env.js';
import { PayloadError, encryptToCipherBase64 } from './payload.js';
import { parseDispatcherPayloadPlain, parseDispatcherRequestPayload } from './dispatcherPayload.js';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const fwOff: FwIntegraConfig = {
    appName: 't',
    appSubName: '',
    appDescription: '',
    version: '1',
    themeMode: 'light',
    themeStyle: 'standard',
    sidebarRight: false,
    tabMax: 10,
    kodeClient: 'D',
    logActivityEnabled: false,
    encrypt: false,
    encryptKeyHex: '',
    replayWindowSec: 30,
    loginCaptchaEnabled: false,
    loginCaptchaMaxSum: 50,
    loginCaptchaTtlSec: 600,
};

const fwOffWithKey: FwIntegraConfig = {
    ...fwOff,
    encryptKeyHex: TEST_KEY,
};

const TEST_REQ_ID = '550e8400-e29b-41d4-a716-446655440000';

const plainBody = (extra: Record<string, unknown> = {}) => ({
    _t: Date.now(),
    _r: TEST_REQ_ID,
    _v: '1.0',
    data: { page: 1, keyword: 'x' },
    ...extra,
});

describe('parseDispatcherPayloadPlain', () => {
    it('mengambil objek data', () => {
        const p = parseDispatcherPayloadPlain(plainBody(), fwOff);
        assert.deepEqual(p, { page: 1, keyword: 'x' });
    });

    it('mengurai data string JSON', () => {
        const p = parseDispatcherPayloadPlain(
            plainBody({ data: '{"a":1}' }),
            fwOff,
        );
        assert.deepEqual(p, { a: 1 });
    });

    it('menolak _t di luar window replay (FW_ENCRYPT=false)', () => {
        assert.throws(
            () =>
                parseDispatcherPayloadPlain(
                    plainBody({ _t: Date.now() - 60_000 }),
                    fwOff,
                ),
            (e: unknown) => e instanceof PayloadError && e.code === 'ERR_REPLAY_400',
        );
    });

    it('menolak _r bukan UUID', () => {
        assert.throws(
            () => parseDispatcherPayloadPlain(plainBody({ _r: 'not-uuid' }), fwOff),
            (e: unknown) => e instanceof Error && e.message.includes('ERR_VALIDATE_422'),
        );
    });
});

describe('parseDispatcherRequestPayload plain', () => {
    it('mengembalikan {} jika body kosong', () => {
        const p = parseDispatcherRequestPayload(undefined, fwOff);
        assert.deepEqual(p, {});
    });

    it('menolak body plain tanpa _t valid', () => {
        assert.throws(
            () => parseDispatcherRequestPayload({ data: { a: 1 } }, fwOff),
            (e: unknown) => e instanceof Error && e.message.includes('ERR_VALIDATE_422'),
        );
    });

    it('menerima body plain dengan _t valid', () => {
        const p = parseDispatcherRequestPayload(plainBody({ data: { a: 1 } }), fwOff);
        assert.deepEqual(p, { a: 1 });
    });

    it('menerima _e=1 meskipun FW_ENCRYPT=false bila kunci valid', () => {
        const cipher = encryptToCipherBase64(
            { data: { password: 'secret', remote_password: 'x' }, _v: '1.0' },
            fwOffWithKey,
        );
        const p = parseDispatcherRequestPayload(
            {
                _e: 1,
                _t: Date.now(),
                _r: TEST_REQ_ID,
                payload: cipher,
            },
            fwOffWithKey,
        );
        assert.equal(p.password, 'secret');
        assert.equal(p.remote_password, 'x');
    });

    it('menerima body plain dengan field password (DB Explorer tanpa _e=1)', () => {
        const p = parseDispatcherRequestPayload(
            plainBody({ data: { sql: 'SELECT 1', password: 'explorer-secret' } }),
            fwOff,
        );
        assert.equal(p.password, 'explorer-secret');
        assert.equal(p.sql, 'SELECT 1');
    });

    it('menolak _e=1 jika FW_ENCRYPT=false dan kunci kosong', () => {
        assert.throws(
            () =>
                parseDispatcherRequestPayload(
                    {
                        _e: 1,
                        _t: Date.now(),
                        _r: TEST_REQ_ID,
                        payload: 'x',
                    },
                    fwOff,
                ),
            (e: unknown) => e instanceof Error && e.message.includes('FW_ENCRYPT_KEY'),
        );
    });
});
