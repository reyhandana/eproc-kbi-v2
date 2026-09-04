import type { FastifyReply } from 'fastify';
import type { Knex } from 'knex';
import { authorize, RbacForbidden, type RbacScope } from '../services/rbac.js';
import { sendError } from '../framework/apiResponse.js';

/**
 * Middleware RBAC untuk dispatcher modul: `actionId = "{option}_{action}"` (mirror `FwRbacMiddleware`).
 */
export async function enforceRbac(
    knex: Knex,
    userId: string,
    moduleId: string,
    option: string,
    action: string,
    reply: FastifyReply,
    reqId: string | null,
    scope?: Pick<RbacScope, 'activeGroupId' | 'isAdmin'>,
): Promise<boolean> {
    const actionId = `${option}_${action}`;

    try {
        await authorize(knex, userId, moduleId, actionId, scope);

        return true;
    } catch (e) {
        if (!(e instanceof RbacForbidden)) {
            throw e;
        }
        sendError(reply, 'ERR_RBAC_403', 'Akses ditolak', 'User is not authorized for this action.', reqId, 403);

        return false;
    }
}
