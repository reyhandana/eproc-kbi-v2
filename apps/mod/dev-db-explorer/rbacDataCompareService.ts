import type { Knex } from 'knex';

import {
    fetchRemoteRbacDataSnapshot,
    loginRemoteApi,
    normalizeRemoteApiBaseUrl,
} from './schemaCompareApiClient.js';
import {
    connectionLabel,
    isLocalApiTarget,
    type SchemaCompareViaApiOptions,
} from './schemaCompareService.js';

/** Tabel RBAC yang diizinkan untuk banding konten. */
export type RbacTableId = 'fw_modules' | 'fw_actions' | 'fw_groups';

/** Arah sinkronisasi data RBAC. */
export type RbacSyncDirection = 'to_local' | 'to_remote';

/** Status perbedaan satu baris. */
export type RbacRowStatus = 'only_local' | 'only_remote' | 'changed' | 'identical';

/** Snapshot isi tiga tabel RBAC dari satu sumber. */
export type RbacDataSnapshot = {
    host: string;
    database: string;
    schema_name: string;
    tables: Record<RbacTableId, Record<string, Record<string, unknown>>>;
};

/** Perbedaan satu baris antar lokal dan remote. */
export type RbacRowDiff = {
    table: RbacTableId;
    /** Kunci bisnis (module_id / module_id|action_id / group_id). */
    key: string;
    status: RbacRowStatus;
    local: Record<string, unknown> | null;
    remote: Record<string, unknown> | null;
    changed_fields: string[];
};

/** Ringkasan per tabel. */
export type RbacTableSummary = {
    only_local: number;
    only_remote: number;
    changed: number;
    identical: number;
    total_local: number;
    total_remote: number;
};

/** Hasil perbandingan konten RBAC. */
export type RbacDataCompareResult = {
    method: 'rbac_data';
    local: { host: string; database: string; schema_name: string };
    remote: { host: string; database: string; schema_name: string };
    summary: {
        identical: boolean;
        only_local_count: number;
        only_remote_count: number;
        changed_count: number;
        diff_count: number;
        tables: Record<RbacTableId, RbacTableSummary>;
    };
    /** Baris yang berbeda (tanpa identical). */
    rows: RbacRowDiff[];
};

/** Hasil generate SQL sinkronisasi. */
export type RbacSyncSqlResult = {
    direction: RbacSyncDirection;
    direction_label: string;
    schema_name: string;
    sql: string;
    statement_count: number;
    upsert_count: number;
    delete_count: number;
    warning: string | null;
};

const PG_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Daftar tabel yang diizinkan. */
export const RBAC_COMPARE_TABLES: readonly RbacTableId[] = ['fw_modules', 'fw_actions', 'fw_groups'];

/** Kolom diabaikan saat banding nilai (volatil / serial lokal). */
const IGNORE_COMPARE_COLUMNS: ReadonlySet<string> = new Set(['created_at', 'updated_at', 'id']);

/** Kolom yang tidak ikut di INSERT/UPDATE (serial lokal). */
const OMIT_SYNC_COLUMNS: ReadonlySet<string> = new Set(['id']);

/** Definisi kunci & urutan kolom per tabel. */
const TABLE_DEFS: Record<
    RbacTableId,
    {
        keyColumns: string[];
        columns: string[];
        conflictTarget: string;
    }
> = {
    fw_modules: {
        keyColumns: ['module_id'],
        columns: [
            'module_id',
            'module',
            'name',
            'description',
            'menu',
            'icon',
            'active',
            'onmenu',
            'onview',
            'sort_order',
            'meta',
        ],
        conflictTarget: '(module_id)',
    },
    fw_actions: {
        keyColumns: ['module_id', 'action_id'],
        columns: ['module_id', 'action_id', 'option', 'action', 'description', 'log'],
        conflictTarget: '(module_id, action_id)',
    },
    fw_groups: {
        keyColumns: ['group_id'],
        columns: ['group_id', 'name', 'description', 'level', 'active', 'color', 'meta'],
        conflictTarget: '(group_id)',
    },
};

