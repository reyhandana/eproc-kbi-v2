import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
    chmodSync,
    copyFileSync,
    createReadStream,
    createWriteStream,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    realpathSync,
    statSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip, gunzipSync } from 'node:zlib';
import type { Knex } from 'knex';
import { isExplicitTransactionBatch, splitSqlStatements } from './sql-split-statements.js';
import { escapeKnexLiteralQuestionMarks } from './escapeKnexRawSql.js';
import { getRepoRootFromHere } from './repoRoot.js';
import { resolveBackupStoragePath } from './appDataPaths.js';

/** Path relatif repo default folder dump DB (label UI monorepo). */
export const DEFAULT_BACKUP_STORAGE_REL = 'data/app/backup';

function parseBool(raw: string | undefined, fallback: boolean): boolean {
    if (raw === undefined || raw === '') {
        return fallback;
    }

    return raw === 'true' || raw === '1';
}

function parseIntEnv(raw: string | undefined, fallback: number): number {
    if (raw === undefined || raw === '') {
        return fallback;
    }
    const n = Number.parseInt(raw, 10);

    return Number.isFinite(n) ? n : fallback;
}

function backupStoragePath(): string {
    const raw = (process.env.FW_BACKUP_STORAGE_PATH ?? '').trim();
    if (raw !== '') {
        return raw.startsWith('/') || /^[A-Za-z]:/.test(raw) ? raw : join(getRepoRootFromHere(), raw);
    }

    return resolveBackupStoragePath();
}

function ensureBackupDir(): string {
    const dir = backupStoragePath();
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
    }
    if (!statSync(dir).isDirectory()) {
        throw new Error('ERR_RUNTIME_500: Tidak dapat membuat folder backup');
    }

    return dir;
}

function useGzip(): boolean {
    return parseBool(process.env.FW_BACKUP_GZIP, true);
}

function isDriverSupported(driver: string): boolean {
    return ['mysql', 'mysql2', 'mariadb', 'pg', 'sqlite', 'better-sqlite3'].includes(driver);
}

function mapDriver(driver: string): string {
    if (driver === 'mysql2' || driver === 'mariadb') {
        return 'mysql';
    }
    if (driver === 'better-sqlite3') {
        return 'sqlite';
    }

    return driver;
}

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

type PgCliTool = 'psql' | 'pg_dump';

/** Kandidat biner PostgreSQL di Windows (scan folder + versi umum). */
function postgresWindowsCliPaths(tool: PgCliTool): string[] {
    const exe = tool === 'psql' ? 'psql.exe' : 'pg_dump.exe';
    const fromVersions = [18, 17, 16, 15, 14, 13].map(
        (v) => `C:\\Program Files\\PostgreSQL\\${v}\\bin\\${exe}`,
    );
    const root = 'C:\\Program Files\\PostgreSQL';
    if (!existsSync(root)) {
        return fromVersions;
    }
    const scanned: string[] = [];
    try {
        for (const name of readdirSync(root)) {
            const p = join(root, name, 'bin', exe);
            if (existsSync(p)) {
                scanned.push(p);
            }
        }
    } catch {
        /* abaikan */
    }

    return [...new Set([...scanned, ...fromVersions])];
}

/** Kandidat pg_dump/psql di Postgres.app (macOS). */
function postgresAppCliPaths(tool: PgCliTool): string[] {
    const base = '/Applications/Postgres.app/Contents/Versions';
    if (!existsSync(base)) {
        return [];
    }
    const bin = tool === 'psql' ? 'psql' : 'pg_dump';
    const out: string[] = [];
    const latest = join(base, 'latest', 'bin', bin);
    if (existsSync(latest)) {
        out.push(latest);
    }
    try {
        for (const name of readdirSync(base)) {
            if (name === 'latest') {
                continue;
            }
            out.push(join(base, name, 'bin', bin));
        }
    } catch {
        /* abaikan */
    }

    return out;
}

/** Daftar path absolut kandidat biner psql/pg_dump (belum cek PATH). */
function postgresCliPathCandidates(tool: PgCliTool, envPath: string): string[] {
    const fromEnv = envPath.trim();
    if (fromEnv !== '') {
        return [fromEnv];
    }

    const macLinux: string[] =
        tool === 'psql'
            ? [
                  '/opt/homebrew/opt/libpq/bin/psql',
                  '/opt/homebrew/bin/psql',
                  '/opt/homebrew/opt/postgresql@18/bin/psql',
                  '/opt/homebrew/opt/postgresql@17/bin/psql',
                  '/opt/homebrew/opt/postgresql@16/bin/psql',
                  '/usr/local/opt/libpq/bin/psql',
                  '/usr/local/bin/psql',
              ]
            : [
                  '/opt/homebrew/opt/libpq/bin/pg_dump',
                  '/opt/homebrew/bin/pg_dump',
                  '/opt/homebrew/opt/postgresql@18/bin/pg_dump',
                  '/opt/homebrew/opt/postgresql@17/bin/pg_dump',
                  '/opt/homebrew/opt/postgresql@16/bin/pg_dump',
                  '/usr/local/opt/libpq/bin/pg_dump',
                  '/usr/local/bin/pg_dump',
              ];

    return [...macLinux, ...postgresWindowsCliPaths(tool), ...postgresAppCliPaths(tool)];
}

