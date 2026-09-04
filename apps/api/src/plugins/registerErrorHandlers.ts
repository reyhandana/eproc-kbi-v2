import type { FastifyInstance } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { sendErrorFromException } from '../framework/apiResponse.js';

/** Handler error Fastify + proses Node agar tidak diam tanpa log. */
export function registerErrorHandlers(app: FastifyInstance, env: AppEnv): void {
    app.setErrorHandler((error, req, reply) => {
        const reqId =
            typeof req.id === 'string'
                ? req.id
                : req.headers['x-request-id'] !== undefined
                  ? String(req.headers['x-request-id'])
                  : null;

        req.log.error({ err: error, url: req.url, method: req.method }, 'unhandled route error');
        sendErrorFromException(reply, error, reqId, env.apiDebug);
    });

    const onFatal = (label: string, reason: unknown): void => {
        app.log.error({ reason }, label);
        void app.close().finally(() => {
            process.exit(1);
        });
    };

    process.on('unhandledRejection', (reason) => {
        onFatal('unhandledRejection', reason);
    });

    process.on('uncaughtException', (err) => {
        onFatal('uncaughtException', err);
    });
}
