import type { Knex } from 'knex';

import {
    buildTableColumnRows,
    parseTableColumnDefs,
    type PgDumpObjectCompare,
    type PgDumpTableColumnRow,
    splitObjectDdlParts,
} from './schemaPgDumpService.js';

/** Arah sinkronisasi struktur objek schema. */
export type PgDumpSyncDirection = 'to_remote' | 'to_local';

/** Payload objek dari hasil compare pg_dump. */
export type PgDumpSyncObjectInput = Pick<
    PgDumpObjectCompare,
    'key' | 'kind' | 'name' | 'status' | 'local_ddl' | 'remote_ddl' | 'column_rows'
>;

/** Hasil generate SQL sinkronisasi satu objek. */
export type PgDumpSyncSqlResult = {
    direction: PgDumpSyncDirection;
    direction_label: string;
    object_key: string;
    object_name: string;
    object_kind: string;
    statements: string[];
    sql: string;
    warning: string | null;
};

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const MAX_SYNC_STATEMENTS = 80;

/** Validasi identifier PostgreSQL. */
function assertSafeIdent(name: string, label = 'nama'): string {
    const n = String(name ?? '').trim();
    if (n === '' || !IDENT_RE.test(n)) {
        throw new Error(`ERR_VALIDATE_422: ${label} objek tidak valid`);
    }

    return n;
}

/** Quote identifier PostgreSQL. */
function pgQuoteIdent(name: string): string {
    return `"${name.replace(/"/g, '""')}"`;
}

/** Baca schema PostgreSQL dari env aplikasi. */
function parsePgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '' || !IDENT_RE.test(s)) {
        return null;
    }

    return s;
}

/** Apakah klien Knex PostgreSQL. */
function isPgKnexClient(knex: Knex): boolean {
    const c = String(knex.client.config.client ?? '');
    return c === 'pg' || c === 'postgres';
}

/** Label arah sinkronisasi untuk UI. */
function directionLabel(direction: PgDumpSyncDirection): string {
    return direction === 'to_remote' ? 'Lokal → Server' : 'Server → Lokal';
}

/** DDL sumber dan target menurut arah sinkronisasi. */
function resolveSyncSides(
    object: PgDumpSyncObjectInput,
    direction: PgDumpSyncDirection,
): { sourceDdl: string | null; targetDdl: string | null } {
    if (direction === 'to_remote') {
        return { sourceDdl: object.local_ddl, targetDdl: object.remote_ddl };
    }

    return { sourceDdl: object.remote_ddl, targetDdl: object.local_ddl };
}

/** Parse bagian tipe / nullable / default dari definisi kolom pg_dump. */
function parsePgColumnDefLine(def: string): { typeSql: string; notNull: boolean; defaultSql: string | null } {
    let rest = def.trim().replace(/\s+/g, ' ');
    let defaultSql: string | null = null;
    const defaultMatch = rest.match(/\s+DEFAULT\s+(.+)$/i);
    if (defaultMatch) {
        defaultSql = defaultMatch[1]!.trim();
        rest = rest.slice(0, defaultMatch.index).trim();
    }

    const notNull = /\bNOT\s+NULL\b/i.test(rest);
    rest = rest.replace(/\bNOT\s+NULL\b/gi, '').replace(/\bNULL\b/gi, '').trim();

    return { typeSql: rest, notNull, defaultSql };
}

/** Kualifikasi nama objek dengan schema PostgreSQL. */
function qualifyObjectName(schemaName: string, objectName: string): string {
    const schema = assertSafeIdent(schemaName, 'schema');
    const name = assertSafeIdent(objectName, 'nama objek');

    return `${pgQuoteIdent(schema)}.${pgQuoteIdent(name)}`;
}

