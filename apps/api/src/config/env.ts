import process from 'node:process';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import {
    defaultPublicDiskRoot,
    defaultSpaPublicRoot,
} from './paths.js';

import {
    loadCorsConfig,
    loadDevToolsConfig,
    loadHealthConfig,
    loadOpenApiEnabled,
    loadRateLimitConfig,
    loadSecurityHeadersConfig,
    type CorsConfig,
    type DevToolsConfig,
    type HealthConfig,
    type RateLimitConfig,
    type SecurityHeadersConfig,
} from './securityConfig.js';
import { loadDbExplorerConfig, type DbExplorerConfig } from './dbExplorerConfig.js';
import { loadRealtimeConfig, type RealtimeConfig } from './realtimeConfig.js';
import { assertJwtSecretNotPlaceholder } from './envSecrets.js';

/**
 * Klien Knex yang didukung (selaras dokumentasi Knex).
 * @see https://knexjs.org/guide/#supported-databases
 */
export type DbClient = 'mysql2' | 'pg' | 'better-sqlite3' | 'mssql';

export type FwIntegraConfig = {
    appName: string;
    appSubName: string;
    /** Deskripsi singkat aplikasi (header / branding). */
    appDescription: string;
    version: string;
    themeMode: string;
    themeStyle: string;
    sidebarRight: boolean;
    tabMax: number;
    kodeClient: string;
    /** Mirror `config('fw-integra.log_enabled')` — `fw_log_activity` pada dispatcher. */
    logActivityEnabled: boolean;
    encrypt: boolean;
    encryptKeyHex: string;
    replayWindowSec: number;
    loginCaptchaEnabled: boolean;
    loginCaptchaMaxSum: number;
    loginCaptchaTtlSec: number;
};

/**
 * Decode `APP_KEY` (`base64:...` atau base64 mentah) → 32 byte AES-256 (token captcha).
 */
export function parseLaravelAppKey(raw: string | undefined): Buffer | null {
    if (raw === undefined || raw.trim() === '') {
        return null;
    }
    const t = raw.trim();
    const b64 = t.startsWith('base64:') ? t.slice(7) : t;
    const buf = Buffer.from(b64, 'base64');
    if (buf.length !== 32) {
        throw new Error(
            'APP_KEY harus menghasilkan 32 byte setelah decode base64 (AES-256-CBC).',
        );
    }

    return buf;
}

/** Konfigurasi JWT access token (HS256). */
export type JwtConfig = {
    /** Minimal ~32 karakter untuk kunci simetris yang aman. */
    secret: string;
    iss: string;
    aud: string;
    /** TTL access token (detik). */
    expiresInSec: number;
    /** TTL refresh token (detik). */
    refreshExpiresInSec: number;
};

/** Cookie HttpOnly refresh token (A6/A7). */
export type AuthCookieConfig = {
    /** Simpan refresh token di cookie HttpOnly (default aktif di production). */
    refreshHttpOnly: boolean;
    refreshCookieName: string;
    secure: boolean;
    sameSite: 'strict' | 'lax' | 'none';
};

/** Pool Knex + timeout query (PostgreSQL statement_timeout). */
export type DbPoolConfig = {
    min: number;
    max: number;
    acquireTimeoutMillis: number;
    createTimeoutMillis: number;
    idleTimeoutMillis: number;
    statementTimeoutMs: number;
};

/** Pembersihan terjadwal sesi & log aktivitas. */
export type MaintenanceConfig = {
    enabled: boolean;
    intervalHours: number;
    sessionRetentionDays: number;
    logActivityRetentionDays: number;
};

/** Mode demo impersonation (`FW_DEMO_MODE` / `FW_DEMO_USERNAME`). */
export type DemoConfig = {
    /** Bila true, akun demo boleh impersonate persona dari `fw_demo_persona`. */
    enabled: boolean;
    /** Username akun tanpa otoritas (default `demo`). */
    username: string;
};

