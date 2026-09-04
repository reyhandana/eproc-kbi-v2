import process from 'node:process';

/** Batas permintaan API umum & login (anti brute-force). */
export type RateLimitConfig = {
    enabled: boolean;
    apiMax: number;
    apiWindowMs: number;
    loginMax: number;
    loginWindowMs: number;
    captchaMax: number;
    captchaWindowMs: number;
    /** Batas dedicated handshake SSE/WS (`/rt/sse`, `/rt/ws`) — bukan bypass total. */
    realtimeMax: number;
    realtimeWindowMs: number;
};

/** Content-Security-Policy via @fastify/helmet. */
export type CspConfig = {
    enabled: boolean;
    reportOnly: boolean;
    /** Direktif helmet CSP — null = preset framework. */
    directives: Record<string, string[] | null> | null;
};

/** Security headers HTTP (@fastify/helmet). */
export type SecurityHeadersConfig = {
    enabled: boolean;
    /** HSTS — aktif bila production atau FW_SECURITY_HSTS=true. */
    hsts: boolean;
    csp: CspConfig;
};

/** CORS untuk SPA / klien API. */
export type CorsConfig = {
    /** Daftar origin eksplisit (scheme + host + optional port). */
    origins: string[];
    /** Izinkan localhost / 127.0.0.1 di development bila origin tidak ada di daftar. */
    allowLocalhostDev: boolean;
    /** Reflect semua origin — hanya development + FW_CORS_REFLECT_ALL=true. */
    reflectAll: boolean;
};

/** Pembatasan endpoint `/health`. */
export type HealthConfig = {
    /** Tanpa token/IP check — default true di development. */
    publicAccess: boolean;
    token: string | null;
    allowIps: string[];
};

/** Guard modul file explorer (filesystem). */
export type DevToolsConfig = {
    mode: 'enabled' | 'restricted' | 'disabled';
    highRiskEnabled: boolean;
};