/** Sisipkan schema ke pernyataan CREATE TABLE. */
function qualifyCreateTable(stmt: string, schemaName: string): string {
    const schema = assertSafeIdent(schemaName, 'schema');

    return stmt.replace(/^CREATE TABLE(?: IF NOT EXISTS)?\s+"?([\w]+)"?/i, (_match, tableName: string) => {
        return `CREATE TABLE IF NOT EXISTS ${pgQuoteIdent(schema)}.${pgQuoteIdent(assertSafeIdent(tableName, 'nama tabel'))}`;
    });
}

/** Sisipkan schema ke pernyataan CREATE VIEW. */
function qualifyCreateView(stmt: string, schemaName: string): string {
    const schema = assertSafeIdent(schemaName, 'schema');

    return stmt
        .replace(/^CREATE VIEW(?: IF NOT EXISTS)?\s+"?([\w]+)"?/i, `CREATE OR REPLACE VIEW ${pgQuoteIdent(schema)}.$1`)
        .replace(/^CREATE OR REPLACE VIEW(?: IF NOT EXISTS)?\s+"?([\w]+)"?/i, `CREATE OR REPLACE VIEW ${pgQuoteIdent(schema)}.$1`);
}

/** Sisipkan schema ke pernyataan CREATE INDEX. */
function qualifyCreateIndex(stmt: string, schemaName: string): string {
    const schema = assertSafeIdent(schemaName, 'schema');

    return stmt.replace(
        /^CREATE (UNIQUE )?INDEX(?: CONCURRENTLY)?(?: IF NOT EXISTS)?\s+"?([\w]+)"?\s+ON\s+"?([\w]+)"?/i,
        `CREATE $1INDEX IF NOT EXISTS $2 ON ${pgQuoteIdent(schema)}.$3`,
    );
}

/** Sisipkan schema ke pernyataan CREATE TYPE / SEQUENCE / FUNCTION. */
function qualifyGenericCreate(stmt: string, schemaName: string, kind: string): string {
    const schema = assertSafeIdent(schemaName, 'schema');
    if (kind === 'type') {
        return stmt.replace(
            /^CREATE TYPE(?: IF NOT EXISTS)?\s+"?([\w]+)"?/i,
            `CREATE TYPE IF NOT EXISTS ${pgQuoteIdent(schema)}.$1`,
        );
    }
    if (kind === 'sequence') {
        return stmt.replace(
            /^CREATE SEQUENCE(?: IF NOT EXISTS)?\s+"?([\w]+)"?/i,
            `CREATE SEQUENCE IF NOT EXISTS ${pgQuoteIdent(schema)}.$1`,
        );
    }
    if (kind === 'function') {
        return stmt.replace(
            /^CREATE(?: OR REPLACE)? FUNCTION\s+"?([\w]+)"?/i,
            `CREATE OR REPLACE FUNCTION ${pgQuoteIdent(schema)}.$1`,
        );
    }

    return stmt;
}

/** Objek schema PostgreSQL tidak disinkronkan (schema target diasumsikan sudah ada). */
export function isSyncSkippedObject(object: Pick<PgDumpSyncObjectInput, 'kind'>): boolean {
    return object.kind === 'schema';
}

/** Pernyataan DDL yang diabaikan saat generate SQL sinkronisasi. */
function isIgnorableSyncDdlStatement(stmt: string): boolean {
    const t = stmt.trim();
    if (/^CREATE SCHEMA(?: IF NOT EXISTS)?\b/i.test(t)) {
        return true;
    }
    if (/^COMMENT ON SCHEMA\b/i.test(t)) {
        return true;
    }

    return false;
}