/** Baca schema PostgreSQL dari env. */
function parsePgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '' || !PG_IDENT.test(s)) {
        return null;
    }

    return s;
}

/** Pastikan identifier schema aman. */
function assertSafeSchema(schemaName: string): string {
    const s = String(schemaName ?? '').trim();
    if (s === '' || !PG_IDENT.test(s)) {
        throw new Error('ERR_VALIDATE_422: Nama schema tidak valid');
    }

    return s;
}

/** Quote identifier PostgreSQL. */
function pgQuoteIdent(ident: string): string {
    return `"${ident.replace(/"/g, '""')}"`;
}

/** Driver Knex PostgreSQL? */
function isPgKnexClient(knex: Knex): boolean {
    const c = String(knex.client.config.client ?? '');
    return c === 'pg' || c === 'postgres';
}

/** Normalisasi nilai JSON/meta agar banding stabil. */
export function normalizeComparableValue(v: unknown): unknown {
    if (v === null || v === undefined) {
        return null;
    }
    if (typeof v === 'bigint') {
        return Number(v);
    }
    if (Buffer.isBuffer(v)) {
        return v.toString('utf8');
    }
    if (v instanceof Date) {
        return v.toISOString();
    }
    if (typeof v === 'object') {
        try {
            return JSON.parse(JSON.stringify(v)) as unknown;
        } catch {
            return String(v);
        }
    }
    if (typeof v === 'string') {
        const t = v.trim();
        if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
            try {
                return JSON.parse(t) as unknown;
            } catch {
                return v;
            }
        }
    }

    return v;
}

/** Serialisasi nilai untuk perbandingan string. */
function comparableFingerprint(v: unknown): string {
    const n = normalizeComparableValue(v);
    if (n === null) {
        return '\0null';
    }
    if (typeof n === 'object') {
        return `\0json:${stableJsonStringify(n)}`;
    }

    return `\0prim:${String(n)}`;
}

/** JSON.stringify dengan kunci objek terurut. */
function stableJsonStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return `[${value.map((item) => stableJsonStringify(item)).join(',')}]`;
    }
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort((a, b) => a.localeCompare(b));
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJsonStringify(obj[k])}`).join(',')}}`;
}

/** Bangun kunci bisnis baris. */
export function buildRbacRowKey(table: RbacTableId, row: Record<string, unknown>): string {
    const cols = TABLE_DEFS[table].keyColumns;
    return cols.map((c) => String(row[c] ?? '').trim()).join('|');
}

/** Ambil subset kolom untuk banding/sync. */
function pickRowColumns(table: RbacTableId, row: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const col of TABLE_DEFS[table].columns) {
        if (col in row) {
            out[col] = normalizeComparableValue(row[col]);
        } else {
            out[col] = null;
        }
    }

    return out;
}

/** Daftar kolom yang berbeda antara dua baris. */
export function diffRowFields(
    table: RbacTableId,
    local: Record<string, unknown> | null,
    remote: Record<string, unknown> | null,
): string[] {
    if (local === null || remote === null) {
        return [];
    }
    const fields: string[] = [];
    for (const col of TABLE_DEFS[table].columns) {
        if (IGNORE_COMPARE_COLUMNS.has(col)) {
            continue;
        }
        if (comparableFingerprint(local[col]) !== comparableFingerprint(remote[col])) {
            fields.push(col);
        }
    }

    return fields;
}

