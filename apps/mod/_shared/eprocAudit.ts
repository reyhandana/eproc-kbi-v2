import type { Knex } from 'knex';

/** Parameter insert jejak audit append-only domain. */
export type WriteAuditParams = {
    /** Nilai untuk kolom `audit_log.instansi_id` (FK ke `instansi.instansi_id`, bukan `instansi.tenant_id`). */
    tenantId: string;
    entity: string;
    id: string;
    action: string;
    before?: unknown;
    after?: unknown;
    userId: string;
};

/** Objek Knex (Raw/QueryBuilder, mis. knex.fn.now()) — tidak dapat diserialisasi ke JSON. */
function isKnexObject(v: unknown): boolean {
    return typeof v === 'object' && v !== null && typeof (v as { toSQL?: unknown }).toSQL === 'function';
}

/** Salinan JSON-aman untuk kolom audit: nilai objek Knex dibuang, Date → ISO string. */
export function toAuditJson(value: unknown): unknown {
    if (value === null || value === undefined) {
        return null;
    }
    return JSON.parse(JSON.stringify(value, (_key, v) => (isKnexObject(v) ? undefined : v))) as unknown;
}

/** Tulis baris audit_log — gagal insert dibiarkan propagate ke transaksi pemanggil. */
export async function writeAudit(knex: Knex, params: WriteAuditParams): Promise<void> {
    const tenantId = String(params.tenantId ?? '').trim();
    if (tenantId === '') {
        throw new Error('ERR_VALIDATE_422: instansi_id wajib');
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
        instansi_id: tenantId,
        audit_log_tipe_entitas: entity,
        audit_log_id_entitas: entityId,
        audit_log_aksi: action,
        audit_log_aktor_user_id: userId,
        audit_log_sebelum: toAuditJson(params.before),
        audit_log_sesudah: toAuditJson(params.after),
    });
}