/** Kualifikasi kumpulan pernyataan DDL pg_dump agar siap dieksekusi. */
function qualifyDdlStatements(ddl: string, schemaName: string, kind: string): string[] {
    const parts = splitObjectDdlParts(ddl);
    const out: string[] = [];

    for (const part of parts) {
        if (isIgnorableSyncDdlStatement(part)) {
            continue;
        }
        if (/^CREATE TABLE/i.test(part)) {
            out.push(`${qualifyCreateTable(part, schemaName)};`.replace(/;;$/, ';'));
            continue;
        }
        if (/^ALTER TABLE/i.test(part)) {
            const schema = assertSafeIdent(schemaName, 'schema');
            out.push(
                part
                    .replace(/^ALTER TABLE ONLY\s+"?([\w]+)"?/i, `ALTER TABLE ${pgQuoteIdent(schema)}.$1`)
                    .replace(/^ALTER TABLE\s+"?([\w]+)"?/i, `ALTER TABLE ${pgQuoteIdent(schema)}.$1`)
                    .replace(/;;$/, ';')
                    .concat(part.trimEnd().endsWith(';') ? '' : ';'),
            );
            continue;
        }
        if (/^CREATE (?:OR REPLACE )?VIEW/i.test(part)) {
            out.push(`${qualifyCreateView(part, schemaName)};`.replace(/;;$/, ';'));
            continue;
        }
        if (/^CREATE (?:UNIQUE )?INDEX/i.test(part)) {
            out.push(`${qualifyCreateIndex(part, schemaName)};`.replace(/;;$/, ';'));
            continue;
        }
        if (/^CREATE TYPE/i.test(part) || /^ALTER TYPE/i.test(part)) {
            const stmt = /^CREATE TYPE/i.test(part)
                ? `${qualifyGenericCreate(part, schemaName, 'type')};`
                : part.replace(
                      /^ALTER TYPE\s+"?([\w]+)"?/i,
                      `ALTER TYPE ${pgQuoteIdent(assertSafeIdent(schemaName, 'schema'))}.$1`,
                  );
            out.push(stmt.replace(/;;$/, ';').concat(stmt.trimEnd().endsWith(';') ? '' : ';'));
            continue;
        }
        if (/^CREATE SEQUENCE/i.test(part) || /^ALTER SEQUENCE/i.test(part)) {
            const stmt = /^CREATE SEQUENCE/i.test(part)
                ? `${qualifyGenericCreate(part, schemaName, 'sequence')};`
                : part.replace(
                      /^ALTER SEQUENCE\s+"?([\w]+)"?/i,
                      `ALTER SEQUENCE ${pgQuoteIdent(assertSafeIdent(schemaName, 'schema'))}.$1`,
                  );
            out.push(stmt.replace(/;;$/, ';').concat(stmt.trimEnd().endsWith(';') ? '' : ';'));
            continue;
        }
        if (/^CREATE(?: OR REPLACE)? FUNCTION/i.test(part)) {
            out.push(`${qualifyGenericCreate(part, schemaName, 'function')};`.replace(/;;$/, ';'));
            continue;
        }

        if (isIgnorableSyncDdlStatement(part)) {
            continue;
        }

        out.push(part.endsWith(';') ? part : `${part};`);
    }

    return out;
}

/** DROP objek PostgreSQL sesuai jenis. */
function buildDropObjectSql(schemaName: string, kind: string, objectName: string): string {
    const qualified = qualifyObjectName(schemaName, objectName);
    if (kind === 'table') {
        return `DROP TABLE IF EXISTS ${qualified} CASCADE;`;
    }
    if (kind === 'view') {
        return `DROP VIEW IF EXISTS ${qualified} CASCADE;`;
    }
    if (kind === 'index') {
        return `DROP INDEX IF EXISTS ${pgQuoteIdent(assertSafeIdent(schemaName, 'schema'))}.${pgQuoteIdent(assertSafeIdent(objectName, 'nama objek'))};`;
    }
    if (kind === 'sequence') {
        return `DROP SEQUENCE IF EXISTS ${qualified} CASCADE;`;
    }
    if (kind === 'type') {
        return `DROP TYPE IF EXISTS ${qualified} CASCADE;`;
    }
    if (kind === 'function') {
        return `DROP FUNCTION IF EXISTS ${qualified} CASCADE;`;
    }

    return `-- Tidak ada generator DROP otomatis untuk jenis «${kind}»; hapus manual bila perlu.`;
}

