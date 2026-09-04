import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { parseDispatcherPayloadPlain } from '../services/dispatcherPayload.js';
import { PayloadError } from '../services/payload.js';
import type { FwIntegraConfig } from '../config/env.js';

/** Kontrak HTTP dispatcher — envelope & error code (B7). */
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

describe('dispatcher HTTP contract', () => {
    it('menolak envelope tanpa _t dengan ERR_VALIDATE_422', () => {
        assert.throws(
            () =>
                parseDispatcherPayloadPlain(
                    { _r: randomUUID(), _v: '1.0', data: {} },
                    fwOff,
                ),
            (e: unknown) => e instanceof Error && e.message.includes('ERR_VALIDATE_422'),
        );
    });

    it('menolak _r bukan UUID', () => {
        assert.throws(
            () =>
                parseDispatcherPayloadPlain(
                    { _t: Date.now(), _r: 'bukan-uuid', _v: '1.0', data: {} },
                    fwOff,
                ),
            (e: unknown) => e instanceof Error && e.message.includes('ERR_VALIDATE_422'),
        );
    });

    it('menolak replay _t di luar window', () => {
        const old = Date.now() - 120_000;
        assert.throws(
            () =>
                parseDispatcherPayloadPlain(
                    { _t: old, _r: randomUUID(), _v: '1.0', data: {} },
                    fwOff,
                ),
            (e: unknown) => e instanceof PayloadError && e.code === 'ERR_REPLAY_400',
        );
    });

    it('menerima envelope valid dan sanitasi data', () => {
        const params = parseDispatcherPayloadPlain(
            {
                _t: Date.now(),
                _r: randomUUID(),
                _v: '1.0',
                data: { page: 1, __proto__: { polluted: true } },
            },
            fwOff,
        );
        assert.equal(params.page, 1);
        assert.equal(Object.prototype.hasOwnProperty.call(params, '__proto__'), false);
    });
});