export type AppEnv = {
    nodeEnv: string;
    host: string;
    port: number;
    /**
     * Sajikan bundle Vite dari `FW_SPA_ROOT` + fallback HTML untuk rute Vue.
     */
    spaEnabled: boolean;
    /** Folder output Vite (`artifact/web/` monorepo — manifest + `assets/` setelah `npm run build`). */
    spaPublicRoot: string;
    /**
     * Base URL subdirectory SPA — mis. '/itgfw-nodejs' untuk deploy di subdirectory.
     * Kosong = root ('/'). Sumber: `FW_SPA_BASE` di server/.env.
     * Harus selaras dengan `VITE_BASE_URL` di .env root saat build Vite.
     */
    spaBase: string;
    appDebug: boolean;
    /** Kunci debug untuk errorFromException (`FW_API_DEBUG` / `APP_DEBUG`). */
    apiDebug: boolean;
    /**
     * Kunci AES-256 (32 byte) untuk token captcha login.
     * Sumber: `APP_KEY` di `.env`; wajib jika `FW_LOGIN_CAPTCHA_ENABLED=true`.
     */
    appKey: Buffer | null;
    /**
     * Root filesystem disk publik (`data/app/public`) — unggah avatar & penyajian statis `/storage/*`.
     */
    publicDiskRoot: string;
    /** Base URL publik (tanpa trailing slash) — membangun URL kolom `avatar` (`/storage/…`). */
    publicBaseUrl: string;
    db: {
        client: DbClient;
        connection: Record<string, unknown>;
    };
    fw: FwIntegraConfig;
    jwt: JwtConfig;
    /** Cookie auth (refresh HttpOnly). */
    authCookie: AuthCookieConfig;
    rateLimit: RateLimitConfig;
    securityHeaders: SecurityHeadersConfig;
    cors: CorsConfig;
    health: HealthConfig;
    devTools: DevToolsConfig;
    /** Swagger UI di `/api/docs` bila true. */
    openApiEnabled: boolean;
    /** Layanan push SSE / WebSocket (`FW_REALTIME_*`). */
    realtime: RealtimeConfig;
    /** Modul dev-db-explorer — transport sensitif (`FW_DB_EXPLORER_*`). */
    dbExplorer: DbExplorerConfig;
    dbPool: DbPoolConfig;
    maintenance: MaintenanceConfig;
    /** Mode demo — impersonasi persona dari daftar `fw-demo`. */
    demo: DemoConfig;
};

function parsePort(raw: string | undefined, fallback: number): number {
    if (raw === undefined || raw === '') {
        return fallback;
    }
    const n = Number.parseInt(raw, 10);

    return Number.isFinite(n) ? n : fallback;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
    if (raw === undefined || raw === '') {
        return fallback;
    }

    return raw === 'true' || raw === '1';
}


function isDbClient(s: string): s is DbClient {
    return s === 'mysql2' || s === 'pg' || s === 'better-sqlite3' || s === 'mssql';
}

/**
 * Schema PostgreSQL untuk `search_path` (`DB_PG_SCHEMA`), mis. `fw26core`.
 * Tanpa ini, koneksi default ke `public` — tabel FW di schema lain tidak terlihat oleh Knex/DB Explorer.
 */
function parseDbPgSchemaFromEnv(): string | null {
    const s = (process.env.DB_PG_SCHEMA ?? '').trim();
    if (s === '') {
        return null;
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) {
        throw new Error(
            'DB_PG_SCHEMA tidak valid: gunakan satu identifier PostgreSQL (huruf, angka, underscore), mis. fw26core.',
        );
    }

    return s;
}

/**
 * Konfigurasi SSL Knex — default `rejectUnauthorized: true` bila DB_SSL=true (A11).
 */
function buildDbSslConfig(): false | { rejectUnauthorized: boolean; ca?: string } {
    if (process.env.DB_SSL !== 'true') {
        return false;
    }

    const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';
    const caPath = (process.env.DB_SSL_CA ?? '').trim();
    if (caPath !== '') {
        const resolved = path.isAbsolute(caPath) ? caPath : path.resolve(process.cwd(), caPath);
        const ca = readFileSync(resolved, 'utf8');

        return { rejectUnauthorized: true, ca };
    }

    return { rejectUnauthorized };
}

