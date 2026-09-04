import type { AppEnv } from '../config/env.js';

/** Definisi OpenAPI 3.0 statis — dokumentasi kontrak tanpa mengubah handler modul. */
export function buildFwIntegraOpenApiDocument(env: AppEnv) {
    const apiErrorSchema = {
        type: 'object',
        properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string' },
            error: {
                type: 'object',
                properties: {
                    code: { type: 'string', example: 'ERR_VALIDATE_422' },
                    detail: { type: 'string' },
                },
            },
            result: { type: 'null' },
            _req_id: { type: 'string', nullable: true },
            _ts: { type: 'integer' },
        },
    };

    const successSchema = {
        type: 'object',
        properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string', example: 'ok' },
            result: { type: 'object' },
            _req_id: { type: 'string', nullable: true },
            _ts: { type: 'integer' },
        },
    };

    return {
        openapi: '3.0.3',
        info: {
            title: `${env.fw.appName} — FW-Integra API`,
            description:
                'Dokumentasi endpoint publik boilerplate FW-Integra. Modul domain memakai dispatcher `POST /api/m/{module_id}/{option}/{action}`.',
            version: env.fw.version,
        },
        servers: [{ url: env.publicBaseUrl, description: 'Server aktif' }],
        tags: [
            { name: 'health', description: 'Kesehatan layanan' },
            { name: 'auth', description: 'Autentikasi & profil' },
            { name: 'boot', description: 'Boot SPA setelah login' },
            { name: 'module', description: 'Dispatcher modul' },
        ],
        paths: {
            '/health': {
                get: {
                    tags: ['health'],
                    summary: 'Health check + status database',
                    responses: {
                        '200': {
                            description: 'Layanan siap menerima traffic',
                            content: {
                                'application/json': {
                                    schema: {
                                        allOf: [
                                            successSchema,
                                            {
                                                type: 'object',
                                                properties: {
                                                    result: {
                                                        type: 'object',
                                                        properties: {
                                                            status: { type: 'string', example: 'ready' },
                                                            db: { type: 'string', enum: ['up', 'down'] },
                                                            version: { type: 'string', example: env.fw.version },
                                                        },
                                                    },
                                                },
                                            },
                                        ],
                                    },
                                },
                            },
                        },
                        '503': {
                            description: 'Database atau dependency tidak siap',
                            content: {
                                'application/json': {
                                    schema: successSchema,
                                },
                            },
                        },
                    },
                },
            },
            '/api/auth/login-captcha': {
                get: {
                    tags: ['auth'],
                    summary: 'Ambil captcha login (jika FW_LOGIN_CAPTCHA_ENABLED=true)',
                    responses: { '200': { description: 'Token captcha', content: { 'application/json': { schema: successSchema } } } },
                },
            },
            '/api/auth/login': {
                post: {
                    tags: ['auth'],
                    summary: 'Login — mengembalikan JWT access token',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['username', 'password'],
                                    properties: {
                                        username: { type: 'string' },
                                        password: { type: 'string', format: 'password' },
                                        captcha_token: { type: 'string' },
                                        captcha_answer: { type: 'string' },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        '200': { description: 'Token JWT', content: { 'application/json': { schema: successSchema } } },
                        '401': { description: 'Kredensial invalid', content: { 'application/json': { schema: apiErrorSchema } } },
                        '422': { description: 'Validasi gagal', content: { 'application/json': { schema: apiErrorSchema } } },
                        '429': { description: 'Rate limit', content: { 'application/json': { schema: apiErrorSchema } } },
                    },
                },
            },
            '/api/auth/logout': {
                post: {
                    tags: ['auth'],
                    summary: 'Logout — revoke JWT jti',
                    security: [{ bearerAuth: [] }],
                    responses: { '200': { description: 'OK', content: { 'application/json': { schema: successSchema } } } },
                },
            },
            '/api/boot': {
                get: {
                    tags: ['boot'],
                    summary: 'Payload boot SPA (user, modul, RBAC, config)',
                    security: [{ bearerAuth: [] }],
                    responses: { '200': { description: 'Boot payload', content: { 'application/json': { schema: successSchema } } } },
                },
            },
            '/api/m/{module_id}/{option}/{action}': {
                post: {
                    tags: ['module'],
                    summary: 'Dispatcher modul FW-Integra',
                    description:
                        'Body standar: `{ "_t": ms, "_r": "uuid", "_v": "1.0", "data": {…} }`. Enkripsi opsional (`FW_ENCRYPT=true`).',
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        { name: 'module_id', in: 'path', required: true, schema: { type: 'string' }, example: 'dev-sample-customer' },
                        { name: 'option', in: 'path', required: true, schema: { type: 'string' }, example: 'data' },
                        { name: 'action', in: 'path', required: true, schema: { type: 'string' }, example: 'list' },
                    ],
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        _t: { type: 'integer', description: 'Timestamp ms' },
                                        _r: { type: 'string', format: 'uuid' },
                                        _v: { type: 'string', example: '1.0' },
                                        data: { type: 'object' },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        '200': { description: 'Sukses', content: { 'application/json': { schema: successSchema } } },
                        '403': { description: 'RBAC ditolak', content: { 'application/json': { schema: apiErrorSchema } } },
                        '404': { description: 'Modul/action tidak dikenal', content: { 'application/json': { schema: apiErrorSchema } } },
                    },
                },
            },
        },
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: 'http',
                    scheme: 'bearer',
                    bearerFormat: 'JWT',
                    description: 'Klaim sub = fw_users.user_id; header X-Session-Id opsional (sid).',
                },
            },
        },
    };
}