/** Path biner PostgreSQL CLI yang ada di disk, atau null bila tidak ditemukan. */
function resolvePostgresCliIfExists(tool: PgCliTool, envPath: string): string | null {
    for (const p of postgresCliPathCandidates(tool, envPath)) {
        const looksAbsolute = p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p);
        if (looksAbsolute && existsSync(p)) {
            return p;
        }
        if (looksAbsolute && !existsSync(p)) {
            continue;
        }
    }

    const dumpEnv = (process.env.FW_PGDUMP_PATH ?? '').trim();
    const psqlEnv = (process.env.FW_PSQL_PATH ?? '').trim();
    if (tool === 'psql' && dumpEnv !== '') {
        const derived = dumpEnv.replace(/pg_dump(\.exe)?$/i, process.platform === 'win32' ? 'psql.exe' : 'psql');
        if (derived !== dumpEnv && existsSync(derived)) {
            return derived;
        }
    }
    if (tool === 'pg_dump' && psqlEnv !== '') {
        const derived = psqlEnv.replace(/psql(\.exe)?$/i, process.platform === 'win32' ? 'pg_dump.exe' : 'pg_dump');
        if (derived !== psqlEnv && existsSync(derived)) {
            return derived;
        }
    }

    return null;
}

/**
 * Path biner pg_dump/psql: env → path umum → nama di PATH (spawn).
 * GUI/IDE sering tidak mewarisi PATH shell — gunakan path absolut bila perlu.
 */
function resolvePostgresCli(tool: PgCliTool, envPath: string): string {
    const found = resolvePostgresCliIfExists(tool, envPath);
    if (found !== null) {
        return found;
    }

    return tool;
}

/** Batas ukuran unggah/impor file SQL (byte). */
export function importMaxBytes(): number {
    return parseIntEnv(process.env.FW_DB_IMPORT_MAX_BYTES, 64 * 1024 * 1024);
}

/** Batas jumlah file SQL per satu permintaan impor. */
export function importMaxFiles(): number {
    return parseIntEnv(process.env.FW_DB_IMPORT_MAX_FILES, 20);
}

/** Menyusun daftar spesifikasi impor dari payload tunggal atau batch. */
export function normalizeImportSpecs(params: Record<string, unknown>): Record<string, unknown>[] {
    if (Array.isArray(params.files)) {
        const out: Record<string, unknown>[] = [];
        for (const entry of params.files) {
            if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
                throw new Error('ERR_VALIDATE_422: Setiap item files harus objek');
            }
            out.push(entry as Record<string, unknown>);
        }

        return out;
    }

    if (Array.isArray(params.filenames)) {
        return params.filenames.map((name) => ({ filename: String(name ?? '').trim() })).filter((x) => x.filename !== '');
    }

    const hasUpload =
        String(params.file_base64 ?? params.file_content ?? '').trim() !== '' ||
        String(params.file_name ?? '').trim() !== '';
    const hasBackup = String(params.filename ?? '').trim() !== '';

    if (hasUpload || hasBackup) {
        return [params];
    }

    return [];
}

/** Mengurai base64 unggah file SQL (.sql / .sql.gz). */
export function decodeSqlUploadBase64(raw: unknown): Buffer {
    let b64 = String(raw ?? '').trim();
    if (b64 === '') {
        throw new Error('ERR_VALIDATE_422: file_base64 wajib');
    }
    const comma = b64.indexOf(',');
    if (comma >= 0 && b64.slice(0, comma).toLowerCase().includes('base64')) {
        b64 = b64.slice(comma + 1);
    }
    let buffer: Buffer;
    try {
        buffer = Buffer.from(b64, 'base64');
    } catch {
        throw new Error('ERR_VALIDATE_422: file_base64 tidak valid');
    }
    if (buffer.length === 0) {
        throw new Error('ERR_VALIDATE_422: file kosong');
    }
    const max = importMaxBytes();
    if (buffer.length > max) {
        throw new Error(
            `ERR_VALIDATE_422: File melebihi batas ${String(Math.round(max / 1024 / 1024))} MB (FW_DB_IMPORT_MAX_BYTES)`,
        );
    }

    return buffer;
}

function isAllowedImportFilename(name: string): boolean {
    const lower = name.toLowerCase();

    return lower.endsWith('.sql') || lower.endsWith('.sql.gz');
}

function resolvePgDumpBinary(): string {
    const fromEnv = (process.env.FW_PGDUMP_PATH ?? '').trim();
    if (fromEnv !== '') {
        const looksAbsolute = fromEnv.startsWith('/') || /^[A-Za-z]:[\\/]/.test(fromEnv);
        if (looksAbsolute && !existsSync(fromEnv)) {
            throw new Error(`ERR_RUNTIME_500: FW_PGDUMP_PATH tidak ada di disk: ${fromEnv}`);
        }

        return fromEnv;
    }

    return resolvePostgresCli('pg_dump', '');
}

function resolvePsqlBinaryIfExists(): string | null {
    const fromEnv = (process.env.FW_PSQL_PATH ?? '').trim();
    if (fromEnv !== '') {
        const looksAbsolute = fromEnv.startsWith('/') || /^[A-Za-z]:[\\/]/.test(fromEnv);
        if (looksAbsolute && !existsSync(fromEnv)) {
            throw new Error(`ERR_RUNTIME_500: FW_PSQL_PATH tidak ada di disk: ${fromEnv}`);
        }

        return fromEnv;
    }

    return resolvePostgresCliIfExists('psql', '');
}

function pgImportKnexFallbackEnabled(): boolean {
    return parseBool(process.env.FW_DB_IMPORT_PG_FALLBACK_KNEX, true);
}

function slugDbSegment(database: string): string {
    const s = database.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

    return s !== '' ? s : 'db';
}

/** Segmen nama file dari satu atau lebih schema PostgreSQL. */
function slugPgSchemasSegment(schemas: string[]): string {
    if (schemas.length === 0) {
        return '';
    }
    const parts = schemas.map((name) => slugDbSegment(name)).filter((s) => s !== '' && s !== 'db');

    return parts.length > 0 ? parts.join('-') : '';
}

const TABLE_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
/** Nama tabel qualified PostgreSQL: schema.tabel */
const QUALIFIED_PG_TABLE = /^([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)$/;

export type BackupFormat = 'sql' | 'custom' | 'tar' | 'sqlite';

type BackupRunOptions = {
    format: BackupFormat;
    tables: string[];
    compress: boolean;
    pgSchemas: string[];
    tablesMode: 'all' | 'custom';
};

function pgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) {
        return null;
    }

    return s;
}

