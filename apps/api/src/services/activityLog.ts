import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import type { FwUserPublicRow } from '../auth/fwUserColumns.js';
import { getOrCreateSessionId } from './boot.js';

function encodePayloadForActivityLog(payload: Record<string, unknown>): string {
    const safe: Record<string, unknown> = { ...payload };
    for (const k of Object.keys(safe)) {
        if (k.endsWith('_tmp') && typeof safe[k] === 'string') {
            const parts = (safe[k] as string).split(/[/\\]/);
            safe[k] = parts[parts.length - 1] ?? safe[k];
        }
    }

    try {
        return JSON.stringify(safe);
    } catch {
        return '{}';
    }
}

/**
 * Mirror `ModuleDispatcherController::maybeLog` — gagal log tidak membatalkan request.
 */
export async function maybeLogModuleActivity(
    knex: Knex,
    env: AppEnv,
    moduleId: string,
    option: string,
    action: string,
    payload: Record<string, unknown>,
    user: FwUserPublicRow,
    opts: {
        sessionHeader?: string;
        clientIp: string;
        forwardedFor?: string;
        userAgent?: string;
    },
): Promise<void> {
    if (!env.fw.logActivityEnabled) {
        return;
    }

    const actionId = `${option}_${action}`;
    const actionRec = await knex('fw_actions').where({ module_id: moduleId, action_id: actionId }).first();
    if (actionRec === undefined || Number((actionRec as { log: unknown }).log) !== 1) {
        return;
    }

    const ip =
        opts.clientIp.trim() !== ''
            ? opts.clientIp
            : (opts.forwardedFor?.split(',')[0]?.trim() ?? '127.0.0.1');
    const ua = opts.userAgent ?? '';

    let sessionId = (opts.sessionHeader ?? '').trim();
    if (sessionId === '' || sessionId === '0') {
        sessionId = await getOrCreateSessionId(knex, user, undefined, ip, ua, env.fw.kodeClient);
    } else {
        const exists = await knex('fw_sessions').where({ session_id: sessionId }).first();
        if (exists === undefined) {
            sessionId = await getOrCreateSessionId(knex, user, undefined, ip, ua, env.fw.kodeClient);
        }
    }

    const dataJson = encodePayloadForActivityLog(payload);

    await knex('fw_log_activity').insert({
        session_id: sessionId,
        user_id: user.user_id,
        username: user.username ?? '',
        date: knex.fn.now(),
        remote_addr: ip,
        client_addr: opts.forwardedFor ?? '',
        module: moduleId,
        action: actionId,
        status: 'ok',
        data: dataJson,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
}