/** Bangun ALTER kolom agar target menyerupai definisi sumber. */
function buildPgSyncColumnStatements(
    schemaName: string,
    tableName: string,
    columnName: string,
    sourceDef: string,
    targetDef: string | null,
): { statements: string[]; warnings: string[] } {
    const schema = assertSafeIdent(schemaName, 'schema');
    const table = assertSafeIdent(tableName, 'nama tabel');
    const column = assertSafeIdent(columnName, 'nama kolom');
    const qTable = `${pgQuoteIdent(schema)}.${pgQuoteIdent(table)}`;
    const qCol = pgQuoteIdent(column);
    const source = parsePgColumnDefLine(sourceDef);
    const statements: string[] = [];
    const warnings: string[] = [];

    if (targetDef === null) {
        let add = `ALTER TABLE ${qTable} ADD COLUMN ${qCol} ${source.typeSql}`;
        if (source.notNull) {
            add += ' NOT NULL';
            if (!source.defaultSql) {
                warnings.push(
                    `Kolom ${column}: NOT NULL tanpa DEFAULT pada tabel berisi data dapat gagal — pertimbangkan DEFAULT atau backfill dulu.`,
                );
            }
        }
        if (source.defaultSql) {
            add += ` DEFAULT ${source.defaultSql}`;
        }
        statements.push(`${add};`);
        return { statements, warnings };
    }

    const target = parsePgColumnDefLine(targetDef);
    if (source.typeSql.toLowerCase() !== target.typeSql.toLowerCase()) {
        statements.push(`ALTER TABLE ${qTable} ALTER COLUMN ${qCol} TYPE ${source.typeSql};`);
    }
    if (source.notNull !== target.notNull) {
        statements.push(
            source.notNull
                ? `ALTER TABLE ${qTable} ALTER COLUMN ${qCol} SET NOT NULL;`
                : `ALTER TABLE ${qTable} ALTER COLUMN ${qCol} DROP NOT NULL;`,
        );
    }
    if ((source.defaultSql ?? '') !== (target.defaultSql ?? '')) {
        statements.push(
            source.defaultSql
                ? `ALTER TABLE ${qTable} ALTER COLUMN ${qCol} SET DEFAULT ${source.defaultSql};`
                : `ALTER TABLE ${qTable} ALTER COLUMN ${qCol} DROP DEFAULT;`,
        );
    }

    return { statements, warnings };
}

