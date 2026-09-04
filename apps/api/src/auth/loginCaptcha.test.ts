import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import type { FwIntegraConfig } from '../config/env.js';
import {
    generateLoginCaptcha,
    validateLoginCaptchaPayload,
    validateLoginCaptchaWithKey,
} from './loginCaptcha.js';

const fw: FwIntegraConfig = {
    appName: 't',
    appSubName: '',
    appDescription: '',
    version: '1',
    themeMode: 'light',
    themeStyle: 'standard',
    sidebarRight: false,
    tabMax: 10,
    kodeClient: 'X',
    logActivityEnabled: false,
    encrypt: false,
    encryptKeyHex: '',
    replayWindowSec: 30,
    loginCaptchaEnabled: true,
    loginCaptchaMaxSum: 20,
    loginCaptchaTtlSec: 3600,
};

describe('loginCaptcha', () => {
    it('generate + jawaban benar lolos', () => {
        const key = randomBytes(32);
        for (let i = 0; i < 50; i += 1) {
            const gen = generateLoginCaptcha(fw, key);
            const m = /^(\d+) \+ (\d+)$/.exec(gen.question);
            assert.ok(m);
            const a = Number(m[1]);
            const b = Number(m[2]);
            const sum = a + b;
            assert.equal(validateLoginCaptchaWithKey(key, gen.token, String(sum)), null);
        }
    });

    it('jawaban salah ditolak', () => {
        const key = randomBytes(32);
        const gen = generateLoginCaptcha(fw, key);
        assert.notEqual(validateLoginCaptchaWithKey(key, gen.token, '999999'), null);
    });

    it('payload kedaluwarsa', () => {
        const err = validateLoginCaptchaPayload({ sum: 5, expires: 1 }, '5');
        assert.ok(err !== null && err.includes('kedaluwarsa'));
    });
});
