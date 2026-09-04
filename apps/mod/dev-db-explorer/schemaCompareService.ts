import type { Knex } from 'knex';

import {
    diffSchemaSnapshots,
    normalizeColumnDefault,
    type SchemaColumnDef,
    type SchemaCompareResult,
    type SchemaIndexDef,
    type SchemaSnapshot,
} from './schema-compare-diff.js';
import {
    fetchRemoteSchemaPgDump,
    fetchRemoteSchemaSnapshot,
    loginRemoteApi,
    normalizeRemoteApiBaseUrl,
    type SchemaCompareAuth,
} from './schemaCompareApiClient.js';
import {
    buildPgDumpCompareResult,
    collectPgDumpSchema,
    type SchemaPgDumpCompareResult,
} from './schemaPgDumpService.js';

export type { SchemaCompareAuth } from './schemaCompareApiClient.js';
export { normalizeRemoteApiBaseUrl };

export type {
    SchemaColumnDef,
    SchemaCompareResult,
    SchemaIndexDef,
    SchemaSnapshot,
    TableColumnDiff,
} from './schema-compare-diff.js';
export type { SchemaPgDumpCompareResult, PgDumpDiffLine, PgDumpObjectCompare } from './schemaPgDumpService.js';
export { diffSchemaSnapshots };

/** Meta perbandingan untuk UI (tanpa kredensial). */
export type SchemaCompareMeta = {
    driver_supported: boolean;
    compare_method: 'pg_dump' | 'snapshot';
    pg_dump_available: boolean;
    local: { host: string; database: string; schema_name: string };
    /** URL API server default dari env (`DB_REMOTE_API_URL`), opsional. */
    default_remote_api_url: string | null;
    hint: string;
};

const PG_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Baca identifier schema PostgreSQL dari env lokal. */
function parsePgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '' || !PG_IDENT.test(s)) {
        return null;
    }

    return s;
}

/** Hasil `knex.raw` driver pg. */
function isPgRawResult(raw: unknown): raw is { rows: unknown[] } {
    if (raw === null || typeof raw !== 'object') {
        return false;
    }

    return Array.isArray((raw as { rows?: unknown }).rows);
}

/** Normalisasi baris hasil query mentah. */
function unwrapRawRows(raw: unknown): Record<string, unknown>[] {
    if (isPgRawResult(raw)) {
        return raw.rows.map((r) => ({ ...(r as object) } as Record<string, unknown>));
    }
    if (Array.isArray(raw) && raw[0] !== undefined) {
        const rows = raw[0];
        if (Array.isArray(rows)) {
            return rows.map((r) => ({ ...(r as object) } as Record<string, unknown>));
        }
    }

    return [];
}

/** Driver Knex yang didukung untuk perbandingan schema. */
function knexClientId(knex: Knex): string {
    return String(knex.client.config.client ?? '');
}

function isPgKnexClient(knex: Knex): boolean {
    const c = knexClientId(knex);
    return c === 'pg' || c === 'postgres';
}

function isMysqlKnexClient(knex: Knex): boolean {
    const c = knexClientId(knex);
    return c === 'mysql' || c === 'mysql2' || c === 'mariadb';
}

/** Label koneksi aman (tanpa password) dari config Knex. */
export function connectionLabel(knex: Knex, schemaName: string): { host: string; database: string; schema_name: string } {
    const conn = (knex.client.config.connection as Record<string, unknown>) ?? {};
    const host = String(conn.host ?? conn.server ?? 'localhost');
    const database = String(conn.database ?? '');

    return { host, database, schema_name: schemaName };
}

/** Meta perbandingan untuk response data.list / UI. */
export function buildSchemaCompareMeta(localKnex: Knex): SchemaCompareMeta {
    const driverSupported = isPgKnexClient(localKnex) || isMysqlKnexClient(localKnex);

    let localSchema = '';
    if (isPgKnexClient(localKnex)) {
        localSchema = parsePgSchemaFromEnv() ?? 'public';
    } else if (isMysqlKnexClient(localKnex)) {
        const conn = (localKnex.client.config.connection as Record<string, unknown>) ?? {};
        localSchema = String(conn.database ?? '');
    }

    const local = connectionLabel(localKnex, localSchema);
    const defaultUrl = (process.env.DB_REMOTE_API_URL ?? '').trim();

    let hint =
        'Bandingkan struktur schema lokal dengan server remote. Konfirmasi password akun saat diminta.';
    if (!driverSupported) {
        hint = 'Driver database saat ini belum didukung untuk perbandingan schema.';
    } else if (isMysqlKnexClient(localKnex)) {
        hint = 'Bandingkan snapshot struktur MySQL/MariaDB lokal dengan server remote.';
    }

    return {
        driver_supported: driverSupported,
        compare_method: isPgKnexClient(localKnex) ? 'pg_dump' : 'snapshot',
        pg_dump_available: isPgKnexClient(localKnex),
        local,
        default_remote_api_url: defaultUrl !== '' ? defaultUrl : null,
        hint,
    };
}

