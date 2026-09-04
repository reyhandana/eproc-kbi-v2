import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    isHealthClientIpAllowed,
    isLocalhostCorsOrigin,
    loadCorsConfig,
    loadHealthConfig,
    loadOpenApiEnabled,
    loadRateLimitConfig,
    loadSecurityHeadersConfig,
} from './securityConfig.js';

describe('securityConfig', () => {
    it('rate limit default aktif dengan nilai aman', () => {
        const keys = [
            'FW_RATE_LIMIT_ENABLED',
            'FW_RATE_LIMIT_API_MAX',
            'FW_RATE_LIMIT_LOGIN_MAX',
        ] as const;
        const saved: Record<string, string | undefined> = {};
        for (const k of keys) {
            saved[k] = process.env[k];
            delete process.env[k];
        }
        try {
            const cfg = loadRateLimitConfig();
            assert.equal(cfg.enabled, true);
            assert.ok(cfg.apiMax >= 100);
            assert.ok(cfg.loginMax <= cfg.apiMax);
            assert.ok(cfg.captchaMax >= 10);
        } finally {
            for (const k of keys) {
                if (saved[k] === undefined) {
                    delete process.env[k];
                } else {
                    process.env[k] = saved[k];
                }
            }
        }
    });

    it('OpenAPI default mati di production', () => {
        const saved = process.env.FW_OPENAPI_ENABLED;
        delete process.env.FW_OPENAPI_ENABLED;
        try {
            assert.equal(loadOpenApiEnabled('production'), false);
            assert.equal(loadOpenApiEnabled('development'), true);
        } finally {
            if (saved === undefined) {
                delete process.env.FW_OPENAPI_ENABLED;
            } else {
                process.env.FW_OPENAPI_ENABLED = saved;
            }
        }
    });

    it('HSTS default aktif di production', () => {
        const saved = process.env.FW_SECURITY_HSTS;
        delete process.env.FW_SECURITY_HSTS;
        try {
            assert.equal(loadSecurityHeadersConfig('production', []).hsts, true);
            assert.equal(loadSecurityHeadersConfig('development', []).hsts, false);
        } finally {
            if (saved === undefined) {
                delete process.env.FW_SECURITY_HSTS;
            } else {
                process.env.FW_SECURITY_HSTS = saved;
            }
        }
    });

    it('CORS default menambahkan FW_PUBLIC_BASE_URL', () => {
        const saved = process.env.FW_CORS_ORIGINS;
        delete process.env.FW_CORS_ORIGINS;
        try {
            const cfg = loadCorsConfig('production', 'https://fw26.integra.id');
            assert.deepEqual(cfg.origins, ['https://fw26.integra.id']);
        } finally {
            if (saved === undefined) {
                delete process.env.FW_CORS_ORIGINS;
            } else {
                process.env.FW_CORS_ORIGINS = saved;
            }
        }
    });

    it('health production default tidak publik', () => {
        const saved = process.env.FW_HEALTH_PUBLIC;
        delete process.env.FW_HEALTH_PUBLIC;
        try {
            assert.equal(loadHealthConfig('production').publicAccess, false);
            assert.equal(loadHealthConfig('development').publicAccess, true);
        } finally {
            if (saved === undefined) {
                delete process.env.FW_HEALTH_PUBLIC;
            } else {
                process.env.FW_HEALTH_PUBLIC = saved;
            }
        }
    });

    it('localhost origin untuk dev Vite', () => {
        assert.equal(isLocalhostCorsOrigin('http://127.0.0.1:5173'), true);
        assert.equal(isLocalhostCorsOrigin('https://evil.example'), false);
    });

    it('health IP allowlist exact match', () => {
        assert.equal(isHealthClientIpAllowed('127.0.0.1', ['127.0.0.1', '::1']), true);
        assert.equal(isHealthClientIpAllowed('10.0.0.5', ['127.0.0.1']), false);
    });

    it('CSP default mengizinkan Google Fonts saat FW_CSP_ENABLED', () => {
        const keys = ['FW_CSP_ENABLED', 'FW_CSP_DIRECTIVES'] as const;
        const saved: Record<string, string | undefined> = {};
        for (const k of keys) {
            saved[k] = process.env[k];
            delete process.env[k];
        }
        process.env.FW_CSP_ENABLED = 'true';
        try {
            const cfg = loadSecurityHeadersConfig('production', []);
            assert.equal(cfg.csp.enabled, true);
            assert.ok(cfg.csp.directives);
            const styleSrc = cfg.csp.directives?.styleSrc ?? [];
            const fontSrc = cfg.csp.directives?.fontSrc ?? [];
            assert.ok(styleSrc.includes('https://fonts.googleapis.com'));
            assert.ok(fontSrc.includes('https://fonts.gstatic.com'));
        } finally {
            for (const k of keys) {
                if (saved[k] === undefined) {
                    delete process.env[k];
                } else {
                    process.env[k] = saved[k];
                }
            }
        }
    });
});