function isPgRawResult(raw: unknown): raw is { rows: unknown[] } {
    if (raw === null || typeof raw !== 'object') {
        return false;
    }

    return Array.isArray((raw as { rows?: unknown }).rows);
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

function backupFormatOptions(client: string): { value: BackupFormat; label: string }[] {
    const driver = mapDriver(client);
    if (driver === 'pg') {
        return [
            { value: 'sql', label: 'SQL (plain)' },
            { value: 'custom', label: 'PostgreSQL custom (.dump)' },
            { value: 'tar', label: 'PostgreSQL tar (.tar)' },
        ];
    }
    if (driver === 'mysql') {
        return [{ value: 'sql', label: 'SQL (plain)' }];
    }
    if (driver === 'sqlite') {
        return [{ value: 'sqlite', label: 'Salinan file SQLite' }];
    }

    return [];
}

function parseTableNames(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        const t = String(item ?? '').trim();
        if (t === '') {
            continue;
        }
        if (!TABLE_IDENT.test(t)) {
            throw new Error(`ERR_VALIDATE_422: Nama tabel tidak valid: ${t}`);
        }
        if (!seen.has(t)) {
            seen.add(t);
            out.push(t);
        }
    }

    return out;
}

/** Parse daftar nama schema PostgreSQL dari payload request. */
function parseSchemaNames(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        const s = String(item ?? '').trim();
        if (s === '') {
            continue;
        }
        if (!TABLE_IDENT.test(s)) {
            throw new Error(`ERR_VALIDATE_422: Nama schema tidak valid: ${s}`);
        }
        if (!seen.has(s)) {
            seen.add(s);
            out.push(s);
        }
    }

    return out;
}

/** Parse tabel backup PostgreSQL berformat schema.tabel. */
function parseQualifiedPgTableNames(raw: unknown): string[] {
    if (!Array.isArray(raw)) {
        return [];
    }
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        const t = String(item ?? '').trim();
        if (t === '') {
            continue;
        }
        const m = QUALIFIED_PG_TABLE.exec(t);
        if (m === null) {
            throw new Error(`ERR_VALIDATE_422: Nama tabel tidak valid (gunakan schema.tabel): ${t}`);
        }
        const schema = m[1] ?? '';
        const table = m[2] ?? '';
        if (!TABLE_IDENT.test(schema) || !TABLE_IDENT.test(table)) {
            throw new Error(`ERR_VALIDATE_422: Nama tabel tidak valid: ${t}`);
        }
        if (!seen.has(t)) {
            seen.add(t);
            out.push(t);
        }
    }

    return out;
}

/** Schema PostgreSQL aktif: dari payload, env DB_PG_SCHEMA, atau current_schema(). */
async function resolvePgSchemas(knex: Knex, fromParams: string[]): Promise<string[]> {
    if (fromParams.length > 0) {
        return fromParams;
    }
    const fromEnv = pgSchemaFromEnv();
    if (fromEnv !== null) {
        return [fromEnv];
    }
    const cur = await knex.raw('SELECT current_schema() AS name');
    const name = String(unwrapRawRows(cur)[0]?.name ?? 'public').trim();

    return name !== '' ? [name] : ['public'];
}

function parseBackupRunOptions(
    knex: Knex,
    params: Record<string, unknown>,
    driver: string,
): BackupRunOptions {
    const mapped = mapDriver(driver);
    const allowed = backupFormatOptions(driver).map((x) => x.value);
    let format = String(params.format ?? 'sql').toLowerCase() as BackupFormat;
    if (mapped === 'sqlite') {
        format = 'sqlite';
    } else if (!allowed.includes(format)) {
        throw new Error(`ERR_VALIDATE_422: Format backup tidak didukung: ${format}`);
    }

    const tablesModeRaw = String(params.tables_mode ?? 'all').toLowerCase();
    if (tablesModeRaw !== 'all' && tablesModeRaw !== 'custom') {
        throw new Error('ERR_VALIDATE_422: tables_mode harus all atau custom');
    }
    const tablesMode = tablesModeRaw as 'all' | 'custom';
    let tables: string[] = [];
    if (tablesMode === 'custom') {
        tables = mapped === 'pg' ? parseQualifiedPgTableNames(params.tables) : parseTableNames(params.tables);
        if (tables.length === 0) {
            throw new Error('ERR_VALIDATE_422: Pilih minimal satu tabel untuk backup custom');
        }
        if (mapped === 'sqlite') {
            throw new Error('ERR_VALIDATE_422: SQLite hanya mendukung backup seluruh database');
        }
    }

    let compress: boolean;
    if (params.compress === true || params.compress === false) {
        compress = params.compress;
    } else if (params.compress === 1 || params.compress === '1' || params.compress === 'true') {
        compress = true;
    } else if (params.compress === 0 || params.compress === '0' || params.compress === 'false') {
        compress = false;
    } else {
        compress = useGzip() && format !== 'sqlite';
    }

    const pgSchemas = mapped === 'pg' ? parseSchemaNames(params.pg_schemas) : [];

    return { format, tables, compress, pgSchemas, tablesMode };
}

function backupFileExtension(format: BackupFormat): string {
    if (format === 'custom') {
        return '.dump';
    }
    if (format === 'tar') {
        return '.tar';
    }
    if (format === 'sqlite') {
        return '.sqlite';
    }

    return '.sql';
}

function isAllowedBackupFilename(name: string): boolean {
    if (name === '' || name === '.' || name === '..') {
        return false;
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
        return false;
    }
    const lower = name.toLowerCase();

    return (
        lower.endsWith('.sql') ||
        lower.endsWith('.sqlite') ||
        lower.endsWith('.dump') ||
        lower.endsWith('.tar') ||
        lower.endsWith('.sql.gz') ||
        lower.endsWith('.sqlite.gz') ||
        lower.endsWith('.dump.gz') ||
        lower.endsWith('.tar.gz')
    );
}

