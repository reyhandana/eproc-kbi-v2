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
    /** Penempatan jabatan aktif (payload `user_jabatan_id`) — WME memakai ini, bukan meta tenant. */
    userJabatanId?: string;
    /** Override tenant (modul lama); WME request tidak memakai ini. */
    tenantId?: string;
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

/** Salin ctx dengan penempatan jabatan aktif. */
export function withUserJabatanId(ctx: EprocCtx, userJabatanId: string | null | undefined): EprocCtx {
    const id = String(userJabatanId ?? '').trim();
    return id === '' ? ctx : { ...ctx, userJabatanId: id };
}

/** Salin ctx dengan tenant konfigurasi eksplisit (modul lama). */
export function withTenantId(ctx: EprocCtx, tenantId: string | null | undefined): EprocCtx {
    const id = String(tenantId ?? '').trim();
    return id === '' ? ctx : { ...ctx, tenantId: id };
}

/** Ambil instansi_id: override ctx, lalu meta user sesi dispatcher. */
export function resolveTenantId(ctx: EprocCtx): string {
    const fromCtx = String(ctx.tenantId ?? '').trim();
    if (fromCtx !== '') {
        return fromCtx;
    }
    const metaObj = parseUserMeta(ctx.user?.meta);
    const tenantId = String(metaObj?.instansi_id ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: instansi_id wajib');
    }
    return tenantId;
}
