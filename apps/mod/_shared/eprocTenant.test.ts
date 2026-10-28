import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';

const TENANT_UUID = '11111111-1111-4111-8111-111111111111';

/** Context mock dengan meta object. */
function ctxWithMeta(meta: unknown, userId = 'user-1'): EprocCtx {
    return {
        userId,
        user: {
            user_id: userId,
            meta,
        },
    };
}

describe('resolveTenantId', () => {
    it('mengembalikan tenant_id dari meta object', () => {
        const tenantId = resolveTenantId(ctxWithMeta({ tenant_id: TENANT_UUID }));
        assert.equal(tenantId, TENANT_UUID);
    });

    it('mengutamakan tenantId eksplisit di ctx (bukan meta)', () => {
        const ctx = ctxWithMeta({ tenant_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' });
        ctx.tenantId = TENANT_UUID;
        assert.equal(resolveTenantId(ctx), TENANT_UUID);
    });

    it('memakai tenantId ctx bila meta kosong', () => {
        const ctx = ctxWithMeta(null);
        ctx.tenantId = TENANT_UUID;
        assert.equal(resolveTenantId(ctx), TENANT_UUID);
    });

    it('mengembalikan tenant_id dari meta JSON string', () => {
        const tenantId = resolveTenantId(
            ctxWithMeta(JSON.stringify({ tenant_id: TENANT_UUID })),
        );
        assert.equal(tenantId, TENANT_UUID);
    });

    it('menolak meta tanpa tenant_id', () => {
        assert.throws(
            () => resolveTenantId(ctxWithMeta({ org: 'x' })),
            /ERR_VALIDATE_422: tenant_id wajib/,
        );
    });

    it('menolak meta null', () => {
        assert.throws(
            () => resolveTenantId(ctxWithMeta(null)),
            /ERR_VALIDATE_422: tenant_id wajib/,
        );
    });
});