function resolveBackupPath(filename: string): string {
    if (!isAllowedBackupFilename(filename)) {
        throw new Error('ERR_VALIDATE_422: Nama file tidak valid');
    }
    const dir = ensureBackupDir();
    const path = join(dir, filename);
    let realDir: string;
    let realFile: string;
    try {
        realDir = realpathSync(dir);
        realFile = realpathSync(path);
    } catch {
        throw new Error('ERR_VALIDATE_422: Path tidak valid');
    }

    const rel = relative(realDir, realFile);
    if (rel.startsWith(`..${sep}`) || rel === '..') {
        throw new Error('ERR_VALIDATE_422: Path tidak valid');
    }

    return realFile;
}

async function compressPlainFileToGzip(plainPath: string): Promise<string> {
    if (!existsSync(plainPath)) {
        throw new Error('ERR_RUNTIME_500: File backup tidak ada untuk dikompresi');
    }

    const gzPath = `${plainPath}.gz`;
    await pipeline(createReadStream(plainPath), createGzip({ level: 9 }), createWriteStream(gzPath));
    unlinkSync(plainPath);

    if (!existsSync(gzPath) || statSync(gzPath).size === 0) {
        try {
            unlinkSync(gzPath);
        } catch {
            /* abaikan */
        }
        throw new Error('ERR_RUNTIME_500: Hasil kompresi kosong');
    }

    return gzPath;
}

function getConnection(knex: Knex): Record<string, unknown> {
    return (knex.client.config.connection as Record<string, unknown>) ?? {};
}

function runMysqldump(
    config: Record<string, unknown>,
    outputPath: string,
    tables: string[],
): Promise<void> {
    return new Promise((resolveFn, reject) => {
        const host = String(config.host ?? '127.0.0.1');
        const port = String(config.port ?? '3306');
        const user = String(config.username ?? config.user ?? 'root');
        const pass = String(config.password ?? '');
        const socket = String(
            (config as { socket?: string; socketPath?: string }).socketPath ??
                (config as { socket?: string }).socket ??
                process.env.DB_SOCKET ??
                '',
        );
        const database = String(config.database ?? '');

        const cnfLines = ['[client]'];
        if (socket !== '') {
            cnfLines.push(`socket=${socket.replace(/\n/g, '')}`);
        } else {
            cnfLines.push(`host=${host.replace(/\n/g, '')}`);
            cnfLines.push(`port=${port.replace(/\n/g, '')}`);
        }
        cnfLines.push(`user=${user.replace(/\n/g, '')}`);
        cnfLines.push(`password=${pass.replace(/\n/g, '')}`);
        const cnfBody = `${cnfLines.join('\n')}\n`;

        const cnfPath = join(tmpdir(), `fwbk-${randomBytes(8).toString('hex')}.cnf`);
        writeFileSync(cnfPath, cnfBody, 'utf8');
        try {
            chmodSync(cnfPath, 0o600);
        } catch {
            /* Windows */
        }

        const binary = (process.env.FW_MYSQLDUMP_PATH ?? 'mysqldump').trim() || 'mysqldump';
        const args = [
            `--defaults-extra-file=${cnfPath}`,
            '--single-transaction',
            '--quick',
            '--skip-lock-tables',
            '--routines',
            '--no-tablespaces',
            `--result-file=${outputPath}`,
            database,
            ...tables,
        ];

        const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
        let stderr = '';
        child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString();
        });

        child.on('error', (err) => {
            try {
                unlinkSync(cnfPath);
            } catch {
                /* */
            }
            try {
                if (existsSync(outputPath)) {
                    unlinkSync(outputPath);
                }
            } catch {
                /* */
            }
            reject(err);
        });

        child.on('close', (code) => {
            try {
                unlinkSync(cnfPath);
            } catch {
                /* */
            }
            if (code !== 0) {
                try {
                    if (existsSync(outputPath)) {
                        unlinkSync(outputPath);
                    }
                } catch {
                    /* */
                }
                const detail = stderr.trim() !== '' ? stderr.trim() : `exit ${String(code)}`;
                reject(new Error(`ERR_RUNTIME_500: mysqldump gagal: ${detail}`));

                return;
            }
            if (!existsSync(outputPath) || statSync(outputPath).size === 0) {
                try {
                    unlinkSync(outputPath);
                } catch {
                    /* */
                }
                reject(new Error('ERR_RUNTIME_500: File backup kosong atau tidak tercipta'));

                return;
            }
            resolveFn();
        });
    });
}

/** Backup PostgreSQL memakai utilitas `pg_dump`. */
function runPgDump(
    config: Record<string, unknown>,
    outputPath: string,
    opts: {
        format: BackupFormat;
        tables: string[];
        pgSchemas: string[];
        tablesMode: 'all' | 'custom';
    },
): Promise<void> {
    return new Promise((resolveFn, reject) => {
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
            '-f',
            outputPath,
            '--no-owner',
            '--no-acl',
        ];
        if (opts.format === 'custom') {
            args.push('-Fc');
        } else if (opts.format === 'tar') {
            args.push('-Ft');
        }
        if (opts.tablesMode === 'custom' && opts.tables.length > 0) {
            for (const table of opts.tables) {
                args.push('-t', table.replace(/\n/g, ''));
            }
        } else {
            for (const schema of opts.pgSchemas) {
                args.push('-n', schema.replace(/\n/g, ''));
            }
        }
        args.push(database.replace(/\n/g, ''));

        const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'], env });
        let stderr = '';
        child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString();
        });

        child.on('error', (err: NodeJS.ErrnoException) => {
            try {
                if (existsSync(outputPath)) {
                    unlinkSync(outputPath);
                }
            } catch {
                /* */
            }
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
                try {
                    if (existsSync(outputPath)) {
                        unlinkSync(outputPath);
                    }
                } catch {
                    /* */
                }
                const detail = stderr.trim() !== '' ? stderr.trim() : `exit ${String(code)}`;
                reject(new Error(`ERR_RUNTIME_500: pg_dump gagal: ${detail}`));

                return;
            }
            if (!existsSync(outputPath) || statSync(outputPath).size === 0) {
                try {
                    unlinkSync(outputPath);
                } catch {
                    /* */
                }
                reject(new Error('ERR_RUNTIME_500: File backup kosong atau tidak tercipta'));

                return;
            }
            resolveFn();
        });
    });
}