/** Parse angka metadata kolom dari information_schema. */
function parseOptionalInt(v: unknown): number | null {
    if (v === null || v === undefined || v === '') {
        return null;
    }
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** Bangun SchemaColumnDef dari baris introspeksi. */
function mapColumnRow(row: Record<string, unknown>): SchemaColumnDef {
    return {
        name: String(row.column_name ?? ''),
        data_type: String(row.data_type ?? '').trim(),
        is_nullable: String(row.is_nullable ?? '').toUpperCase() === 'YES',
        column_default: normalizeColumnDefault(row.column_default),
        char_max_length: parseOptionalInt(row.char_max_length),
        numeric_precision: parseOptionalInt(row.numeric_precision),
        numeric_scale: parseOptionalInt(row.numeric_scale),
        datetime_precision: parseOptionalInt(row.datetime_precision),
    };
}

/** Kumpulkan snapshot schema PostgreSQL. */
async function collectPostgresSnapshot(knex: Knex, schemaName: string): Promise<SchemaSnapshot> {
    const columnsRaw = await knex.raw(
        `SELECT
            c.table_name,
            c.column_name,
            format_type(a.atttypid, a.atttypmod) AS data_type,
            c.is_nullable,
            pg_get_expr(ad.adbin, ad.adrelid) AS column_default,
            c.ordinal_position,
            c.character_maximum_length AS char_max_length,
            c.numeric_precision,
            c.numeric_scale,
            c.datetime_precision
         FROM information_schema.columns c
         JOIN information_schema.tables t
           ON t.table_schema = c.table_schema AND t.table_name = c.table_name
         JOIN pg_catalog.pg_namespace n ON n.nspname = c.table_schema
         JOIN pg_catalog.pg_class cl
           ON cl.relnamespace = n.oid AND cl.relname = c.table_name AND cl.relkind = 'r'
         JOIN pg_catalog.pg_attribute a
           ON a.attrelid = cl.oid
          AND a.attname = c.column_name
          AND a.attnum > 0
          AND NOT a.attisdropped
         LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = cl.oid AND ad.adnum = a.attnum
         WHERE c.table_schema = ?
           AND t.table_type = 'BASE TABLE'
         ORDER BY c.table_name, c.ordinal_position`,
        [schemaName],
    );

    const tables: Record<string, SchemaColumnDef[]> = {};
    for (const row of unwrapRawRows(columnsRaw)) {
        const tableName = String(row.table_name ?? '');
        if (tableName === '') {
            continue;
        }
        const col = mapColumnRow(row);
        if (!tables[tableName]) {
            tables[tableName] = [];
        }
        tables[tableName].push(col);
    }

    const enumsRaw = await knex.raw(
        `SELECT t.typname AS enum_name, e.enumlabel AS enum_value, e.enumsortorder AS sort_order
         FROM pg_type t
         JOIN pg_enum e ON t.oid = e.enumtypid
         JOIN pg_namespace n ON n.oid = t.typnamespace
         WHERE n.nspname = ?
         ORDER BY t.typname, e.enumsortorder`,
        [schemaName],
    );
    const enums: Record<string, string[]> = {};
    for (const row of unwrapRawRows(enumsRaw)) {
        const name = String(row.enum_name ?? '');
        const value = String(row.enum_value ?? '');
        if (name === '' || value === '') {
            continue;
        }
        if (!enums[name]) {
            enums[name] = [];
        }
        enums[name].push(value);
    }

    const viewsRaw = await knex.raw(
        `SELECT table_name AS name
         FROM information_schema.tables
         WHERE table_schema = ? AND table_type = 'VIEW'
         ORDER BY table_name`,
        [schemaName],
    );
    const views = unwrapRawRows(viewsRaw).map((r) => String(r.name ?? '')).filter(Boolean);

    const indexesRaw = await knex.raw(
        `SELECT tablename AS table_name, indexname AS index_name, indexdef AS index_def
         FROM pg_indexes
         WHERE schemaname = ?
         ORDER BY tablename, indexname`,
        [schemaName],
    );
    const indexes: Record<string, SchemaIndexDef[]> = {};
    for (const row of unwrapRawRows(indexesRaw)) {
        const tableName = String(row.table_name ?? '');
        const indexName = String(row.index_name ?? '');
        if (tableName === '' || indexName === '') {
            continue;
        }
        if (!indexes[tableName]) {
            indexes[tableName] = [];
        }
        indexes[tableName].push({
            name: indexName,
            definition: String(row.index_def ?? '').replace(/\s+/g, ' ').trim(),
        });
    }

    const label = connectionLabel(knex, schemaName);

    return {
        host: label.host,
        database: label.database,
        schema_name: schemaName,
        tables,
        enums,
        views,
        indexes,
    };
}

/** Kumpulkan snapshot schema MySQL/MariaDB. */
async function collectMysqlSnapshot(knex: Knex, schemaName: string): Promise<SchemaSnapshot> {
    const columnsRaw = await knex.raw(
        `SELECT
            c.TABLE_NAME AS table_name,
            c.COLUMN_NAME AS column_name,
            c.COLUMN_TYPE AS data_type,
            c.IS_NULLABLE AS is_nullable,
            c.COLUMN_DEFAULT AS column_default,
            c.CHARACTER_MAXIMUM_LENGTH AS char_max_length,
            c.NUMERIC_PRECISION AS numeric_precision,
            c.NUMERIC_SCALE AS numeric_scale,
            c.DATETIME_PRECISION AS datetime_precision,
            c.ORDINAL_POSITION AS ordinal_position
         FROM information_schema.COLUMNS c
         JOIN information_schema.TABLES t
           ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
         WHERE c.TABLE_SCHEMA = ? AND t.TABLE_TYPE = 'BASE TABLE'
         ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`,
        [schemaName],
    );

    const tables: Record<string, SchemaColumnDef[]> = {};
    for (const row of unwrapRawRows(columnsRaw)) {
        const tableName = String(row.table_name ?? '');
        if (tableName === '') {
            continue;
        }
        const col = mapColumnRow(row);
        if (!tables[tableName]) {
            tables[tableName] = [];
        }
        tables[tableName].push(col);
    }

    const viewsRaw = await knex.raw(
        `SELECT TABLE_NAME AS name
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'VIEW'
         ORDER BY TABLE_NAME`,
        [schemaName],
    );
    const views = unwrapRawRows(viewsRaw).map((r) => String(r.name ?? '')).filter(Boolean);

    const indexesRaw = await knex.raw(
        `SELECT TABLE_NAME AS table_name, INDEX_NAME AS index_name,
                GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columns_def
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ?
         GROUP BY TABLE_NAME, INDEX_NAME
         ORDER BY TABLE_NAME, INDEX_NAME`,
        [schemaName],
    );
    const indexes: Record<string, SchemaIndexDef[]> = {};
    for (const row of unwrapRawRows(indexesRaw)) {
        const tableName = String(row.table_name ?? '');
        const indexName = String(row.index_name ?? '');
        if (tableName === '' || indexName === '') {
            continue;
        }
        if (!indexes[tableName]) {
            indexes[tableName] = [];
        }
        indexes[tableName].push({
            name: indexName,
            definition: String(row.columns_def ?? '').trim(),
        });
    }

    const label = connectionLabel(knex, schemaName);

    return {
        host: label.host,
        database: label.database,
        schema_name: schemaName,
        tables,
        enums: {},
        views,
        indexes,
    };
}

/** Opsi override nama schema/database saat introspeksi. */
export type CollectSchemaSnapshotOptions = {
    /** Schema PostgreSQL eksplisit (mis. DB_REMOTE_PG_SCHEMA untuk koneksi server). */
    pg_schema?: string;
    /** Nama database MySQL eksplisit. */
    mysql_database?: string;
};

/** Ambil snapshot struktur dari satu koneksi Knex. */
export async function collectSchemaSnapshot(
    knex: Knex,
    options?: CollectSchemaSnapshotOptions,
): Promise<SchemaSnapshot> {
    if (isPgKnexClient(knex)) {
        const override = (options?.pg_schema ?? '').trim();
        let schemaName: string;
        if (override !== '' && PG_IDENT.test(override)) {
            schemaName = override;
        } else {
            const fromEnv = parsePgSchemaFromEnv();
            if (fromEnv !== null) {
                schemaName = fromEnv;
            } else {
                const cur = await knex.raw('SELECT current_schema() AS name');
                schemaName = String(unwrapRawRows(cur)[0]?.name ?? 'public');
            }
        }

        return collectPostgresSnapshot(knex, schemaName);
    }

    if (isMysqlKnexClient(knex)) {
        const overrideDb = (options?.mysql_database ?? '').trim();
        const conn = (knex.client.config.connection as Record<string, unknown>) ?? {};
        const schemaName = overrideDb !== '' ? overrideDb : String(conn.database ?? '').trim();
        if (schemaName === '') {
            throw new Error('ERR_VALIDATE_422: Nama database tidak terbaca dari konfigurasi');
        }

        return collectMysqlSnapshot(knex, schemaName);
    }

    throw new Error('ERR_VALIDATE_422: Perbandingan schema hanya didukung untuk PostgreSQL dan MySQL/MariaDB.');
}

/** Opsi autentikasi & deteksi server lokal untuk perbandingan via API. */
export type SchemaCompareViaApiOptions = {
    /** Username akun di server target (login remote). */
    username: string;
    /** Password akun di server target (login remote). */
    password: string;
    /** Kandidat URL API lokal (origin) untuk hindari loop HTTP ke diri sendiri. */
    localApiBases: string[];
};

/** Normalisasi origin URL API untuk perbandingan (hanya scheme+host+port). */
function apiOriginKey(raw: string): string | null {
    try {
        const u = new URL(normalizeRemoteApiBaseUrl(raw));

        return u.origin.toLowerCase();
    } catch {
        return null;
    }
}

/** Apakah URL target mengarah ke API server yang sama dengan instance lokal. */
export function isLocalApiTarget(remoteApiBaseUrl: string, localApiBases: string[]): boolean {
    const remoteKey = apiOriginKey(remoteApiBaseUrl);
    if (remoteKey === null) {
        return false;
    }

    for (const base of localApiBases) {
        const localKey = apiOriginKey(base);
        if (localKey !== null && localKey === remoteKey) {
            return true;
        }
    }

    return false;
}

/** Kandidat URL API instance Node lokal dari env + konteks request. */
export function buildDefaultLocalApiBases(ctx?: {
    publicBaseUrl?: string;
    requestPublicBaseUrl?: string;
}): string[] {
    const port = String(process.env.FW_SERVER_PORT ?? '3002').trim();
    const host = String(process.env.FW_SERVER_HOST ?? '127.0.0.1').trim();
    const fromCtx = [ctx?.requestPublicBaseUrl, ctx?.publicBaseUrl]
        .map((s) => String(s ?? '').trim())
        .filter(Boolean);

    return [
        ...fromCtx,
        `http://${host}:${port}`,
        `http://127.0.0.1:${port}`,
        `http://localhost:${port}`,
    ];
}

/** Jalankan perbandingan lokal (Knex) vs server remote (API FW-Integra). */
export async function runSchemaCompareViaApi(
    localKnex: Knex,
    remoteApiBaseUrl: string,
    options: SchemaCompareViaApiOptions,
): Promise<SchemaCompareResult | SchemaPgDumpCompareResult> {
    normalizeRemoteApiBaseUrl(remoteApiBaseUrl);

    if (isPgKnexClient(localKnex)) {
        const localDump = await collectPgDumpSchema(localKnex);

        let remoteDump: { ddl: string; host: string; database: string; schema_name: string };
        if (isLocalApiTarget(remoteApiBaseUrl, options.localApiBases)) {
            remoteDump = await collectPgDumpSchema(localKnex);
        } else {
            const auth = await loginRemoteApi(remoteApiBaseUrl, options.username, options.password);
            remoteDump = await fetchRemoteSchemaPgDump(remoteApiBaseUrl, auth);
        }

        return buildPgDumpCompareResult(
            {
                host: localDump.host,
                database: localDump.database,
                schema_name: localDump.schema_name,
            },
            {
                host: remoteDump.host,
                database: remoteDump.database,
                schema_name: remoteDump.schema_name,
            },
            localDump.ddl,
            remoteDump.ddl,
        );
    }

    const localSnapshot = await collectSchemaSnapshot(localKnex);

    let remoteSnapshot: SchemaSnapshot;
    if (isLocalApiTarget(remoteApiBaseUrl, options.localApiBases)) {
        remoteSnapshot = await collectSchemaSnapshot(localKnex);
    } else {
        const auth = await loginRemoteApi(remoteApiBaseUrl, options.username, options.password);
        remoteSnapshot = await fetchRemoteSchemaSnapshot(remoteApiBaseUrl, auth);
    }

    return diffSchemaSnapshots(localSnapshot, remoteSnapshot);
}
