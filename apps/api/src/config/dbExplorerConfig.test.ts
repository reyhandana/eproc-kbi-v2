import process from 'node:process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasServerEncryptKeyConfigured, loadDbExplorerConfig } from './dbExplorerConfig.js';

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

const KEYS = ['FW_DB_EXPLORER_SENSITIVE_ENCRYPT', 'FW_ENCRYPT_KEY'];

test('FW_DB_EXPLORER_SENSITIVE_ENCRYPT default false', () => {
    saveEnv(KEYS);
    try {
        delete process.env.FW_DB_EXPLORER_SENSITIVE_ENCRYPT;
        const cfg = loadDbExplorerConfig();
        assert.equal(cfg.sensitiveEncryptRequired, false);
    } finally {
        restoreEnv(KEYS);
    }
});

test('FW_DB_EXPLORER_SENSITIVE_ENCRYPT parses true', () => {
    saveEnv(KEYS);
    try {
        process.env.FW_DB_EXPLORER_SENSITIVE_ENCRYPT = 'true';
        const cfg = loadDbExplorerConfig();
        assert.equal(cfg.sensitiveEncryptRequired, true);
    } finally {
        restoreEnv(KEYS);
    }
});

test('hasServerEncryptKeyConfigured validates 64 hex', () => {
    saveEnv(KEYS);
    try {
        delete process.env.FW_ENCRYPT_KEY;
        assert.equal(hasServerEncryptKeyConfigured(), false);
        process.env.FW_ENCRYPT_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        assert.equal(hasServerEncryptKeyConfigured(), true);
    } finally {
        restoreEnv(KEYS);
    }
});