/**
 * Bangun objek connection Knex dari variabel lingkungan.
 * Sesuaikan dengan deployment (MySQL, PostgreSQL, SQLite file, SQL Server).
 */
function buildDbConnection(client: DbClient): Record<string, unknown> {
    if (client === 'better-sqlite3') {
        const filename = process.env.DB_SQLITE_FILENAME ?? ':memory:';

        return { filename };
    }

    if (client === 'mssql') {
        return {
            server: process.env.DB_HOST ?? '127.0.0.1',
            port: parsePort(process.env.DB_PORT, 1433),
            user: process.env.DB_USER ?? '',
            password: process.env.DB_PASSWORD ?? '',
            database: process.env.DB_DATABASE ?? '',
            options: {
                encrypt: process.env.DB_MSSQL_ENCRYPT !== 'false',
                trustServerCertificate: process.env.DB_MSSQL_TRUST_CERT === 'true',
            },
        };
    }

    if (client === 'pg') {
        const conn: Record<string, unknown> = {
            host: process.env.DB_HOST ?? '127.0.0.1',
            port: parsePort(process.env.DB_PORT, 5432),
            user: process.env.DB_USER ?? '',
            password: process.env.DB_PASSWORD ?? '',
            database: process.env.DB_DATABASE ?? '',
            ssl: buildDbSslConfig(),
        };
        const pgSchema = parseDbPgSchemaFromEnv();
        if (pgSchema !== null) {
            conn.options = `-c search_path=${pgSchema},public`;
        }

        return conn;
    }

    return {
        host: process.env.DB_HOST ?? '127.0.0.1',
        port: parsePort(process.env.DB_PORT, 3306),
        user: process.env.DB_USER ?? '',
        password: process.env.DB_PASSWORD ?? '',
        database: process.env.DB_DATABASE ?? '',
        ssl: buildDbSslConfig(),
    };
}

function loadJwtConfig(nodeEnv: string): JwtConfig {
    const secret = (process.env.FW_JWT_SECRET ?? '').trim();
    if (secret.length < 32) {
        throw new Error(
            'FW_JWT_SECRET wajib diisi (minimal 32 karakter) untuk menandatangani JWT access token.',
        );
    }
    assertJwtSecretNotPlaceholder(secret, nodeEnv);

    const isProd = nodeEnv === 'production';
    const defaultAccessTtl = isProd ? 900 : 86_400;

    return {
        secret,
        iss: (process.env.FW_JWT_ISS ?? 'fw-integra').trim() || 'fw-integra',
        aud: (process.env.FW_JWT_AUD ?? 'fw-integra-api').trim() || 'fw-integra-api',
        expiresInSec: Math.max(60, parsePort(process.env.FW_JWT_EXPIRES_SEC, defaultAccessTtl)),
        refreshExpiresInSec: Math.max(3600, parsePort(process.env.FW_JWT_REFRESH_EXPIRES_SEC, 604_800)),
    };
}

function loadAuthCookieConfig(nodeEnv: string): AuthCookieConfig {
    const isProd = nodeEnv === 'production';
    const sameSiteRaw = (process.env.FW_AUTH_COOKIE_SAMESITE ?? 'strict').trim().toLowerCase();
    const sameSite: AuthCookieConfig['sameSite'] =
        sameSiteRaw === 'lax' || sameSiteRaw === 'none' ? sameSiteRaw : 'strict';

    return {
        refreshHttpOnly: parseBool(process.env.FW_AUTH_HTTPONLY_REFRESH, isProd),
        refreshCookieName: (process.env.FW_AUTH_REFRESH_COOKIE_NAME ?? 'fw_refresh').trim() || 'fw_refresh',
        secure: parseBool(process.env.FW_AUTH_COOKIE_SECURE, isProd),
        sameSite,
    };
}