function parseBool(raw: string | undefined, fallback: boolean): boolean {
    if (raw === undefined || raw.trim() === '') {
        return fallback;
    }
    const v = raw.trim().toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
    if (raw === undefined || raw.trim() === '') {
        return fallback;
    }
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

function parseCsvList(raw: string | undefined): string[] {
    if (raw === undefined || raw.trim() === '') {
        return [];
    }
    return raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

function parseDevToolsMode(raw: string | undefined, nodeEnv: string): DevToolsConfig['mode'] {
    const v = (raw ?? '').trim().toLowerCase();
    if (v === 'enabled' || v === 'restricted' || v === 'disabled') {
        return v;
    }
    return nodeEnv === 'production' ? 'restricted' : 'enabled';
}

/** Muat konfigurasi rate limiting dari environment. */
export function loadRateLimitConfig(): RateLimitConfig {
    return {
        enabled: parseBool(process.env.FW_RATE_LIMIT_ENABLED, true),
        apiMax: parsePositiveInt(process.env.FW_RATE_LIMIT_API_MAX, 300),
        apiWindowMs: parsePositiveInt(process.env.FW_RATE_LIMIT_API_WINDOW_MS, 60_000),
        loginMax: parsePositiveInt(process.env.FW_RATE_LIMIT_LOGIN_MAX, 15),
        loginWindowMs: parsePositiveInt(process.env.FW_RATE_LIMIT_LOGIN_WINDOW_MS, 60_000),
        captchaMax: parsePositiveInt(process.env.FW_RATE_LIMIT_CAPTCHA_MAX, 30),
        captchaWindowMs: parsePositiveInt(process.env.FW_RATE_LIMIT_CAPTCHA_WINDOW_MS, 60_000),
        realtimeMax: parsePositiveInt(process.env.FW_RATE_LIMIT_REALTIME_MAX, 30),
        realtimeWindowMs: parsePositiveInt(process.env.FW_RATE_LIMIT_REALTIME_WINDOW_MS, 60_000),
    };
}

function loadCspDirectives(nodeEnv: string, corsOrigins: string[]): Record<string, string[] | null> | null {
    const raw = (process.env.FW_CSP_DIRECTIVES ?? '').trim();
    if (raw !== '') {
        try {
            const parsed = JSON.parse(raw) as Record<string, string[] | null>;
            if (parsed !== null && typeof parsed === 'object') {
                return parsed;
            }
        } catch {
            throw new Error('FW_CSP_DIRECTIVES harus JSON objek direktif CSP (mis. {"defaultSrc":["\'self\'"]}).');
        }
    }

    if (!parseBool(process.env.FW_CSP_ENABLED, false)) {
        return null;
    }

    const connectSrc = ["'self'", ...corsOrigins];
    if (nodeEnv === 'development') {
        connectSrc.push('ws:', 'wss:');
    }

    return {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Google Fonts CSS (whitelist di fwGoogleFontLoader) — stylesheet dari fonts.googleapis.com
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        // File font WOFF2 dari gstatic
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        connectSrc,
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
    };
}

/** Muat konfigurasi CORS dari environment. */
export function loadCorsConfig(nodeEnv: string, publicBaseUrl: string): CorsConfig {
    const fromEnv = parseCsvList(process.env.FW_CORS_ORIGINS);
    const origins = [...fromEnv];
    if (origins.length === 0 && publicBaseUrl.trim() !== '') {
        origins.push(publicBaseUrl.replace(/\/+$/, ''));
    }

    return {
        origins: Array.from(new Set(origins)),
        allowLocalhostDev: parseBool(process.env.FW_CORS_ALLOW_LOCALHOST, nodeEnv === 'development'),
        reflectAll: parseBool(process.env.FW_CORS_REFLECT_ALL, false),
    };
}

/** Muat konfigurasi health check dari environment. */
export function loadHealthConfig(nodeEnv: string): HealthConfig {
    const tokenRaw = (process.env.FW_HEALTH_TOKEN ?? '').trim();
    const allowIps = parseCsvList(process.env.FW_HEALTH_ALLOW_IPS);
    const defaultIps = allowIps.length > 0 ? allowIps : ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

    return {
        publicAccess: parseBool(process.env.FW_HEALTH_PUBLIC, nodeEnv !== 'production'),
        token: tokenRaw !== '' ? tokenRaw : null,
        allowIps: defaultIps,
    };
}

/** Muat guard modul file explorer. */
export function loadDevToolsConfig(nodeEnv: string): DevToolsConfig {
    return {
        mode: parseDevToolsMode(process.env.FW_DEV_TOOLS_MODE, nodeEnv),
        highRiskEnabled: parseBool(process.env.FW_DEV_TOOLS_HIGH_RISK, false),
    };
}

/** Muat konfigurasi security headers dari environment. */
export function loadSecurityHeadersConfig(nodeEnv: string, corsOrigins: string[] = []): SecurityHeadersConfig {
    const enabled = parseBool(process.env.FW_SECURITY_HEADERS_ENABLED, true);
    const hstsRaw = process.env.FW_SECURITY_HSTS;
    const hsts =
        hstsRaw !== undefined && hstsRaw.trim() !== ''
            ? parseBool(hstsRaw, false)
            : nodeEnv === 'production';

    const cspEnabled = parseBool(process.env.FW_CSP_ENABLED, false);
    const directives = loadCspDirectives(nodeEnv, corsOrigins);

    return {
        enabled,
        hsts,
        csp: {
            enabled: cspEnabled && directives !== null,
            reportOnly: parseBool(process.env.FW_CSP_REPORT_ONLY, false),
            directives,
        },
    };
}

/** Dokumentasi OpenAPI/Swagger UI — default mati di production kecuali diaktifkan eksplisit. */
export function loadOpenApiEnabled(nodeEnv: string): boolean {
    if (process.env.FW_OPENAPI_ENABLED !== undefined && process.env.FW_OPENAPI_ENABLED.trim() !== '') {
        return parseBool(process.env.FW_OPENAPI_ENABLED, false);
    }
    return nodeEnv !== 'production';
}

/** Origin localhost untuk dev Vite (5173, dll.). */
export function isLocalhostCorsOrigin(origin: string): boolean {
    try {
        const url = new URL(origin);
        return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    } catch {
        return false;
    }
}

/** Cocokkan IP klien dengan daftar allow (exact match). */
export function isHealthClientIpAllowed(clientIp: string, allowIps: string[]): boolean {
    const ip = clientIp.trim();
    if (ip === '') {
        return false;
    }
    return allowIps.some((allowed) => allowed === ip);
}
