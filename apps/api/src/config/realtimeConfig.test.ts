import process from 'node:process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRealtimeConfig } from './realtimeConfig.js';

const saved: Record<string, string | undefined> = {};

function saveEnv(keys: string[]): void {
    for (const k of keys) {
        saved[k] = process.env[k];
    }
}

function restoreEnv(keys: string[]): void {
    for (const k of keys) {
        if (saved[k] === undefined) {
            delete process.env[k];
        } else {
            process.env[k] = saved[k];
        }
    }
}

const REALTIME_KEYS = [
    'FW_REALTIME_ENABLED',
    'FW_REALTIME_SSE_ENABLED',
    'FW_REALTIME_WS_ENABLED',
];

test('master off disables sse and ws', () => {
    saveEnv(REALTIME_KEYS);
    try {
        process.env.FW_REALTIME_ENABLED = 'false';
        process.env.FW_REALTIME_SSE_ENABLED = 'true';
        const cfg = loadRealtimeConfig();
        assert.equal(cfg.enabled, false);
        assert.equal(cfg.sseEnabled, false);
        assert.equal(cfg.wsEnabled, false);
    } finally {
        restoreEnv(REALTIME_KEYS);
    }
});

test('master on respects sub-switches', () => {
    saveEnv(REALTIME_KEYS);
    try {
        process.env.FW_REALTIME_ENABLED = 'true';
        process.env.FW_REALTIME_SSE_ENABLED = 'false';
        process.env.FW_REALTIME_WS_ENABLED = 'true';
        const cfg = loadRealtimeConfig();
        assert.equal(cfg.enabled, true);
        assert.equal(cfg.sseEnabled, false);
        assert.equal(cfg.wsEnabled, true);
    } finally {
        restoreEnv(REALTIME_KEYS);
    }
});