/** Bandingkan dua snapshot menjadi hasil diff. */
export function diffRbacDataSnapshots(
    local: RbacDataSnapshot,
    remote: RbacDataSnapshot,
): RbacDataCompareResult {
    const rows: RbacRowDiff[] = [];
    const tables = {} as Record<RbacTableId, RbacTableSummary>;
    let onlyLocal = 0;
    let onlyRemote = 0;
    let changed = 0;

    for (const table of RBAC_COMPARE_TABLES) {
        const localMap = local.tables[table] ?? {};
        const remoteMap = remote.tables[table] ?? {};
        const keys = new Set([...Object.keys(localMap), ...Object.keys(remoteMap)]);
        let tOnlyLocal = 0;
        let tOnlyRemote = 0;
        let tChanged = 0;
        let tIdentical = 0;

        for (const key of [...keys].sort((a, b) => a.localeCompare(b))) {
            const localRow = localMap[key] ?? null;
            const remoteRow = remoteMap[key] ?? null;
            let status: RbacRowStatus;
            let changedFields: string[] = [];

            if (localRow !== null && remoteRow === null) {
                status = 'only_local';
                tOnlyLocal += 1;
                onlyLocal += 1;
            } else if (localRow === null && remoteRow !== null) {
                status = 'only_remote';
                tOnlyRemote += 1;
                onlyRemote += 1;
            } else {
                changedFields = diffRowFields(table, localRow, remoteRow);
                if (changedFields.length === 0) {
                    status = 'identical';
                    tIdentical += 1;
                } else {
                    status = 'changed';
                    tChanged += 1;
                    changed += 1;
                }
            }

            if (status !== 'identical') {
                rows.push({
                    table,
                    key,
                    status,
                    local: localRow,
                    remote: remoteRow,
                    changed_fields: changedFields,
                });
            }
        }

        tables[table] = {
            only_local: tOnlyLocal,
            only_remote: tOnlyRemote,
            changed: tChanged,
            identical: tIdentical,
            total_local: Object.keys(localMap).length,
            total_remote: Object.keys(remoteMap).length,
        };
    }

    const diffCount = onlyLocal + onlyRemote + changed;

    return {
        method: 'rbac_data',
        local: {
            host: local.host,
            database: local.database,
            schema_name: local.schema_name,
        },
        remote: {
            host: remote.host,
            database: remote.database,
            schema_name: remote.schema_name,
        },
        summary: {
            identical: diffCount === 0,
            only_local_count: onlyLocal,
            only_remote_count: onlyRemote,
            changed_count: changed,
            diff_count: diffCount,
            tables,
        },
        rows,
    };
}