function loadFwIntegraConfig(): FwIntegraConfig {
    const encryptKeyHex = (process.env.FW_ENCRYPT_KEY ?? '').trim();
    const encrypt = parseBool(process.env.FW_ENCRYPT, false);

    if (encrypt && !/^[0-9a-fA-F]{64}$/.test(encryptKeyHex)) {
        throw new Error('FW_ENCRYPT=true membutuhkan FW_ENCRYPT_KEY 64 karakter hex (32 byte).');
    }

    // console.log('process.env.APP_NAME', process.env.APP_NAME);
    // console.log('process.env.FW_APP_NAME', process.env.FW_APP_NAME);
    return {
        appName: process.env.APP_NAME ?? 'E-Proc KBI',
        appSubName: process.env.APP_SUB_NAME ?? 'Platform Terintegrasi',
        appDescription: (process.env.APP_DESCRIPTION ?? '').trim(),
        version: process.env.APP_VERSION ?? '1.0.0',
        themeMode: process.env.APP_THEME_MODE ?? 'light',
        themeStyle: process.env.APP_THEME_STYLE ?? 'standard',
        sidebarRight: parseBool(process.env.APP_SIDEBAR_RIGHT, false),
        tabMax: Math.max(1, parsePort(process.env.FW_MAX_TABS, 10)),
        kodeClient: process.env.KODE_CLIENT ?? 'DEFAULT',
        logActivityEnabled: parseBool(process.env.FW_LOG_ACTIVITY, true),
        encrypt,
        encryptKeyHex,
        replayWindowSec: Math.max(1, parsePort(process.env.FW_REPLAY_WINDOW, 30)),
        loginCaptchaEnabled: parseBool(process.env.FW_LOGIN_CAPTCHA_ENABLED, false),
        loginCaptchaMaxSum: Math.max(2, parsePort(process.env.FW_LOGIN_CAPTCHA_MAX_SUM, 50)),
        loginCaptchaTtlSec: Math.max(60, parsePort(process.env.FW_LOGIN_CAPTCHA_TTL, 600)),
    };
}

function loadDbPoolConfig(): DbPoolConfig {
    return {
        min: Math.max(0, parsePort(process.env.DB_POOL_MIN, 0)),
        max: Math.max(1, parsePort(process.env.DB_POOL_MAX, 10)),
        acquireTimeoutMillis: Math.max(1000, parsePort(process.env.DB_POOL_ACQUIRE_TIMEOUT_MS, 30000)),
        createTimeoutMillis: Math.max(1000, parsePort(process.env.DB_POOL_CREATE_TIMEOUT_MS, 30000)),
        idleTimeoutMillis: Math.max(1000, parsePort(process.env.DB_POOL_IDLE_TIMEOUT_MS, 30000)),
        statementTimeoutMs: Math.max(0, parsePort(process.env.DB_STATEMENT_TIMEOUT_MS, 60000)),
    };
}

function loadMaintenanceConfig(): MaintenanceConfig {
    return {
        enabled: parseBool(process.env.FW_MAINTENANCE_ENABLED, true),
        intervalHours: Math.max(1, parsePort(process.env.FW_MAINTENANCE_INTERVAL_HOURS, 24)),
        sessionRetentionDays: Math.max(0, parsePort(process.env.FW_SESSION_RETENTION_DAYS, 90)),
        logActivityRetentionDays: Math.max(0, parsePort(process.env.FW_LOG_ACTIVITY_RETENTION_DAYS, 90)),
    };
}

/**
 * Mode demo impersonation — default mati.
 * Di production: diabaikan kecuali `FW_DEMO_ALLOW_IN_PRODUCTION=true` (cegah aktif tak sengaja).
 */