/** Meta koneksi + batas backup/impor untuk UI modul dev. */
export async function backupDataList(knex: Knex): Promise<Record<string, unknown>> {
    const client = String(knex.client.config.client ?? 'mysql2');
    const maxDl = parseIntEnv(process.env.FW_BACKUP_MAX_DOWNLOAD_BYTES, 15 * 1024 * 1024);
    const formats = backupFormatOptions(client);
    const pgSchema = pgSchemaFromEnv();

    return {
        connection: 'default',
        driver: client,
        backup_supported: isDriverSupported(client),
        import_supported: isDriverSupported(client),
        max_download_bytes: maxDl,
        max_import_bytes: importMaxBytes(),
        max_import_files: importMaxFiles(),
        gzip: useGzip(),
        backup_dir: DEFAULT_BACKUP_STORAGE_REL,
        backup_formats: formats,
        default_backup_format: formats[0]?.value ?? 'sql',
        tables_selectable: mapDriver(client) !== 'sqlite',
        pg_schema: pgSchema,
        pg_schema_selectable: mapDriver(client) === 'pg',
        default_pg_schemas: pgSchema !== null ? [pgSchema] : [],
    };
}

/** Daftar schema PostgreSQL yang dapat dipilih untuk backup (non-sistem). */
export async function backupSchemasList(knex: Knex): Promise<Record<string, unknown>> {
    const client = String(knex.client.config.client ?? '');
    const driver = mapDriver(client);
    const defaultSchema = pgSchemaFromEnv();

    if (driver !== 'pg') {
        return {
            schemas: [],
            default_schemas: [],
            pg_schema_selectable: false,
        };
    }

    const rows = await knex.raw(
        `SELECT schema_name AS name
         FROM information_schema.schemata
         WHERE schema_name NOT IN ('pg_catalog', 'information_schema')
           AND schema_name NOT LIKE 'pg_toast%'
         ORDER BY schema_name`,
    );
    const schemas = unwrapRawRows(rows).map((x) => String(x.name));
    const defaultSchemas =
        defaultSchema !== null && schemas.includes(defaultSchema) ? [defaultSchema] : schemas.slice(0, 1);

    return {
        schemas,
        default_schemas: defaultSchemas,
        pg_schema_selectable: true,
    };
}

/** Mengumpulkan tabel/view qualified per schema PostgreSQL. */
async function listPgObjectsForSchemas(
    knex: Knex,
    schemaNames: string[],
): Promise<{ tables: string[]; views: string[] }> {
    const tables: string[] = [];
    const views: string[] = [];
    for (const schemaName of schemaNames) {
        const tableRows = await knex.raw(
            'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_type = ? ORDER BY table_name',
            [schemaName, 'BASE TABLE'],
        );
        const viewRows = await knex.raw(
            'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_type = ? ORDER BY table_name',
            [schemaName, 'VIEW'],
        );
        for (const row of unwrapRawRows(tableRows)) {
            tables.push(`${schemaName}.${String(row.name)}`);
        }
        for (const row of unwrapRawRows(viewRows)) {
            views.push(`${schemaName}.${String(row.name)}`);
        }
    }
    tables.sort((a, b) => a.localeCompare(b));
    views.sort((a, b) => a.localeCompare(b));

    return { tables, views };
}

/** Daftar tabel (dan view) untuk dialog pilihan backup custom. */
export async function backupSchemaList(
    knex: Knex,
    params: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
    const client = String(knex.client.config.client ?? '');
    const driver = mapDriver(client);

    if (driver === 'mysql') {
        const conn = getConnection(knex);
        const db = String(conn.database ?? '');
        if (db === '') {
            throw new Error('ERR_VALIDATE_422: Nama database tidak terbaca dari konfigurasi');
        }
        const tables = await knex.raw(
            'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = ? ORDER BY TABLE_NAME',
            [db, 'BASE TABLE'],
        );
        const views = await knex.raw(
            'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = ? ORDER BY TABLE_NAME',
            [db, 'VIEW'],
        );

        return {
            tables: unwrapRawRows(tables).map((x) => String(x.name)),
            views: unwrapRawRows(views).map((x) => String(x.name)),
        };
    }

    if (driver === 'pg') {
        let schemaNames = parseSchemaNames(params.pg_schemas);
        if (schemaNames.length === 0) {
            schemaNames = await resolvePgSchemas(knex, []);
        }
        const { tables, views } = await listPgObjectsForSchemas(knex, schemaNames);

        return {
            tables,
            views,
            pg_schemas: schemaNames,
        };
    }

    if (driver === 'sqlite') {
        const rows = await knex.raw(
            "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name",
        );
        const list = unwrapRawRows(rows);
        const tables: string[] = [];
        const views: string[] = [];
        for (const r of list) {
            if (r.type === 'table') {
                tables.push(String(r.name));
            } else {
                views.push(String(r.name));
            }
        }

        return { tables, views };
    }

    throw new Error(
        `ERR_VALIDATE_422: Daftar tabel didukung untuk MySQL/MariaDB, PostgreSQL, dan SQLite (driver: ${client})`,
    );
}

