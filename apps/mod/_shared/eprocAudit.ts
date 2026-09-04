import type { Knex } from 'knex';

/** Parameter insert jejak audit append-only domain. */
export type WriteAuditParams = {
    tenantId: string;
    entity: string;
    id: string;
    action: string;
    before?: unknown;
    after?: unknown;
    userId: string;
};

/** Tulis baris audit_log — gagal insert dibiarkan propagate ke transaksi pemanggil. */
export async function writeAudit(knex: Knex, params: WriteAuditParams): Promise<void> {
    const tenantId = String(params.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: tenant_id wajib');
    }
    const entity = String(params.entity ?? '').trim();
    if (entity === '') {
        throw new Error('ERR_VALIDATE_422: entity wajib');
    }
    const entityId = String(params.id ?? '').trim();
    if (entityId === '') {
        throw new Error('ERR_VALIDATE_422: id wajib');
    }
    const action = String(params.action ?? '').trim();
    if (action === '') {
        throw new Error('ERR_VALIDATE_422: action wajib');
    }
    const userId = String(params.userId ?? '').trim();
    if (userId === '') {
        throw new Error('ERR_VALIDATE_422: userId wajib');
    }

    await knex('audit_log').insert({
        tenant_id: tenantId,
        audit_log_tipe_entitas: entity,
        audit_log_id_entitas: entityId,
        audit_log_aksi: action,
        audit_log_aktor_user_id: userId,
        audit_log_sebelum: params.before ?? null,
        audit_log_sesudah: params.after ?? null,
    });
}