/** SQL sinkronisasi tabel berdasarkan perbedaan kolom. */
function buildTableSyncStatements(
    schemaName: string,
    object: PgDumpSyncObjectInput,
    direction: PgDumpSyncDirection,
): { statements: string[]; warnings: string[] } {
    const tableName = assertSafeIdent(object.name, 'nama tabel');
    const rows =
        object.column_rows.length > 0
            ? object.column_rows
            : buildTableColumnRows(object.local_ddl, object.remote_ddl);
    const statements: string[] = [];
    const warnings: string[] = [];

    for (const row of rows) {
        if (!row.change) {
            continue;
        }

        if (direction === 'to_remote') {
            if (row.change === 'Kolom hanya di lokal' && row.local) {
                const built = buildPgSyncColumnStatements(schemaName, tableName, row.name, row.local, null);
                statements.push(...built.statements);
                warnings.push(...built.warnings);
            } else if (row.change === 'Kolom hanya di server') {
                statements.push(
                    `ALTER TABLE ${qualifyObjectName(schemaName, tableName)} DROP COLUMN IF EXISTS ${pgQuoteIdent(assertSafeIdent(row.name, 'nama kolom'))};`,
                );
            } else if (row.change === 'Tipe/definisi berbeda' && row.local) {
                const built = buildPgSyncColumnStatements(schemaName, tableName, row.name, row.local, row.remote);
                statements.push(...built.statements);
                warnings.push(...built.warnings);
            }
            continue;
        }

        if (row.change === 'Kolom hanya di server' && row.remote) {
            const built = buildPgSyncColumnStatements(schemaName, tableName, row.name, row.remote, null);
            statements.push(...built.statements);
            warnings.push(...built.warnings);
        } else if (row.change === 'Kolom hanya di lokal') {
            statements.push(
                `ALTER TABLE ${qualifyObjectName(schemaName, tableName)} DROP COLUMN IF EXISTS ${pgQuoteIdent(assertSafeIdent(row.name, 'nama kolom'))};`,
            );
        } else if (row.change === 'Tipe/definisi berbeda' && row.remote) {
            const built = buildPgSyncColumnStatements(schemaName, tableName, row.name, row.remote, row.local);
            statements.push(...built.statements);
            warnings.push(...built.warnings);
        }
    }

    const sourceDdl = direction === 'to_remote' ? object.local_ddl : object.remote_ddl;
    const alterFromSource = sourceDdl
        ? splitObjectDdlParts(sourceDdl).filter((part) => /^ALTER TABLE/i.test(part))
        : [];
    if (alterFromSource.length > 0 && statements.length === 0) {
        statements.push(...qualifyDdlStatements(alterFromSource.join('\n\n'), schemaName, 'table'));
    }

    return { statements, warnings };
}

/** SQL sinkronisasi objek non-tabel dari DDL sumber. */
function buildObjectCreateStatements(schemaName: string, kind: string, sourceDdl: string): string[] {
    return qualifyDdlStatements(sourceDdl, schemaName, kind);
}

/** Gabungkan pernyataan menjadi teks SQL dengan header komentar. */
function joinSyncSql(
    direction: PgDumpSyncDirection,
    object: PgDumpSyncObjectInput,
    schemaName: string,
    statements: string[],
): string {
    const header = [
        `-- Sinkronisasi: ${directionLabel(direction)}`,
        `-- Objek: ${object.kind} ${object.name}`,
        `-- Schema: ${schemaName}`,
        '',
    ];

    return [...header, ...statements].join('\n').trim();
}