/** Literal SQL PostgreSQL dari nilai JS. */
export function sqlLiteral(value: unknown, column: string, schemaName: string): string {
    const v = normalizeComparableValue(value);
    if (v === null || v === undefined) {
        return 'NULL';
    }
    if (typeof v === 'number') {
        if (!Number.isFinite(v)) {
            return 'NULL';
        }

        return String(v);
    }
    if (typeof v === 'boolean') {
        return v ? 'TRUE' : 'FALSE';
    }
    if (typeof v === 'object') {
        const json = JSON.stringify(v).replace(/'/g, "''");
        return `'${json}'::json`;
    }

    const s = String(v).replace(/'/g, "''");
    if (column === 'onview') {
        return `'${s}'::${pgQuoteIdent(schemaName)}.fw_modules_onview`;
    }

    return `'${s}'`;
}

/** Bangun pernyataan INSERT … ON CONFLICT DO UPDATE. */
function buildUpsertSql(
    schemaName: string,
    table: RbacTableId,
    row: Record<string, unknown>,
): string {
    const schema = assertSafeSchema(schemaName);
    const def = TABLE_DEFS[table];
    const cols = def.columns.filter((c) => !OMIT_SYNC_COLUMNS.has(c));
    const qTable = `${pgQuoteIdent(schema)}.${pgQuoteIdent(table)}`;
    // Quote semua kolom (termasuk reserved word "option")
    const quotedCols = cols.map((c) => pgQuoteIdent(c)).join(', ');
    const values = cols.map((c) => sqlLiteral(row[c], c, schema)).join(', ');
    const keySet = new Set(def.keyColumns);
    const updates = cols
        .filter((c) => !keySet.has(c))
        .map((c) => `${pgQuoteIdent(c)} = EXCLUDED.${pgQuoteIdent(c)}`)
        .join(', ');

    return [
        `INSERT INTO ${qTable} (${quotedCols})`,
        `VALUES (${values})`,
        `ON CONFLICT ${def.conflictTarget} DO UPDATE SET`,
        `  ${updates},`,
        `  updated_at = NOW();`,
    ].join('\n');
}

/** Bangun pernyataan DELETE by business key. */
function buildDeleteSql(schemaName: string, table: RbacTableId, row: Record<string, unknown>): string {
    const schema = assertSafeSchema(schemaName);
    const def = TABLE_DEFS[table];
    const qTable = `${pgQuoteIdent(schema)}.${pgQuoteIdent(table)}`;
    const where = def.keyColumns
        .map((c) => `${pgQuoteIdent(c)} = ${sqlLiteral(row[c], c, schema)}`)
        .join(' AND ');

    return `DELETE FROM ${qTable} WHERE ${where};`;
}

/** Label arah sinkronisasi. */
function directionLabel(dir: RbacSyncDirection): string {
    return dir === 'to_remote' ? 'Lokal → Server' : 'Server → Lokal';
}

/**
 * Generate SQL agar sisi target mengikuti sisi sumber.
 * to_local = terapkan remote ke lokal; to_remote = terapkan lokal ke server.
 */
export function generateRbacSyncSql(
    compare: RbacDataCompareResult,
    direction: RbacSyncDirection,
    options?: { schema_name?: string; include_deletes?: boolean },
): RbacSyncSqlResult {
    const dir = direction === 'to_remote' ? 'to_remote' : 'to_local';
    const schemaOverride = String(options?.schema_name ?? '').trim();
    const schemaName =
        schemaOverride !== '' && PG_IDENT.test(schemaOverride)
            ? schemaOverride
            : dir === 'to_local'
              ? compare.local.schema_name
              : compare.remote.schema_name || compare.local.schema_name;
    const schema = assertSafeSchema(schemaName);
    const includeDeletes = options?.include_deletes !== false;

    const upsertParts: string[] = [];
    const deleteParts: string[] = [];

    for (const row of compare.rows) {
        const source = dir === 'to_local' ? row.remote : row.local;
        const targetOnly =
            (dir === 'to_local' && row.status === 'only_local') ||
            (dir === 'to_remote' && row.status === 'only_remote');
        const sourceOnly =
            (dir === 'to_local' && row.status === 'only_remote') ||
            (dir === 'to_remote' && row.status === 'only_local');
        const changed = row.status === 'changed';

        if ((sourceOnly || changed) && source !== null) {
            upsertParts.push(
                `-- ${row.table} · ${row.key} · ${row.status}`,
                buildUpsertSql(schema, row.table, source),
                '',
            );
        } else if (targetOnly && includeDeletes) {
            const victim = dir === 'to_local' ? row.local : row.remote;
            if (victim !== null) {
                deleteParts.push(
                    `-- HAPUS baris hanya di target · ${row.table} · ${row.key}`,
                    buildDeleteSql(schema, row.table, victim),
                    '',
                );
            }
        }
    }

    const statements = [...upsertParts, ...deleteParts];
    const upsertCount = upsertParts.filter((l) => l.startsWith('INSERT INTO')).length;
    const deleteCount = deleteParts.filter((l) => l.startsWith('DELETE FROM')).length;

    const header = [
        '-- SQL sinkronisasi data RBAC (fw_modules, fw_actions, fw_groups)',
        `-- Arah: ${directionLabel(dir)}`,
        `-- Schema target: ${schema}`,
        `-- Upsert: ${String(upsertCount)} · Delete: ${String(deleteCount)}`,
        '-- Tinjau sebelum dijalankan. Relasi fw_group_has_* tidak ikut diubah.',
        '',
        'BEGIN;',
        '',
        ...statements,
        'COMMIT;',
        '',
    ];

    let warning: string | null = null;
    if (deleteCount > 0) {
        warning =
            'SQL memuat pernyataan DELETE untuk baris yang hanya ada di sisi target. Tinjau sebelum dijalankan.';
    } else if (upsertCount === 0 && deleteCount === 0) {
        warning = 'Tidak ada pernyataan SQL — data sudah selaras untuk arah ini.';
    }

    return {
        direction: dir,
        direction_label: directionLabel(dir),
        schema_name: schema,
        sql: header.join('\n'),
        statement_count: upsertCount + deleteCount,
        upsert_count: upsertCount,
        delete_count: deleteCount,
        warning,
    };
}

/** Muat baris satu tabel ke map keyed by business key. */
async function loadTableMap(
    knex: Knex,
    table: RbacTableId,
): Promise<Record<string, Record<string, unknown>>> {
    const cols = TABLE_DEFS[table].columns;
    // Quote identifier (termasuk reserved "option" / "action") agar aman di PostgreSQL
    const rows = await knex(table).select(cols.map((c) => knex.ref(c)));
    const map: Record<string, Record<string, unknown>> = {};
    for (const raw of rows as Record<string, unknown>[]) {
        const picked = pickRowColumns(table, raw);
        const key = buildRbacRowKey(table, picked);
        if (key === '' || key.split('|').every((p) => p === '')) {
            continue;
        }
        map[key] = picked;
    }

    return map;
}

/** Kumpulkan snapshot konten tiga tabel RBAC dari Knex lokal. */
export async function collectRbacDataSnapshot(knex: Knex): Promise<RbacDataSnapshot> {
    if (!isPgKnexClient(knex)) {
        throw new Error('ERR_VALIDATE_422: Banding data RBAC saat ini hanya didukung untuk PostgreSQL');
    }

    const schemaName = parsePgSchemaFromEnv() ?? 'public';
    const label = connectionLabel(knex, schemaName);
    const tables = {} as Record<RbacTableId, Record<string, Record<string, unknown>>>;
    for (const table of RBAC_COMPARE_TABLES) {
        tables[table] = await loadTableMap(knex, table);
    }

    return {
        host: label.host,
        database: label.database,
        schema_name: schemaName,
        tables,
    };
}

/** Validasi bentuk snapshot dari peer remote. */
export function parseRbacDataSnapshot(result: unknown): RbacDataSnapshot {
    const row =
        result !== null && typeof result === 'object' && 'tables' in (result as object)
            ? (result as RbacDataSnapshot)
            : result !== null &&
                typeof result === 'object' &&
                'result' in (result as object) &&
                (result as { result: unknown }).result !== null &&
                typeof (result as { result: unknown }).result === 'object'
              ? ((result as { result: RbacDataSnapshot }).result as RbacDataSnapshot)
              : null;

    if (row === null || typeof row.host !== 'string' || typeof row.database !== 'string') {
        throw new Error('ERR_RUNTIME_500: Respons snapshot data RBAC server tidak dikenali');
    }

    const tables = {} as Record<RbacTableId, Record<string, Record<string, unknown>>>;
    for (const table of RBAC_COMPARE_TABLES) {
        const src = row.tables?.[table];
        tables[table] =
            src !== null && typeof src === 'object' && !Array.isArray(src)
                ? (src as Record<string, Record<string, unknown>>)
                : {};
    }

    return {
        host: row.host,
        database: row.database,
        schema_name: String(row.schema_name ?? ''),
        tables,
    };
}

/** Jalankan banding konten RBAC lokal vs remote (API peer). */
export async function runRbacDataCompareViaApi(
    localKnex: Knex,
    remoteApiBaseUrl: string,
    options: SchemaCompareViaApiOptions,
): Promise<RbacDataCompareResult> {
    normalizeRemoteApiBaseUrl(remoteApiBaseUrl);

    const localSnap = await collectRbacDataSnapshot(localKnex);

    let remoteSnap: RbacDataSnapshot;
    if (isLocalApiTarget(remoteApiBaseUrl, options.localApiBases)) {
        remoteSnap = await collectRbacDataSnapshot(localKnex);
    } else {
        const auth = await loginRemoteApi(remoteApiBaseUrl, options.username, options.password);
        remoteSnap = await fetchRemoteRbacDataSnapshot(remoteApiBaseUrl, auth);
    }

    return diffRbacDataSnapshots(localSnap, remoteSnap);
}

/** Parse arah sinkronisasi dari request. */
export function parseRbacSyncDirection(raw: unknown): RbacSyncDirection {
    const s = String(raw ?? '').trim();
    if (s === 'to_remote' || s === 'to_local') {
        return s;
    }
    throw new Error('ERR_VALIDATE_422: Arah sinkronisasi harus to_local atau to_remote');
}

/** Parse objek baris dari JSON string (payload dangkal untuk lolos MAX_DEPTH dispatcher). */
function parseRowJson(raw: unknown): Record<string, unknown> | null {
    if (raw === null || raw === undefined || raw === '') {
        return null;
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
        return raw as Record<string, unknown>;
    }
    if (typeof raw !== 'string') {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
        }
    } catch {
        throw new Error('ERR_VALIDATE_422: Format JSON baris data RBAC tidak valid');
    }

    return null;
}

/** Normalisasi satu baris diff dari payload API (mendukung local_json / remote_json). */
function normalizeSyncRow(raw: unknown): RbacRowDiff | null {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const row = raw as Record<string, unknown>;
    const table = String(row.table ?? '').trim() as RbacTableId;
    if (!RBAC_COMPARE_TABLES.includes(table)) {
        return null;
    }
    const status = String(row.status ?? '').trim() as RbacRowStatus;
    if (status !== 'only_local' && status !== 'only_remote' && status !== 'changed' && status !== 'identical') {
        return null;
    }

    const local =
        row.local_json !== undefined ? parseRowJson(row.local_json) : parseRowJson(row.local);
    const remote =
        row.remote_json !== undefined ? parseRowJson(row.remote_json) : parseRowJson(row.remote);

    return {
        table,
        key: String(row.key ?? '').trim(),
        status,
        local,
        remote,
        changed_fields: Array.isArray(row.changed_fields)
            ? row.changed_fields.map((f) => String(f))
            : [],
    };
}

/**
 * Bangun hasil sync dari payload request.
 * Prefer `rows` dangkal (local_json/remote_json string) agar lolos batas kedalaman dispatcher.
 */
export function runRbacSyncSqlFromParams(params: Record<string, unknown>): RbacSyncSqlResult {
    const direction = parseRbacSyncDirection(params.direction);

    const rowsRaw = Array.isArray(params.rows)
        ? params.rows
        : params.compare !== null &&
            typeof params.compare === 'object' &&
            Array.isArray((params.compare as { rows?: unknown }).rows)
          ? ((params.compare as { rows: unknown[] }).rows)
          : null;

    if (rowsRaw === null) {
        throw new Error('ERR_VALIDATE_422: Daftar baris diff (rows) wajib ada');
    }

    const rows: RbacRowDiff[] = [];
    for (const item of rowsRaw) {
        const normalized = normalizeSyncRow(item);
        if (normalized !== null) {
            rows.push(normalized);
        }
    }

    const localSchema = String(
        params.local_schema_name ??
            (params.compare as { local?: { schema_name?: string } } | undefined)?.local?.schema_name ??
            parsePgSchemaFromEnv() ??
            'public',
    );
    const remoteSchema = String(
        params.remote_schema_name ??
            (params.compare as { remote?: { schema_name?: string } } | undefined)?.remote?.schema_name ??
            '',
    );

    const normalized: RbacDataCompareResult = {
        method: 'rbac_data',
        local: {
            host: '',
            database: '',
            schema_name: localSchema,
        },
        remote: {
            host: '',
            database: '',
            schema_name: remoteSchema,
        },
        summary: {
            identical: rows.length === 0,
            only_local_count: 0,
            only_remote_count: 0,
            changed_count: 0,
            diff_count: rows.length,
            tables: {
                fw_modules: {
                    only_local: 0,
                    only_remote: 0,
                    changed: 0,
                    identical: 0,
                    total_local: 0,
                    total_remote: 0,
                },
                fw_actions: {
                    only_local: 0,
                    only_remote: 0,
                    changed: 0,
                    identical: 0,
                    total_local: 0,
                    total_remote: 0,
                },
                fw_groups: {
                    only_local: 0,
                    only_remote: 0,
                    changed: 0,
                    identical: 0,
                    total_local: 0,
                    total_remote: 0,
                },
            },
        },
        rows,
    };

    return generateRbacSyncSql(normalized, direction, {
        schema_name: String(params.schema_name ?? ''),
        include_deletes: params.include_deletes !== false && params.include_deletes !== 'false',
    });
}