function loadDemoConfig(nodeEnv: string): DemoConfig {
    const username = (process.env.FW_DEMO_USERNAME ?? 'demo').trim() || 'demo';
    let enabled = parseBool(process.env.FW_DEMO_MODE, false);
    if (enabled && nodeEnv === 'production' && !parseBool(process.env.FW_DEMO_ALLOW_IN_PRODUCTION, false)) {
        enabled = false;
    }

    return {
        enabled,
        username,
    };
}

export function loadEnv(): AppEnv {
    const rawClient = (process.env.DB_CLIENT ?? 'pg').trim();
    if (!isDbClient(rawClient)) {
        throw new Error(
            `DB_CLIENT harus salah satu: mysql2 | pg | better-sqlite3 | mssql (dapat: "${rawClient}")`,
        );
    }

    const client = rawClient;
    const host = process.env.FW_SERVER_HOST ?? '127.0.0.1';
    const port = parsePort(process.env.FW_SERVER_PORT, 3002);
    const diskRaw = process.env.FW_PUBLIC_DISK_ROOT?.trim();
    const publicDiskRoot =
        diskRaw !== undefined && diskRaw !== ''
            ? path.isAbsolute(diskRaw)
                ? diskRaw
                : path.resolve(process.cwd(), diskRaw)
            : defaultPublicDiskRoot(process.cwd());
    const baseFromEnv = process.env.FW_PUBLIC_BASE_URL?.trim();
    const publicBaseUrl = (baseFromEnv !== undefined && baseFromEnv !== '' ? baseFromEnv : `http://${host}:${String(port)}`).replace(
        /\/$/,
        '',
    );

    const spaEnabled = parseBool(process.env.FW_SPA_ENABLED, false);
    const spaRootRaw = process.env.FW_SPA_ROOT?.trim();
    const spaPublicRoot =
        spaRootRaw !== undefined && spaRootRaw !== ''
            ? path.isAbsolute(spaRootRaw)
                ? spaRootRaw
                : path.resolve(process.cwd(), spaRootRaw)
            : defaultSpaPublicRoot(process.cwd());
    /** Base URL subdirectory — hilangkan trailing slash, simpan leading slash. */
    const spaBase = (process.env.FW_SPA_BASE?.trim() ?? '').replace(/\/+$/, '');

    const nodeEnv = process.env.NODE_ENV ?? 'development';
    const fw = loadFwIntegraConfig();
    const jwt = loadJwtConfig(nodeEnv);
    const authCookie = loadAuthCookieConfig(nodeEnv);
    const appKey = parseLaravelAppKey(process.env.APP_KEY);
    const rateLimit = loadRateLimitConfig();
    const cors = loadCorsConfig(nodeEnv, publicBaseUrl);
    const securityHeaders = loadSecurityHeadersConfig(nodeEnv, cors.origins);
    const health = loadHealthConfig(nodeEnv);
    const devTools = loadDevToolsConfig(nodeEnv);
    const openApiEnabled = loadOpenApiEnabled(nodeEnv);
    const realtime = loadRealtimeConfig();
    const dbExplorer = loadDbExplorerConfig();

    if (fw.loginCaptchaEnabled && appKey === null) {
        throw new Error(
            'FW_LOGIN_CAPTCHA_ENABLED=true membutuhkan APP_KEY (32 byte AES-256 setelah decode base64) untuk mengenkripsi token captcha.',
        );
    }

    return {
        nodeEnv,
        host,
        port,
        spaEnabled,
        spaPublicRoot,
        spaBase,
        appDebug: process.env.APP_DEBUG === 'true',
        apiDebug: process.env.FW_API_DEBUG === 'true' || process.env.APP_DEBUG === 'true',
        appKey,
        publicDiskRoot,
        publicBaseUrl,
        db: {
            client,
            connection: buildDbConnection(client),
        },
        fw,
        jwt,
        authCookie,
        rateLimit,
        securityHeaders,
        cors,
        health,
        devTools,
        openApiEnabled,
        realtime,
        dbExplorer,
        dbPool: loadDbPoolConfig(),
        maintenance: loadMaintenanceConfig(),
        demo: loadDemoConfig(nodeEnv),
    };
}
