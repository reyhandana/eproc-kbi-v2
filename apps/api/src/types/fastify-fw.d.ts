import type { FwUserRow } from '../auth/sanctum.js';

declare module 'fastify' {
    interface FastifyRequest {
        /** User hasil validasi JWT Bearer (route terautentikasi). */
        fwUser?: FwUserRow;
    }
}
