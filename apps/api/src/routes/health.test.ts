import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { AppEnv } from '../config/env.js';
import { getRealtimeHub, resetRealtimeHubForTests } from '../services/realtime/realtimeHub.js';
import { buildHealthResult, healthHttpStatus } from './health.js';

const envBase = {
    nodeEnv: 'production',
    health: { publicAccess: false, allowedIps: [], token: null },
    fw: { version: '1.2.3' },
    realtime: { enabled: false },
} as unknown as AppEnv;

describe('healthHttpStatus', () => {
    it('200 saat DB up', () => {
        assert.equal(healthHttpStatus(true), 200);
    });

    it('503 saat DB down', () => {
        assert.equal(healthHttpStatus(false), 503);
    });
});

describe('buildHealthResult', () => {
    afterEach(() => {
        resetRealtimeHubForTests();
    });

    it('ready + db up', () => {
        const r = buildHealthResult(true, envBase);
        assert.equal(r.status, 'ready');
        assert.equal(r.db, 'up');
        assert.equal(r.version, undefined);
    });

    it('unavailable + db down', () => {
        const r = buildHealthResult(false, envBase);
        assert.equal(r.status, 'unavailable');
        assert.equal(r.db, 'down');
    });

    it('menyertakan version di non-production', () => {
        const r = buildHealthResult(true, { ...envBase, nodeEnv: 'development' } as AppEnv);
        assert.equal(r.version, '1.2.3');
    });

    it('menyertakan realtime_connections bila realtime aktif', () => {
        const hub = getRealtimeHub();
        hub.subscribe('hc1', {
            userId: 'u-health',
            sessionId: 's1',
            channels: ['*'],
            send: () => {},
            close: () => {},
        });

        const r = buildHealthResult(true, {
            ...envBase,
            realtime: { enabled: true },
        } as AppEnv);

        assert.equal(r.realtime_connections, 1);
    });

    it('tidak menyertakan realtime_connections bila realtime mati', () => {
        const r = buildHealthResult(true, envBase);
        assert.equal(r.realtime_connections, undefined);
    });
});
