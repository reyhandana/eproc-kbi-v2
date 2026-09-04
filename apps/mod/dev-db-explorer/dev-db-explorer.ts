import { timingSafeEqual } from 'node:crypto';
import type { Knex } from 'knex';

import {
    backupDataList,
    backupDelete,
    backupDownloadFile,
    backupList,
    backupRun,
    normalizeImportSpecs,
    runSqlImport,
    runSqlImportBatch,
} from '../_shared/dbBackupImportService.js';
import { escapeKnexLiteralQuestionMarks } from '../_shared/escapeKnexRawSql.js';
import { errRbac } from '../_shared/fwUserFacingErrors.js';
import { assertPasswordReauthOrCache } from './passwordReauthCache.js';
import {
    collectRbacDataSnapshot,
    runRbacDataCompareViaApi,
    runRbacSyncSqlFromParams,
} from './rbacDataCompareService.js';
import {
    buildDefaultLocalApiBases,
    buildSchemaCompareMeta,
    collectSchemaSnapshot,
    isLocalApiTarget,
    runSchemaCompareViaApi,
} from './schemaCompareService.js';
import { collectPgDumpSchema } from './schemaPgDumpService.js';
import { runPgDumpBatchSyncSql, runPgDumpObjectSyncSql } from './schemaPgDumpSyncService.js';
import {
    getFirstSqlKeyword,
    isExplicitTransactionBatch,
    isTransactionControlKeyword,
    splitSqlStatements,
} from '../_shared/sql-split-statements.js';

/** Grup yang diizinkan menjadi akun peer bandingkan skema di server target. */
const SCHEMA_COMPARE_PEER_GROUPS = ['developer', 'admin'] as const;

/**
 * Pastikan user (biasanya akun login di server target) anggota developer atau admin.
 * Ditegakkan di schema.snapshot / schema.pg_dump / rbac.snapshot agar peer compare tidak memakai akun biasa.
 */
async function assertSchemaComparePeerGroup(knex: Knex, userId: string): Promise<void> {
    const id = String(userId ?? '').trim();
    if (id === '') {
        throw errRbac('Akun di server target tidak valid untuk perbandingan schema.');
    }

    const row = await knex('fw_group_has_users')
        .where('user_id', id)
        .whereIn('group_id', [...SCHEMA_COMPARE_PEER_GROUPS])
        .first();

    if (row === undefined) {
        throw errRbac(
            'Akun di server target harus berada di grup Developer atau Administrator Sistem.',
        );
    }
}

/** Password tetap eksekusi query — override lewat `FW_DB_EXPLORER_QUERY_PASSWORD`. */
const DEFAULT_QUERY_EXEC_PASSWORD = 'sakkarepmu';

/** Parse boolean env modul DB Explorer — selaras `loadDbExplorerConfig` di API. */
function dbExplorerSensitiveEncryptRequired(): boolean {
    const raw = (process.env.FW_DB_EXPLORER_SENSITIVE_ENCRYPT ?? '').trim().toLowerCase();
    if (raw === '') {
        return false;
    }

    return ['1', 'true', 'yes', 'on'].includes(raw);
}

/** Apakah server punya kunci AES valid (`FW_ENCRYPT_KEY`). */
function hasServerEncryptKeyConfigured(): boolean {
    const key = (process.env.FW_ENCRYPT_KEY ?? '').trim();

    return /^[0-9a-fA-F]{64}$/.test(key);
}

/** Baca password eksekusi query dari env (trim; kosong → default). */
function queryExecPasswordFromEnv(): string {
    const fromEnv = (process.env.FW_DB_EXPLORER_QUERY_PASSWORD ?? '').trim();
    return fromEnv !== '' ? fromEnv : DEFAULT_QUERY_EXEC_PASSWORD;
}

/** Bandingkan password dialog dengan password tetap explorer (timing-safe). */
function verifyQueryExecPassword(plain: string): boolean {
    const expected = queryExecPasswordFromEnv();
    const a = Buffer.from(String(plain ?? ''), 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
        return false;
    }

    return timingSafeEqual(a, b);
}

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
    verifyPassword: (plain: string) => Promise<boolean>;
    hashPassword: (plain: string) => Promise<string>;
    publicBaseUrl?: string;
    requestPublicBaseUrl?: string;
    bearerToken?: string;
    sessionId?: string;
};

