import assert from 'node:assert';
import { after, before, describe, it } from 'node:test';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import type { FwUserRow } from './sanctum.js';
import { ensureJwtRevokedTable, revokeJwtByJti, resetJwtRevokedPruneThrottleForTests, signAccessToken, verifyAccessToken } from './jwt.js';

function mockEnv(): AppEnv {
    return {
        jwt: {
            secret: '01234567890123456789012345678901',
            iss: 'fw-integra',
            aud: 'fw-integra-api',
            expiresInSec: 3600,
        },
    } as AppEnv;
}

type Row = Record<string, unknown>;

/** Mock Knex in-memory — tes JWT tanpa driver SQLite (`better-sqlite3`). */
function createMemoryKnex(): Knex & { pruneDeleteCount: { value: number } } {
    const tables: Record<string, Row[]> = {
        fw_users: [],
        fw_sessions: [],
        fw_jwt_revoked_jti: [],
    };
    const tableReady = new Set<string>();
    const pruneDeleteCount = { value: 0 };

    const matchEq = (row: Row, cond: Row): boolean =>
        Object.entries(cond).every(([k, v]) => row[k] === v);

    function query(table: string) {
        return {
            where(cond: Row | string, op?: string, val?: unknown) {
                if (typeof cond === 'string' && op === '<' && val instanceof Date) {
                    const col = cond;
                    const cutoff = val;
                    return {
                        async delete(): Promise<number> {
                            pruneDeleteCount.value += 1;
                            const before = tables[table]?.length ?? 0;
                            tables[table] = (tables[table] ?? []).filter((row) => {
                                const cell = row[col];
                                if (cell instanceof Date) {
                                    return cell >= cutoff;
                                }
                                return true;
                            });
                            return before - (tables[table]?.length ?? 0);
                        },
                    };
                }

                const whereCond = cond as Row;
                const filtered = () => (tables[table] ?? []).filter((r) => matchEq(r, whereCond));

                return {
                    whereNull(col: string) {
                        return {
                            async first(): Promise<Row | undefined> {
                                return filtered().find((r) => r[col] == null);
                            },
                        };
                    },
                    select(_cols: string | string[]) {
                        return {
                            async first(): Promise<Row | undefined> {
                                return filtered()[0];
                            },
                        };
                    },
                    async first(): Promise<Row | undefined> {
                        return filtered()[0];
                    },
                    async delete(): Promise<number> {
                        const keep = (tables[table] ?? []).filter((r) => !matchEq(r, whereCond));
                        const removed = (tables[table]?.length ?? 0) - keep.length;
                        tables[table] = keep;
                        return removed;
                    },
                };
            },
            async insert(data: Row | Row[]): Promise<number[]> {
                const rows = Array.isArray(data) ? data : [data];
                if (!tables[table]) {
                    tables[table] = [];
                }
                tables[table].push(...rows.map((r) => ({ ...r })));
                return [1];
            },
        };
    }

    const knexFn = ((table: string) => query(table)) as unknown as Knex;
    knexFn.schema = {
        hasTable: async (name: string) => tableReady.has(name),
        createTable: async (name: string) => {
            tables[name] = [];
            tableReady.add(name);
        },
    } as Knex['schema'];
    knexFn.client = { config: { client: 'pg' } } as Knex['client'];
    knexFn.raw = async (sql: string, bindings?: unknown[]) => {
        if (sql.includes('INSERT INTO fw_jwt_revoked_jti') && bindings && bindings.length >= 2) {
            const [jti, expiresAt] = bindings as [string, Date];
            const exists = (tables.fw_jwt_revoked_jti ?? []).some((r) => r.jti === jti);
            if (!exists) {
                if (!tables.fw_jwt_revoked_jti) {
                    tables.fw_jwt_revoked_jti = [];
                }
                tables.fw_jwt_revoked_jti.push({ jti, expires_at: expiresAt });
            }
        }

        return { rows: [] };
    };

    (knexFn as Knex & { pruneDeleteCount: { value: number } }).pruneDeleteCount = pruneDeleteCount;

    return knexFn as Knex & { pruneDeleteCount: { value: number } };
}

describe('jwt access token', () => {
    let knex: Knex & { pruneDeleteCount: { value: number } };
    const pruneEnvKey = 'FW_JWT_REVOKED_PRUNE_INTERVAL_MS';
    let savedPruneInterval: string | undefined;

    before(async () => {
        savedPruneInterval = process.env[pruneEnvKey];
        process.env[pruneEnvKey] = '60000';
        resetJwtRevokedPruneThrottleForTests();
        knex = createMemoryKnex();
        await ensureJwtRevokedTable(knex);
        await knex.schema.createTable('fw_users');
        await knex.schema.createTable('fw_sessions');

        const user: Partial<FwUserRow> = {
            user_id: 'u1',
            username: 'alice',
            password: 'x',
            active: 1,
        };
        await knex('fw_users').insert(user);
        await knex('fw_sessions').insert({
            session_id: 'sess-1',
            user_id: 'u1',
            time_logout: null,
        });
    });

    after(async () => {
        if (savedPruneInterval === undefined) {
            delete process.env[pruneEnvKey];
        } else {
            process.env[pruneEnvKey] = savedPruneInterval;
        }
        resetJwtRevokedPruneThrottleForTests();
        await knex.destroy?.();
    });

    it('sign lalu verify mengembalikan user dan sessionId', async () => {
        const env = mockEnv();
        const user = (await knex<FwUserRow>('fw_users').where({ user_id: 'u1' }).first())!;
        const { token } = await signAccessToken(env, user, 'sess-1');
        const ctx = await verifyAccessToken(knex, env, token);
        assert.ok(ctx !== null);
        assert.strictEqual(ctx!.user.user_id, 'u1');
        assert.strictEqual(ctx!.sessionId, 'sess-1');
        assert.equal('password' in ctx!.user, false);
        assert.ok(ctx!.passwordHash.length > 0);
    });

    it('setelah revoke jti, verify gagal', async () => {
        const env = mockEnv();
        const user = (await knex<FwUserRow>('fw_users').where({ user_id: 'u1' }).first())!;
        const { token, jti } = await signAccessToken(env, user, 'sess-1');
        await revokeJwtByJti(knex, jti, new Date(Date.now() + 3600_000));
        const ctx = await verifyAccessToken(knex, env, token);
        assert.strictEqual(ctx, null);
    });

    it('prune denylist di-throttle — verify berurutan tidak memicu DELETE tiap kali', async () => {
        resetJwtRevokedPruneThrottleForTests();
        knex.pruneDeleteCount.value = 0;
        const env = mockEnv();
        const user = (await knex<FwUserRow>('fw_users').where({ user_id: 'u1' }).first())!;
        const { token } = await signAccessToken(env, user, 'sess-1');

        const ctx1 = await verifyAccessToken(knex, env, token);
        const pruneAfterFirst = knex.pruneDeleteCount.value;
        const ctx2 = await verifyAccessToken(knex, env, token);
        const pruneAfterSecond = knex.pruneDeleteCount.value;

        assert.ok(ctx1 !== null);
        assert.ok(ctx2 !== null);
        assert.equal(pruneAfterFirst, 1);
        assert.equal(pruneAfterSecond, 1);
    });
});