export async function backupList(): Promise<Record<string, unknown>> {
    const dir = ensureBackupDir();
    const names = readdirSync(dir);
    const items: { filename: string; size: number; modified: number }[] = [];

    for (const name of names) {
        if (!isAllowedBackupFilename(name)) {
            continue;
        }
        const full = join(dir, name);
        let st: ReturnType<typeof statSync>;
        try {
            st = statSync(full);
        } catch {
            continue;
        }
        if (!st.isFile()) {
            continue;
        }
        items.push({
            filename: name,
            size: st.size,
            modified: Math.floor(st.mtimeMs / 1000),
        });
    }

    items.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));

    return {
        result: items,
        total: items.length,
        page: 1,
        limit: items.length,
        pages: 1,
    };
}

export async function backupRun(knex: Knex, params: Record<string, unknown>): Promise<Record<string, string>> {
    const client = String(knex.client.config.client ?? '');
    const driver = mapDriver(client);
    if (!isDriverSupported(client)) {
        throw new Error(
            `ERR_VALIDATE_422: Driver tidak didukung untuk backup otomatis: ${client} (didukung: mysql, mariadb, postgres/pg, sqlite)`,
        );
    }

    const runOpts = parseBackupRunOptions(knex, params, client);
    const suffix = String(params.suffix ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
    const stamp = formatStamp();
    const dir = ensureBackupDir();
    const conn = getConnection(knex);
    const tag = suffix !== '' ? `-${suffix}` : '';
    const baseName = `backup-${stamp}${tag}`;

    if (driver === 'sqlite') {
        let path = String(conn.filename ?? '');
        if (path === '' || path === ':memory:') {
            throw new Error('ERR_RUNTIME_500: SQLite in-memory tidak dapat di-backup');
        }
        if (!path.startsWith('/') && !/^[A-Za-z]:/.test(path)) {
            path = join(getRepoRootFromHere(), path);
        }
        if (!existsSync(path) || !statSync(path).isFile()) {
            throw new Error('ERR_RUNTIME_500: File SQLite tidak dapat dibaca');
        }

        const filename = `${baseName}.sqlite`;
        let dest = join(dir, filename);
        try {
            copyFileSync(path, dest);
        } catch {
            throw new Error('ERR_RUNTIME_500: Gagal menyalin database SQLite');
        }
        if (runOpts.compress) {
            dest = await compressPlainFileToGzip(dest);
        }

        return { filename: basename(dest), driver: 'sqlite', format: 'sqlite' };
    }

    const database = String(conn.database ?? '');
    if (database === '') {
        throw new Error('ERR_VALIDATE_422: Nama database kosong');
    }

    let pgSchemas: string[] = [];
    if (driver === 'pg') {
        pgSchemas = await resolvePgSchemas(knex, runOpts.pgSchemas);
        if (runOpts.tablesMode === 'all' && pgSchemas.length === 0) {
            throw new Error('ERR_VALIDATE_422: Pilih minimal satu schema untuk backup');
        }
    }

    const ext = backupFileExtension(runOpts.format);
    const schemaSeg =
        driver === 'pg' && pgSchemas.length > 0 ? `${slugPgSchemasSegment(pgSchemas)}-` : '';
    const filename = `${baseName}-${schemaSeg}${slugDbSegment(database)}${ext}`;
    const outputPath = join(dir, filename);

    if (driver === 'pg') {
        await runPgDump(conn, outputPath, {
            format: runOpts.format,
            tables: runOpts.tables,
            pgSchemas,
            tablesMode: runOpts.tablesMode,
        });
    } else {
        if (runOpts.format !== 'sql') {
            throw new Error('ERR_VALIDATE_422: Format custom/tar hanya untuk PostgreSQL');
        }
        await runMysqldump(conn, outputPath, runOpts.tables);
    }

    let finalPath = outputPath;
    if (runOpts.compress) {
        finalPath = await compressPlainFileToGzip(outputPath);
    }

    return {
        filename: basename(finalPath),
        driver: client,
        format: runOpts.format,
        tables: runOpts.tables.length > 0 ? runOpts.tables.join(',') : '*',
        pg_schemas: pgSchemas.length > 0 ? pgSchemas.join(',') : '',
    };
}

function formatStamp(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export async function backupDelete(params: Record<string, unknown>): Promise<Record<string, string>> {
    const filename = basename(String(params.filename ?? ''));
    const path = resolveBackupPath(filename);
    if (!existsSync(path)) {
        throw new Error('ERR_VALIDATE_422: File tidak ditemukan');
    }
    unlinkSync(path);

    return { filename };
}

export async function backupDownloadFile(params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const filename = basename(String(params.filename ?? ''));
    const path = resolveBackupPath(filename);
    if (!existsSync(path)) {
        throw new Error('ERR_VALIDATE_422: File tidak ditemukan');
    }

    const max = parseIntEnv(process.env.FW_BACKUP_MAX_DOWNLOAD_BYTES, 15 * 1024 * 1024);
    const size = statSync(path).size;
    if (size > max) {
        throw new Error(
            `ERR_VALIDATE_422: File terlalu besar untuk diunduh lewat API (max ${String(Math.round(max / 1024 / 1024))} MB). Unduh langsung dari server: ${DEFAULT_BACKUP_STORAGE_REL}/`,
        );
    }

    const raw = readFileSync(path);
    const lower = filename.toLowerCase();
    const mime = lower.endsWith('.gz') ? 'application/gzip' : 'application/octet-stream';

    return {
        filename,
        mime,
        content_base64: raw.toString('base64'),
        size,
    };
}

type SqlImportTxnDriver = 'pg' | 'mysql';

/** Perintah pembuka/penutup transaksi SQL per driver (CLI impor). */
function transactionWrapperSql(driver: SqlImportTxnDriver): { begin: string; end: string } {
    if (driver === 'pg') {
        return { begin: 'BEGIN;', end: 'COMMIT;' };
    }

    return { begin: 'START TRANSACTION;', end: 'COMMIT;' };
}

/**
 * Menyiapkan path file SQL untuk impor atomik lewat CLI.
 * Jika file belum punya batch BEGIN…COMMIT/ROLLBACK eksplisit, bungkus isi dalam transaksi.
 */
function prepareTransactionalSqlFile(
    sqlPath: string,
    driver: SqlImportTxnDriver,
): { path: string; tempCreated: boolean } {
    const content = readFileSync(sqlPath, 'utf8');
    if (isExplicitTransactionBatch(content)) {
        return { path: sqlPath, tempCreated: false };
    }

    const { begin, end } = transactionWrapperSql(driver);
    const wrapped = `${begin}\n${content}\n${end}`;
    const tmp = join(tmpdir(), `fw-import-txn-${randomBytes(8).toString('hex')}.sql`);
    writeFileSync(tmp, wrapped, 'utf8');

    return { path: tmp, tempCreated: true };
}

/** Menghapus file sementara impor bila ada; abaikan error I/O. */
function unlinkTempSqlFile(path: string): void {
    try {
        unlinkSync(path);
    } catch {
        /* abaikan */
    }
}

function bufferToSqlTempFile(buffer: Buffer, originalName: string): string {
    const lower = String(originalName ?? 'import.sql').toLowerCase();
    const looksGz = lower.endsWith('.gz') || (buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b);
    let sqlBuf = buffer;
    if (looksGz) {
        try {
            sqlBuf = gunzipSync(buffer);
        } catch {
            throw new Error('ERR_VALIDATE_422: File gzip tidak valid');
        }
    }
    const tmp = join(tmpdir(), `fw-import-${randomBytes(8).toString('hex')}.sql`);
    writeFileSync(tmp, sqlBuf);

    return tmp;
}

function runPsqlFile(config: Record<string, unknown>, sqlPath: string, binary: string): Promise<void> {
    return new Promise((resolveFn, reject) => {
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
        const args = [
            '-h',
            host.replace(/\n/g, ''),
            '-p',
            port.replace(/\n/g, ''),
            '-U',
            user.replace(/\n/g, ''),
            '-d',
            database.replace(/\n/g, ''),
            '-v',
            'ON_ERROR_STOP=1',
            '-f',
            sqlPath,
        ];

        const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], env });
        let stderr = '';
        child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString();
        });

        child.on('error', (err: NodeJS.ErrnoException) => {
            if (err.code === 'ENOENT') {
                reject(
                    new Error(
                        'ERR_RUNTIME_500: psql tidak ditemukan. Pasang klien PostgreSQL (CLI) atau set FW_PSQL_PATH.',
                    ),
                );

                return;
            }
            reject(err);
        });

        child.on('close', (code) => {
            if (code !== 0) {
                const detail = stderr.trim() !== '' ? stderr.trim() : `exit ${String(code)}`;
                reject(new Error(`ERR_RUNTIME_500: psql gagal: ${detail}`));

                return;
            }
            resolveFn();
        });
    });
}