const MAX_RESULT_ROWS = 500;
/** Batas jumlah statement per request untuk mencegah penyalahgunaan. */
const MAX_STATEMENTS_PER_REQUEST = 100;
const READ_KEYWORDS_BASE = ['SELECT', 'WITH', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'TABLE', 'VALUES'];
const WRITE_KEYWORDS = ['INSERT', 'UPDATE', 'DELETE'];
/** DDL yang masih diizinkan — memerlukan password seperti DML (DROP/TRUNCATE/EMPTY dilarang). */
const DDL_KEYWORDS = ['CREATE', 'ALTER', 'RENAME', 'COMMENT', 'DO'];
/** Sengaja diblokir di explorer (destruktif / kosongkan). */
const FORBIDDEN_KEYWORDS = ['DROP', 'TRUNCATE', 'EMPTY'];
/** Perintah sesi MySQL/MariaDB (variabel @x, SET NAMES, SET SESSION, …) — tanpa password. */
const SESSION_KEYWORDS = ['SET'];

function getConnectionConfig(knex: Knex): Record<string, unknown> {
    return (knex.client.config.connection as Record<string, unknown>) ?? {};
}

function knexClientId(knex: Knex): string {
    return String(knex.client.config.client ?? '');
}

function isPgKnexClient(knex: Knex): boolean {
    const c = knexClientId(knex);
    return c === 'pg' || c === 'postgres';
}

/** Driver yang mendukung batch BEGIN…COMMIT/ROLLBACK dari query (tanpa wrapper transaksi Knex). */
function supportsExplicitSqlTransaction(knex: Knex): boolean {
    const c = knexClientId(knex);
    return (
        c === 'pg' ||
        c === 'postgres' ||
        c === 'mysql' ||
        c === 'mysql2' ||
        c === 'mariadb' ||
        c === 'mssql'
    );
}

/** Selaras `server/.env` `DB_PG_SCHEMA` — identifier schema FW (mis. fw26core), bukan nama database. */
function pgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) {
        return null;
    }

    return s;
}

/** Hasil `knex.raw` dari driver `pg` — objek Result node-postgres, bukan `[rows, fields]` seperti MySQL. */
function isPgRawResult(raw: unknown): raw is { rows: unknown[]; rowCount?: number | null } {
    if (raw === null || typeof raw !== 'object') {
        return false;
    }
    const o = raw as { rows?: unknown };
    return Array.isArray(o.rows);
}

/** Meta explorer + backup/impor (driver, batas ukuran, folder backup). */
async function dataList(knex: Knex) {
    const client = String(knex.client.config.client ?? 'mysql');
    const conn = getConnectionConfig(knex);
    const pgSchema = pgSchemaFromEnv();
    const backupMeta = await backupDataList(knex);

    const row: Record<string, unknown> = {
        connection: 'default',
        driver: client,
        database: typeof conn.database === 'string' ? conn.database : null,
        max_rows: MAX_RESULT_ROWS,
        dml_requires_password: true,
        select_requires_password: true,
        query_password_is_fixed: true,
        reauth_cache_ttl_sec: Number.parseInt(process.env.FW_REAUTH_CACHE_TTL_SEC ?? '300', 10) || 300,
        hint: 'Jalankan satu SELECT per eksekusi, atau beberapa pernyataan DML/DDL terbatas dipisah titik koma. DROP, TRUNCATE, dan EMPTY tidak diizinkan. Query dan perubahan data memerlukan konfirmasi password akun.',
        ...backupMeta,
    };
    if ((client === 'pg' || client === 'postgres') && pgSchema !== null) {
        row.pg_schema = pgSchema;
        row.app_schema = pgSchema;
    } else if (
        (client === 'mysql' || client === 'mysql2' || client === 'mariadb' || client === 'mssql') &&
        typeof conn.database === 'string' &&
        conn.database !== ''
    ) {
        row.app_schema = conn.database;
    }

    row.schema_compare = buildSchemaCompareMeta(knex);

    row.sensitive_encrypt_required = dbExplorerSensitiveEncryptRequired();
    row.sensitive_transport = hasServerEncryptKeyConfigured() ? 'encrypted' : 'https_plain';

    return row;
}