/** Generate SQL sinkronisasi untuk satu objek hasil compare pg_dump. */
export function generatePgDumpObjectSyncSql(
    schemaName: string,
    object: PgDumpSyncObjectInput,
    direction: PgDumpSyncDirection,
): PgDumpSyncSqlResult {
    const schema = assertSafeIdent(schemaName, 'schema');
    const dir: PgDumpSyncDirection = direction === 'to_local' ? 'to_local' : 'to_remote';

    if (isSyncSkippedObject(object)) {
        throw new Error('ERR_VALIDATE_422: Sinkronisasi CREATE SCHEMA diabaikan — schema target diasumsikan sudah ada');
    }

    if (object.status === 'identical') {
        throw new Error('ERR_VALIDATE_422: Objek sudah identik — tidak ada SQL sinkronisasi');
    }

    const { sourceDdl, targetDdl } = resolveSyncSides(object, dir);
    const statements: string[] = [];
    const warnings: string[] = [];

    if (object.status === 'only_local' && dir === 'to_remote') {
        if (!sourceDdl) {
            throw new Error('ERR_VALIDATE_422: DDL lokal tidak tersedia untuk objek ini');
        }
        statements.push(...buildObjectCreateStatements(schema, object.kind, sourceDdl));
    } else if (object.status === 'only_remote' && dir === 'to_local') {
        if (!sourceDdl) {
            throw new Error('ERR_VALIDATE_422: DDL server tidak tersedia untuk objek ini');
        }
        statements.push(...buildObjectCreateStatements(schema, object.kind, sourceDdl));
    } else if (object.status === 'only_local' && dir === 'to_local') {
        warnings.push('Objek hanya ada di lokal — SQL ini menghapus objek dari database lokal.');
        statements.push(buildDropObjectSql(schema, object.kind, object.name));
    } else if (object.status === 'only_remote' && dir === 'to_remote') {
        warnings.push('Objek hanya ada di server — SQL ini menghapus objek dari database server.');
        statements.push(buildDropObjectSql(schema, object.kind, object.name));
    } else if (object.status === 'changed') {
        if (!sourceDdl) {
            throw new Error('ERR_VALIDATE_422: DDL sumber tidak tersedia untuk objek yang berbeda');
        }

        if (object.kind === 'table') {
            const tableSync = buildTableSyncStatements(schema, object, dir);
            statements.push(...tableSync.statements);
            warnings.push(...tableSync.warnings);

            if (statements.length === 0) {
                statements.push(...buildObjectCreateStatements(schema, object.kind, sourceDdl));
                warnings.push(
                    'Perbedaan tidak terurai ke ALTER kolom — menggunakan DDL penuh dari sisi sumber. Tinjau manual sebelum menjalankan.',
                );
            }
        } else if (object.kind === 'view' || object.kind === 'function') {
            statements.push(...buildObjectCreateStatements(schema, object.kind, sourceDdl));
        } else if (object.kind === 'index') {
            if (targetDdl) {
                statements.push(buildDropObjectSql(schema, object.kind, object.name));
            }
            statements.push(...buildObjectCreateStatements(schema, object.kind, sourceDdl));
        } else {
            if (targetDdl) {
                statements.push(buildDropObjectSql(schema, object.kind, object.name));
            }
            statements.push(...buildObjectCreateStatements(schema, object.kind, sourceDdl));
            warnings.push('Objek kompleks — tinjau SQL hasil generate sebelum dieksekusi.');
        }
    }

    if (statements.length === 0) {
        throw new Error('ERR_VALIDATE_422: Tidak ada pernyataan SQL yang dapat dibuat untuk objek ini');
    }

    if (statements.length > MAX_SYNC_STATEMENTS) {
        throw new Error('ERR_VALIDATE_422: Terlalu banyak pernyataan SQL — pecah sinkronisasi per objek');
    }

    const sql = joinSyncSql(dir, object, schema, statements);

    return {
        direction: dir,
        direction_label: directionLabel(dir),
        object_key: object.key,
        object_name: object.name,
        object_kind: object.kind,
        statements,
        sql,
        warning: warnings.length > 0 ? warnings.join(' ') : null,
    };
}

/** Validasi payload objek dari request API. */
function parseSyncObjectInput(raw: unknown): PgDumpSyncObjectInput {
    if (raw === null || typeof raw !== 'object') {
        throw new Error('ERR_VALIDATE_422: Data objek wajib diisi');
    }

    const row = raw as Record<string, unknown>;
    const key = String(row.key ?? '').trim();
    const kind = String(row.kind ?? '').trim();
    const name = String(row.name ?? '').trim();
    const status = String(row.status ?? '').trim();

    if (key === '' || kind === '' || name === '' || status === '') {
        throw new Error('ERR_VALIDATE_422: Objek compare tidak lengkap');
    }

    const column_rows = Array.isArray(row.column_rows)
        ? row.column_rows.map((item) => {
              const col = item as PgDumpTableColumnRow;
              return {
                  name: String(col.name ?? ''),
                  local: col.local ?? null,
                  remote: col.remote ?? null,
                  change: col.change ?? null,
              };
          })
        : [];

    return {
        key,
        kind,
        name,
        status: status as PgDumpObjectCompare['status'],
        local_ddl: row.local_ddl != null ? String(row.local_ddl) : null,
        remote_ddl: row.remote_ddl != null ? String(row.remote_ddl) : null,
        column_rows,
    };
}

