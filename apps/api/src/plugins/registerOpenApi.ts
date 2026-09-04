import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { buildFwIntegraOpenApiDocument } from '../openapi/fwIntegraOpenApi.js';

/** Swagger UI + spec JSON — tidak memengaruhi alur bisnis modul. */
export async function registerOpenApiPlugins(app: FastifyInstance, env: AppEnv): Promise<void> {
    const document = buildFwIntegraOpenApiDocument(env);

    await app.register(swagger, {
        openapi: document as Record<string, unknown>,
    });

    await app.register(swaggerUi, {
        routePrefix: '/api/docs',
        uiConfig: {
            docExpansion: 'list',
            deepLinking: true,
        },
        staticCSP: false,
    });
}
