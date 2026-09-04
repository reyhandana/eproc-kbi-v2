import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

import type { Knex } from 'knex';

/** True bila koneksi Knex memakai SSL. */
function connectionUsesSsl(config: Record<string, unknown>): boolean {
    const ssl = config.ssl;
    if (ssl === true) {
        return true;
    }
    if (ssl && typeof ssl === 'object') {
        return true;
    }

    return false;
}

/** Path biner `pg_dump` dari env atau PATH. */
function resolvePgDumpBinary(): string {
    const fromEnv = (process.env.FW_PGDUMP_PATH ?? '').trim();
    if (fromEnv !== '') {
        const looksAbsolute = fromEnv.startsWith('/') || /^[A-Za-z]:[\\/]/.test(fromEnv);
        if (looksAbsolute && !existsSync(fromEnv)) {
            throw new Error(`ERR_RUNTIME_500: FW_PGDUMP_PATH tidak ada di disk: ${fromEnv}`);
        }

        return fromEnv;
    }

    return 'pg_dump';
}

/**
 * Jalankan `pg_dump --schema-only` untuk satu schema PostgreSQL.
 * Dipakai perbandingan skema / peer remote — independen dari layanan backup penuh.
 */
export function pgDumpSchemaOnly(knex: Knex, schemaName: string): Promise<string> {
    return new Promise((resolveFn, reject) => {
        const client = String(knex.client.config.client ?? '');
        if (client !== 'pg' && client !== 'postgres') {
            reject(new Error('ERR_VALIDATE_422: pg_dump schema-only hanya untuk PostgreSQL'));
            return;
        }

        const schema = String(schemaName ?? '').trim();
        if (schema === '' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) {
            reject(new Error('ERR_VALIDATE_422: Nama schema tidak valid'));
            return;
        }

        const config = (knex.client.config.connection as Record<string, unknown>) ?? {};
        const host = String(config.host ?? '127.0.0.1');
        const port = String(config.port ?? '5432');
        const user = String(config.username ?? config.user ?? 'postgres');
        const pass = String(config.password ?? '');
        const database = String(config.database ?? '');

        const env: NodeJS.ProcessEnv = { ...process.env };
        env.PGPASSWORD = pass;
        if (connectionUsesSsl(config)) {
            env.PGSSLMODE = 'require';
        }

        const binary = resolvePgDumpBinary();
        const args = [
            '-h',
            host.replace(/\n/g, ''),
            '-p',
            port.replace(/\n/g, ''),
            '-U',
            user.replace(/\n/g, ''),
            '-d',
            database.replace(/\n/g, ''),
            '--schema-only',
            '--no-owner',
            '--no-acl',
            '-n',
            schema.replace(/\n/g, ''),
        ];

        const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], env });
        let stdout = '';
        let stderr = '';
        child.stdout?.on('data', (chunk: Buffer) => {
            stdout += chunk.toString();
        });
        child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString();
        });

        child.on('error', (err: NodeJS.ErrnoException) => {
            if (err.code === 'ENOENT') {
                reject(
                    new Error(
                        'ERR_RUNTIME_500: pg_dump tidak ditemukan. Pasang klien PostgreSQL (CLI), atau set ' +
                            'FW_PGDUMP_PATH ke path penuh biner, mis. /opt/homebrew/opt/libpq/bin/pg_dump ' +
                            '(brew install libpq) atau bin Postgres.app.',
                    ),
                );

                return;
            }
            reject(err);
        });

        child.on('close', (code) => {
            if (code !== 0) {
                const detail = stderr.trim() !== '' ? stderr.trim() : `exit ${String(code)}`;
                reject(new Error(`ERR_RUNTIME_500: pg_dump gagal: ${detail}`));

                return;
            }
            resolveFn(stdout);
        });
    });
}