/** Handler API: generate SQL sinkronisasi objek schema (PostgreSQL / pg_dump). */
export function runPgDumpObjectSyncSql(knex: Knex, params: Record<string, unknown>): PgDumpSyncSqlResult {
    if (!isPgKnexClient(knex)) {
        throw new Error('ERR_VALIDATE_422: Generate SQL sinkronisasi saat ini hanya didukung untuk PostgreSQL');
    }

    const directionRaw = String(params.direction ?? '').trim();
    if (directionRaw !== 'to_remote' && directionRaw !== 'to_local') {
        throw new Error('ERR_VALIDATE_422: Arah sinkronisasi tidak valid (to_remote / to_local)');
    }

    const schemaOverride = String(params.schema_name ?? '').trim();
    const schemaName = schemaOverride !== '' && IDENT_RE.test(schemaOverride)
        ? schemaOverride
        : parsePgSchemaFromEnv() ?? 'public';

    const object = parseSyncObjectInput(params.object);

    return generatePgDumpObjectSyncSql(schemaName, object, directionRaw);
}

/** Label jenis objek untuk header batch SQL. */
const SYNC_KIND_LABEL: Record<string, string> = {
    table: 'Tabel',
    type: 'Tipe',
    view: 'View',
    index: 'Indeks',
    sequence: 'Sequence',
    function: 'Fungsi',
    schema: 'Schema',
    other: 'Lainnya',
};

/** Label status objek untuk header batch SQL. */
const SYNC_STATUS_LABEL: Record<string, string> = {
    only_local: 'Hanya di lokal',
    only_remote: 'Hanya di server',
    changed: 'Berbeda',
    identical: 'Identik',
};

/** Satu bagian SQL dalam batch sinkronisasi. */
export type PgDumpBatchSyncSection = {
    object_key: string;
    object_name: string;
    object_kind: string;
    status: string;
    sql: string;
    warning: string | null;
    error: string | null;
    skipped: boolean;
};

/** Hasil generate SQL sinkronisasi semua objek. */
export type PgDumpBatchSyncSqlResult = {
    direction: PgDumpSyncDirection;
    direction_label: string;
    schema_name: string;
    sections: PgDumpBatchSyncSection[];
    sql: string;
    object_count: number;
    success_count: number;
    failed_count: number;
};

/** Apakah arah sync valid untuk status objek. */
export function isSyncDirectionAllowedForObject(
    object: Pick<PgDumpSyncObjectInput, 'status' | 'kind'>,
    direction: PgDumpSyncDirection,
): boolean {
    if (isSyncSkippedObject(object)) {
        return false;
    }
    if (object.status === 'identical') {
        return false;
    }
    if (object.status === 'only_local') {
        return direction === 'to_remote';
    }
    if (object.status === 'only_remote') {
        return direction === 'to_local';
    }
    if (object.status === 'changed') {
        return true;
    }

    return false;
}

/** Header pemisah antar objek pada batch SQL. */
function buildBatchSectionHeader(
    index: number,
    total: number,
    object: PgDumpSyncObjectInput,
    direction: PgDumpSyncDirection,
    warning: string | null,
): string[] {
    const kindLabel = SYNC_KIND_LABEL[object.kind] ?? object.kind;
    const statusLabel = SYNC_STATUS_LABEL[object.status] ?? object.status;
    const lines = [
        '',
        '-- =============================================================================',
        `-- [${String(index)}/${String(total)}] ${kindLabel} «${object.name}» · ${statusLabel} · ${directionLabel(direction)}`,
        '-- =============================================================================',
    ];
    if (warning) {
        lines.push(`-- PERINGATAN: ${warning}`);
    }
    lines.push('');

    return lines;
}