function runMysqlFileImport(config: Record<string, unknown>, sqlPath: string): Promise<void> {
    return new Promise((resolveFn, reject) => {
        const host = String(config.host ?? '127.0.0.1');
        const port = String(config.port ?? '3306');
        const user = String(config.username ?? config.user ?? 'root');
        const pass = String(config.password ?? '');
        const socket = String(
            (config as { socket?: string; socketPath?: string }).socketPath ??
                (config as { socket?: string }).socket ??
                process.env.DB_SOCKET ??
                '',
        );
        const database = String(config.database ?? '');

        const cnfLines = ['[client]'];
        if (socket !== '') {
            cnfLines.push(`socket=${socket.replace(/\n/g, '')}`);
        } else {
            cnfLines.push(`host=${host.replace(/\n/g, '')}`);
            cnfLines.push(`port=${port.replace(/\n/g, '')}`);
        }
        cnfLines.push(`user=${user.replace(/\n/g, '')}`);
        cnfLines.push(`password=${pass.replace(/\n/g, '')}`);
        const cnfPath = join(tmpdir(), `fwimp-${randomBytes(8).toString('hex')}.cnf`);
        writeFileSync(cnfPath, `${cnfLines.join('\n')}\n`, 'utf8');
        try {
            chmodSync(cnfPath, 0o600);
        } catch {
            /* Windows */
        }

        const binary = (process.env.FW_MYSQL_PATH ?? process.env.FW_MYSQL_CLIENT_PATH ?? 'mysql').trim() || 'mysql';
        const args = [`--defaults-extra-file=${cnfPath}`, database];
        const child = spawn(binary, args, { stdio: ['pipe', 'ignore', 'pipe'] });
        let stderr = '';
        child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString();
        });

        const input = createReadStream(sqlPath);
        input.pipe(child.stdin!);

        child.on('error', (err) => {
            try {
                unlinkSync(cnfPath);
            } catch {
                /* */
            }
            reject(err);
        });

        child.on('close', (code) => {
            try {
                unlinkSync(cnfPath);
            } catch {
                /* */
            }
            if (code !== 0) {
                const detail = stderr.trim() !== '' ? stderr.trim() : `exit ${String(code)}`;
                reject(new Error(`ERR_RUNTIME_500: mysql gagal: ${detail}`));

                return;
            }
            resolveFn();
        });
    });
}

/** Menjalankan batch statement; bungkus knex.transaction kecuali file sudah punya transaksi eksplisit. */
async function executeSqlStatementsInTransaction(
    knex: Knex,
    statements: string[],
    useExplicitTransaction: boolean,
): Promise<void> {
    const runBatch = async (client: Knex) => {
        const driver = String(client.client.config.client ?? '');
        for (const stmt of statements) {
            // PG/MSSQL: jangan biarkan Knex mengubah `?` di literal (URL, dll.) jadi `$1`/`@p0`
            await client.raw(escapeKnexLiteralQuestionMarks(stmt, driver));
        }
    };

    if (useExplicitTransaction) {
        await runBatch(knex);

        return;
    }

    await knex.transaction(async (trx) => {
        await runBatch(trx);
    });
}

