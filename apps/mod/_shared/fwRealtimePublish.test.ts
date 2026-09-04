import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { RealtimeOutboundPayload } from '../../api/src/services/realtime/realtimeHub.js';
import { publishFwRealtimeEvent, resetFwRealtimePublishCacheForTests } from './fwRealtimePublish.js';

const ENV_KEYS = ['FW_REALTIME_ENABLED'] as const;
const envBackup: Record<string, string | undefined> = {};

type HubModule = {
    getRealtimeHub: () => {
        subscribe: (
            connId: string,
            opts: {
                userId: string;
                channels: string[];
                send: (payload: RealtimeOutboundPayload) => void;
            },
        ) => () => void;
    };
    resetRealtimeHubForTests: () => void;
};

/** Muat modul hub lewat path yang sama dengan fwRealtimePublish (satu singleton). */
async function loadRealtimeHubModule(): Promise<HubModule> {
    const here = dirname(fileURLToPath(import.meta.url));
    const candidates = [
        join(here, '..', '..', 'api', 'src', 'services', 'realtime', 'realtimeHub.ts'),
        join(here, '..', '..', 'api', 'services', 'realtime', 'realtimeHub.js'),
        join(here, '..', '..', '..', 'artifact', 'api', 'services', 'realtime', 'realtimeHub.js'),
    ];
    for (const p of candidates) {
        if (existsSync(p)) {
            return import(pathToFileURL(p).href) as Promise<HubModule>;
        }
    }

    throw new Error('realtimeHub tidak ditemukan');
}

/** Simpan nilai env realtime sebelum tes. */
function backupEnv(): void {
    for (const key of ENV_KEYS) {
        envBackup[key] = process.env[key];
    }
}

/** Pulihkan env realtime setelah tes. */
function restoreEnv(): void {
    for (const key of ENV_KEYS) {
        if (envBackup[key] === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = envBackup[key];
        }
    }
}

/** Tunggu microtask publish async selesai. */
function flushPublish(): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, 100);
    });
}

describe('fwRealtimePublish', () => {
    afterEach(async () => {
        resetFwRealtimePublishCacheForTests();
        const hubMod = await loadRealtimeHubModule();
        hubMod.resetRealtimeHubForTests();
        restoreEnv();
    });

    it('no-op aman bila FW_REALTIME_ENABLED=false', async () => {
        backupEnv();
        process.env.FW_REALTIME_ENABLED = 'false';
        resetFwRealtimePublishCacheForTests();

        assert.doesNotThrow(() => {
            publishFwRealtimeEvent({ userId: 'u1', channel: 'notifikasi' }, 'notifikasi.new', { id: 1 });
        });

        await flushPublish();
    });

    it('meneruskan event ke hub singleton bila realtime aktif', async () => {
        backupEnv();
        process.env.FW_REALTIME_ENABLED = 'true';
        resetFwRealtimePublishCacheForTests();
        const hubMod = await loadRealtimeHubModule();
        hubMod.resetRealtimeHubForTests();

        const received: RealtimeOutboundPayload[] = [];
        const hub = hubMod.getRealtimeHub();
        const unsub = hub.subscribe('test-fwRealtimePublish', {
            userId: 'user-publish-test',
            channels: ['notifikasi'],
            send: (payload) => {
                received.push(payload);
            },
        });

        publishFwRealtimeEvent(
            { userId: 'user-publish-test', channel: 'notifikasi' },
            'notifikasi.new',
            { id: 7, judul: 'Halo' },
        );

        await flushPublish();
        unsub();

        assert.equal(received.length, 1);
        assert.equal(received[0]?.channel, 'notifikasi');
        assert.equal(received[0]?.event, 'notifikasi.new');
        assert.deepEqual(received[0]?.data, { id: 7, judul: 'Halo' });
    });

    it('resetFwRealtimePublishCacheForTests mengosongkan cache hub', async () => {
        backupEnv();
        process.env.FW_REALTIME_ENABLED = 'true';
        resetFwRealtimePublishCacheForTests();
        const hubMod = await loadRealtimeHubModule();
        hubMod.resetRealtimeHubForTests();

        publishFwRealtimeEvent({ userId: 'u-cache', channel: 'inbox' }, 'inbox.summary.changed', { folder: 'inbox' });
        await flushPublish();

        resetFwRealtimePublishCacheForTests();
        assert.doesNotThrow(() => {
            publishFwRealtimeEvent({ userId: 'u-cache', channel: 'inbox' }, 'inbox.summary.changed', { folder: 'inbox' });
        });
        await flushPublish();
    });
});