function unwrapFirstRow(raw: unknown): Record<string, unknown> | null {
    const rows = unwrapRawRows(raw);
    return rows[0] ?? null;
}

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

function affectedFromRaw(raw: unknown): number {
    if (isPgRawResult(raw) && typeof raw.rowCount === 'number') {
        return raw.rowCount;
    }
    if (Array.isArray(raw) && raw[0] !== undefined) {
        const packet = raw[0] as { affectedRows?: number; changes?: number };
        if (typeof packet.affectedRows === 'number') {
            return packet.affectedRows;
        }
        if (typeof packet.changes === 'number') {
            return packet.changes;
        }
    }

    return 0;
}

async function schemaList(knex: Knex): Promise<Record<string, unknown>> {
    const client = knexClientId(knex);
    const conn = getConnectionConfig(knex);

    if (client === 'mysql' || client === 'mysql2' || client === 'mariadb') {
        return schemaListMysql(knex, conn);
    }
    if (isPgKnexClient(knex)) {
        return schemaListPostgres(knex);
    }
    if (client === 'better-sqlite3' || client === 'sqlite3') {
        return schemaListSqlite(knex);
    }

    throw new Error(
        `ERR_VALIDATE_422: Schema explorer didukung untuk MySQL/MariaDB, PostgreSQL, dan SQLite saja (driver: ${client})`,
    );
}

/** Entri tabel schema explorer: nama + jumlah kolom. */
type SchemaTableEntry = { name: string; column_count: number };

/** Normalisasi baris tabel dari information_schema / sqlite_master ke bentuk API. */
function mapSchemaTableRows(rows: Record<string, unknown>[]): SchemaTableEntry[] {
    return rows.map((x) => ({
        name: String(x.name ?? ''),
        column_count: Number(x.column_count ?? 0),
    }));
}

async function schemaListMysql(knex: Knex, conn: Record<string, unknown>): Promise<Record<string, unknown>> {
    const db = typeof conn.database === 'string' ? conn.database : '';
    if (db === '') {
        throw new Error('ERR_VALIDATE_422: Nama database tidak terbaca dari konfigurasi');
    }

    const tables = await knex.raw(
        `SELECT t.TABLE_NAME AS name, COUNT(c.COLUMN_NAME) AS column_count
         FROM information_schema.TABLES t
         LEFT JOIN information_schema.COLUMNS c
           ON c.TABLE_SCHEMA = t.TABLE_SCHEMA AND c.TABLE_NAME = t.TABLE_NAME
         WHERE t.TABLE_SCHEMA = ? AND t.TABLE_TYPE = ?
         GROUP BY t.TABLE_NAME
         ORDER BY t.TABLE_NAME`,
        [db, 'BASE TABLE'],
    );
    const views = await knex.raw(
        'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = ? ORDER BY TABLE_NAME',
        [db, 'VIEW'],
    );
    const routines = await knex.raw(
        'SELECT ROUTINE_NAME AS name, ROUTINE_TYPE AS type FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ? ORDER BY ROUTINE_TYPE, ROUTINE_NAME',
        [db],
    );

    const rRows = unwrapRawRows(routines);
    const functions: string[] = [];
    const procedures: string[] = [];
    for (const r of rRows) {
        const t = String(r.type ?? '').toUpperCase();
        if (t === 'FUNCTION') {
            functions.push(String(r.name));
        } else if (t === 'PROCEDURE') {
            procedures.push(String(r.name));
        }
    }

    return {
        tables: mapSchemaTableRows(unwrapRawRows(tables)),
        views: unwrapRawRows(views).map((x) => String(x.name)),
        functions,
        procedures,
    };
}