async function runSqlFileImportViaKnex(knex: Knex, sqlPath: string): Promise<number> {
    const content = readFileSync(sqlPath, 'utf8');
    const statements = splitSqlStatements(content)
        .map((s) => s.trim())
        .filter((s) => s !== '');
    if (statements.length === 0) {
        throw new Error('ERR_VALIDATE_422: Tidak ada statement SQL dalam file');
    }

    const useExplicit = isExplicitTransactionBatch(content);
    try {
        await executeSqlStatementsInTransaction(knex, statements, useExplicit);
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`ERR_RUNTIME_500: Impor gagal: ${msg}`);
    }

    return statements.length;
}

async function runSqliteFileImport(knex: Knex, sqlPath: string): Promise<number> {
    return runSqlFileImportViaKnex(knex, sqlPath);
}

/** Impor file SQL (.sql / .sql.gz) lewat CLI atau transaksi SQLite. */
export async function runSqlImport(knex: Knex, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const client = String(knex.client.config.client ?? '');
    const driver = mapDriver(client);
    if (!isDriverSupported(client)) {
        throw new Error(`ERR_VALIDATE_422: Driver tidak didukung untuk impor: ${client}`);
    }

    let sqlPath = '';
    let tempCreated = false;
    let sourceLabel = '';

    const fromBackup = basename(String(params.filename ?? '').trim());
    if (fromBackup !== '') {
        if (!isAllowedImportFilename(fromBackup)) {
            throw new Error('ERR_VALIDATE_422: Hanya file .sql atau .sql.gz dari folder backup');
        }
        sqlPath = resolveBackupPath(fromBackup);
        sourceLabel = fromBackup;
    } else {
        const fileName = String(params.file_name ?? 'import.sql').trim() || 'import.sql';
        if (!isAllowedImportFilename(fileName)) {
            throw new Error('ERR_VALIDATE_422: Unggah file .sql atau .sql.gz');
        }
        const buffer = decodeSqlUploadBase64(params.file_base64 ?? params.file_content);
        sqlPath = bufferToSqlTempFile(buffer, fileName);
        tempCreated = true;
        sourceLabel = fileName;
    }

    try {
        const conn = getConnection(knex);
        let statements = 0;
        let importMethod: string | null = null;
        let txnWrapPath: string | null = null;

        try {
            if (driver === 'pg') {
                const psqlBin = resolvePsqlBinaryIfExists();
                if (psqlBin !== null) {
                    const prepared = prepareTransactionalSqlFile(sqlPath, 'pg');
                    if (prepared.tempCreated) {
                        txnWrapPath = prepared.path;
                    }
                    await runPsqlFile(conn, prepared.path, psqlBin);
                    importMethod = 'psql';
                } else if (pgImportKnexFallbackEnabled()) {
                    statements = await runSqlFileImportViaKnex(knex, sqlPath);
                    importMethod = 'knex';
                } else {
                    throw new Error(
                        'ERR_RUNTIME_500: psql tidak ditemukan. Pasang klien PostgreSQL (CLI), set FW_PSQL_PATH ' +
                            '(mis. C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe), atau aktifkan FW_DB_IMPORT_PG_FALLBACK_KNEX=true.',
                    );
                }
            } else if (driver === 'sqlite') {
                statements = await runSqliteFileImport(knex, sqlPath);
                importMethod = 'knex';
            } else {
                const prepared = prepareTransactionalSqlFile(sqlPath, 'mysql');
                if (prepared.tempCreated) {
                    txnWrapPath = prepared.path;
                }
                await runMysqlFileImport(conn, prepared.path);
                importMethod = 'mysql';
            }
        } finally {
            if (txnWrapPath !== null) {
                unlinkTempSqlFile(txnWrapPath);
            }
        }

        const size = statSync(sqlPath).size;

        return {
            ok: true,
            source: sourceLabel,
            driver: client,
            bytes: size,
            import_method: importMethod,
            statements_executed: statements > 0 ? statements : null,
        };
    } finally {
        if (tempCreated) {
            try {
                unlinkSync(sqlPath);
            } catch {
                /* */
            }
        }
    }
}

/** Impor beberapa file SQL secara berurutan (satu koneksi, urutan tetap). */
export async function runSqlImportBatch(
    knex: Knex,
    params: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const specs = normalizeImportSpecs(params);
    if (specs.length === 0) {
        throw new Error('ERR_VALIDATE_422: Tidak ada file untuk diimpor');
    }

    const maxFiles = importMaxFiles();
    if (specs.length > maxFiles) {
        throw new Error(`ERR_VALIDATE_422: Maksimal ${String(maxFiles)} file per impor (FW_DB_IMPORT_MAX_FILES)`);
    }

    const continueOnError = parseBool(process.env.FW_DB_IMPORT_BATCH_CONTINUE_ON_ERROR, false);
    const items: Record<string, unknown>[] = [];

    for (let i = 0; i < specs.length; i += 1) {
        const spec = specs[i];
        const label = String(spec.file_name ?? spec.filename ?? `file-${String(i + 1)}`);

        try {
            const row = await runSqlImport(knex, spec);
            items.push({ ok: true, index: i + 1, ...row });
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            items.push({ ok: false, index: i + 1, source: label, error: msg });
            if (!continueOnError) {
                throw new Error(`ERR_RUNTIME_500: Impor gagal pada «${label}» (${String(i + 1)}/${String(specs.length)}): ${msg}`);
            }
        }
    }

    const failed = items.filter((row) => row.ok !== true).length;

    return {
        ok: failed === 0,
        total: specs.length,
        succeeded: specs.length - failed,
        failed,
        items,
    };
}
