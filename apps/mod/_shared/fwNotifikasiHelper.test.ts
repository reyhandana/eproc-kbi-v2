import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Knex } from 'knex';
import type { RealtimeOutboundPayload } from '../../api/src/services/realtime/realtimeHub.js';
import { createFwNotifikasi } from './fwNotifikasiHelper.js';
import { resetFwRealtimePublishCacheForTests } from './fwRealtimePublish.js';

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

/** Knex mock minimal untuk insert fw_notifikasi + returning. */
function createKnexMock(insertedRow: Record<string, unknown>): Knex {
    return ((table: string) => {
        assert.equal(table, 'fw_notifikasi');

        return {
            insert(row: Record<string, unknown>) {
                assert.equal(row.user_id, insertedRow.user_id);
                assert.equal(row.judul, insertedRow.judul);
                return {
                    returning() {
                        return Promise.resolve([insertedRow]);
                    },
                };
            },
        };
    }) as unknown as Knex;
}

describe('createFwNotifikasi', () => {
    afterEach(async () => {
        resetFwRealtimePublishCacheForTests();
        const hubMod = await loadRealtimeHubModule();
        hubMod.resetRealtimeHubForTests();
        restoreEnv();
    });

    it('menolak user_id kosong', async () => {
        const knex = createKnexMock({ id: 1, user_id: 'x', judul: 'A' });
        await assert.rejects(
            () => createFwNotifikasi(knex, { user_id: '', judul: 'A' }),
            /ERR_VALIDATE_422: user_id wajib/,
        );
    });

    it('menolak judul kosong', async () => {
        const knex = createKnexMock({ id: 1, user_id: 'u1', judul: 'A' });
        await assert.rejects(
            () => createFwNotifikasi(knex, { user_id: 'u1', judul: '   ' }),
            /ERR_VALIDATE_422: judul wajib/,
        );
    });

    it('insert baris dan publish notifikasi.new ke userId benar', async () => {
        backupEnv();
        process.env.FW_REALTIME_ENABLED = 'true';
        resetFwRealtimePublishCacheForTests();
        const hubMod = await loadRealtimeHubModule();
        hubMod.resetRealtimeHubForTests();

        const received: RealtimeOutboundPayload[] = [];
        const hub = hubMod.getRealtimeHub();
        const unsub = hub.subscribe('test-fwNotifikasiHelper', {
            userId: 'user-notif-1',
            channels: ['notifikasi'],
            send: (payload) => {
                received.push(payload);
            },
        });

        const knex = createKnexMock({
            id: 42,
            user_id: 'user-notif-1',
            jenis: 'info',
            judul: 'Pesan sistem',
            module_id: 'fw-berita',
        });

        const row = await createFwNotifikasi(knex, {
            user_id: 'user-notif-1',
            judul: 'Pesan sistem',
            module_id: 'fw-berita',
        });

        await flushPublish();
        unsub();

        assert.equal(row.id, 42);
        assert.equal(received.length, 1);
        assert.equal(received[0]?.channel, 'notifikasi');
        assert.equal(received[0]?.event, 'notifikasi.new');
        assert.deepEqual(received[0]?.data, {
            id: 42,
            judul: 'Pesan sistem',
            jenis: 'info',
            module_id: 'fw-berita',
        });
    });
});