async function schemaListSqlite(knex: Knex): Promise<Record<string, unknown>> {
    const tableRows = await knex.raw(
        `SELECT m.name AS name,
                (SELECT COUNT(*) FROM pragma_table_info(m.name)) AS column_count
         FROM sqlite_master m
         WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%'
         ORDER BY m.name`,
    );
    const viewRows = await knex.raw(
        "SELECT name FROM sqlite_master WHERE type = 'view' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );

    return {
        tables: mapSchemaTableRows(unwrapRawRows(tableRows)),
        views: unwrapRawRows(viewRows).map((x) => String(x.name)),
        functions: [],
        procedures: [],
    };
}

async function schemaListPostgres(knex: Knex): Promise<Record<string, unknown>> {
    const fromEnv = pgSchemaFromEnv();
    let schemaName: string;
    if (fromEnv !== null) {
        schemaName = fromEnv;
    } else {
        const cur = await knex.raw('SELECT current_schema() AS name');
        schemaName = String(unwrapRawRows(cur)[0]?.name ?? 'public');
    }

    const tables = await knex.raw(
        `SELECT t.table_name AS name, COUNT(c.column_name) AS column_count
         FROM information_schema.tables t
         LEFT JOIN information_schema.columns c
           ON c.table_schema = t.table_schema AND c.table_name = t.table_name
         WHERE t.table_schema = ? AND t.table_type = ?
         GROUP BY t.table_name
         ORDER BY t.table_name`,
        [schemaName, 'BASE TABLE'],
    );
    const views = await knex.raw(
        'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_type = ? ORDER BY table_name',
        [schemaName, 'VIEW'],
    );
    const routines = await knex.raw(
        'SELECT routine_name AS name, routine_type AS type FROM information_schema.routines WHERE routine_schema = ? ORDER BY routine_type, routine_name',
        [schemaName],
    );

    const rRows = unwrapRawRows(routines);
    const functions: string[] = [];
    const procedures: string[] = [];
    for (const r of rRows) {
        const t = String(r.type ?? '').toUpperCase();
        if (t === 'FUNCTION') {
            functions.push(String(r.name));
        } else if (t === 'PROCEDURE') {
            procedures.push(String(r.name));
        }
    }

    return {
        tables: mapSchemaTableRows(unwrapRawRows(tables)),
        views: unwrapRawRows(views).map((x) => String(x.name)),
        functions,
        procedures,
        pg_schema: schemaName,
    };
}

/** Nama objek schema aman untuk interpolasi terbatas (hanya identifier sederhana). */
const SCHEMA_OBJECT_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Validasi nama tabel/view sebelum introspection DDL. */
function assertSafeSchemaObjectName(name: string): string {
    const n = String(name ?? '').trim();
    if (n === '' || !SCHEMA_OBJECT_IDENT.test(n)) {
        throw new Error('ERR_VALIDATE_422: Nama objek tidak valid');
    }

    return n;
}

/** Quote identifier MySQL untuk SHOW CREATE TABLE. */
function mysqlQuoteIdent(name: string): string {
    return '`' + name.replace(/`/g, '``') + '`';
}

/** Ambil DDL tabel MySQL/MariaDB via SHOW CREATE TABLE. */
async function schemaDdlMysql(knex: Knex, tableName: string): Promise<string> {
    const raw = await knex.raw(`SHOW CREATE TABLE ${mysqlQuoteIdent(tableName)}`);
    const row = unwrapRawRows(raw)[0];
    const ddl = row?.['Create Table'] ?? row?.create_table;
    if (typeof ddl !== 'string' || ddl.trim() === '') {
        throw new Error('ERR_RUNTIME_500: DDL tabel tidak ditemukan');
    }

    return ddl.trim();
}

/** Ambil DDL tabel SQLite dari sqlite_master.sql. */
async function schemaDdlSqlite(knex: Knex, tableName: string): Promise<string> {
    const raw = await knex.raw(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
        [tableName],
    );
    const ddl = unwrapRawRows(raw)[0]?.sql;
    if (typeof ddl !== 'string' || ddl.trim() === '') {
        throw new Error('ERR_RUNTIME_500: DDL tabel tidak ditemukan');
    }

    return ddl.trim();
}

/** Susun CREATE TABLE PostgreSQL dari pg_catalog (kolom + default; tanpa index/FK). */
async function schemaDdlPostgres(knex: Knex, tableName: string, schemaName: string): Promise<string> {
    const raw = await knex.raw(
        `WITH cols AS (
            SELECT
                a.attnum,
                a.attname AS column_name,
                pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
                CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END AS not_null,
                CASE
                    WHEN ad.adbin IS NOT NULL
                        THEN ' DEFAULT ' || pg_catalog.pg_get_expr(ad.adbin, ad.adrelid)
                    ELSE ''
                END AS default_expr
            FROM pg_catalog.pg_attribute a
            JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
            WHERE n.nspname = ?
              AND c.relname = ?
              AND c.relkind IN ('r', 'p')
              AND a.attnum > 0
              AND NOT a.attisdropped
        )
        SELECT
            'CREATE TABLE ' || quote_ident(?::text) || '.' || quote_ident(?::text) || E' (\\n' ||
            COALESCE(
                string_agg(
                    '    ' || quote_ident(column_name) || ' ' || data_type || not_null || default_expr,
                    E',\\n' ORDER BY attnum
                ),
                ''
            ) ||
            E'\\n);' AS ddl
        FROM cols`,
        [schemaName, tableName, schemaName, tableName],
    );
    const ddl = unwrapRawRows(raw)[0]?.ddl;
    if (typeof ddl !== 'string' || ddl.trim() === '') {
        throw new Error('ERR_RUNTIME_500: DDL tabel tidak ditemukan');
    }

    return ddl.trim();
}

/** Kembalikan DDL CREATE TABLE untuk objek schema (read-only introspection). */
async function schemaDdl(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const kind = String(params.kind ?? 'table').trim().toLowerCase();
    if (kind !== 'table') {
        throw new Error('ERR_VALIDATE_422: DDL hanya tersedia untuk tabel');
    }

    const tableName = assertSafeSchemaObjectName(String(params.name ?? ''));
    const client = knexClientId(knex);
    let ddl = '';

    if (client === 'mysql' || client === 'mysql2' || client === 'mariadb') {
        ddl = await schemaDdlMysql(knex, tableName);
    } else if (isPgKnexClient(knex)) {
        const fromEnv = pgSchemaFromEnv();
        let schemaName: string;
        if (fromEnv !== null) {
            schemaName = fromEnv;
        } else {
            const cur = await knex.raw('SELECT current_schema() AS name');
            schemaName = String(unwrapRawRows(cur)[0]?.name ?? 'public');
        }
        ddl = await schemaDdlPostgres(knex, tableName, schemaName);
    } else if (client === 'better-sqlite3' || client === 'sqlite3') {
        ddl = await schemaDdlSqlite(knex, tableName);
    } else {
        throw new Error(`ERR_VALIDATE_422: DDL tabel belum didukung untuk driver ${client}`);
    }

    return { name: tableName, kind: 'table', ddl };
}

/**
 * Blokir fragmen SQL berbahaya di tengah statement (mis. SELECT … INTO OUTFILE).
 * Jangan blokir kata tunggal seperti HANDLER/SYSTEM di sini — sering jadi nama kolom/alias
 * (`SELECT handler FROM …`); perintah berdiri sendiri sudah ditolak allowlist keyword di queryExecute.
 */
function assertNoDangerousFragments(sql: string): void {
    const blocked: { pattern: RegExp; label: string }[] = [
        { pattern: /\bINTO\s+OUTFILE\b/i, label: 'INTO OUTFILE' },
        { pattern: /\bINTO\s+DUMPFILE\b/i, label: 'INTO DUMPFILE' },
        { pattern: /\bLOAD\s+DATA\b/i, label: 'LOAD DATA' },
        { pattern: /\bLOAD_FILE\s*\(/i, label: 'LOAD_FILE()' },
        { pattern: /\bLOCK\s+TABLES\b/i, label: 'LOCK TABLES' },
        { pattern: /\bUNLOCK\s+TABLES\b/i, label: 'UNLOCK TABLES' },
    ];
    for (const { pattern, label } of blocked) {
        if (pattern.test(sql)) {
            throw new Error(`ERR_VALIDATE_422: Perintah atau fragmen tidak diizinkan: ${label}`);
        }
    }
}

/** SQL mentah aman untuk knex.raw (hindari rewrite `?` → `$1` di PG/MSSQL). */
function rawSqlForKnex(knex: Knex, sql: string): string {
    return escapeKnexLiteralQuestionMarks(sql, knexClientId(knex));
}

/** Menjalankan query baca; menerima knex pool atau klien transaksi. */
async function executeReadQuery(knex: Knex, sql: string): Promise<Record<string, unknown>> {
    try {
        const raw = await knex.raw(rawSqlForKnex(knex, sql));
        let rows = unwrapRawRows(raw);
        let truncated = false;
        if (rows.length > MAX_RESULT_ROWS) {
            rows = rows.slice(0, MAX_RESULT_ROWS);
            truncated = true;
        }
        const columns = rows[0] !== undefined ? Object.keys(rows[0]) : [];

        return {
            mode: 'read',
            columns,
            rows,
            row_count: rows.length,
            truncated,
            max_rows: MAX_RESULT_ROWS,
            affected_rows: null,
        };
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`ERR_RUNTIME_500: ${msg}`);
    }
}

/** Menjalankan DML; menerima knex pool atau klien transaksi. */
async function executeWriteQuery(knex: Knex, sql: string): Promise<Record<string, unknown>> {
    try {
        const raw = await knex.raw(rawSqlForKnex(knex, sql));
        const affected = affectedFromRaw(raw);

        return {
            mode: 'write',
            columns: [],
            rows: [],
            row_count: 0,
            truncated: false,
            max_rows: MAX_RESULT_ROWS,
            affected_rows: affected,
        };
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`ERR_RUNTIME_500: ${msg}`);
    }
}

/** Menjalankan batch statement; opsional pertahankan hasil baca setelah perintah COMMIT/ROLLBACK. */
async function executeStatementBatch(
    knex: Knex,
    statements: string[],
    readKeywords: string[],
    options: { preserveReadAfterTxnControl: boolean },
): Promise<Record<string, unknown>> {
    let dmlAffectedTotal = 0;
    let lastRead: Record<string, unknown> | null = null;

    for (const stmt of statements) {
        const kw = getFirstSqlKeyword(stmt);
        if (readKeywords.includes(kw)) {
            lastRead = await executeReadQuery(knex, stmt);
        } else {
            const w = await executeWriteQuery(knex, stmt);
            if (WRITE_KEYWORDS.includes(kw)) {
                dmlAffectedTotal += Number(w.affected_rows ?? 0);
            }
            const keepRead =
                options.preserveReadAfterTxnControl && isTransactionControlKeyword(kw);
            if (!keepRead) {
                lastRead = null;
            }
        }
    }

    if (lastRead !== null) {
        return {
            ...lastRead,
            affected_rows: dmlAffectedTotal,
            statements_executed: statements.length,
            in_transaction: !options.preserveReadAfterTxnControl,
            explicit_transaction: options.preserveReadAfterTxnControl,
        };
    }

    return {
        mode: 'write',
        columns: [],
        rows: [],
        row_count: 0,
        truncated: false,
        max_rows: MAX_RESULT_ROWS,
        affected_rows: dmlAffectedTotal,
        statements_executed: statements.length,
        in_transaction: !options.preserveReadAfterTxnControl,
        explicit_transaction: options.preserveReadAfterTxnControl,
    };
}

/** Memvalidasi batch, memverifikasi password bila ada DML, lalu menjalankan semua statement (wrapper transaksi Knex atau BEGIN/COMMIT eksplisit). */
async function queryExecute(ctx: Ctx, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const knex = params.__knex as Knex;
    const readKeywords = READ_KEYWORDS_BASE;
    const sql = String(params.sql ?? '').trim();
    if (sql === '') {
        throw new Error('ERR_VALIDATE_422: sql wajib diisi');
    }

    const statements = splitSqlStatements(sql)
        .map((s) => s.trim())
        .filter((s) => s !== '');
    if (statements.length === 0) {
        throw new Error('ERR_VALIDATE_422: Tidak ada statement yang valid');
    }
    if (statements.length > MAX_STATEMENTS_PER_REQUEST) {
        throw new Error(`ERR_VALIDATE_422: Maksimal ${MAX_STATEMENTS_PER_REQUEST} statement per eksekusi`);
    }

    for (const stmt of statements) {
        assertNoDangerousFragments(stmt);
    }

    const useExplicitTransaction =
        supportsExplicitSqlTransaction(knex) && isExplicitTransactionBatch(sql);

    let batchNeedsPassword = false;
    for (const stmt of statements) {
        const kw = getFirstSqlKeyword(stmt);
        if (kw === '') {
            throw new Error('ERR_VALIDATE_422: Statement kosong atau tidak dikenali');
        }
        if (FORBIDDEN_KEYWORDS.includes(kw)) {
            throw new Error(
                'ERR_VALIDATE_422: Perintah DROP, TRUNCATE, dan EMPTY tidak diizinkan di DB Explorer.',
            );
        }
        if (WRITE_KEYWORDS.includes(kw) || DDL_KEYWORDS.includes(kw)) {
            batchNeedsPassword = true;
        } else if (readKeywords.includes(kw) || SESSION_KEYWORDS.includes(kw)) {
            /* diizinkan */
        } else if (useExplicitTransaction && isTransactionControlKeyword(kw)) {
            /* BEGIN/COMMIT/ROLLBACK dari query */
        } else {
            throw new Error(
                `ERR_VALIDATE_422: Perintah tidak diizinkan. Gunakan SELECT/SHOW/…, SET (sesi), INSERT/UPDATE/DELETE, atau DDL CREATE/ALTER/RENAME/COMMENT/DO (dengan password). Ditemukan: ${kw}`,
            );
        }
    }

    if (statements.length > 1 && !useExplicitTransaction) {
        for (const stmt of statements) {
            const kwMulti = getFirstSqlKeyword(stmt);
            if (readKeywords.includes(kwMulti)) {
                throw new Error(
                    'ERR_VALIDATE_422: Multi-query tidak boleh memuat perintah baca (SELECT/WITH/SHOW/TABLE/…). Gabungkan hanya DML, DDL, dan/atau SET (satu query baca per eksekusi).',
                );
            }
        }
    }

    if (batchNeedsPassword) {
        const password = String(params.password ?? '').trim();
        if (password === '') {
            throw new Error(
                'ERR_VALIDATE_422: Password wajib jika batch memuat INSERT/UPDATE/DELETE atau DDL (CREATE/ALTER/RENAME/COMMENT/DO)',
            );
        }
        if (!verifyQueryExecPassword(password)) {
            throw new Error('ERR_VALIDATE_422: Password salah');
        }
    } else {
        const batchRequiresReadPassword = statements.some((stmt) =>
            readKeywords.includes(getFirstSqlKeyword(stmt)),
        );
        if (batchRequiresReadPassword) {
            await assertPasswordReauthOrCache(
                ctx.userId,
                'dev-db-explorer:read',
                params.password,
                async (plain) => verifyQueryExecPassword(plain),
                'ERR_VALIDATE_422: Password wajib untuk menjalankan query baca (SELECT/SHOW/…)',
            );
        }
    }

    if (useExplicitTransaction) {
        return executeStatementBatch(knex, statements, readKeywords, { preserveReadAfterTxnControl: true });
    }

    return knex.transaction(async (trx) =>
        executeStatementBatch(trx, statements, readKeywords, { preserveReadAfterTxnControl: false }),
    );
}

const devDbExplorerModule = {
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key === 'data.list') {
            return dataList(knex);
        }
        if (key === 'schema.list') {
            return schemaList(knex);
        }
        if (key === 'schema.ddl') {
            return schemaDdl(knex, params);
        }
        if (key === 'schema.snapshot') {
            await assertSchemaComparePeerGroup(knex, ctx.userId);
            return collectSchemaSnapshot(knex);
        }
        if (key === 'schema.pg_dump') {
            await assertSchemaComparePeerGroup(knex, ctx.userId);
            return collectPgDumpSchema(knex);
        }
        if (key === 'schema.compare') {
            const password = String(params.password ?? '').trim();
            if (password === '') {
                throw new Error('ERR_VALIDATE_422: Password explorer wajib untuk membandingkan schema');
            }
            if (!verifyQueryExecPassword(password)) {
                throw new Error('ERR_VALIDATE_422: Password salah');
            }

            const remoteUrl = String(params.remote_server_url ?? params.remote_api_url ?? '').trim();
            if (remoteUrl === '') {
                throw new Error('ERR_VALIDATE_422: URL server wajib diisi');
            }

            const localApiBases = buildDefaultLocalApiBases(ctx);
            const remoteUsername = String(params.remote_username ?? params.username ?? '').trim();
            const remotePassword = String(
                params.remote_password ?? params.account_password ?? '',
            ).trim();

            if (!isLocalApiTarget(remoteUrl, localApiBases)) {
                if (remoteUsername === '') {
                    throw new Error('ERR_VALIDATE_422: Username di server target wajib diisi');
                }
                if (remotePassword === '') {
                    throw new Error('ERR_VALIDATE_422: Password akun di server target wajib diisi');
                }
            }

            return runSchemaCompareViaApi(knex, remoteUrl, {
                username: remoteUsername,
                password: remotePassword,
                localApiBases,
            });
        }
        if (key === 'schema.sync_sql') {
            if (Array.isArray(params.objects)) {
                return runPgDumpBatchSyncSql(knex, params);
            }

            return runPgDumpObjectSyncSql(knex, params);
        }
        if (key === 'rbac.snapshot') {
            await assertSchemaComparePeerGroup(knex, ctx.userId);
            return collectRbacDataSnapshot(knex);
        }
        if (key === 'rbac.compare') {
            const password = String(params.password ?? '').trim();
            if (password === '') {
                throw new Error('ERR_VALIDATE_422: Password explorer wajib untuk membandingkan data RBAC');
            }
            if (!verifyQueryExecPassword(password)) {
                throw new Error('ERR_VALIDATE_422: Password salah');
            }

            const remoteUrl = String(params.remote_server_url ?? params.remote_api_url ?? '').trim();
            if (remoteUrl === '') {
                throw new Error('ERR_VALIDATE_422: URL server wajib diisi');
            }

            const localApiBases = buildDefaultLocalApiBases(ctx);
            const remoteUsername = String(params.remote_username ?? params.username ?? '').trim();
            const remotePassword = String(
                params.remote_password ?? params.account_password ?? '',
            ).trim();

            if (!isLocalApiTarget(remoteUrl, localApiBases)) {
                if (remoteUsername === '') {
                    throw new Error('ERR_VALIDATE_422: Username di server target wajib diisi');
                }
                if (remotePassword === '') {
                    throw new Error('ERR_VALIDATE_422: Password akun di server target wajib diisi');
                }
            }

            return runRbacDataCompareViaApi(knex, remoteUrl, {
                username: remoteUsername,
                password: remotePassword,
                localApiBases,
            });
        }
        if (key === 'rbac.sync_sql') {
            return runRbacSyncSqlFromParams(params);
        }
        if (key === 'query.execute') {
            return queryExecute(ctx, { ...params, __knex: knex });
        }
        if (key === 'backup.list') {
            return backupList();
        }
        if (key === 'backup.run') {
            return backupRun(knex, params);
        }
        if (key === 'backup.delete') {
            return backupDelete(params);
        }
        if (key === 'download.file') {
            return backupDownloadFile(params);
        }
        if (key === 'import.run') {
            const password = String(params.password ?? '').trim();
            if (password === '') {
                throw new Error('ERR_VALIDATE_422: Password wajib untuk impor SQL');
            }
            const ok = await ctx.verifyPassword(password);
            if (!ok) {
                throw new Error('ERR_VALIDATE_422: Password salah');
            }

            const specs = normalizeImportSpecs(params);
            if (specs.length === 0) {
                throw new Error('ERR_VALIDATE_422: Tidak ada file untuk diimpor');
            }
            if (specs.length > 1) {
                const batch = await runSqlImportBatch(knex, params);

                return {
                    result: batch,
                    message: `Impor selesai · ${String(batch.succeeded)}/${String(batch.total)} file`,
                };
            }

            return {
                result: await runSqlImport(knex, specs[0] ?? params),
                message: 'Impor SQL selesai',
            };
        }

        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default devDbExplorerModule;
