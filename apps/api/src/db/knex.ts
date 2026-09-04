import type { Knex } from 'knex';
import knexFactory from 'knex';
import type { AppEnv } from '../config/env.js';

let singleton: Knex | null = null;

/** Buat instance Knex dengan pool dan statement timeout dari env. */
export function createKnex(env: AppEnv): Knex {
    const pool = env.dbPool;
    const client = env.db.client;

    const knexConfig: Knex.Config = {
        client,
        connection: env.db.connection,
        pool: {
            min: pool.min,
            max: pool.max,
            acquireTimeoutMillis: pool.acquireTimeoutMillis,
            createTimeoutMillis: pool.createTimeoutMillis,
            idleTimeoutMillis: pool.idleTimeoutMillis,
            afterCreate(
                conn: unknown,
                done: (err: Error | null, conn: unknown) => void,
            ): void {
                if (client === 'pg' && pool.statementTimeoutMs > 0) {
                    const pgConn = conn as { query: (sql: string, cb: (err: Error | null) => void) => void };
                    pgConn.query(`SET statement_timeout = ${String(pool.statementTimeoutMs)}`, (err) => {
                        done(err, conn);
                    });

                    return;
                }
                done(null, conn);
            },
        },
        useNullAsDefault: client === 'better-sqlite3',
    };

    return knexFactory(knexConfig);
}

export function getKnex(): Knex {
    if (singleton === null) {
        throw new Error('Knex belum diinisialisasi; panggil setKnexFromEnv() di bootstrap.');
    }

    return singleton;
}

export function setKnexFromEnv(env: AppEnv): Knex {
    if (singleton !== null) {
        return singleton;
    }
    singleton = createKnex(env);

    return singleton;
}

export async function destroyKnex(): Promise<void> {
    if (singleton !== null) {
        await singleton.destroy();
        singleton = null;
    }
}
