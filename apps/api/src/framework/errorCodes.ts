/**
 * Kode error FW-Integra (mirror `.cursor/rules/fw/01-core.mdc`).
 */
export const ErrorCodes = {
    ERR_AUTH_401: 401,
    ERR_RBAC_403: 403,
    ERR_MODULE_404: 404,
    ERR_ACTION_404: 404,
    ERR_VALIDATE_422: 422,
    ERR_REPLAY_400: 400,
    ERR_DECRYPT_400: 400,
    ERR_RUNTIME_500: 500,
} as const;

export type ErrorCodeKey = keyof typeof ErrorCodes;

const errPrefix = /^(ERR_[A-Z0-9_]+)(?::\s*(.*))?$/s;

export function httpStatusFromErrCode(code: string): number {
    switch (code) {
        case 'ERR_AUTH_401':
            return 401;
        case 'ERR_RBAC_403':
            return 403;
        case 'ERR_MODULE_404':
        case 'ERR_ACTION_404':
            return 404;
        case 'ERR_VALIDATE_422':
            return 422;
        case 'ERR_REPLAY_400':
        case 'ERR_DECRYPT_400':
            return 400;
        default:
            return 500;
    }
}

export function parseErrPrefixMessage(message: string): { code: string; detail: string } {
    const m = message.match(errPrefix);
    if (!m) {
        return { code: 'ERR_RUNTIME_500', detail: message };
    }
    const code = m[1] ?? 'ERR_RUNTIME_500';
    const rest = m[2] !== undefined ? String(m[2]).trim() : '';
    const detail = rest !== '' ? rest : (message !== '' ? message : code);

    return { code, detail };
}