/** Generate SQL sinkronisasi untuk banyak objek sekaligus. */
export function generatePgDumpBatchSyncSql(
    schemaName: string,
    objects: PgDumpSyncObjectInput[],
    direction: PgDumpSyncDirection,
): PgDumpBatchSyncSqlResult {
    const schema = assertSafeIdent(schemaName, 'schema');
    const dir: PgDumpSyncDirection = direction === 'to_local' ? 'to_local' : 'to_remote';
    const candidates = objects.filter((obj) => isSyncDirectionAllowedForObject(obj, dir));
    if (candidates.length === 0) {
        throw new Error('ERR_VALIDATE_422: Tidak ada objek yang dapat disinkronkan untuk arah ini');
    }

    const sections: PgDumpBatchSyncSection[] = [];
    const sqlParts: string[] = [
        '-- Laporan SQL sinkronisasi schema (semua objek)',
        `-- Arah: ${directionLabel(dir)}`,
        `-- Schema: ${schema}`,
        `-- Dibuat: ${new Date().toISOString()}`,
        `-- Total objek: ${String(candidates.length)}`,
        '',
    ];

    let successCount = 0;
    let failedCount = 0;
    let sectionNo = 0;

    for (const object of candidates) {
        sectionNo += 1;
        try {
            const single = generatePgDumpObjectSyncSql(schema, object, dir);
            const body = single.statements.join('\n');
            sqlParts.push(...buildBatchSectionHeader(sectionNo, candidates.length, object, dir, single.warning));
            sqlParts.push(body);

            sections.push({
                object_key: object.key,
                object_name: object.name,
                object_kind: object.kind,
                status: object.status,
                sql: body,
                warning: single.warning,
                error: null,
                skipped: false,
            });
            successCount += 1;
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            const clean = message.replace(/^ERR_[A-Z0-9_]+:\s*/u, '');
            sqlParts.push(
                '',
                '-- =============================================================================',
                `-- [${String(sectionNo)}/${String(candidates.length)}] ${object.kind} «${object.name}» · GAGAL`,
                `-- ${clean}`,
                '-- =============================================================================',
                '',
            );
            sections.push({
                object_key: object.key,
                object_name: object.name,
                object_kind: object.kind,
                status: object.status,
                sql: '',
                warning: null,
                error: clean,
                skipped: true,
            });
            failedCount += 1;
        }
    }

    if (successCount === 0) {
        throw new Error('ERR_VALIDATE_422: Tidak ada SQL yang berhasil dibuat untuk arah sinkronisasi ini');
    }

    sqlParts.push('', '-- =============================================================================', '-- Akhir laporan', '-- =============================================================================', '');

    return {
        direction: dir,
        direction_label: directionLabel(dir),
        schema_name: schema,
        sections,
        sql: sqlParts.join('\n').trim(),
        object_count: candidates.length,
        success_count: successCount,
        failed_count: failedCount,
    };
}

/** Parse daftar objek compare dari request batch. */
function parseSyncObjectsInput(raw: unknown): PgDumpSyncObjectInput[] {
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new Error('ERR_VALIDATE_422: Daftar objek wajib diisi');
    }

    return raw.map((item) => parseSyncObjectInput(item));
}

/** Handler API: generate SQL sinkronisasi batch objek schema. */
export function runPgDumpBatchSyncSql(knex: Knex, params: Record<string, unknown>): PgDumpBatchSyncSqlResult {
    if (!isPgKnexClient(knex)) {
        throw new Error('ERR_VALIDATE_422: Generate SQL sinkronisasi saat ini hanya didukung untuk PostgreSQL');
    }

    const directionRaw = String(params.direction ?? '').trim();
    if (directionRaw !== 'to_remote' && directionRaw !== 'to_local') {
        throw new Error('ERR_VALIDATE_422: Arah sinkronisasi tidak valid (to_remote / to_local)');
    }

    const schemaOverride = String(params.schema_name ?? '').trim();
    const schemaName = schemaOverride !== '' && IDENT_RE.test(schemaOverride)
        ? schemaOverride
        : parsePgSchemaFromEnv() ?? 'public';

    const objects = parseSyncObjectsInput(params.objects);

    return generatePgDumpBatchSyncSql(schemaName, objects, directionRaw);
}
