/** Context dispatcher minimal untuk helper eProcurement. */
export type EprocCtx = {
    userId: string;
    user: {
        user_id: string;
        meta?: string | Buffer | Record<string, unknown> | null;
        [key: string]: unknown;
    };
    moduleId?: string;
    authorize?: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parse meta user menjadi object — string JSON atau object langsung. */
function parseUserMeta(meta: EprocCtx['user']['meta']): Record<string, unknown> | null {
    if (meta === null || meta === undefined) {
        return null;
    }
    if (typeof meta === 'string') {
        const trimmed = meta.trim();
        if (trimmed === '') {
            return null;
        }
        try {
            const parsed = JSON.parse(trimmed) as unknown;
            return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
                ? (parsed as Record<string, unknown>)
                : null;
        } catch {
            return null;
        }
    }
    if (Buffer.isBuffer(meta)) {
        return parseUserMeta(meta.toString('utf8'));
    }
    if (typeof meta === 'object' && !Array.isArray(meta)) {
        return meta as Record<string, unknown>;
    }
    return null;
}

/** Ambil tenant_id UUID dari meta user sesi dispatcher. */
export function resolveTenantId(ctx: EprocCtx): string {
    const metaObj = parseUserMeta(ctx.user?.meta);
    const tenantId = String(metaObj?.tenant_id ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: tenant_id wajib');
    }
    return tenantId;
}
